import type { Account, Contact, Folder, MessageSummary, SyncStatus } from '../shared/types'
import { syncCloud } from './cloudMail'
import { gmailFailure } from './gmailLogin'
import { getAccounts } from './accounts'
import { listGraphFolders, syncGraphDelta, syncGraphFolder } from './graph'
import { gmailHistory, listGmailFolders, syncGmailFolder, syncGmailIncremental } from './gmail'
import { ewsMove, listEwsFolders, syncEwsFolder } from './ews'
import { moveMessages as imapMove, startIdle, stopIdle, syncAllFolders, syncFolder } from './imap'
import { getSettings, loadRules, readJson, saveAccounts } from './store'
import { emit } from './events'
import { getFolders, saveFolders } from './folders'
import { persistNow } from './db'
import { deleteMessages as dbDelete, getMeta, listMessages, setMeta } from './db'
import { applyRules } from './rules'
import { gmailModify } from './gmail'
import { graphMove } from './graph'

const statuses = new Map<string, SyncStatus>()
let timer: NodeJS.Timeout | null = null
let inboxTimer: NodeJS.Timeout | null = null
let syncing = false
const inboxSyncing = new Set<string>()

function status(accountId: string, state: SyncStatus['state'], message?: string, progress?: number): void {
  const item: SyncStatus = {
    accountId,
    state,
    message,
    progress,
    lastSyncAt: statuses.get(accountId)?.lastSyncAt
  }
  statuses.set(accountId, item)
  emit({ type: 'sync', payload: item })
}

export function getSyncStatuses(): SyncStatus[] {
  return [...statuses.values()]
}

export async function syncAccount(account: Account): Promise<void> {
  if (!account.enabled || account.imap.host === 'demo.invalid') return
  status(account.id, 'connecting')
  try {
    let folders: Folder[] = []
    if (account.sync === 'cloudmail') {
      folders = await syncCloud(account, payload => emit({ type: 'new-mail', payload }))
      saveFolders(account.id, folders)
    } else if (account.sync === 'graph' && (account.oauth || account.sharedMailboxOwnerId)) {
      folders = await listGraphFolders(account)
      saveFolders(account.id, folders)
      const inbox = folders.find((folder) => folder.kind === 'inbox') ?? folders[0]
      if (inbox) {
        const delta = getMeta(`graph-delta-${account.id}-${inbox.path}`)
        try {
          const result = await syncGraphDelta(account, inbox.path, delta)
          if (!delta || result.messages.some(mail=>mail.hasAttachments)) await syncGraphFolder(account, inbox.path)
        } catch (error) {
          console.error('[graph delta]', error)
          await syncGraphFolder(account, inbox.path)
          const initial = await syncGraphDelta(account, inbox.path)
          if (initial.deltaLink) setMeta(`graph-delta-${account.id}-${inbox.path}`, initial.deltaLink)
        }
      }
      const sent = folders.find((folder) => folder.kind === 'sent')
      if (sent) await syncGraphFolder(account, sent.path, 80)
    } else if (account.sync === 'gmail' && account.oauth) {
      folders = await listGmailFolders(account)
      saveFolders(account.id, folders)
      const history = getMeta(`gmail-history-${account.id}`)
      if (history) {
        try {
          const result = await syncGmailIncremental(account, history)
          if (result.added.length) emit({ type: 'new-mail', payload: result.added[0] })
        } catch (error) {
          console.error('[gmail history]', error)
          await syncGmailFolder(account, 'INBOX')
          const current = await gmailHistory(account)
          if (current) setMeta(`gmail-history-${account.id}`, current)
        }
      } else {
        await syncGmailFolder(account, 'INBOX')
        const current = await gmailHistory(account)
        if (current) setMeta(`gmail-history-${account.id}`, current)
      }
      await syncGmailFolder(account, 'SENT', 80)
    } else if (account.sync === 'ews') {
      folders = await listEwsFolders(account)
      saveFolders(account.id, folders)
      const inbox = folders.find((folder) => folder.kind === 'inbox') ?? folders[0]
      const before = inbox
        ? new Set(listMessages({ accountId: account.id, folderPath: inbox.path, limit: 500 }).map((mail) => mail.id))
        : new Set<string>()
      if (inbox) await syncEwsFolder(account, inbox.path, 100)
      const sent = folders.find((folder) => folder.kind === 'sent')
      if (sent) await syncEwsFolder(account, sent.path, 80)
      const archive = folders.find((folder) => folder.kind === 'archive')
      if (archive) await syncEwsFolder(account, archive.path, 100)
      if (inbox) {
        const arrivals = listMessages({ accountId: account.id, folderPath: inbox.path, limit: 100 })
          .filter((mail) => !before.has(mail.id))
          .sort((left, right) => right.date - left.date)
        if (arrivals.length) emit({ type: 'new-mail', payload: arrivals[0] })
      }
    } else {
      let notified = false
      const result = await syncAllFolders(account, (message) => {
        if (notified) return
        notified = true
        emit({ type: 'new-mail', payload: message })
      }, getSettings().sync.syncWindowDays)
      folders=result.folders
      saveFolders(account.id, folders)
      if (result.errors.length) throw new Error(result.errors.join('\n'))
      if (getSettings().sync.idle) {
        void startIdle(account, () => void syncInbox(account))
      }
    }
    const accounts = getAccounts()
    const current = accounts.find((item) => item.id === account.id)
    if (current) {
      current.lastSyncAt = Date.now()
      if (account.sync==='imap') current.syncSince=Date.now()-Math.max(7,getSettings().sync.syncWindowDays)*86400000
      current.lastError = undefined
      saveAccounts(accounts)
    }
    status(account.id, 'idle', undefined, 100)
    const inbox = folders.find((folder) => folder.kind === 'inbox')
    if (inbox) {
      const enabled = loadRules().filter(rule => rule.enabled)
      if (enabled.length) {
        const after = Math.min(...enabled.map(rule => rule.enabledAt ?? Date.now() - 30 * 86400000))
        await applyRules(account, listMessages({ accountId: account.id, folderPath: inbox.path, after, limit: -1 }))
      }
      const blocked = readJson<Contact[]>('contacts', [])
        .filter((contact) => contact.blocked)
        .map((contact) => contact.email.toLowerCase())
      if (blocked.length) {
        const spam = folders.find((folder) => folder.kind === 'spam')
        const blockedMessages = listMessages({ accountId: account.id, folderPath: inbox.path, limit: 250 })
          .filter((message) => blocked.includes(message.from.email.toLowerCase()))
        if (blockedMessages.length) {
          if (account.sync === 'imap' && spam) {
            await imapMove(account, inbox.path, blockedMessages.map((message) => message.uid), spam.path)
          } else if (account.sync === 'gmail') {
            await gmailModify(account, blockedMessages.map((message) => message.remoteId ?? message.id).filter(Boolean), ['SPAM'], ['INBOX'])
          } else if (account.sync === 'graph' && spam) {
            await graphMove(account, blockedMessages.map((message) => message.remoteId ?? '').filter(Boolean), spam.path)
          } else if (account.sync === 'ews' && spam) {
            await ewsMove(account, blockedMessages.map((message) => message.remoteId ?? '').filter(Boolean), spam.path)
          }
          if (account.sync !== 'cloudmail') dbDelete(blockedMessages.map((message) => message.id))
        }
      }
    }
    statuses.get(account.id)!.lastSyncAt = Date.now()
    emit({ type: 'accounts', payload: getAccounts() })
    emit({ type: 'folders', payload: getFolders() })
    persistNow()
    if (getSettings().ai.smartCategory.enabled && getSettings().ai.allowMailContent) {
      void import('./agent').then(({classifyMail}) => classifyMail(20,false,account.id)).catch(error => console.error('[classify]',error))
    }
  } catch (error) {
    const detail = error as { message?: string; responseText?: string; code?: string; serverResponseCode?: string }
    const hint = account.provider === 'gmail' && account.sync === 'imap' &&
      gmailFailure(error, account.imap.host + ':' + account.imap.port)
    const message = hint || [
      detail?.message || (error instanceof Error ? error.message : String(error)),
      detail?.responseText,
      detail?.serverResponseCode,
      detail?.code
    ].filter((part, index, list) => Boolean(part) && list.indexOf(part) === index).join(' · ')
    const accounts = getAccounts()
    const current = accounts.find((item) => item.id === account.id)
    if (current) {
      current.lastError = message
      saveAccounts(accounts)
    }
    status(account.id, 'error', message)
    emit({ type: 'accounts', payload: getAccounts() })
    emit({ type: 'toast', payload: { kind: 'error', text: `${account.email}：${message}` } })
  }
}

export async function syncInbox(account: Account): Promise<void> {
  if (!account.enabled || account.imap.host === 'demo.invalid' || syncing || inboxSyncing.has(account.id)) return
  if (account.sync !== 'imap' && account.sync !== 'ews') return
  inboxSyncing.add(account.id)
  try {
    const inbox = getFolders(account.id).find((folder) => folder.kind === 'inbox')
      ?? getFolders(account.id).find((folder) => folder.path.toLowerCase() === 'inbox')
    if (account.sync === 'ews') {
      if (!inbox) return
      const before = new Set(listMessages({ accountId: account.id, folderPath: inbox.path, limit: 200 }).map((mail) => mail.id))
      await syncEwsFolder(account, inbox.path, 50)
      const arrivals = listMessages({ accountId: account.id, folderPath: inbox.path, limit: 50 })
        .filter((mail) => !before.has(mail.id))
        .sort((left, right) => right.date - left.date)
      if (!arrivals.length) return
      const folders = getFolders(account.id).map((folder) => folder.path === inbox.path
        ? { ...folder, unread: (folder.unread ?? 0) + arrivals.length, total: (folder.total ?? 0) + arrivals.length }
        : folder)
      saveFolders(account.id, folders)
      emit({ type: 'folders', payload: getFolders() })
      emit({ type: 'new-mail', payload: arrivals[0] })
      void applyRules(account, arrivals).catch((error) => console.error(`[rules ${account.email}]`, error))
      emit({ type: 'accounts', payload: getAccounts() })
      persistNow()
      return
    }
    const arrivals: MessageSummary[] = []
    await syncFolder(account, inbox?.path ?? 'INBOX', 50, (message) => {
      arrivals.push(message)
    }, false, getSettings().sync.syncWindowDays)
    const firstNew = arrivals[0]
    if (!firstNew) return
    const newCount = arrivals.length
    if (inbox) {
      const folders = getFolders(account.id).map((folder) => folder.path === inbox.path
        ? { ...folder, unread: (folder.unread ?? 0) + newCount, total: (folder.total ?? 0) + newCount }
        : folder)
      saveFolders(account.id, folders)
      emit({ type: 'folders', payload: getFolders() })
    }
    emit({ type: 'new-mail', payload: firstNew })
    void applyRules(account, arrivals).catch((error) => console.error(`[rules ${account.email}]`, error))
    emit({ type: 'accounts', payload: getAccounts() })
    persistNow()
  } catch (error) {
    console.error(`[inbox ${account.email}]`, error)
  } finally {
    inboxSyncing.delete(account.id)
  }
}

export async function syncAll(accountId?: string): Promise<void> {
  if (syncing) return
  syncing = true
  try {
    const accounts = getAccounts().filter((account) => account.enabled && (!accountId || account.id === accountId))
    for (const account of accounts) {
      await syncAccount(account)
    }
  } finally {
    syncing = false
  }
}

export function startSyncLoop(): void {
  stopSyncLoop()
  const settings = getSettings()
  timer = setInterval(() => {
    void syncAll()
  }, Math.max(30, settings.sync.intervalSeconds) * 1000)
  inboxTimer = setInterval(() => {
    for (const account of getAccounts().filter((item) => item.enabled && (item.sync === 'imap' || item.sync === 'ews'))) {
      void syncInbox(account)
    }
  }, 20_000)
  if (!settings.sync.idle) {
    for (const account of getAccounts().filter((item) => item.sync === 'imap')) {
      void stopIdle(account.id)
    }
  }
  if (settings.sync.syncOnLaunch) {
    setTimeout(() => void syncAll(), 1200)
  }
}

export function stopSyncLoop(): void {
  if (timer) clearInterval(timer)
  timer = null
  if (inboxTimer) clearInterval(inboxTimer)
  inboxTimer = null
}
