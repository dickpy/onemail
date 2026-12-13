import type {
  FlowItem,
  FlowItemKind,
  FlowItemStatus,
  FlowList,
  MailRange,
  MessageSummary
} from '../shared/types'
import { getAccounts } from './accounts'
import { getMessage, listMessages } from './db'
import { getFolders } from './folders'
import { readJson, writeJson } from './store'
import { mailText } from '../shared/mailTasks'
import { mainT } from './i18n'

interface FlowOverride {
  id: string
  status: FlowItemStatus
  until?: number
  updatedAt: number
}

function overrides(): FlowOverride[] {
  return readJson<FlowOverride[]>('flow-statuses', [])
}

function saveOverrides(items: FlowOverride[]): void {
  writeJson('flow-statuses', items)
}

function parseDue(value: string | undefined, reference: number): number | undefined {
  if (!value) return undefined
  const parsed = value.match(/(\d{1,2})月(\d{1,2})日(?:\s+(\d{1,2}):(\d{2}))?/)
  if (!parsed) return undefined
  const date = new Date(reference)
  date.setMonth(Number(parsed[1]) - 1, Number(parsed[2]))
  date.setHours(Number(parsed[3] ?? 18), Number(parsed[4] ?? 0), 0, 0)
  return date.getTime()
}

function threadKey(mail: MessageSummary): string {
  return `${mail.accountId}:${mail.threadId || mail.messageId || mail.id}`
}

function ownAddresses(): Set<string> {
  return new Set(getAccounts().flatMap((account) => [account.email, ...account.aliases]).map((email) => email.toLowerCase()))
}

function buildMailItems(range: MailRange): FlowItem[] {
  const all = listMessages({ ...range, unified: 'all', limit: 4_000, newestFirst: true })
  const latestByThread = new Map<string, MessageSummary>()
  for (const mail of all) {
    const key = threadKey(mail)
    const current = latestByThread.get(key)
    if (!current || mail.date > current.date) latestByThread.set(key, mail)
  }
  const own = ownAddresses()
  const result = new Map<string, FlowItem>()
  const add = (mail: MessageSummary, kind: FlowItemKind, title: string, description: string) => {
    const id = `mail:${mail.id}:${kind}`
    if (result.has(id)) return
    result.set(id, {
      id,
      kind,
      status: 'open',
      title,
      description,
      accountId: mail.accountId,
      messageId: mail.id,
      threadId: mail.threadId,
      createdAt: mail.date,
      dueAt: parseDue(mail.deadline, mail.date),
      counterpart: own.has(mail.from.email.toLowerCase()) ? '' : mail.from.name || mail.from.email,
      source: 'mail'
    })
  }
  const seenThreads = new Set<string>()
  for (const mail of all) {
    if (mail.draft || ['trash', 'spam', 'drafts'].includes(mail.folderPath.toLowerCase())) continue
    const key = threadKey(mail)
    if (['reply', 'action'].includes(mail.task || '')) {
      if (seenThreads.has(key)) continue
      seenThreads.add(key)
      add(mail, mail.task === 'reply' ? 'reply' : 'action', mail.subject || mail.snippet, mail.deadline || mail.snippet)
    }
  }
  const sentFolders = new Set(getFolders().filter((folder) => folder.kind === 'sent').map((folder) => `${folder.accountId}|${folder.path}`))
  const sent = all.filter((mail) => !mail.draft && sentFolders.has(`${mail.accountId}|${mail.folderPath}`))
  for (const mail of sent.slice(0, 500)) {
    const latest = latestByThread.get(threadKey(mail))
    if (latest && latest.date > mail.date) continue
    if (own.has(mail.from.email.toLowerCase()) === false) continue
    const detail = getMessage(mail.id)
    const body = detail ? mailText(detail) : mail.snippet
    if (/无需回复|不用回复|仅供参考|no reply needed|for your information only/i.test(body)) continue
    const recipient = mail.to.find((item) => !own.has(item.email.toLowerCase())) || mail.cc.find((item) => !own.has(item.email.toLowerCase()))
    const promise = body.match(/(?:稍后|之后|下班前|明天|本周内)?.{0,16}(?:发给你|发给您|发送|处理|整理好|回复你)|I(?:'ll| will) (?:send|follow up|get back)/i)?.[0]
    if (promise) {
      add(mail, 'promise', mail.subject || promise, `${promise} · ${recipient?.name || recipient?.email || ''}`)
    }
    const needsResponse = /[?？]|请.{0,20}(?:确认|回复|答复|审核|选择)|could you|can you|would you|awaiting your (?:reply|response)/i.test(body)
    if (needsResponse && (!promise || Date.now() - mail.date > 24 * 3600_000)) {
      add(mail, 'waiting', mail.subject || mainT('flow.waitingSubject'), recipient?.name || recipient?.email || '')
    }
  }
  return [...result.values()]
}

export function listFlow(range: MailRange = {}): FlowList {
  const statuses = overrides()
  const byId = new Map(statuses.map((item) => [item.id, item]))
  const now = Date.now()
  const items = buildMailItems(range).map((item) => {
    const override = byId.get(item.id)
    if (!override) return item
    if (override.status === 'snoozed' && override.until && override.until <= now) {
      return { ...item, status: 'open' as const }
    }
    return {
      ...item,
      status: override.status,
      snoozedUntil: override.status === 'snoozed' ? override.until : undefined
    }
  })
  const counts: Record<FlowItemStatus, number> = { open: 0, snoozed: 0, done: 0 }
  for (const item of items) counts[item.status] += 1
  return { items, counts }
}

export function setFlowStatus(id: string, status: FlowItemStatus, until?: number): void {
  const current = overrides().filter((item) => item.id !== id)
  current.push({
    id,
    status,
    until: status === 'snoozed' ? until ?? Date.now() + 60 * 60_000 : undefined,
    updatedAt: Date.now()
  })
  saveOverrides(current)
}
