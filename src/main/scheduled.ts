import crypto from 'node:crypto'
import fs from 'node:fs'
import type { Draft, ScheduledSend, SendRequest } from '../shared/types'
import { getAccount } from './accounts'
import { getSettings, readJson, writeJson } from './store'
import { buildRaw, sendMail } from './smtp'
import { calendarResponse } from './invitations'
import { emit } from './events'
import { getFolders } from './folders'
import { getDailyBrief, localDateKey } from './intelligence'
import { activeAccountIds, dueReminders, markAnswered, persistNow, saveDraftRow } from './db'
import { mainT } from './i18n'
import { graphSend, graphSendMime } from './graph'
import { ewsSend, ewsSendMime } from './ews'
import { recordDelivery, remindFollowUps } from './flow'

let timer: NodeJS.Timeout | null = null
let lastBriefRun = ''
let lastBriefAttempt = 0
let delivering = false

function load(): ScheduledSend[] {
  return readJson<ScheduledSend[]>('scheduled', [])
}

function senderFor(request: SendRequest) {
  const account = getAccount(request.accountId)
  if (!account?.enabled || account.hidden) throw new Error(mainT('err.accountUnavailable'))
  const sender = request.from?.match(/<([^>]+)>$/)?.[1] || request.from || account.email
  const allowed = [account.email, ...account.aliases].some((email) => email.toLowerCase() === sender.toLowerCase())
  const addresses = [...request.to, ...request.cc, ...request.bcc]
  if (!allowed || !request.to.length || addresses.some((item) => !/^[^@\s<>,;]+@[^@\s<>,;]+$/.test(item.email))) {
    throw new Error(mainT('outbox.invalid'))
  }
  return { account, sender }
}

export async function deliverMail(request: SendRequest) {
  const { account, sender } = senderFor(request)
  const calendar = calendarResponse(request, sender)
  try {
    const messageId = await sendToProvider(request, account, sender, calendar?.content)
    calendar?.confirm()
    markAnswered(account.id, request.inReplyTo)
    recordDelivery(request, messageId)
    emit({ type: 'mail-changed' })
    return { ok: true, messageId }
  } finally {
    calendar?.release()
  }
}

function ewsOutbound(
  request: SendRequest,
  account: ReturnType<typeof senderFor>['account'],
  sender: string
): Record<string, unknown> {
  const name = account.fullName || account.displayName
  return {
    from: { emailAddress: { address: sender, name } },
    subject: request.subject,
    body: request.html
      ? { contentType: 'HTML', content: request.html }
      : { contentType: 'Text', content: request.text },
    toRecipients: request.to.map((address) => ({ emailAddress: { address: address.email, name: address.name } })),
    ccRecipients: request.cc.map((address) => ({ emailAddress: { address: address.email, name: address.name } })),
    bccRecipients: request.bcc.map((address) => ({ emailAddress: { address: address.email, name: address.name } })),
    attachments: request.attachments.map((file) => ({
      name: file.filename,
      contentType: file.contentType,
      contentBytes: fs.readFileSync(file.path).toString('base64'),
      contentId: file.contentId
    })),
    internetMessageHeaders: [
      ...(request.inReplyTo ? [{ name: 'In-Reply-To', value: request.inReplyTo }] : []),
      ...(request.references.length ? [{ name: 'References', value: request.references.join(' ') }] : [])
    ]
  }
}

async function sendToProvider(
  request: SendRequest,
  account: ReturnType<typeof senderFor>['account'],
  sender: string,
  calendar?: string
) {
  const name = account.fullName || account.displayName
  const sent = getFolders(account.id).find((folder) => folder.kind === 'sent')
  let messageId: string | undefined
  if (account.sync === 'graph' && (account.oauth || account.sharedMailboxOwnerId) && calendar) {
    const raw = await buildRaw({
      from: { name, address: sender },
      to: request.to[0].email,
      subject: request.subject,
      text: request.text,
      html: request.html,
      inReplyTo: request.inReplyTo,
      references: request.references,
      attachments: request.attachments,
      icalEvent: { method: 'REPLY', content: calendar }
    })
    await graphSendMime(account, raw)
  } else if (account.sync === 'graph' && (account.oauth || account.sharedMailboxOwnerId)) {
    await graphSend(account, {
      from: { emailAddress: { address: sender, name } },
      subject: request.subject,
      body: { contentType: 'HTML', content: request.html || request.text },
      toRecipients: request.to.map((address) => ({ emailAddress: { address: address.email, name: address.name } })),
      ccRecipients: request.cc.map((address) => ({ emailAddress: { address: address.email, name: address.name } })),
      bccRecipients: request.bcc.map((address) => ({ emailAddress: { address: address.email, name: address.name } })),
      attachments: request.attachments.map((file) => ({
        '@odata.type': '#microsoft.graph.fileAttachment',
        name: file.filename,
        contentType: file.contentType,
        contentBytes: fs.readFileSync(file.path).toString('base64'),
        contentId: file.contentId
      }))
    })
  } else if (account.sync === 'ews' && calendar) {
    const raw = await buildRaw({
      from: { name, address: sender },
      to: request.to[0].email,
      subject: request.subject,
      text: request.text,
      html: request.html,
      inReplyTo: request.inReplyTo,
      references: request.references,
      attachments: request.attachments,
      icalEvent: { method: 'REPLY', content: calendar }
    })
    try {
      await ewsSendMime(account, raw)
    } catch (error) {
      console.error('[ews calendar mime]', error)
      await ewsSend(account, ewsOutbound(request, account, sender))
    }
  } else if (account.sync === 'ews') {
    await ewsSend(account, ewsOutbound(request, account, sender))
  } else {
    const result = await sendMail(account, { ...request, from: `${name} <${sender}>` }, sent?.path, calendar)
    messageId = result.messageId
  }
  return messageId
}

async function tick(): Promise<void> {
  if (delivering) return
  const items = load()
  const item = items.find((row) => (!row.status || row.status === 'queued') && row.sendAt <= Date.now())
  if (!item) return
  item.status = 'sending'
  item.attempts = (item.attempts ?? 0) + 1
  writeJson('scheduled', items)
  delivering = true
  try {
    await deliverMail(item.request)
    writeJson(
      'scheduled',
      load().filter((row) => row.id !== item.id)
    )
    emit({
      type: 'toast',
      payload: {
        kind: 'success',
        text: mainT('notify.scheduledSent', { subject: item.subject || item.to[0]?.email || '' })
      }
    })
  } catch (error) {
    const failure = error as { code?: string; responseCode?: number; message?: string }
    const message = failure.message || String(error)
    const definite =
      failure.responseCode ||
      ['EAUTH', 'EENVELOPE', 'EDNS', 'ECONNECTION', 'ENOENT'].includes(failure.code || '') ||
      [mainT('err.accountUnavailable'), mainT('outbox.invalid'), mainT('outbox.invite')].includes(message)
    item.status = definite ? 'failed' : 'uncertain'
    item.lastError = message
    writeJson(
      'scheduled',
      load().map((row) => (row.id === item.id ? item : row))
    )
    emit({ type: 'toast', payload: { kind: 'error', text: mainT('notify.scheduledFailed', { error: message }) } })
  } finally {
    delivering = false
  }
}

function briefDue(time: string, now: Date): boolean {
  const [hours, minutes] = time.split(':').map(Number)
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return false
  const due = new Date(now)
  due.setHours(hours, minutes, 0, 0)
  return now.getTime() >= due.getTime()
}

async function tickBrief(): Promise<void> {
  const settings = getSettings()
  const config = settings.ai.dailyBrief
  if (!config?.enabled || !settings.ai.allowMailContent || !settings.ai.channels.length) return
  const date = localDateKey()
  if (lastBriefRun === date) return
  if (!briefDue(config.time, new Date())) return
  if (Date.now() - lastBriefAttempt < 10 * 60 * 1000) return
  lastBriefAttempt = Date.now()
  try {
    await getDailyBrief(false)
    lastBriefRun = date
  } catch (error) {
    console.error('[brief]', error)
  }
}

export function startScheduler(): void {
  if (timer) return
  const items = load()
  if (items.some((item) => item.status === 'sending')) {
    for (const item of items) {
      if (item.status !== 'sending') continue
      item.status = 'uncertain'
      item.lastError = mainT('outbox.uncertain')
    }
    writeJson('scheduled', items)
  }
  let nextCheck = 0
  timer = setInterval(() => {
    void tick().catch((error) => console.error('[outbox]', error))
    if (Date.now() < nextCheck) return
    nextCheck = Date.now() + 15000
    remindFollowUps(Date.now())
    for (const mail of dueReminders(Date.now())) emit({ type: 'new-mail', payload: mail })
    void tickBrief()
  }, 1000)
}

export function stopScheduler(): void {
  if (timer) clearInterval(timer)
  timer = null
}

export function scheduleSend(request: SendRequest): ScheduledSend {
  senderFor(request)
  if (!Number.isFinite(request.sendAt)) throw new Error(mainT('outbox.invalid'))
  const items = load()
  const existing = request.draftId && items.find((row) => row.request.draftId === request.draftId)
  if (existing) throw new Error(mainT('outbox.claimed'))
  const item: ScheduledSend = {
    id: crypto.randomUUID(),
    status: 'queued',
    sendAt: request.sendAt ?? Date.now(),
    subject: request.subject,
    to: request.to,
    request
  }
  items.push(item)
  writeJson('scheduled', items)
  return item
}

export function listScheduled(): ScheduledSend[] {
  const ids = new Set(activeAccountIds())
  return load()
    .filter((item) => ids.has(item.request.accountId))
    .sort((left, right) => left.sendAt - right.sendAt)
}

function editable(id: string) {
  const items = load()
  const item = items.find((row) => row.id === id)
  if (!item || item.status === 'sending') throw new Error(mainT('outbox.claimed'))
  return { item, items }
}

export function rescheduleMail(id: string, sendAt: number, checked = false) {
  const { item, items } = editable(id)
  if (!Number.isFinite(sendAt)) throw new Error(mainT('outbox.invalid'))
  if (item.status === 'uncertain' && !checked) throw new Error(mainT('outbox.uncertain'))
  senderFor(item.request)
  item.request.sendAt = item.sendAt = sendAt
  item.status = 'queued'
  delete item.lastError
  writeJson('scheduled', items)
}

export function cancelScheduled(id: string): Draft {
  const { item, items } = editable(id)
  const { draftId, sendAt, ...request } = item.request
  const draft: Draft = {
    ...request,
    id: draftId || item.id,
    mode: request.mode || (request.inReplyTo ? 'reply' : 'new'),
    from: request.from?.match(/<([^>]+)>$/)?.[1] || request.from,
    updatedAt: Date.now()
  }
  saveDraftRow(draft.id, draft.accountId, draft.updatedAt, JSON.stringify(draft))
  persistNow()
  writeJson(
    'scheduled',
    items.filter((row) => row.id !== id)
  )
  emit({ type: 'mail-changed' })
  return draft
}
