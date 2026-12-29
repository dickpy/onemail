import { ipcMain } from 'electron'
import crypto from 'node:crypto'
import type {
  Account,
  KbAutoImportConfig,
  KbAutoImportRecord,
  KbAutoImportRule,
  KbAutoImportScanResult,
  KbAutoImportState,
  MessageDetail,
  MessageSummary,
} from '../shared/types'
import { getAccounts } from './accounts'
import { prepare } from './attachments'
import { getMessage, listMessages } from './db'
import { emit, onEvent } from './events'
import { getFolders } from './folders'
import { readJson, writeJson } from './store'
import { ALLOWED_EXTENSIONS, ensureKbCategory, importMailAttachmentFile } from './kbStore'

const CONFIG_KEY = 'kb-auto-import'
const STATE_KEY = 'kb-auto-import-state'
const SEEN_KEY = 'kb-auto-import-seen'
const FAILED_KEY = 'kb-auto-import-failed'
const MAX_RECORDS = 80
const MAX_SEEN = 30000
const MAX_ATTEMPTS = 3
const MAX_ATTACHMENT_BYTES = 30 * 1024 * 1024
const ALLOWED_SET = new Set(ALLOWED_EXTENSIONS.map(ext => ext.toLowerCase()))

let started = false
let running = false
let queue: Promise<unknown> = Promise.resolve()
let stateCache: Omit<KbAutoImportState, keyof KbAutoImportConfig> | undefined
const failedMemory = new Map<string, number>()

function defaultRule(): KbAutoImportRule {
  return {
    id: crypto.randomUUID(),
    name: '自动收集邮件附件',
    enabled: true,
    accountIds: [],
    fromContains: '',
    subjectContains: '',
    excludeContains: '',
    extensions: [],
    category: '邮件附件',
    tags: ['邮件附件'],
  }
}

function cleanRule(input: Partial<KbAutoImportRule>): KbAutoImportRule {
  const extList = Array.isArray(input.extensions)
    ? input.extensions.map(ext => String(ext).trim().toLowerCase().replace(/^\./, '')).filter(ext => ALLOWED_SET.has(ext))
    : []
  const tags = Array.isArray(input.tags)
    ? [...new Set(input.tags.map(tag => String(tag).trim().slice(0, 30)).filter(Boolean))].slice(0, 10)
    : []
  return {
    id: typeof input.id === 'string' && input.id ? input.id : crypto.randomUUID(),
    name: (typeof input.name === 'string' && input.name.trim() ? input.name.trim() : '邮件附件规则').slice(0, 50),
    enabled: input.enabled !== false,
    accountIds: Array.isArray(input.accountIds) ? [...new Set(input.accountIds.filter(id => typeof id === 'string' && id))] : [],
    fromContains: (input.fromContains || '').toString().trim().slice(0, 200),
    subjectContains: (input.subjectContains || '').toString().trim().slice(0, 200),
    excludeContains: (input.excludeContains || '').toString().trim().slice(0, 200),
    extensions: [...new Set(extList)],
    category: (input.category || '').toString().trim().slice(0, 40),
    tags,
  }
}

function loadConfig(): KbAutoImportConfig {
  const fallback = defaultRule()
  const raw = readJson<Partial<KbAutoImportConfig>>(CONFIG_KEY, {})
  const rules = Array.isArray(raw.rules) ? raw.rules.map(cleanRule) : []
  return {
    enabled: Boolean(raw.enabled),
    rules: rules.length ? rules : [{ ...fallback, enabled: true }],
  }
}

function saveConfig(config: KbAutoImportConfig): KbAutoImportConfig {
  const clean: KbAutoImportConfig = {
    enabled: Boolean(config?.enabled),
    rules: Array.isArray(config?.rules) ? config.rules.slice(0, 30).map(cleanRule) : [],
  }
  for (const rule of clean.rules) ensureKbCategory(rule.category)
  writeJson(CONFIG_KEY, clean)
  return clean
}

function loadState() {
  if (stateCache) return stateCache
  const raw = readJson<Omit<KbAutoImportState, keyof KbAutoImportConfig>>(STATE_KEY, {
    importedCount: 0,
    recent: [],
  })
  stateCache = {
    importedCount: Number(raw.importedCount || 0),
    lastRunAt: raw.lastRunAt ? Number(raw.lastRunAt) : undefined,
    recent: Array.isArray(raw.recent) ? raw.recent.slice(0, MAX_RECORDS) : [],
  }
  return stateCache
}

function saveState(next: ReturnType<typeof loadState>) {
  stateCache = { ...next }
  writeJson(STATE_KEY, { ...next, running: undefined })
}

export function getAutoImportState(): KbAutoImportState {
  return { ...loadConfig(), ...loadState(), running }
}

function pushRecord(record: Omit<KbAutoImportRecord, 'id'>) {
  const state = loadState()
  state.recent = [{ ...record, id: crypto.randomUUID() }, ...state.recent].slice(0, MAX_RECORDS)
  saveState(state)
}

function matchesAny(text: string, filter: string): boolean {
  const terms = filter.split(/[,，;；\n]/).map(term => term.trim().toLowerCase()).filter(Boolean)
  if (!terms.length) return true
  const value = text.toLowerCase()
  return terms.some(term => value.includes(term))
}

function extensionOf(filename: string): string {
  return (filename.split('.').pop() || '').toLowerCase()
}

function matchRule(rule: KbAutoImportRule, mail: MessageSummary | MessageDetail, filename: string, ext: string): boolean {
  if (!rule.enabled) return false
  if (rule.accountIds.length && !rule.accountIds.includes(mail.accountId)) return false
  if (!ALLOWED_SET.has(ext)) return false
  if (rule.extensions.length && !rule.extensions.includes(ext)) return false
  const fromText = `${mail.from?.name || ''} ${mail.from?.email || ''}`
  if (!matchesAny(fromText, rule.fromContains)) return false
  if (!matchesAny(mail.subject || '', rule.subjectContains)) return false
  if (rule.excludeContains.trim()) {
    const hay = `${mail.subject || ''} ${fromText} ${filename}`.toLowerCase()
    const excludes = rule.excludeContains.split(/[,，;；\n]/).map(term => term.trim().toLowerCase()).filter(Boolean)
    if (excludes.some(term => hay.includes(term))) return false
  }
  return true
}

function loadFailedMap(): Record<string, number> {
  if (failedMemory.size) return Object.fromEntries(failedMemory)
  const raw = readJson<Record<string, number>>(FAILED_KEY, {})
  for (const [key, count] of Object.entries(raw || {})) failedMemory.set(key, Number(count) || 0)
  return Object.fromEntries(failedMemory)
}

function bumpFailed(key: string): number {
  loadFailedMap()
  const next = (failedMemory.get(key) || 0) + 1
  failedMemory.set(key, next)
  writeJson(FAILED_KEY, Object.fromEntries(failedMemory))
  return next
}

function clearFailed(key: string) {
  if (failedMemory.delete(key)) writeJson(FAILED_KEY, Object.fromEntries(failedMemory))
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task)
  queue = next.catch(() => {})
  return next
}

async function processMails(messages: MessageSummary[], retryFailed: boolean): Promise<KbAutoImportScanResult> {
  const result: KbAutoImportScanResult = { scannedMessages: 0, imported: 0, duplicates: 0, skipped: 0, errors: 0 }
  const config = loadConfig()
  const rules = config.rules.filter(rule => rule.enabled)
  if (!rules.length || !messages.length) return result

  const seen = new Set(readJson<string[]>(SEEN_KEY, []))
  const failed = loadFailedMap()
  const seenAdded: string[] = []
  running = true
  try {
    const accountMap = new Map<string, Account>(getAccounts().map(account => [account.id, account]))
    for (const summary of messages) {
      if (summary.draft || !summary.hasAttachments) continue
      const account = accountMap.get(summary.accountId)
      if (!account || !account.enabled || account.hidden) continue
      const detail = await safeGetMessage(summary.id)
      if (!detail || !detail.attachments?.length) continue
      result.scannedMessages++
      const matchedRules = rules.filter(rule =>
        detail.attachments!.some(file => !file.inline && matchRule(rule, detail, file.filename, extensionOf(file.filename)))
      )
      if (!matchedRules.length) continue

      for (const file of detail.attachments) {
        if (file.inline) continue
        const ext = extensionOf(file.filename)
        const eligibleRules = matchedRules.filter(rule => matchRule(rule, detail, file.filename, ext))
        if (!eligibleRules.length) {
          result.skipped++
          continue
        }
        const key = `${detail.id}::${file.id}`
        const prevFailed = failed[key] || 0
        if (seen.has(key) || (!retryFailed && prevFailed >= MAX_ATTEMPTS)) {
          result.skipped++
          continue
        }
        if (file.size && file.size > MAX_ATTACHMENT_BYTES) {
          result.skipped++
          seenAdded.push(key)
          continue
        }
        try {
          const filePath = await prepare(detail.id, file.id)
          let lastDoc: Awaited<ReturnType<typeof importMailAttachmentFile>>['doc'] | undefined
          let allDuplicate = true
          for (const rule of eligibleRules) {
            const { doc, duplicate } = await importMailAttachmentFile({
              filePath,
              filename: file.filename,
              category: rule.category,
              tags: rule.tags,
              sourceMail: {
                messageId: detail.id,
                subject: detail.subject || '(无主题)',
                from: detail.from?.name || detail.from?.email || '',
                fromEmail: detail.from?.email || '',
                date: typeof detail.date === 'string' ? Date.parse(detail.date) || Date.now() : Number(detail.date || Date.now()),
                accountId: detail.accountId,
                ruleId: rule.id,
              },
            })
            lastDoc = doc
            if (!duplicate) allDuplicate = false
          }
          seenAdded.push(key)
          seen.add(key)
          clearFailed(key)
          if (allDuplicate) {
            result.duplicates++
          } else {
            result.imported++
            if (lastDoc) {
              pushRecord({
                docId: lastDoc.id,
                filename: lastDoc.name,
                subject: detail.subject || '',
                from: detail.from?.name || detail.from?.email || '',
                date: Date.now(),
                status: 'imported',
              })
            }
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          const attempts = bumpFailed(key)
          result.errors++
          pushRecord({
            filename: file.filename,
            subject: detail.subject || '',
            from: detail.from?.name || detail.from?.email || '',
            date: Date.now(),
            status: attempts >= MAX_ATTEMPTS ? 'skipped' : 'error',
            reason: message.slice(0, 160),
          })
          if (/不支持|为空|30 MB|上限/i.test(message)) seenAdded.push(key)
        }
      }
    }
  } finally {
    if (seenAdded.length) {
      const merged = [...seen]
      writeJson(SEEN_KEY, merged.slice(-MAX_SEEN))
    }
    const state = loadState()
    state.lastRunAt = Date.now()
    state.importedCount += result.imported
    saveState(state)
    running = false
    emit({ type: 'kb-library-changed', payload: { imported: result.imported } })
  }
  return result
}

async function safeGetMessage(id: string): Promise<MessageDetail | undefined> {
  try {
    return getMessage(id) || undefined
  } catch {
    return undefined
  }
}

export async function runAutoImportScan(days: number): Promise<KbAutoImportScanResult> {
  return enqueue(async () => {
    const safeDays = Math.max(1, Math.min(365, Math.round(Number(days) || 7)))
    const after = Date.now() - safeDays * 86400000
    const candidates: MessageSummary[] = []
    for (const account of getAccounts()) {
      if (!account.enabled || account.hidden) continue
      const inboxPaths = getFolders(account.id).filter(folder => folder.kind === 'inbox').map(folder => folder.path)
      const foldersToScan = inboxPaths.length ? inboxPaths : ['INBOX']
      for (const folderPath of foldersToScan) {
        const list = listMessages({ accountId: account.id, folderPath, after, limit: 1000, newestFirst: true })
        for (const mail of list) if (mail.hasAttachments) candidates.push(mail)
      }
    }
    candidates.sort((a, b) => b.date - a.date)
    return processMails(candidates, true)
  })
}

function handleNewMail(summary: MessageSummary) {
  const config = loadConfig()
  if (!config.enabled || !summary?.hasAttachments) return
  void enqueue(async () => {
    const importedBefore = getAutoImportState().importedCount
    const result = await processMails([summary], false)
    if (result.imported > 0 && getAutoImportState().importedCount > importedBefore) {
      emit({
        type: 'toast',
        payload: {
          kind: 'success',
          text: `已自动将 ${result.imported} 个邮件附件导入知识库`,
        },
      })
    }
  }).catch(error => console.error('[kb-auto-import]', error))
}

export function registerKbAutoImportHandlers(): void {
  if (started) return
  started = true
  ipcMain.handle('kb:auto-import:get', () => getAutoImportState())
  ipcMain.handle('kb:auto-import:save', (_event, input: KbAutoImportConfig) => {
    saveConfig(input)
    emit({ type: 'kb-library-changed', payload: { imported: 0 } })
    return getAutoImportState()
  })
  ipcMain.handle('kb:auto-import:scan', (_event, days: number) => runAutoImportScan(days))
  onEvent(event => {
    if (event.type === 'new-mail' && event.payload) handleNewMail(event.payload)
  })
}
