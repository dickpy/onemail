import { routeValue, withRoute } from './mailRoute'
import { localAIEndpoint, signInAI } from './localModels'
import { registerAgentTasks } from './agentTasks'
import { registerKbHandlers } from './kbStore'
import { registerKbAutoImportHandlers } from './kbAutoImport'
import { registerRules } from './rules'
import { moveMail, updateFlags } from './mailActions'
import { mainT, setMainLanguage } from './i18n'
import { clearThemeBackground, getMarketState, getThemePackage, installPlugin, invokePlugin, listPlugins, setThemeBackground, syncMarket, uninstallPlugin, updatePlugin } from './plugins'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, Notification, shell } from 'electron'
import type {
  Account,
  AccountInput,
  AIRequest,
  AgentStartRequest,
  AppSnapshot,
  AttachmentQuery,
  CalendarEvent,
  Contact,
  Draft,
  DraftAttachment,
  Folder,
  Label,
  ListQuery,
  MailCategory,
  MailRange,
  MessageDetail,
  MessageSummary,
  Note,
  Rule,
  SavedSearch,
  SearchQuery,
  SendRequest,
  Settings,
  StorageUsage
} from '../shared/types'
import { buildAccount, getAccount, getAccounts, persistAccount, removeAccount, updateAccount } from './accounts'
import { cloudDetail, cloudOrigin, loginCloud, syncCloudFolder, testCloudLogin } from './cloudMail'
import { imapOAuthProviders, startImapOAuth, commitImapOAuth } from './imapOAuth'
import { checkGmailNetwork, gmailFailure, mailPassword } from './gmailLogin'
import { detectAccount } from './autoconfig'
import {
  addKeywords,
  appendMessage,
  deleteMessages as imapDelete,
  fetchMessage,
  fetchRawMessage,
  searchImap,
  moveMessages as imapMove,
  parseMessageKey,
  removeKeywords,
  setFlags as imapSetFlags,
  disconnect,
  testImap
} from './imap'
import { testSmtp } from './smtp'
import { cancelScheduled, deliverMail, listScheduled, rescheduleMail, scheduleSend } from './scheduled'
import { listGraphFolders, graphDelete, graphMove, graphSetFlags, fetchGraphMessage, testGraphConnection } from './graph'
import { listEwsFolders, fetchEwsMessage, testEwsConnection } from './ews'
import {
  fetchGmailMessage,
  gmailDelete,
  gmailDownloadAttachment,
  gmailModify,
  gmailSetFlags,
  listGmailFolders,
  syncGmailFolder,
  testGmailConnection
} from './gmail'
import {
  deleteMessages as dbDelete,
  getMessage,
  getMessageSummary,
  messageRoutes,
  chooseCard,
  activeAccountIds,
  getMeta,
  setMeta,
  listMessages,
  listThread,
  mailCounts,
  mailUnreadByAccount,
  messageCount,
  listAttachmentItems,
  searchMessages,
  setMessageFlags,
  setMessageLabels,
  setMessagePinned,
  setMessageSnooze,
  setMessageCategory as dbSetCategory,
  unreadCounts,
  unreadMessageIdsForFolders,
  upsertMessage,
  listDraftRows,
  saveDraftRow,
  deleteDraftRow,
  listAgentMessages,
  listAgentSessions,
  updateAgentSession,
  persistNow
} from './db'
import { getFolders, getLabels, removeFolders, removeLabel, saveFolders, saveLabel } from './folders'
import { getSettings, loadRules, readJson, readSecret, saveSettings, writeJson, writeSecret } from './store'
import { syncAccount, syncAll, getSyncStatuses, startSyncLoop } from './sync'
import { emit, onEvent } from './events'
import { listAIModels, runAI, testAI } from './ai'
import { cancelAgent, classifyMail, listAgentEngines, listAgentModels, startAgent, suggestReplies } from './agent'
import { getDailyBrief, insights, interpretSearch } from './intelligence'
import { cancelAI, resetAI } from './aiRuntime'
import { registerAttachments, resolveInlineImages } from './attachments'
import { previewOfficeDocument } from './documentPreview'
import { extract, clearAttachmentIndex } from './attachmentText'
import { attachmentExport } from './attachmentExport'
import { listAIUsage } from './aiUsage'
import { cancelMicrosoftDeviceCode, pollMicrosoftDeviceCode, startMicrosoftDeviceCode, startOAuth } from './oauth'
import { resolveApproval } from './approvals'
import { lanSyncInfo, lanSyncJoin, lanSyncRegenerate, startLanSync } from './lanSync'
import { showFloatingMail } from './notch'
import { createFlowTask, listFlow, setFlowStatus } from './flow'
import { inviteStatus } from './invitations'
import { flowTab, redactCodes } from '../shared/mailTasks'
import { runWindowsHello } from './windowsHelper'

let locked = false
let lockInitialized = false
const conversationWindows = new Map<string, BrowserWindow>()

export function isUnlocked() {
  return lockInitialized && !locked
}


const DEFAULT_LABELS = [
  { name: 'Work', color: '#4b6bfb' },
  { name: 'Newsletters', color: '#7c5cff' },
  { name: 'Receipts', color: '#f59e0b' }
]

function contentTypeFor(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase()
  const map: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.txt': 'text/plain',
    '.html': 'text/html',
    '.csv': 'text/csv',
    '.zip': 'application/zip',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.ppt': 'application/vnd.ms-powerpoint',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.bmp': 'image/bmp',
    '.ics': 'text/calendar'
  }
  return map[ext] ?? 'application/octet-stream'
}

function foldersForAccount(accountId: string): Folder[] {
  return getFolders(accountId)
}


function archiveFolder(accountId: string): Folder | undefined {
  return foldersForAccount(accountId).find((folder) => folder.kind === 'archive')
}

function spamFolder(accountId: string): Folder | undefined {
  return foldersForAccount(accountId).find((folder) => folder.kind === 'spam')
}

function trashFolder(accountId: string): Folder | undefined {
  return foldersForAccount(accountId).find((folder) => folder.kind === 'trash')
}

function ensureLabels(account: Account): void {
  const labels = getLabels(account.id)
  if (labels.length) return
  for (const item of DEFAULT_LABELS) {
    saveLabel({
      id: crypto.randomUUID(),
      accountId: account.id,
      name: item.name,
      color: item.color,
      serverName: serverLabelName(item.name, account),
      kind: 'label'
    })
  }
}

function serverLabelName(name: string, account: Account): string {
    if (account.sync === 'gmail') return `onemail/${name}`
    if (account.sync === 'imap') return `$onemail_${Buffer.from(name, 'utf8').toString('hex')}`
  return name
}

function snapshot(): AppSnapshot {
  const accounts = getAccounts()
  return {
    accounts,
    folders: getFolders(),
    labels: getLabels(),
    messages: listMessages({ unified: 'all', limit: 120 }),
    settings: getSettings(),
    syncStatus: getSyncStatuses(),
    totalUnread: Object.values(unreadCounts()).reduce((sum, value) => sum + value, 0)
  }
}

async function getDetail(id: string): Promise<MessageDetail> {
  const cached = getMessage(id)
  const base = cached ?? getMessageSummary(id)
  if (!base) throw new Error(mainT('mail.notFound'))
  const account = getAccount(base.accountId)
  if (!account) throw new Error(mainT('account.removed'))
  let detail: MessageDetail
  if (account.sync === 'cloudmail') {
    detail = cached && typeof cached.html === 'string' ? cached : await cloudDetail(account, base)
  } else if (account.sync === 'graph' && base.remoteId) {
    detail = await fetchGraphMessage(account, base.folderPath, base.remoteId)
  } else if (account.sync === 'ews' && base.remoteId) {
    detail = await fetchEwsMessage(account, base.folderPath, base.remoteId)
  } else if (account.sync === 'gmail' && base.remoteId) {
    detail = await fetchGmailMessage(account, base.folderPath, base.remoteId)
  } else if (cached && typeof cached.html === 'string') {
    const bodyVersionKey = `body-html-v2:${id}`
    const legacyBodyCache = account.sync === 'imap' && account.imap.host !== 'demo.invalid' && !getMeta(bodyVersionKey)
    if (legacyBodyCache) {
      try {
        detail = await fetchMessage(account, cached.folderPath, cached.uid)
        setMeta(bodyVersionKey, '1')
      } catch {
        detail = cached
      }
    } else {
      // getMessage already overlays the current summary on the stored body.
      detail = cached
    }
  } else {
    const parsed = parseMessageKey(id)
    if (!parsed) throw new Error(mainT('mail.invalidId'))
    detail = await fetchMessage(account, parsed.folderPath, parsed.uid)
  }
  return await resolveInlineImages(detail)
}

function groupMessageIds(ids: string[]): Map<string, { account: Account; folderPath: string; uids: number[]; remoteIds: string[] }> {
  const groups = new Map<string, { account: Account; folderPath: string; uids: number[]; remoteIds: string[] }>()
  const routes = messageRoutes(ids)
  const accounts = getAccounts()
  for (const id of ids) {
    const parsed = parseMessageKey(id)
    if (!parsed) continue
    const account = accounts.find(item => item.id === parsed.accountId)
    if (!account) continue
    const key = `${account.id}|${parsed.folderPath}`
    const detail = routes.get(id)
    const group = groups.get(key) ?? { account, folderPath: parsed.folderPath, uids: [], remoteIds: [] }
    group.uids.push(parsed.uid)
    if (detail?.remoteId) group.remoteIds.push(detail.remoteId)
    groups.set(key, group)
  }
  return groups
}

async function verifyMailServers(account: Account, password?: string, sender?: Electron.WebContents): Promise<void> {
  let received = false
  try {
    sender?.send('account:check-step', 'IMAP')
    await testImap(account, password)
    received = true
    sender?.send('account:check-step', 'IMAP ✓   SMTP')
    try {
      await testSmtp(account, password)
    } catch (error) {
      const e = error as {code?:string; command?:string}
      if (account.provider !== 'gmail' || account.smtp.host !== 'smtp.gmail.com' ||
          !account.smtp.secure || account.smtp.port !== 465 || e.command !== 'CONN' ||
          !['ETIMEDOUT','ECONNREFUSED','ECONNRESET'].includes(e.code || '')) throw error
      sender?.send('account:check-step', 'IMAP ✓   SMTP 587 · STARTTLS')
      account.smtp = {...account.smtp, port:587, secure:false, starttls:true}
      await testSmtp(account, password)
    }
  } catch (error) {
    const server = received ? account.smtp : account.imap
    const hint = account.provider === 'gmail' && gmailFailure(error, server.host + ':' + server.port)
    const detail = hint || (error instanceof Error ? error.message : String(error))
    throw new Error((received ? 'IMAP ✓   SMTP' : 'IMAP') + ' · ' + detail)
  }
}

function registerHandlers(getWindow: () => BrowserWindow | null): void {
  const send = (channel: string, ...args: unknown[]) => {
    getWindow()?.webContents.send(channel, ...args)
  }

  onEvent((event) => {
    send('app:event', event)
    if (event.type === 'new-mail') {
      const settings = getSettings()
      const visible = settings.notifications.showPreview && isUnlocked()
      const title=visible ? redactCodes(event.payload.subject) || event.payload.from.name || event.payload.from.email : mainT('notify.newMail')
      const body=visible ? redactCodes(event.payload.snippet) : mainT('notify.newMail')
      const accountAllowed = settings.notifications.perAccount[event.payload.accountId] !== false
      const quiet = settings.notifications.quietHours
      const now = new Date()
      const minutes = now.getHours() * 60 + now.getMinutes()
      const [startHour, startMinute] = quiet.start.split(':').map(Number)
      const [endHour, endMinute] = quiet.end.split(':').map(Number)
      const start = startHour * 60 + startMinute
      const end = endHour * 60 + endMinute
      const inQuiet = quiet.enabled && (start <= end ? minutes >= start && minutes < end : minutes >= start || minutes < end)
      const vipOnly = settings.notifications.onlyVip || settings.smartInbox.vipOnlyNotifications
      const contacts = readJson<Contact[]>('contacts', [])
      const isVip = contacts.some((contact) => contact.vip && contact.email.toLowerCase() === event.payload.from.email.toLowerCase())
      if (settings.notifications.enabled && accountAllowed && !inQuiet && (!vipOnly || isVip) && Notification.isSupported()) {
        const notification = new Notification({
          title,body,
          silent: !settings.notifications.sound
        })
        notification.on('click', () => {
          getWindow()?.show()
          if (isUnlocked()) send('app:mail-action', event.payload.id,event.payload.accountId,'open')
        })
        notification.show()
      }
      if (isUnlocked() && settings.notifications.enabled && settings.notifications.floatingPanel && accountAllowed && !inQuiet && (!vipOnly || isVip)) {
        showFloatingMail({...event.payload,subject:title,snippet:body})
      }
    }
  })

  ipcMain.handle('app:snapshot', () => snapshot())
  ipcMain.handle('app:platform', () => process.platform)
  ipcMain.handle('app:version', () => app.getVersion())
  ipcMain.handle('account:gmail-network', (_event, proxy) => checkGmailNetwork(proxy))
  ipcMain.handle('account:detect', (_event, email: string) => detectAccount(email))
  ipcMain.handle('account:add', async (_event, input: AccountInput) => {
    const { account } = await buildAccount(input)
    if (account.sync === 'gmail') await testGmailConnection(account)
    const integratedEws = account.sync === 'ews' && account.ews?.auth === 'integrated'
    const secret = account.sync === 'cloudmail' ? await loginCloud(account, input.password ?? '')
      : integratedEws || account.oauth ? '' : mailPassword(account, input.password ?? '')
    if (account.sync === 'graph') await testGraphConnection(account)
    if (account.sync === 'imap' && account.oauth?.mailProvider) {
      await verifyMailServers(account, undefined, _event.sender)
      commitImapOAuth(account)
    }
    if (account.sync === 'ews' && secret) writeSecret('account-' + account.id, secret)
    if (integratedEws || (account.sync === 'ews' && secret) || (account.sync === 'imap' && secret)) {
      try {
        if (account.sync === 'ews') {
          await testEwsConnection(account)
        } else {
          await verifyMailServers(account, secret, _event.sender)
        }
      } catch (error) {
        if (account.sync === 'ews' && secret) writeSecret(`account-${account.id}`, undefined)
        throw new Error(mainT('account.verifyFailed', { error: error instanceof Error ? error.message : String(error) }))
      }
    }
    persistAccount(account, secret || undefined)
    ensureLabels(account)
    emit({ type: 'accounts', payload: getAccounts() })
    void syncAccount(account)
    return account
  })
  ipcMain.handle('account:test', async (_event, input: AccountInput) => {
    const { account } = await buildAccount(input)
    if (account.sync === 'cloudmail') {
      await testCloudLogin(account, input.password ?? '')
      return {ok:true, message:mainT('cloud.ok')}
    }
    if (account.sync === 'graph' || account.sync === 'gmail') {
      if (!input.oauth) {
        return { ok: false, message: mainT('oauth.loginFirst') }
      }
      try {
        if (account.sync === 'graph') await testGraphConnection(account)
        else await testGmailConnection(account)
        return { ok: true, message: account.sync === 'graph' ? mainT('oauth.graphOk') : mainT('oauth.gmailOk') }
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) }
      }
    }
    if (account.sync === 'ews') {
      const temporarySecret = account.ews?.auth === 'integrated' ? undefined : input.password
      if (temporarySecret) writeSecret(`account-${account.id}`, temporarySecret)
      try {
        await testEwsConnection(account)
        return { ok: true, message: 'Exchange EWS ✓' }
      } catch (error) {
        return { ok: false, message: `EWS · ${error instanceof Error ? error.message : String(error)}` }
      } finally {
        if (temporarySecret && !getAccount(account.id)) writeSecret(`account-${account.id}`, undefined)
      }
    }
    try {
      // Reuse an existing account ID only for its own pinned OAuth grant.
      if (account.oauth?.mailProvider) {
        const saved = getAccounts().find(item => item.oauth?.accessToken === account.oauth?.accessToken &&
          item.provider === account.provider && item.email.toLowerCase() === account.email.toLowerCase())
        if (saved) account.id = saved.id
      }
      const secret = account.oauth ? undefined : mailPassword(account, input.password ?? '')
      await verifyMailServers(account, secret, _event.sender)
      return { ok: true, message: mainT('imap.ok') }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  })
  ipcMain.handle('account:update', async (_event, account: Account, password?: string) => {
    const previous = getAccount(account.id)
    if (!previous || previous.provider !== account.provider) throw new Error(mainT('account.missing'))
    routeValue(account.mailProxy)
    if (account.sync === 'cloudmail' || previous.sync === 'cloudmail') {
      if (previous.sync !== account.sync || account.email !== previous.email ||
          cloudOrigin(account.cloudUrl || '') !== previous.cloudUrl) throw new Error(mainT('cloud.url'))
      if (password) password = await loginCloud(account, password)
      persistAccount(account, password || undefined)
      if (password) void syncAccount(account)
      return account
    }
    const changedLogin = (account.provider === 'gmail' || account.oauth?.mailProvider ||
      previous.oauth?.mailProvider || account.sync === 'graph' || previous.sync === 'graph') &&
      (password || previous.sync !== account.sync || previous.oauth?.accessToken !== account.oauth?.accessToken)
    if (changedLogin) {
      if (account.sync === 'imap' && account.oauth?.mailProvider) {
        await verifyMailServers(account, undefined, _event.sender)
        commitImapOAuth(account)
        password = undefined
      } else if (account.sync === 'graph') {
        await testGraphConnection(account)
        password = undefined
      } else if (account.sync === 'imap') {
        if (!password) throw new Error(mainT('oauth.loginFirst'))
        password = mailPassword(account, password ?? '')
        await verifyMailServers(account, password, _event.sender)
      } else if (account.sync === 'gmail') {
        await testGmailConnection(account)
        password = undefined
      }
      await disconnect(account.id)
      account.lastError = undefined
    }
    if (!changedLogin && previous.mailProxy !== account.mailProxy) await disconnect(account.id)
    updateAccount(account)
    if (changedLogin && previous.oauth?.mailProvider && !account.oauth?.mailProvider) writeSecret('imap-oauth-' + account.id, undefined)
    if (changedLogin && account.oauth) writeSecret('account-' + account.id, undefined)
    if (password) writeSecret(`account-${account.id}`, password)
    if (changedLogin) void syncAccount(account)
    return account
  })
  ipcMain.handle('account:remove', async (_event, accountId: string) => {
    clearAttachmentIndex()
    await disconnect(accountId)
    removeAccount(accountId)
    writeSecret('imap-oauth-' + accountId, undefined)
    removeFolders(accountId)
    emit({ type: 'accounts', payload: getAccounts() })
    emit({ type: 'folders', payload: getFolders() })
  })
  ipcMain.handle('account:reconnect', async (_event, accountId: string) => {
    const account = getAccount(accountId)
    if (account) await syncAccount(account)
  })
  ipcMain.handle('account:add-shared', async (_event, ownerAccountId: string, rawEmail: string) => {
    const owner = getAccount(ownerAccountId)
    const email = rawEmail.trim().toLowerCase()
    if (!owner || owner.sync !== 'graph' || !(owner.oauth || owner.sharedMailboxOwnerId) || owner.sharedMailboxOwnerId)
      throw new Error(mainT('shared.ownerUnsupported'))
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) throw new Error(mainT('shared.invalidEmail'))
    if (getAccounts().some(account => account.email.toLowerCase() === email && account.sharedMailboxOwnerId === owner.id)) throw new Error(mainT('shared.exists'))
    const { graphProbeSharedMailbox } = await import('./graph')
    await graphProbeSharedMailbox(owner, email)
    const account: Account = {
      ...owner,
      id: crypto.randomUUID(), email, displayName: email, fullName: '', signature: '', aliases: [],
      oauth: undefined,
      sharedMailboxOwnerId: owner.id, createdAt: Date.now(), enabled: true, hidden: false, notifications: true,
      imap: { ...owner.imap, username: email }, smtp: { ...owner.smtp, username: email },
      lastError: undefined, lastSyncAt: undefined, syncSince: undefined
    }
    persistAccount(account)
    emit({ type: 'accounts', payload: getAccounts() })
    return account
  })
  ipcMain.handle('oauth:imap-providers', () => imapOAuthProviders())
  const browserLogins = new Map<number, AbortController>()
  const browserLogin = async <T>(sender: Electron.WebContents, login: (signal: AbortSignal) => Promise<T>) => {
    const id = sender.id
    browserLogins.get(id)?.abort()
    const controller = new AbortController()
    const cancel = () => controller.abort()
    browserLogins.set(id, controller)
    sender.once('destroyed', cancel)
    try {
      return await login(controller.signal)
    } finally {
      sender.off('destroyed', cancel)
      if (browserLogins.get(id) === controller) browserLogins.delete(id)
    }
  }
  ipcMain.handle('oauth:browser-cancel', event => browserLogins.get(event.sender.id)?.abort())
  ipcMain.handle('oauth:imap-start', (event, provider, email, proxy) => browserLogin(event.sender, signal => withRoute(proxy, () => startImapOAuth(provider, email, signal))))
  ipcMain.handle('oauth:start', (event, provider: 'microsoft' | 'google', proxy) => browserLogin(event.sender, signal => withRoute(proxy, () => startOAuth(provider, signal))))
  ipcMain.handle('oauth:device-start', async (_event, proxy) => withRoute(proxy, () => startMicrosoftDeviceCode()))
  ipcMain.handle('oauth:device-poll', async (_event, sessionId: string) => pollMicrosoftDeviceCode(sessionId))
  ipcMain.handle('oauth:device-cancel', (_event, sessionId: string) => cancelMicrosoftDeviceCode(sessionId))
  ipcMain.handle('oauth:complete', async () => {
    throw new Error(mainT('oauth.useBrowser'))
  })
  ipcMain.handle('mail:list', (_event, query: ListQuery) => listMessages(query))
  ipcMain.handle('mail:thread', (_event, messageId: string) => listThread(messageId))
  ipcMain.handle('mail:counts', (_event, range: MailRange) => {
    const counts = mailCounts(range)
    const now = Date.now()
    const flow = listFlow(range)
    counts.waiting = flow.items.filter(item => flowTab(item,now)==='waiting').length
    counts.today = flow.counts.open - counts.waiting
    return counts
  })
  ipcMain.handle('mail:unread-by-account', () => mailUnreadByAccount())
  ipcMain.handle('mail:interpret', (_event,text:string,range:MailRange,id:string) => interpretSearch(text,range,id))
  ipcMain.handle('mail:search', (_event, query: SearchQuery) => searchMessages(query))
  ipcMain.handle('mail:search-remote', async (_event, accountId: string, text: string) => {
    const account = getAccount(accountId)
    if (!account) return []
    if (account.sync === 'cloudmail') {
      const matches = await Promise.all(['INBOX', 'SENT'].map(path => syncCloudFolder(account, path, text)))
      return matches.flatMap(result => result.items)
    }
    if (account.sync === 'gmail' && account.oauth) {
      const { searchGmail } = await import('./gmail')
      return await searchGmail(account, text)
    }
    if (account.sync === 'graph' && (account.oauth || account.sharedMailboxOwnerId)) {
      const { searchGraph } = await import('./graph')
      return await searchGraph(account, text)
    }
    if (account.sync === 'ews') {
      const { searchEws } = await import('./ews')
      return await searchEws(account, text)
    }
    if (account.imap.host === 'demo.invalid') return []
    return await searchImap(account, text)
  })
  ipcMain.handle('mail:get', async (_event, id: string) => {
    const detail = await getDetail(id)
    return { ...detail, ...getMessageSummary(id) }
  })
  ipcMain.handle('mail:choose-card', (_event,id:string,internetId:string,kind)=>chooseCard(id,internetId,kind))
  ipcMain.handle('mail:forget', (_event, id: string) => {
    dbDelete([id])
  })
  ipcMain.handle('mail:sync', async (_event, accountId?: string) => {
    await syncAll(accountId)
    return snapshot()
  })
  ipcMain.handle('mail:sync-folder', async (_event, accountId: string, folderPath: string) => {
    const account = getAccount(accountId)
    if (!account) return []
    if (account.sync === 'cloudmail') return (await syncCloudFolder(account, folderPath)).items
    if (account.sync === 'gmail') return await syncGmailFolder(account, folderPath)
    if (account.sync === 'graph') {
      const { syncGraphFolder } = await import('./graph')
      return await syncGraphFolder(account, folderPath)
    }
    if (account.sync === 'ews') {
      const { syncEwsFolder } = await import('./ews')
      return await syncEwsFolder(account, folderPath)
    }
    const { syncFolder } = await import('./imap')
    return await syncFolder(account, folderPath)
  })
  ipcMain.handle('mail:flags', (_event, ids: string[], flags) => updateFlags(ids,flags))
  ipcMain.handle('mail:mark-folders-read', async (_event, targets: { accountId: string; folderPath: string }[]) => {
    const ids = unreadMessageIdsForFolders(targets)
    if (!ids.length) return 0
    await updateFlags(ids, { seen: true })
    emit({ type: 'mail-changed' })
    return ids.length
  })
  ipcMain.handle('mail:move', (_event, ids: string[], target: string) => moveMail(ids,'move',target))
  ipcMain.handle('mail:copy', (_event, ids: string[], target: string) => moveMail(ids,'copy',target))
  for (const action of ['archive','delete','spam'] as const) {
    ipcMain.handle(`mail:${action}`, (_event, ids: string[]) => moveMail(ids,action))
  }
  ipcMain.handle('mail:labels', async (_event, ids: string[], names: string[], add: boolean) => {
    const wanted = new Set(names.map((name) => name.trim().toLowerCase()))
    for (const group of groupMessageIds(ids).values()) {
      const labels = getLabels(group.account.id).filter((label) => wanted.has(label.name.trim().toLowerCase()))
      if (group.account.imap.host === 'demo.invalid') continue
      if (group.account.sync === 'imap') {
        const keywords = labels.map((label) => label.serverName)
        if (keywords.length) {
          try {
            if (add) await addKeywords(group.account, group.folderPath, group.uids, keywords)
            else await removeKeywords(group.account, group.folderPath, group.uids, keywords)
          } catch (error) {
            console.error(`[imap label ${group.account.email}]`, error)
          }
        }
      }
      if (group.account.sync === 'gmail') {
        const labelIds = labels.map((label) => label.serverName)
        try {
          await gmailModify(group.account, group.remoteIds, add ? labelIds : [], add ? [] : labelIds)
        } catch (error) {
          console.error(`[gmail label ${group.account.email}]`, error)
        }
      }
    }
    for (const id of ids) {
      const message = getMessageSummary(id) ?? getMessage(id)
      if (!message) continue
      const next = new Set(message.labels)
      for (const name of names) {
        if (add) next.add(name)
        else next.delete(name)
      }
      setMessageLabels([id], [...next])
    }
  })
  ipcMain.handle('mail:pin', (_event, ids: string[], pinned: boolean) => setMessagePinned(ids, pinned))
  ipcMain.handle('mail:snooze', (_event, ids: string[], until: number) => setMessageSnooze(ids, until))
  ipcMain.handle('draft:list', () => listDraftRows().map((row) => JSON.parse(row.json) as Draft))
  ipcMain.handle('draft:save', (_event, draft: Draft) => {
    saveDraftRow(draft.id, draft.accountId, draft.updatedAt, JSON.stringify(draft))
    return draft
  })
  ipcMain.handle('draft:sync', async (_event, draft: Draft) => {
    const account = getAccount(draft.accountId)
    if (!account) throw new Error(mainT('account.missing'))
    const { publishDraft } = await import('./drafts')
    if (account.imap.host === 'demo.invalid') return draft
    const published = await publishDraft(account, draft)
    const current = listDraftRows().find(row => row.id === draft.id)
    if (current && current.updatedAt === draft.updatedAt) {
      saveDraftRow(published.id, published.accountId, published.updatedAt, JSON.stringify(published))
    }
    return published
  })
  function retireDraft(id: string) {
    const row = listDraftRows().find((item) => item.id === id)
    if (!row) return
    const draft = JSON.parse(row.json) as Draft
    const account = getAccount(draft.accountId)
    deleteDraftRow(id)
    persistNow()
    if (account && (draft.remoteDraftId || draft.remoteDraftUid)) {
      void import('./drafts').then(({removeRemoteDraft}) => removeRemoteDraft(account, draft))
        .catch(error => console.error('[delete remote draft]', error))
    }
  }
  ipcMain.handle('draft:delete', (_event, id: string) => retireDraft(id))
  ipcMain.handle('mail:send', (_event, request: SendRequest) => deliverMail(request))
  ipcMain.handle('mail:schedule', (_event, request: SendRequest) => {
    const queued = scheduleSend({ ...request, sendAt: request.sendAt ?? Date.now() + 3600000 })
    if (request.draftId) retireDraft(request.draftId)
    return queued
  })
  ipcMain.handle('mail:scheduled', () => listScheduled())
  ipcMain.handle('mail:cancel-scheduled', (_event,id:string) => cancelScheduled(id))
  ipcMain.handle('mail:reschedule', (_event,id:string,sendAt:number,checked:boolean) => rescheduleMail(id,sendAt,checked))
  const attachmentSearches=new Map<string,AbortController>()
  ipcMain.handle('attachment:list', async (_event, query:AttachmentQuery) => {
    const id=query.searchId
    if (!id) return listAttachmentItems(query)
    const controller=new AbortController()
    attachmentSearches.set(id,controller)
    try {return await listAttachmentItems(query,controller.signal)}
    finally {attachmentSearches.delete(id)}
  })
  ipcMain.on('attachment:cancel',(_event,id:string)=>attachmentSearches.get(id)?.abort())
  ipcMain.handle('attachment:clear-index', () => {
    for(const controller of attachmentSearches.values()) controller.abort()
    clearAttachmentIndex()
  })
  ipcMain.handle('attachment:invoice',async (_event,id:string,part:string,settled:boolean)=>{
    const source=getMessageSummary(id)
    if (!source) throw new Error(mainT('err.mailUnavailable'))
    const rows=await listAttachmentItems({accountId:source.accountId,kind:'invoice',limit:Number.MAX_SAFE_INTEGER})
    const invoice=rows.find(item=>item.messageId===id && item.attachment.id===part)?.invoice
    const key=invoice?.key
    if (!key) throw new Error(mainT('err.attachmentNotFound'))
    const paid=new Set(readJson<string[]>('reimbursements',[]))
    if (invoice?.legacyKey) paid.delete(invoice.legacyKey)
    if (settled) paid.add(key)
    else paid.delete(key)
    writeJson('reimbursements',[...paid])
  })
  ipcMain.handle('attachment:export-csv', async (_event, query: AttachmentQuery) => {
    const items = await listAttachmentItems({ ...query, limit: Number.MAX_SAFE_INTEGER, offset:0 })
    const result = await dialog.showSaveDialog({
      title: mainT('dialog.attachmentDir'),
      defaultPath: `onemail-${new Date().toISOString().slice(0, 10)}.xlsx`,
      filters: [{ name:'Excel',extensions:['xlsx'] },{ name: 'CSV', extensions: ['csv'] }]
    })
    if (result.canceled || !result.filePath) return null
    await fs.promises.writeFile(result.filePath,await attachmentExport(items,/\.xlsx$/i.test(result.filePath)))
    return result.filePath
  })
  ipcMain.handle('flow:list', (_event, range) => listFlow(range))
  ipcMain.handle('flow:status', (_event, id: string, status, until?: number) => setFlowStatus(id, status, until))
  ipcMain.handle('flow:create', (_event,accountId:string,title:string,dueAt?:number)=>createFlowTask(accountId,title,dueAt))
  ipcMain.handle('search:saved-list', () => readJson<SavedSearch[]>('saved-searches', []))
  ipcMain.handle('search:saved-save', (_event, search: SavedSearch) => {
    const items = readJson<SavedSearch[]>('saved-searches', [])
    const index = items.findIndex((item) => item.id === search.id)
    if (index >= 0) items[index] = search
    else items.push(search)
    writeJson('saved-searches', items)
    return search
  })
  ipcMain.handle('search:saved-delete', (_event, id: string) => {
    writeJson('saved-searches', readJson<SavedSearch[]>('saved-searches', []).filter((item) => item.id !== id))
  })
  ipcMain.handle('search:saved-move', (_event, id: string, direction: -1 | 1) => {
    const items = readJson<SavedSearch[]>('saved-searches', [])
    const index = items.findIndex(item => item.id === id)
    const next = index + direction
    if (index >= 0 && next >= 0 && next < items.length) {
      const [item] = items.splice(index, 1)
      items.splice(next, 0, item)
      writeJson('saved-searches', items)
    }
    return items
  })
  registerAttachments()
  ipcMain.handle('mail:eml', async (_event, messageId: string) => {
    const detail = await getDetail(messageId)
    const account = getAccount(detail.accountId)
    if (!account) throw new Error(mainT('account.missing'))
    let raw: Buffer
    if (account.sync === 'cloudmail') throw new Error(mainT('cloud.unsupported'))
    if (account.sync === 'gmail' && detail.remoteId) {
      const { gmailRawMessage } = await import('./gmail')
      raw = await gmailRawMessage(account, detail.remoteId)
    } else if (account.sync === 'graph' && detail.remoteId) {
      const { graphRawMessage } = await import('./graph')
      raw = await graphRawMessage(account, detail.remoteId)
    } else if (account.sync === 'ews' && detail.remoteId) {
      const { ewsRawMessage } = await import('./ews')
      raw = await ewsRawMessage(account, detail.remoteId)
    } else {
      const parsed = parseMessageKey(messageId)
      if (!parsed) throw new Error(mainT('mail.invalidId'))
      raw = await fetchRawMessage(account, parsed.folderPath, parsed.uid)
    }
    const name = (detail.subject || mainT('mail.fileFallback')).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 120)
    const result = await dialog.showSaveDialog({
      title: mainT('dialog.exportMail'),
      defaultPath: `${name}.eml`,
      filters: [{ name: 'Email', extensions: ['eml'] }]
    })
    if (result.canceled || !result.filePath) return null
    fs.writeFileSync(result.filePath, raw)
    return result.filePath
  })
  ipcMain.handle('mail:forward-attachments', async (_event, messageIds: string[]) => {
    const folder = path.join(app.getPath('temp'), `onemail-forward-${Date.now()}`)
    await fs.promises.mkdir(folder, { recursive: true })
    const attachments: DraftAttachment[] = []
    for (const messageId of messageIds.slice(0, 20)) {
      const detail = await getDetail(messageId)
      const account = getAccount(detail.accountId)
      if (!account) throw new Error(mainT('account.missing'))
      let raw: Buffer
      if (account.sync === 'cloudmail') throw new Error(mainT('cloud.unsupported'))
      if (account.sync === 'gmail' && detail.remoteId) {
        const { gmailRawMessage } = await import('./gmail')
        raw = await gmailRawMessage(account, detail.remoteId)
      } else if (account.sync === 'graph' && detail.remoteId) {
        const { graphRawMessage } = await import('./graph')
        raw = await graphRawMessage(account, detail.remoteId)
      } else if (account.sync === 'ews' && detail.remoteId) {
        const { ewsRawMessage } = await import('./ews')
        raw = await ewsRawMessage(account, detail.remoteId)
      } else {
        const parsed = parseMessageKey(messageId)
        if (!parsed) throw new Error(mainT('mail.invalidId'))
        raw = await fetchRawMessage(account, parsed.folderPath, parsed.uid)
      }
      const stem = (detail.subject || mainT('mail.fileFallback')).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 100)
      const file = path.join(folder, `${attachments.length + 1}-${stem}.eml`)
      await fs.promises.writeFile(file, raw)
      attachments.push({ id: crypto.randomUUID(), filename: path.basename(file), contentType: 'message/rfc822', size: raw.length, path: file })
    }
    return attachments
  })
  ipcMain.handle('storage:usage', async (): Promise<StorageUsage> => {
    const root = app.getPath('userData')
    const measure = async (target: string): Promise<number> => {
      try {
        const stat = await fs.promises.stat(target)
        if (!stat.isDirectory()) return stat.size
        const entries = await fs.promises.readdir(target)
        return (await Promise.all(entries.map(name => measure(path.join(target, name))))).reduce((sum, value) => sum + value, 0)
      } catch { return 0 }
    }
    const database = await measure(path.join(root, 'data', 'mail.sqlite'))
    const attachments = await measure(path.join(root, 'attachments'))
    const indexes = await measure(path.join(root, 'data'))
    const previews = 0
    const backups = await measure(path.join(root, 'backups'))
    return { database, attachments, previews, indexes: Math.max(0, indexes - database), backups, total: await measure(root) }
  })
  ipcMain.handle('autoreply:get', async (_event, accountId: string) => {
    const { getAutoReply } = await import('./autoReply')
    return await getAutoReply(accountId)
  })
  ipcMain.handle('autoreply:set', async (_event, accountId: string, config) => {
    const { setAutoReply } = await import('./autoReply')
    return await setAutoReply(accountId, config)
  })
  ipcMain.handle('autoreply:list', async () => {
    const { listAutoReplies } = await import('./autoReply')
    return listAutoReplies()
  })
  ipcMain.handle('files:pick', async () => {
    const result = await dialog.showOpenDialog({
      title: mainT('dialog.addAttachment'),
      properties: ['openFile', 'multiSelections']
    })
    if (result.canceled) return []
    return result.filePaths.map((filePath) => {
      const stat = fs.statSync(filePath)
      return {
        id: crypto.randomUUID(),
        filename: path.basename(filePath),
        contentType: contentTypeFor(filePath),
        size: stat.size,
        path: filePath
      }
    })
  })
  ipcMain.handle('files:save-inline', async (_event, dataUrl: string, filename: string) => {
    const match = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i)
    if (!match) throw new Error(mainT('mail.fileFallback'))
    const bytes = Buffer.from(match[2], 'base64')
    const dir = path.join(app.getPath('temp'), 'onemail-inline')
    await fs.promises.mkdir(dir, { recursive: true })
    const safeName = (filename || `image-${Date.now()}.png`).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    const file = path.join(dir, `${crypto.randomUUID()}-${safeName}`)
    await fs.promises.writeFile(file, bytes)
    return {
      id: crypto.randomUUID(), filename: safeName, contentType: match[1], size: bytes.length,
      path: file, contentId: `${crypto.randomUUID()}@onemail`
    }
  })
  ipcMain.handle('shell:open-path', async (_event, filePath: string) => {
    if (!filePath) return ''
    return await shell.openPath(filePath)
  })
  ipcMain.handle('app:check-update', async () => {
    const { checkForUpdates } = await import('./update')
    return await checkForUpdates(app.getVersion())
  })
  ipcMain.on('app:get-version', event => {
    event.returnValue = app.getVersion()
  })
  ipcMain.handle('app:download-update', async (_event, url: string, digest?: string, size?: number, install = true) => {
    const { downloadAndInstall } = await import('./update')
    return await downloadAndInstall(url, digest, size, install)
  })
  ipcMain.handle('app:update-status', async () => {
    const { getUpdateStatus } = await import('./update')
    return getUpdateStatus()
  })
  ipcMain.handle('app:install-update', async () => {
    const { installDownloadedAndRestart } = await import('./update')
    return installDownloadedAndRestart()
  })
  ipcMain.handle('files:import-data', async (_event, item: { name?: string; data?: string; type?: string }) => {
    const data = item?.data
    if (!data || typeof data !== 'string' || !data.startsWith('data:')) return null
    const match = /^data:([^;]*);base64,(.+)$/i.exec(data)
    if (!match) return null
    const filename = path.basename(String(item.name || `file-${Date.now()}`)).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_') || `file-${Date.now()}`
    const dir = path.join(app.getPath('temp'), 'onemail-attachments')
    await fs.promises.mkdir(dir, { recursive: true })
    const filePath = path.join(dir, `${crypto.randomUUID().slice(0, 8)}-${filename}`)
    await fs.promises.writeFile(filePath, Buffer.from(match[2], 'base64'))
    const stat = await fs.promises.stat(filePath)
    return { id: crypto.randomUUID(), filename, contentType: item.type || match[1] || 'application/octet-stream', size: stat.size, path: filePath }
  })
  ipcMain.handle('transfer:create', async () => {
    const { createTransfer } = await import('./transfer')
    return createTransfer()
  })
  ipcMain.handle('transfer:import', async (_event, code: string, payload: string) => {
    const { importTransfer } = await import('./transfer')
    const result = importTransfer(code, payload)
    emit({ type: 'accounts', payload: getAccounts() })
    emit({ type: 'settings', payload: getSettings() })
    return result
  })
  ipcMain.handle('sync:lan-push', async () => {
    const { pushLanSync } = await import('./lanSync')
    return await pushLanSync()
  })
  ipcMain.handle('sync:lan-pull', async () => {
    const { pullLanSync } = await import('./lanSync')
    return await pullLanSync()
  })
  ipcMain.handle('sync:lan-info', () => lanSyncInfo())
  ipcMain.handle('sync:lan-join', async (_event, link: string) => await lanSyncJoin(link))
  ipcMain.handle('sync:lan-regenerate', () => lanSyncRegenerate())
  ipcMain.handle('folder:list', (_event, accountId: string) => getFolders(accountId))
  ipcMain.handle('folder:create', async (_event, accountId: string, folderPath: string) => {
    const account = getAccount(accountId)
    if (account?.sync === 'cloudmail') throw new Error(mainT('cloud.unsupported'))
    if (!account) throw new Error(mainT('account.missing'))
    if (account.imap.host === 'demo.invalid') {
      const name = folderPath.split(/[\\/]/).pop() || folderPath
      const parentPath = folderPath.includes('/') ? folderPath.slice(0, folderPath.lastIndexOf('/')) : undefined
      const list = [...foldersForAccount(accountId), { accountId, path: folderPath, name, delimiter: '/', kind: 'custom', total: 0, unread: 0, parentPath } as Folder]
      saveFolders(accountId, list)
      emit({ type: 'folders', payload: getFolders() })
      return list[list.length - 1]
    }
    if (account.sync === 'imap') {
      const { connect } = await import('./imap')
      const client = await connect(account)
      await client.mailboxCreate(folderPath)
    } else if (account.sync === 'graph' && (account.oauth || account.sharedMailboxOwnerId)) {
      const { graphCreateFolder } = await import('./graph')
      await graphCreateFolder(account, folderPath)
    } else if (account.sync === 'ews') {
      const { ewsCreateFolder } = await import('./ews')
      await ewsCreateFolder(account, folderPath)
    } else if (account.sync === 'gmail' && account.oauth) {
      const { gmailCreateLabel } = await import('./gmail')
      await gmailCreateLabel(account, folderPath)
    }
    const list = account.sync === 'graph' ? await listGraphFolders(account) : account.sync === 'gmail' ? await listGmailFolders(account) : account.sync === 'ews' ? await listEwsFolders(account) : await (await import('./imap')).listFolders(account)
    saveFolders(accountId, list)
    const created = list.find((folder) => folder.path === folderPath || folder.name === folderPath) ?? list[list.length - 1]
    emit({ type: 'folders', payload: getFolders() })
    return created
  })
  ipcMain.handle('folder:rename', async (_event, accountId: string, folderPath: string, newName: string) => {
    const account = getAccount(accountId)
    if (account?.sync === 'cloudmail') throw new Error(mainT('cloud.unsupported'))
    if (account?.imap.host === 'demo.invalid') {
      const name = newName.split(/[\\/]/).pop() || newName
      saveFolders(accountId, foldersForAccount(accountId).map(folder => folder.path === folderPath ? { ...folder, path: newName, name } : folder))
      emit({ type: 'folders', payload: getFolders() })
      return
    }
    if (account?.sync === 'imap') {
      const { connect } = await import('./imap')
      const client = await connect(account)
      await client.mailboxRename(folderPath, newName)
    } else if (account?.sync === 'graph' && (account.oauth || account.sharedMailboxOwnerId)) {
      const { graphRenameFolder } = await import('./graph')
      await graphRenameFolder(account, folderPath, newName)
    } else if (account?.sync === 'ews') {
      const { ewsRenameFolder } = await import('./ews')
      await ewsRenameFolder(account, folderPath, newName)
    } else if (account?.sync === 'gmail' && account.oauth) {
      const { gmailRenameLabel } = await import('./gmail')
      await gmailRenameLabel(account, folderPath, newName)
    }
    if (account) {
      let list: Folder[] = []
      if (account.sync === 'graph') list = await listGraphFolders(account)
      else if (account.sync === 'gmail') list = await listGmailFolders(account)
      else if (account.sync === 'ews') list = await listEwsFolders(account)
      else if (account.sync === 'imap') list = await (await import('./imap')).listFolders(account)
      if (list.length) saveFolders(accountId, list)
      emit({ type: 'folders', payload: getFolders() })
    }
  })
  ipcMain.handle('folder:delete', async (_event, accountId: string, folderPath: string) => {
    const account = getAccount(accountId)
    if (account?.sync === 'cloudmail') throw new Error(mainT('cloud.unsupported'))
    if (account?.imap.host === 'demo.invalid') {
      saveFolders(accountId, foldersForAccount(accountId).filter(folder => folder.path !== folderPath))
      emit({ type: 'folders', payload: getFolders() })
      return
    }
    if (account?.sync === 'imap') {
      const { connect } = await import('./imap')
      const client = await connect(account)
      await client.mailboxDelete(folderPath)
    } else if (account?.sync === 'graph' && (account.oauth || account.sharedMailboxOwnerId)) {
      const { graphDeleteFolder } = await import('./graph')
      await graphDeleteFolder(account, folderPath)
    } else if (account?.sync === 'ews') {
      const { ewsDeleteFolder } = await import('./ews')
      await ewsDeleteFolder(account, folderPath)
    } else if (account?.sync === 'gmail' && account.oauth) {
      const { gmailDeleteLabel } = await import('./gmail')
      await gmailDeleteLabel(account, folderPath)
    }
    saveFolders(accountId, foldersForAccount(accountId).filter((folder) => folder.path !== folderPath))
    emit({ type: 'folders', payload: getFolders() })
  })
  ipcMain.handle('label:list', (_event, accountId?: string) => getLabels(accountId))
  ipcMain.handle('label:create', async (_event, accountId: string, name: string, color: string) => {
    const account = getAccount(accountId)
    if (!account) throw new Error(mainT('account.missing'))
    let serverName = serverLabelName(name, account)
    if (account.sync === 'gmail' && account.oauth) {
      const { gmailCreateLabel } = await import('./gmail')
      try {
        serverName = await gmailCreateLabel(account, name)
      } catch (error) {
        console.error('[gmail label]', error)
      }
    }
    const label: Label = {
      id: crypto.randomUUID(),
      accountId,
      name,
      color,
      serverName,
      kind: 'label'
    }
    saveLabel(label)
    emit({ type: 'labels', payload: getLabels() })
    return label
  })
  ipcMain.handle('label:update', (_event, label: Label) => {
    saveLabel(label)
    emit({ type: 'labels', payload: getLabels() })
    return label
  })
  ipcMain.handle('label:delete', (_event, id: string) => {
    removeLabel(id)
    emit({ type: 'labels', payload: getLabels() })
  })
  registerRules()
  registerAgentTasks(isUnlocked, getWindow)
  registerKbHandlers()
  registerKbAutoImportHandlers()
  ipcMain.handle('contacts:list', () => readJson<Contact[]>('contacts', []))
  ipcMain.handle('contacts:save', (_event, contact: Contact) => {
    const contacts = readJson<Contact[]>('contacts', [])
    const index = contacts.findIndex((item) => item.id === contact.id)
    if (index >= 0) contacts[index] = contact
    else contacts.push(contact)
    writeJson('contacts', contacts)
    return contact
  })
  ipcMain.handle('contacts:delete', (_event, contactId: string) => {
    writeJson('contacts', readJson<Contact[]>('contacts', []).filter((contact) => contact.id !== contactId))
  })
  ipcMain.handle('calendar:list', () => readJson<CalendarEvent[]>('calendar', []))
  ipcMain.handle('calendar:status',(_event,id:string)=>inviteStatus(id))
  ipcMain.handle('calendar:add-invitation',(_event,id:string)=>inviteStatus(id,true))
  ipcMain.handle('calendar:save', (_event, event: CalendarEvent) => {
    const events = readJson<CalendarEvent[]>('calendar', [])
    const index = events.findIndex((item) => item.id === event.id)
    if (index >= 0) events[index] = event
    else events.push(event)
    writeJson('calendar', events)
    return event
  })
  ipcMain.handle('calendar:delete', (_event, id: string) => {
    writeJson('calendar', readJson<CalendarEvent[]>('calendar', []).filter((event) => event.id !== id))
  })
  ipcMain.handle('notes:list', () => readJson<Note[]>('notes', []))
  ipcMain.handle('notes:save', (_event, note: Note) => {
    const notes = readJson<Note[]>('notes', [])
    const index = notes.findIndex((item) => item.id === note.id)
    if (index >= 0) notes[index] = note
    else notes.push(note)
    writeJson('notes', notes)
    return note
  })
  ipcMain.handle('notes:delete', (_event, id: string) => {
    writeJson('notes', readJson<Note[]>('notes', []).filter((note) => note.id !== id))
  })
  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('security:status', () => {
    const hasPin = Boolean(readSecret('app-pin'))
    if (!lockInitialized) {
      locked = Boolean(getSettings().general.appLock && hasPin)
      lockInitialized = true
    }
    return { locked: locked && hasPin, hasPin }
  })
  ipcMain.handle('security:unlock', (_event, pin: string) => {
    const stored = readSecret('app-pin')
    if (!stored) return true
    const ok = crypto.createHash('sha256').update(pin).digest('hex') === stored
    if (ok) locked = false
    return ok
  })
  ipcMain.handle('security:set-pin', (_event, pin: string | null) => {
    if (!pin) {
      writeSecret('app-pin', undefined)
      locked = false
      return
    }
    writeSecret('app-pin', crypto.createHash('sha256').update(pin).digest('hex'))
  })
  ipcMain.handle('security:hello-status', async () => await runWindowsHello('check'))
  ipcMain.handle('security:hello-verify', async () => {
    const result=await runWindowsHello('verify')
    if (result.ok && result.result==='Verified') locked=false
    return result
  })
  ipcMain.handle('settings:save', (_event, settings: Settings) => {
    if (JSON.stringify(getSettings().ai) !== JSON.stringify(settings.ai)) resetAI()
    let storedKeys: Record<string, string> = {}
    try {
      storedKeys = JSON.parse(readSecret('ai-channel-keys') ?? '{}') as Record<string, string>
    } catch {
      storedKeys = {}
    }
    const channels = settings.ai.channels ?? []
    for (const channel of channels) {
      if (channel.apiKey?.trim()) storedKeys[channel.id] = channel.apiKey.trim()
    }
    const activeIds = new Set(channels.map((channel) => channel.id))
    for (const id of Object.keys(storedKeys)) {
      if (!activeIds.has(id)) delete storedKeys[id]
    }
    writeSecret('ai-channel-keys', JSON.stringify(storedKeys))
    const saved = saveSettings({
      ...settings,
      ai: {
        ...settings.ai,
        channels: channels.map((channel) => ({ ...channel, apiKey: '' })),
        apiKey: ''
      }
    })
    setMainLanguage(saved.general.language)
    startLanSync()
    if (!process.env.ONEMAIL_USER_DATA) app.setLoginItemSettings({
      openAtLogin: saved.general.launchAtLogin,
      path: process.execPath,
      args: app.isPackaged ? [] : [app.getAppPath()]
    })
    emit({ type: 'settings', payload: saved })
    return saved
  })
  ipcMain.handle('ai:run', (_event, request: AIRequest) => runAI(request))
  ipcMain.handle('ai:insights', (_event,id:string,requestId:string,force?:boolean) => insights(id,requestId,force))
  ipcMain.on('ai:cancel',(_event,id:string) => cancelAI(id))
  ipcMain.handle('ai:usage', (_event, limit?: number) => listAIUsage(limit))
  ipcMain.handle('ai:local-endpoint', (_event, service) => localAIEndpoint(service))
  ipcMain.handle('ai:sign-in', (_event, provider, inputs) => signInAI(provider, inputs))
  ipcMain.handle('ai:models', (_event, request: { channelId?: string; baseUrl: string; apiKey?: string }) => listAIModels(request))
  ipcMain.handle('ai:test', () => testAI())
  ipcMain.handle('agent:import-files', async () => {
    const extensions = ['pdf','docx','pptx','xlsx','txt','md','markdown','csv','json','html','htm']
    const { filePaths } = await dialog.showOpenDialog({
      properties: ['openFile','multiSelections'], filters: [{ name: 'Documents', extensions }]
    })
    const results = []
    for (const file of filePaths) {
      const name = path.basename(file)
      const ext = path.extname(name).toLowerCase()
      try {
        if (!extensions.includes(ext.slice(1)) || (await fs.promises.stat(file)).size > 12 * 1024 * 1024) throw Error('Unsupported format / 12 MB limit')
        const office = await previewOfficeDocument(file, ext)
        const html = office?.kind === 'document' ? office.content :
          (ext === '.html' || ext === '.htm') ? await fs.promises.readFile(file, 'utf8') : undefined
        const text = office ? '' : await extract(file, ext)
        const pdf = ext === '.pdf' ? await fs.promises.readFile(file) : undefined
        if (!pdf && !html && !text.trim()) throw Error('No readable text')
        results.push({name, text, html, pdf})
      } catch (e) {
        results.push({name, text:'', error:String(e)})
      }
    }
    return results
  })
  ipcMain.handle('agent:start', (_event, request: AgentStartRequest) => startAgent(request))
  ipcMain.handle('agent:models', (_event, engine: AgentStartRequest['engine']) => listAgentModels(engine ?? 'builtin'))
  ipcMain.handle('agent:engines', () => listAgentEngines())
  ipcMain.handle('agent:cancel', (_event, sessionId: string) => cancelAgent(sessionId))
  ipcMain.handle('agent:history', (_event, sessionId: string, limit?: number, range?:MailRange) => listAgentMessages(sessionId, limit,range ?? {}, true))
  ipcMain.handle('agent:update-session', (_event, ...args: Parameters<typeof updateAgentSession>) => updateAgentSession(...args))
  ipcMain.handle('agent:sessions', (_event, limit?: number, range?:MailRange) => listAgentSessions(limit,range))
  ipcMain.handle('agent:suggest-replies', (_event, messageId: string, requestId?:string) => suggestReplies(messageId,requestId))
  ipcMain.handle('brief:get', (_event, force?: boolean, range?:MailRange,requestId?:string) => getDailyBrief(force,range,requestId))
  ipcMain.handle('classify:run', (_event, limit?: number) => classifyMail(limit ?? 40, true))
  ipcMain.handle('mail:set-category', (_event, ids: string[], category: MailCategory) => {
    dbSetCategory(ids, category, 'user')
  })
  ipcMain.handle('mail:unsubscribe', async (_event, messageId: string) => {
    const detail = await getDetail(messageId)
    const header = detail.listUnsubscribe ?? ''
    const urls = [...header.matchAll(/<([^>]+)>/g)].map((match) => match[1])
    const oneClick = /list-unsubscribe=one-click/i.test(detail.listUnsubscribePost ?? '')
    if (oneClick && urls.length) {
      const response = await fetch(urls[0], { method: 'POST', body: 'List-Unsubscribe=One-Click' })
      return { ok: response.ok, message: response.ok ? mainT('unsubscribe.sent') : mainT('unsubscribe.failed', { status: response.status }) }
    }
    const http = urls.find((url) => /^https?:/i.test(url))
    if (http) {
      await shell.openExternal(http)
      return { ok: true, message: mainT('unsubscribe.page') }
    }
    const mailto = urls.find((url) => /^mailto:/i.test(url))
    if (mailto) {
      await shell.openExternal(mailto)
      return { ok: true, message: mainT('unsubscribe.mail') }
    }
    return { ok: false, message: mainT('unsubscribe.none') }
  })
  ipcMain.handle('data:export', async () => {
    const result = await dialog.showSaveDialog({
      title: mainT('dialog.exportData'),
      defaultPath: `onemail-backup-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (result.canceled || !result.filePath) return null
    const data = {
      version: 1,
      exportedAt: Date.now(),
      accounts: getAccounts(),
      settings: getSettings(),
      labels: getLabels(),
      folders: getFolders(),
      rules: loadRules(),
      contacts: readJson('contacts', []),
      calendar: readJson('calendar', []),
      notes: readJson('notes', [])
    }
    fs.writeFileSync(result.filePath, JSON.stringify(data, null, 2), 'utf8')
    return result.filePath
  })
  ipcMain.handle('data:import', async () => {
    const result = await dialog.showOpenDialog({
      title: mainT('dialog.importData'),
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile']
    })
    if (result.canceled || !result.filePaths[0]) return { accounts: 0, messages: messageCount(), settings: false }
    const data = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8')) as Record<string, unknown>
    if (Array.isArray(data.accounts)) {
      for (const account of data.accounts as Account[]) persistAccount(account)
    }
    if (data.settings) saveSettings(data.settings as Settings)
    emit({ type: 'accounts', payload: getAccounts() })
    return { accounts: getAccounts().length, messages: messageCount(), settings: Boolean(data.settings) }
  })
  ipcMain.handle('mcp:start', async () => {
    const { startMcpServer } = await import('./mcp')
    return await startMcpServer()
  })
  ipcMain.handle('mcp:status', async () => {
    const { getMcpStatus } = await import('./mcp')
    return getMcpStatus()
  })
  ipcMain.handle('mcp:stop', async () => {
    const { stopMcpServer } = await import('./mcp')
    await stopMcpServer()
  })
  ipcMain.handle('mcp:configure-codex', async () => {
    const { configureCodex } = await import('./mcp')
    return await configureCodex()
  })
  ipcMain.handle('agent:activity-list', async () => {
    const { listAgentActivity } = await import('./mcp')
    return listAgentActivity()
  })
  ipcMain.handle('agent:activity-undo', async (_event, id: string) => {
    const { undoAgentActivity } = await import('./mcp')
    return await undoAgentActivity(id)
  })
  ipcMain.handle('mcp:approval', (_event, id: string, approved: boolean, selected?:string[]) => {
    resolveApproval(id, approved, selected)
  })
  ipcMain.handle('shell:open', (_event, url: string) => {
    if (typeof url !== 'string' || !/^(https?:|mailto:)/i.test(url)) return Promise.resolve()
    return shell.openExternal(url)
  })
  ipcMain.handle('window:show-message', async (_event, id: string) => {
    getWindow()?.show()
    send('app:open-message', id)
  })
  ipcMain.handle('window:conversation', async (_event, id: string) => {
    const existing = conversationWindows.get(id)
    if (existing && !existing.isDestroyed()) {
      if (existing.isMinimized()) existing.restore()
      existing.show()
      existing.focus()
      return
    }
    const window = new BrowserWindow({
      width: 780, height: 820, minWidth: 580, minHeight: 520, frame: false,
      backgroundColor: '#f4f7fb', title: 'onemail', show: false,
      webPreferences: {
        preload: path.join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false,
        sandbox: false, spellcheck: true
      }
    })
    conversationWindows.set(id, window)
    window.once('ready-to-show', () => window.show())
    window.on('closed', () => conversationWindows.delete(id))
    window.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:/i.test(url)) void shell.openExternal(url)
      return { action: 'deny' }
    })
    if (process.env.ELECTRON_RENDERER_URL) void window.loadURL(`${process.env.ELECTRON_RENDERER_URL}?conversation=${encodeURIComponent(id)}`)
    else void window.loadFile(path.join(__dirname, '../renderer/index.html'), { query: { conversation: id } })
  })
  ipcMain.handle('window:compose', async (_event, draft?: Partial<Draft>) => {
    getWindow()?.show()
    send('app:compose', draft ?? {})
  })
  ipcMain.handle('plugin:list', () => listPlugins())
  ipcMain.handle('plugin:install', (_event, id: string) => installPlugin(id))
  ipcMain.handle('plugin:uninstall', (_event, id: string) => uninstallPlugin(id))
  ipcMain.handle('plugin:update', (_event, id: string) => updatePlugin(id))
  ipcMain.handle('plugin:invoke', (_event, id: string, method: string, args: Record<string, unknown>) => invokePlugin(id, method, args))
  ipcMain.handle('theme:get', (_event, id: string) => getThemePackage(id))
  ipcMain.handle('theme:set-background', (_event, data: number[], ext: string) => setThemeBackground(data, ext))
  ipcMain.handle('theme:clear-background', () => clearThemeBackground())
  ipcMain.handle('plugin:market-state', () => getMarketState())
  ipcMain.handle('plugin:market-sync', (_event, force?: boolean) => syncMarket(Boolean(force)))
  ipcMain.on('window:minimize', (event) => BrowserWindow.fromWebContents(event.sender)?.minimize())
  ipcMain.on('window:maximize', (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) return
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
  })
  ipcMain.on('window:close', (event) => BrowserWindow.fromWebContents(event.sender)?.close())
}

export function initializeIpc(getWindow: () => BrowserWindow | null): void {
  registerHandlers(getWindow)
  for (const account of getAccounts()) ensureLabels(account)
  startSyncLoop()
}
