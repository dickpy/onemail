import { moveMail, updateFlags } from './mailActions'
import { mainT, setMainLanguage } from './i18n'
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
  Settings
  , Workspace
} from '../shared/types'
import { buildAccount, getAccount, getAccounts, getPassword, persistAccount, removeAccount, updateAccount } from './accounts'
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
  testImap
} from './imap'
import { sendMail, testSmtp } from './smtp'
import { listGraphFolders, graphDelete, graphMove, graphSetFlags, fetchGraphMessage, graphSend, testGraphConnection } from './graph'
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
  listMessages,
  mailCounts,
  mailUnreadByAccount,
  markAnswered,
  messageCount,
  listAttachmentItems,
  searchMessages,
  setMessageFlags,
  setMessageLabels,
  setMessagePinned,
  setMessageSnooze,
  setMessageCategory as dbSetCategory,
  unreadCounts,
  upsertMessage,
  listDraftRows,
  saveDraftRow,
  deleteDraftRow,
  listAgentMessages,
  listAgentSessions,
  persistNow
} from './db'
import { getFolders, getLabels, removeFolders, removeLabel, saveFolders, saveLabel } from './folders'
import { getSettings, loadRules, readJson, readSecret, saveRules, saveSettings, writeJson, writeSecret } from './store'
import { syncAccount, syncAll, getSyncStatuses, startSyncLoop } from './sync'
import { emit, onEvent } from './events'
import { listAIModels, runAI, testAI } from './ai'
import { cancelAgent, classifyMail, listAgentModels, startAgent, suggestReplies } from './agent'
import { getDailyBrief, insights, interpretSearch } from './intelligence'
import { cancelAI, resetAI } from './aiRuntime'
import { registerAttachments } from './attachments'
import { listAIUsage } from './aiUsage'
import { cancelMicrosoftDeviceCode, pollMicrosoftDeviceCode, startMicrosoftDeviceCode, startOAuth } from './oauth'
import { resolveApproval } from './approvals'
import { lanSyncInfo, lanSyncJoin, lanSyncRegenerate, startLanSync } from './lanSync'
import { activateLicense, deactivateLicense, getLicenseStatus, validateLicense } from './license'
import { showFloatingMail } from './notch'
import { listFlow, setFlowStatus } from './flow'
import { execFile } from 'node:child_process'

let locked = false
let lockInitialized = false
let activeWorkspaceId = ''

function senderAddress(value: string): string {
  return value.match(/<([^>]+)>/)?.[1]?.trim() || value.trim()
}

const DEFAULT_LABELS = [
  { name: 'Work', color: '#4b6bfb' },
  { name: 'Newsletters', color: '#7c5cff' },
  { name: 'Receipts', color: '#f59e0b' }
]

async function runHelloHelper(mode: 'check' | 'verify'): Promise<{ ok: boolean; result: string }> {
  const helper = app.isPackaged
    ? path.join(process.resourcesPath, 'hello', 'HelloHelper.dll')
    : path.join(app.getAppPath(), 'hello-helper', 'bin', 'Release', 'net8.0-windows10.0.26100.0', 'HelloHelper.dll')
  const dotnet = fs.existsSync('C:\\Program Files\\dotnet\\dotnet.exe')
    ? 'C:\\Program Files\\dotnet\\dotnet.exe'
    : 'dotnet'
  return await new Promise((resolve) => {
    execFile(dotnet, [helper, mode], { timeout: 130_000, windowsHide: true }, (error, stdout) => {
      if (error) {
        resolve({ ok: false, result: error.message })
        return
      }
      try {
        resolve(JSON.parse(stdout.trim()) as { ok: boolean; result: string })
      } catch {
        resolve({ ok: false, result: stdout.trim() || 'Windows Hello helper failed' })
      }
    })
  })
}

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
    '.ics': 'text/calendar'
  }
  return map[ext] ?? 'application/octet-stream'
}

function foldersForAccount(accountId: string): Folder[] {
  return getFolders(accountId)
}

function sentFolder(accountId: string): Folder | undefined {
  return foldersForAccount(accountId).find((folder) => folder.kind === 'sent')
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
  const summary = getMessageSummary(id)
  const base = cached ?? summary
  if (!base) throw new Error(mainT('mail.notFound'))
  const account = getAccount(base.accountId)
  if (!account) throw new Error(mainT('account.removed'))
  if (account.sync === 'graph' && base.remoteId) {
    return await fetchGraphMessage(account, base.folderPath, base.remoteId)
  }
  if (account.sync === 'gmail' && base.remoteId) {
    return await fetchGmailMessage(account, base.folderPath, base.remoteId)
  }
  if (cached && typeof cached.html === 'string') {
    return summary
      ? {
          ...cached,
          date: summary.date,
          unread: summary.unread,
          starred: summary.starred,
          answered: summary.answered,
          subject: summary.subject || cached.subject,
          from: summary.from,
          snippet: summary.snippet || cached.snippet,
          labels: summary.labels
        }
      : cached
  }
  const parsed = parseMessageKey(id)
  if (!parsed) throw new Error(mainT('mail.invalidId'))
  return await fetchMessage(account, parsed.folderPath, parsed.uid)
}

function groupMessageIds(ids: string[]): Map<string, { account: Account; folderPath: string; uids: number[]; remoteIds: string[] }> {
  const groups = new Map<string, { account: Account; folderPath: string; uids: number[]; remoteIds: string[] }>()
  for (const id of ids) {
    const parsed = parseMessageKey(id)
    if (!parsed) continue
    const account = getAccount(parsed.accountId)
    if (!account) continue
    const key = `${account.id}|${parsed.folderPath}`
    const detail = getMessage(id)
    const group = groups.get(key) ?? { account, folderPath: parsed.folderPath, uids: [], remoteIds: [] }
    group.uids.push(parsed.uid)
    if (detail?.remoteId) group.remoteIds.push(detail.remoteId)
    groups.set(key, group)
  }
  return groups
}

function registerHandlers(getWindow: () => BrowserWindow | null): void {
  const send = (channel: string, payload: unknown) => {
    getWindow()?.webContents.send(channel, payload)
  }

  onEvent((event) => {
    send('app:event', event)
    if (event.type === 'new-mail') {
      const settings = getSettings()
      const accountAllowed = settings.notifications.perAccount[event.payload.accountId] !== false
      const workspaces = readJson<Workspace[]>('workspaces', [])
      const workspace = workspaces.find((item) => item.id === activeWorkspaceId)
      const workspaceAllowed = !workspace || workspace.accountIds.includes(event.payload.accountId)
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
      if (settings.notifications.enabled && accountAllowed && workspaceAllowed && !inQuiet && (!vipOnly || isVip) && Notification.isSupported()) {
        const notification = new Notification({
          title: event.payload.subject || event.payload.from.name || event.payload.from.email,
          body: settings.notifications.showPreview ? event.payload.snippet : mainT('notify.newMail'),
          silent: !settings.notifications.sound
        })
        notification.on('click', () => {
          getWindow()?.show()
          send('app:open-message', event.payload.id)
        })
        notification.show()
      }
      if (settings.notifications.floatingPanel && accountAllowed && workspaceAllowed && !inQuiet && (!vipOnly || isVip)) {
        showFloatingMail(event.payload)
      }
    }
  })

  ipcMain.handle('app:snapshot', () => snapshot())
  ipcMain.handle('app:platform', () => process.platform)
  ipcMain.handle('app:version', () => app.getVersion())
  ipcMain.handle('account:detect', (_event, email: string) => detectAccount(email))
  ipcMain.handle('account:add', async (_event, input: AccountInput) => {
    const { account } = await buildAccount(input)
    if (input.password || input.oauth) {
      const secret = input.password ?? ''
      if (secret) writeSecret(`account-${account.id}`, secret)
      if (account.sync === 'imap' && input.password) {
        try {
          await testImap(account)
          await testSmtp(account)
        } catch (error) {
          if (secret) writeSecret(`account-${account.id}`, undefined)
          throw new Error(mainT('account.verifyFailed', { error: error instanceof Error ? error.message : String(error) }))
        }
      }
      persistAccount(account, secret)
    } else {
      persistAccount(account)
    }
    ensureLabels(account)
    emit({ type: 'accounts', payload: getAccounts() })
    void syncAccount(account)
    return account
  })
  ipcMain.handle('account:test', async (_event, input: AccountInput) => {
    const { account } = await buildAccount(input)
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
    const temporarySecret = input.password
    if (temporarySecret) writeSecret(`account-${account.id}`, temporarySecret)
    try {
      await testImap(account)
      await testSmtp(account)
      return { ok: true, message: mainT('imap.ok') }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    } finally {
      if (temporarySecret && !getAccount(account.id)) writeSecret(`account-${account.id}`, undefined)
    }
  })
  ipcMain.handle('account:update', async (_event, account: Account, password?: string) => {
    updateAccount(account)
    if (password) writeSecret(`account-${account.id}`, password)
    return account
  })
  ipcMain.handle('account:remove', async (_event, accountId: string) => {
    removeAccount(accountId)
    removeFolders(accountId)
    emit({ type: 'accounts', payload: getAccounts() })
    emit({ type: 'folders', payload: getFolders() })
  })
  ipcMain.handle('account:reconnect', async (_event, accountId: string) => {
    const account = getAccount(accountId)
    if (account) await syncAccount(account)
  })
  ipcMain.handle('oauth:start', async (_event, provider: 'microsoft' | 'google') => startOAuth(provider))
  ipcMain.handle('oauth:device-start', async () => startMicrosoftDeviceCode())
  ipcMain.handle('oauth:device-poll', async (_event, sessionId: string) => pollMicrosoftDeviceCode(sessionId))
  ipcMain.handle('oauth:device-cancel', (_event, sessionId: string) => cancelMicrosoftDeviceCode(sessionId))
  ipcMain.handle('oauth:complete', async () => {
    throw new Error(mainT('oauth.useBrowser'))
  })
  ipcMain.handle('mail:list', (_event, query: ListQuery) => listMessages(query))
  ipcMain.handle('mail:counts', (_event, range: MailRange) => mailCounts(range))
  ipcMain.handle('mail:unread-by-account', () => mailUnreadByAccount())
  ipcMain.handle('mail:interpret', (_event,text:string,range:MailRange,id:string) => interpretSearch(text,range,id))
  ipcMain.handle('mail:search', (_event, query: SearchQuery) => searchMessages(query))
  ipcMain.handle('mail:search-remote', async (_event, accountId: string, text: string) => {
    const account = getAccount(accountId)
    if (!account) return []
    if (account.sync === 'gmail' && account.oauth) {
      const { searchGmail } = await import('./gmail')
      return await searchGmail(account, text)
    }
    if (account.sync === 'graph' && account.oauth) {
      const { searchGraph } = await import('./graph')
      return await searchGraph(account, text)
    }
    if (account.imap.host === 'demo.invalid') return []
    return await searchImap(account, text)
  })
  ipcMain.handle('mail:get', (_event, id: string) => getDetail(id))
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
    if (account.sync === 'gmail') return await syncGmailFolder(account, folderPath)
    if (account.sync === 'graph') {
      const { syncGraphFolder } = await import('./graph')
      return await syncGraphFolder(account, folderPath)
    }
    const { syncFolder } = await import('./imap')
    return await syncFolder(account, folderPath)
  })
  ipcMain.handle('mail:flags', (_event, ids: string[], flags) => updateFlags(ids,flags))
  ipcMain.handle('mail:move', (_event, ids: string[], target: string) => moveMail(ids,'move',target))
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
    saveDraftRow(published.id, published.accountId, published.updatedAt, JSON.stringify(published))
    return published
  })
  ipcMain.handle('draft:delete', async (_event, id: string) => {
    const row = listDraftRows().find((item) => item.id === id)
    if (row) {
      const draft = JSON.parse(row.json) as Draft
      const account = getAccount(draft.accountId)
      if (account) {
        try {
          const { removeRemoteDraft } = await import('./drafts')
          await removeRemoteDraft(account, draft)
        } catch (error) {
          console.error('[delete remote draft]', error)
        }
      }
    }
    deleteDraftRow(id)
  })
  ipcMain.handle('mail:send', async (_event, request: SendRequest) => {
    const account = getAccount(request.accountId)
    if (!account) throw new Error(mainT('account.missing'))
    if (account.sync === 'graph' && account.oauth) {
      await graphSend(account, {
        from: request.from ? { emailAddress: { address: senderAddress(request.from), name: account.fullName || account.displayName } } : undefined,
        subject: request.subject,
        body: { contentType: 'HTML', content: request.html || request.text },
        toRecipients: request.to.map((item) => ({ emailAddress: { address: item.email, name: item.name } })),
        ccRecipients: request.cc.map((item) => ({ emailAddress: { address: item.email, name: item.name } })),
        bccRecipients: request.bcc.map((item) => ({ emailAddress: { address: item.email, name: item.name } })),
        attachments: request.attachments.map((attachment) => ({
          '@odata.type': '#microsoft.graph.fileAttachment',
          name: attachment.filename,
          contentType: attachment.contentType,
          contentBytes: fs.readFileSync(attachment.path).toString('base64')
        }))
      })
      markAnswered(account.id, request.inReplyTo)
      return { ok: true }
    }
    const folder = sentFolder(account.id)
    const result = await sendMail(account, request, folder?.path)
    if (result.ok) markAnswered(account.id,request.inReplyTo)
    return result
  })
  ipcMain.handle('mail:schedule', async (_event, request: SendRequest) => {
    const { scheduleSend } = await import('./scheduled')
    return scheduleSend({ ...request, sendAt: request.sendAt ?? Date.now() + 60 * 60 * 1000 })
  })
  ipcMain.handle('mail:scheduled', async () => {
    const { listScheduled } = await import('./scheduled')
    return listScheduled()
  })
  ipcMain.handle('mail:cancel-scheduled', async (_event, id: string) => {
    const { cancelScheduled } = await import('./scheduled')
    cancelScheduled(id)
  })
  ipcMain.handle('attachment:list', (_event, query) => listAttachmentItems(query))
  ipcMain.handle('attachment:export-csv', async (_event, query: AttachmentQuery) => {
    const items = await listAttachmentItems({ ...query, limit: 2_000 })
    const result = await dialog.showSaveDialog({
      title: mainT('dialog.attachmentDir'),
      defaultPath: `onemail-attachments-${new Date().toISOString().slice(0, 10)}.csv`,
      filters: [{ name: 'CSV', extensions: ['csv'] }]
    })
    if (result.canceled || !result.filePath) return null
    const quote = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`
    const rows = [
      ['filename', 'amount', 'invoiceNumber', 'invoiceDate', 'account', 'sender', 'date', 'subject'].map(quote).join(','),
      ...items.map((item) => [
        item.attachment.filename,
        item.invoice?.amount,
        item.invoice?.invoiceNumber,
        item.invoice?.date,
        item.accountEmail,
        item.sender.email,
        new Date(item.date).toISOString(),
        item.subject
      ].map(quote).join(','))
    ]
    fs.writeFileSync(result.filePath, `\ufeff${rows.join('\r\n')}`, 'utf8')
    return result.filePath
  })
  ipcMain.handle('flow:list', (_event, range) => listFlow(range))
  ipcMain.handle('flow:status', (_event, id: string, status, until?: number) => setFlowStatus(id, status, until))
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
  registerAttachments()
  ipcMain.handle('mail:eml', async (_event, messageId: string) => {
    const detail = await getDetail(messageId)
    const account = getAccount(detail.accountId)
    if (!account) throw new Error(mainT('account.missing'))
    let raw: Buffer
    if (account.sync === 'gmail' && detail.remoteId) {
      const { gmailRawMessage } = await import('./gmail')
      raw = await gmailRawMessage(account, detail.remoteId)
    } else if (account.sync === 'graph' && detail.remoteId) {
      const { graphRawMessage } = await import('./graph')
      raw = await graphRawMessage(account, detail.remoteId)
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
  ipcMain.handle('shell:open-path', async (_event, filePath: string) => {
    if (filePath) await shell.openPath(filePath)
  })
  ipcMain.handle('app:check-update', async () => {
    const current = app.getVersion()
    return { current, message: mainT('update.localBuild') }
  })
  ipcMain.handle('app:download-update', async (_event, url: string) => {
    const { downloadAndInstall } = await import('./update')
    return await downloadAndInstall(url)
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
  ipcMain.handle('license:status', async () => await validateLicense())
  ipcMain.handle('license:activate', async (_event, key: string) => await activateLicense(key))
  ipcMain.handle('license:deactivate', async () => await deactivateLicense())
  ipcMain.handle('folder:list', (_event, accountId: string) => getFolders(accountId))
  ipcMain.handle('folder:create', async (_event, accountId: string, folderPath: string) => {
    const account = getAccount(accountId)
    if (!account) throw new Error(mainT('account.missing'))
    if (account.sync === 'imap') {
      const { connect } = await import('./imap')
      const client = await connect(account)
      await client.mailboxCreate(folderPath)
    } else if (account.sync === 'graph' && account.oauth) {
      const { graphCreateFolder } = await import('./graph')
      await graphCreateFolder(account, folderPath)
    } else if (account.sync === 'gmail' && account.oauth) {
      const { gmailCreateLabel } = await import('./gmail')
      await gmailCreateLabel(account, folderPath)
    }
    const list = account.sync === 'graph' ? await listGraphFolders(account) : account.sync === 'gmail' ? await listGmailFolders(account) : foldersForAccount(accountId)
    saveFolders(accountId, list)
    const created = list.find((folder) => folder.path === folderPath || folder.name === folderPath) ?? list[list.length - 1]
    emit({ type: 'folders', payload: getFolders() })
    return created
  })
  ipcMain.handle('folder:rename', async (_event, accountId: string, folderPath: string, newName: string) => {
    const account = getAccount(accountId)
    if (account?.sync === 'imap') {
      const { connect } = await import('./imap')
      const client = await connect(account)
      await client.mailboxRename(folderPath, newName)
    } else if (account?.sync === 'graph' && account.oauth) {
      const { graphRenameFolder } = await import('./graph')
      await graphRenameFolder(account, folderPath, newName)
    } else if (account?.sync === 'gmail' && account.oauth) {
      const { gmailRenameLabel } = await import('./gmail')
      await gmailRenameLabel(account, folderPath, newName)
    }
  })
  ipcMain.handle('folder:delete', async (_event, accountId: string, folderPath: string) => {
    const account = getAccount(accountId)
    if (account?.sync === 'imap') {
      const { connect } = await import('./imap')
      const client = await connect(account)
      await client.mailboxDelete(folderPath)
    } else if (account?.sync === 'graph' && account.oauth) {
      const { graphDeleteFolder } = await import('./graph')
      await graphDeleteFolder(account, folderPath)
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
  ipcMain.handle('rules:list', () => loadRules())
  ipcMain.handle('rules:save', (_event, rule: Rule) => {
    const rules = loadRules()
    const index = rules.findIndex((item) => item.id === rule.id)
    if (index >= 0) rules[index] = rule
    else rules.push(rule)
    saveRules(rules)
    return rule
  })
  ipcMain.handle('rules:delete', (_event, id: string) => {
    saveRules(loadRules().filter((rule) => rule.id !== id))
  })
  ipcMain.handle('rules:apply', async () => {
    const { applyRules } = await import('./rules')
    for (const account of getAccounts()) {
      const inbox = getFolders(account.id).find((folder) => folder.kind === 'inbox')
      if (inbox) await applyRules(account, listMessages({ accountId: account.id, folderPath: inbox.path, limit: 500 }))
    }
  })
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
  ipcMain.handle('workspaces:list', () => {
    const existing = readJson<Workspace[]>('workspaces', [])
    if (existing.length) return existing
    const accountIds = getAccounts()
      .filter((account) => account.enabled && !account.hidden)
      .map((account) => account.id)
    const seeded: Workspace[] = [
      { id: 'workspace-studio', name: '工作室', color: '#2f6fed', accountIds, icon: 'briefcase' },
      { id: 'workspace-personal', name: '个人', color: '#10b981', accountIds, icon: 'user' },
      { id: 'workspace-freelance', name: '自由职业', color: '#f59f00', accountIds, icon: 'rocket' }
    ]
    writeJson('workspaces', seeded)
    return seeded
  })
  ipcMain.handle('workspaces:save', (_event, workspace: Workspace) => {
    const workspaces = readJson<Workspace[]>('workspaces', [])
    const index = workspaces.findIndex((item) => item.id === workspace.id)
    if (index >= 0) workspaces[index] = workspace
    else workspaces.push(workspace)
    writeJson('workspaces', workspaces)
    return workspace
  })
  ipcMain.handle('workspaces:delete', (_event, workspaceId: string) => {
    writeJson('workspaces', readJson<Workspace[]>('workspaces', []).filter((workspace) => workspace.id !== workspaceId))
  })
  ipcMain.on('workspaces:active', (_event, workspaceId: string) => {
    activeWorkspaceId = workspaceId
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
  ipcMain.handle('security:hello-status', async () => await runHelloHelper('check'))
  ipcMain.handle('security:hello-verify', async () => await runHelloHelper('verify'))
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
  ipcMain.handle('ai:models', (_event, request: { channelId?: string; baseUrl: string; apiKey?: string }) => listAIModels(request))
  ipcMain.handle('ai:test', () => testAI())
  ipcMain.handle('agent:start', (_event, request: AgentStartRequest) => startAgent(request))
  ipcMain.handle('agent:models', (_event, engine: AgentStartRequest['engine']) => listAgentModels(engine ?? 'builtin'))
  ipcMain.handle('agent:cancel', (_event, sessionId: string) => cancelAgent(sessionId))
  ipcMain.handle('agent:history', (_event, sessionId: string, limit?: number, range?:MailRange) => listAgentMessages(sessionId, limit,range ?? {}))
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
  ipcMain.handle('mcp:approval', (_event, id: string, approved: boolean, selected?:string[]) => {
    resolveApproval(id, approved, selected)
  })
  ipcMain.handle('shell:open', (_event, url: string) => shell.openExternal(url))
  ipcMain.handle('window:show-message', async (_event, id: string) => {
    getWindow()?.show()
    send('app:open-message', id)
  })
  ipcMain.handle('window:compose', async (_event, draft?: Partial<Draft>) => {
    getWindow()?.show()
    send('app:compose', draft ?? {})
  })
  ipcMain.on('window:minimize', () => getWindow()?.minimize())
  ipcMain.on('window:maximize', () => {
    const window = getWindow()
    if (!window) return
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
  })
  ipcMain.on('window:close', () => getWindow()?.close())
}

export function initializeIpc(getWindow: () => BrowserWindow | null): void {
  registerHandlers(getWindow)
  for (const account of getAccounts()) ensureLabels(account)
  startSyncLoop()
}
