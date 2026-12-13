import crypto from 'node:crypto'
import fs from 'node:fs'
import type { Account, ScheduledSend, SendRequest } from '../shared/types'
import { getAccount } from './accounts'
import { getSettings, readJson, writeJson } from './store'
import { sendMail } from './smtp'
import { emit } from './events'
import { getFolders } from './folders'
import { getDailyBrief, localDateKey } from './intelligence'
import { dueReminders, markAnswered } from './db'
import { mainT } from './i18n'
import { graphSend } from './graph'

let timer: NodeJS.Timeout | null = null
let lastBriefRun = ''
let lastBriefAttempt = 0

function load(): ScheduledSend[] {
  return readJson<ScheduledSend[]>('scheduled', [])
}

function save(items: ScheduledSend[]): void {
  writeJson('scheduled', items)
}

async function trySend(item: ScheduledSend): Promise<boolean> {
  const account = getAccount(item.request.accountId)
  if (!account) {
    item.attempts = (item.attempts ?? 0) + 1
    item.lastError = 'Account is unavailable'
    return false
  }
  try {
    const sent = getFolders(account.id).find((folder) => folder.kind === 'sent')
    if (account.sync === 'graph' && account.oauth) {
      const sender = item.request.from?.match(/<([^>]+)>/)?.[1] || item.request.from || account.email
      await graphSend(account, {
        from: { emailAddress: { address: sender, name: account.fullName || account.displayName } },
        subject: item.request.subject,
        body: { contentType: 'HTML', content: item.request.html || item.request.text },
        toRecipients: item.request.to.map((address) => ({ emailAddress: { address: address.email, name: address.name } })),
        ccRecipients: item.request.cc.map((address) => ({ emailAddress: { address: address.email, name: address.name } })),
        bccRecipients: item.request.bcc.map((address) => ({ emailAddress: { address: address.email, name: address.name } })),
        attachments: item.request.attachments.map((attachment) => ({
          '@odata.type': '#microsoft.graph.fileAttachment',
          name: attachment.filename,
          contentType: attachment.contentType,
          contentBytes: fs.readFileSync(attachment.path).toString('base64')
        }))
      })
    } else {
      await sendMail(account, item.request, sent?.path)
    }
    markAnswered(account.id,item.request.inReplyTo)
    emit({ type: 'toast', payload: { kind: 'success', text: mainT('notify.scheduledSent', { subject: item.subject || item.to[0]?.email || '' }) } })
    return true
  } catch (error) {
    item.attempts = (item.attempts ?? 0) + 1
    item.lastError = error instanceof Error ? error.message : String(error)
    emit({ type: 'toast', payload: { kind: 'error', text: mainT('notify.scheduledFailed', { error: error instanceof Error ? error.message : String(error) }) } })
    return false
  }
}

async function tick(): Promise<void> {
  const now = Date.now()
  for (const mail of dueReminders(now)) emit({type:'new-mail',payload:mail})
  const items = load()
  const remaining: ScheduledSend[] = []
  for (const item of items) {
    if (item.sendAt <= now) {
      const sent = await trySend(item)
      if (!sent) {
        item.sendAt = now + 5 * 60 * 1000
        remaining.push(item)
      }
    } else {
      remaining.push(item)
    }
  }
  save(remaining)
  void tickBrief()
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
  timer = setInterval(() => void tick(), 1_000)
  setTimeout(() => void tick(), 1500)
}

export function stopScheduler(): void {
  if (timer) clearInterval(timer)
  timer = null
}

export function scheduleSend(request: SendRequest): ScheduledSend {
  const item: ScheduledSend = {
    id: crypto.randomUUID(),
    sendAt: request.sendAt ?? Date.now(),
    subject: request.subject,
    to: request.to,
    request
  }
  const items = load()
  items.push(item)
  save(items)
  return item
}

export function listScheduled(): ScheduledSend[] {
  return load().sort((a, b) => a.sendAt - b.sendAt)
}

export function cancelScheduled(id: string): void {
  save(load().filter((item) => item.id !== id))
}

export function accountForScheduled(item: ScheduledSend): Account | undefined {
  return getAccount(item.request.accountId)
}
