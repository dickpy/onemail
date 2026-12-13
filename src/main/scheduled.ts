import crypto from 'node:crypto'
import type { Account, ScheduledSend, SendRequest } from '../shared/types'
import { getAccount } from './accounts'
import { readJson, writeJson } from './store'
import { sendMail } from './smtp'
import { emit } from './events'
import { getFolders } from './folders'

let timer: NodeJS.Timeout | null = null

function load(): ScheduledSend[] {
  return readJson<ScheduledSend[]>('scheduled', [])
}

function save(items: ScheduledSend[]): void {
  writeJson('scheduled', items)
}

async function trySend(item: ScheduledSend): Promise<boolean> {
  const account = getAccount(item.request.accountId)
  if (!account) return false
  try {
    const sent = getFolders(account.id).find((folder) => folder.kind === 'sent')
    await sendMail(account, item.request, sent?.path)
    emit({ type: 'toast', payload: { kind: 'success', text: `定时邮件已发送：${item.subject || item.to[0]?.email}` } })
    return true
  } catch (error) {
    emit({ type: 'toast', payload: { kind: 'error', text: `定时邮件发送失败，将稍后重试：${error instanceof Error ? error.message : String(error)}` } })
    return false
  }
}

async function tick(): Promise<void> {
  const now = Date.now()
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
}

export function startScheduler(): void {
  if (timer) return
  timer = setInterval(() => void tick(), 15_000)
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
