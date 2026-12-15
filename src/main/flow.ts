import crypto from 'node:crypto'
import type { FlowItem, FlowItemStatus, FlowList, MailRange, SendRequest } from '../shared/types'
import { currentText, expectsResponse, promiseText, redactCodes } from '../shared/mailTasks'
import { getAccounts } from './accounts'
import { activeAccountIds, getMessageSummary, setTaskState, taskMessages, threadReplies } from './db'
import { emit } from './events'
import { getFolders } from './folders'
import { mainT } from './i18n'
import { readJson, writeJson } from './store'

type Override = { id: string; status: FlowItemStatus; until?: number; updatedAt: number }

function tracked() {
  return readJson<FlowItem[]>('follow-ups', [])
}

export function recordDelivery(request: SendRequest, sentId?: string) {
  if (!request.followUpDays && !request.followUpAt && !request.keepTask) return
  const source = request.sourceId ? getMessageSummary(request.sourceId) : undefined
  const now = Date.now()
  const items = tracked()
  const base = {
    accountId: request.accountId,
    sentId,
    sentSubject: redactCodes(request.subject),
    incomingId: request.inReplyTo,
    messageId: request.sourceId,
    threadId: source?.threadId,
    recipients: request.to,
    createdAt: now,
    title: redactCodes(request.subject),
    description: redactCodes(currentText(request.text)).slice(0, 320),
    counterpart: request.to.map((item) => item.name || item.email).join(', '),
    status: 'open',
    source: 'manual'
  } as const
  if (request.keepTask) {
    items.push({
      ...base,
      id: crypto.randomUUID(),
      kind: 'promise',
      title: redactCodes(promiseText(request.text) || request.subject)
    })
  }
  if (request.followUpAt && request.followUpAt > now) {
    items.push({ ...base, id: crypto.randomUUID(), kind: 'waiting', dueAt: request.followUpAt })
  } else if (request.followUpDays && request.followUpDays > 0) {
    const due = new Date(now)
    due.setDate(due.getDate() + request.followUpDays)
    items.push({ ...base, id: crypto.randomUUID(), kind: 'waiting', dueAt: due.getTime() })
  }
  writeJson('follow-ups', items)
}

function replyKeys(item: FlowItem) {
  return [item.sentId, item.threadId, item.incomingId].filter((key): key is string => Boolean(key))
}

function remaining(item: FlowItem, replies = threadReplies(item.accountId!, replyKeys(item))) {
  const keys = replyKeys(item)
  return (
    item.recipients
      ?.filter(
        (person) => !keys.some((key) => (replies.get(key)?.get(person.email.toLowerCase()) || 0) > item.createdAt)
      )
      .map((person) => person.email) || []
  )
}

export function remindFollowUps(now: number) {
  const accounts = new Set(activeAccountIds())
  const items = tracked()
  let changed = false
  for (const item of items) {
    if (!item.accountId || !accounts.has(item.accountId) || item.status === 'done' || item.notified) continue
    const at = item.snoozedUntil || item.dueAt
    if (!at || at > now) continue
    if (item.kind === 'waiting' && !remaining(item).length) item.status = 'done'
    else emit({ type: 'toast', payload: { kind: 'info', text: `${mainT('flow.remind')} · ${item.title}` } })
    item.notified = true
    changed = true
  }
  if (changed) writeJson('follow-ups', items)
}

function mailItems(range: MailRange, recorded: FlowItem[]) {
  const result: FlowItem[] = []
  const sent = new Set(
    getFolders()
      .filter((folder) => folder.kind === 'sent')
      .map((folder) => `${folder.accountId}|${folder.path}`)
  )
  const own = new Set(
    getAccounts()
      .flatMap((account) => [account.email, ...account.aliases])
      .map((address) => address.toLowerCase())
  )
  const statuses = new Map(readJson<Override[]>('flow-statuses', []).map((item) => [item.id, item]))
  const bySentId = new Map<string, FlowItem[]>()
  for (const item of recorded) {
    if (item.sentId) {
      const key = `${item.accountId}|${item.sentId}`
      bySentId.set(key, [...(bySentId.get(key) || []), item])
    }
  }
  const unlinked = recorded.filter((item) => !item.sentId)
  const earliest = unlinked.length ? Math.min(...unlinked.map((item) => item.createdAt)) - 300000 : undefined
  const messages = taskMessages(
    range,
    recorded.flatMap((item) => (item.sentId ? [item.sentId] : [])),
    earliest
  )
  const addresses = (people: FlowItem['recipients']) =>
    people
      ?.map((person) => person.email.toLowerCase())
      .sort()
      .join(',')
  for (const item of unlinked) {
    const matches = messages.filter(
      (mail) =>
        mail.accountId === item.accountId &&
        sent.has(`${mail.accountId}|${mail.folderPath}`) &&
        Math.abs(mail.date - item.createdAt) < 300000 &&
        redactCodes(mail.subject) === (item.sentSubject || item.title) &&
        addresses(mail.to) === addresses(item.recipients)
    )
    if (matches.length !== 1) continue
    const key = `${item.accountId}|${matches[0].messageId}`
    bySentId.set(key, [...(bySentId.get(key) || []), item])
  }
  const seen = new Set<string>()
  for (const mail of messages) {
    const outgoing = sent.has(`${mail.accountId}|${mail.folderPath}`)
    const linked = bySentId.get(`${mail.accountId}|${mail.messageId}`)
    if (linked) {
      for (const item of linked) {
        item.messageId = mail.id
        item.sentId = mail.messageId
        item.threadId = mail.threadId || item.threadId
      }
      continue
    }
    if (outgoing && !own.has(mail.from.email.toLowerCase())) continue
    const promise = outgoing && promiseText(mail.snippet)
    const waiting = outgoing && expectsResponse(mail.subject, mail.snippet)
    if (outgoing && !promise && !waiting) continue
    const kind = promise ? 'promise' : waiting ? 'waiting' : mail.task === 'reply' ? 'reply' : 'action'
    const id = `mail:${mail.id}:${kind}`
    const previous = statuses.get(id)
    const recipients = mail.to.filter((person) => !own.has(person.email.toLowerCase()))
    const item: FlowItem = {
      id,
      kind,
      source: 'mail',
      title: redactCodes(promise || mail.subject),
      description: redactCodes(currentText(mail.snippet)),
      accountId: mail.accountId,
      messageId: mail.id,
      createdAt: mail.date,
      dueAt: mail.dueAt,
      recipients,
      threadId: mail.threadId,
      sentId: outgoing ? mail.messageId : undefined,
      counterpart: outgoing
        ? recipients.map((person) => person.name || person.email).join(', ')
        : mail.from.name || mail.from.email,
      status: mail.completed ? 'done' : (previous?.status ?? 'open'),
      snoozedUntil: mail.snoozedUntil || previous?.until
    }
    const key = `${mail.accountId}:${mail.messageId}`
    if (!seen.has(key)) result.push(item)
    seen.add(key)
  }
  return result
}

export function listFlow(range: MailRange = {}): FlowList {
  const accounts = new Set(activeAccountIds(range))
  const recorded = tracked().filter((item) => item.accountId && accounts.has(item.accountId))
  const items = [...mailItems(range, recorded), ...recorded]
  const counts = { open: 0, snoozed: 0, done: 0 }
  const now = Date.now()
  const replies = new Map<string, ReturnType<typeof threadReplies>>()
  for (const account of accounts) {
    const keys = items
      .filter((item) => item.kind === 'waiting' && item.accountId === account && item.status !== 'done')
      .flatMap(replyKeys)
    replies.set(account, threadReplies(account, [...new Set(keys)]))
  }
  for (const item of items) {
    if (item.status !== 'done') {
      item.status = item.snoozedUntil && item.snoozedUntil > now ? 'snoozed' : 'open'
      if (item.kind === 'waiting' && item.recipients?.length) {
        item.pendingRecipients = remaining(item, replies.get(item.accountId!))
        if (!item.pendingRecipients.length) item.status = 'done'
      }
    }
    counts[item.status]++
  }
  const order = (item: FlowItem) => item.snoozedUntil || item.dueAt || Number.MAX_SAFE_INTEGER
  items.sort((left, right) => order(left) - order(right) || right.createdAt - left.createdAt)
  return { items, counts }
}

export function setFlowStatus(id: string, status: FlowItemStatus, until?: number) {
  const snoozedUntil = status === 'snoozed' ? until || Date.now() + 3600000 : undefined
  const records = tracked()
  const item = records.find((row) => row.id === id)
  if (item) {
    item.status = status
    item.snoozedUntil = snoozedUntil
    item.notified = false
    writeJson('follow-ups', records)
  } else {
    const messageId = id.slice(5, id.lastIndexOf(':'))
    const mail = getMessageSummary(messageId)
    if (!mail || !activeAccountIds().includes(mail.accountId)) throw new Error(mainT('err.mailUnavailable'))
    const overrides = readJson<Override[]>('flow-statuses', [])
    if (overrides.some((row) => row.id === id))
      writeJson(
        'flow-statuses',
        overrides.filter((row) => row.id !== id)
      )
    setTaskState(messageId, status === 'done', snoozedUntil)
  }
  emit({ type: 'mail-changed' })
}

export function createFlowTask(accountId: string, title: string, dueAt?: number) {
  const cleanTitle = redactCodes(title).trim().slice(0, 240)
  if (!cleanTitle || !activeAccountIds().includes(accountId)) throw new Error(mainT('err.mailChanged'))
  const item: FlowItem = {
    id: crypto.randomUUID(),
    kind: 'manual',
    status: 'open',
    title: cleanTitle,
    description: '',
    accountId,
    createdAt: Date.now(),
    dueAt: Number.isFinite(dueAt) ? dueAt : undefined,
    counterpart: '',
    source: 'manual'
  }
  const items = tracked()
  items.push(item)
  writeJson('follow-ups', items)
  emit({ type: 'mail-changed' })
  return item
}
