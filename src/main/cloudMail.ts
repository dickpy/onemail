import fs from 'node:fs/promises'
import type { Account, Address, Folder, MessageDetail, MessageSummary, SendRequest } from '../shared/types'
import { getMessage, getMessageSummary, upsertMessage, listMessages, deleteMessages } from './db'
import { mainT } from './i18n'
import { readSecret } from './store'
import { escapeBodyHtml, sanitizeEmailHtml, stripBodyHtml } from './mailBody'

type Row = Record<string, unknown>
type Session = { origin: string; email: string; mailbox: number; token: string }
const invalid = () => new Error(mainT('cloud.invalid'))
const expired = () => new Error(mainT('cloud.expired'))

export function cloudOrigin(value: string): string {
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new Error(mainT('cloud.url')) }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      !['/', '/api', '/api/'].includes(url.pathname)) throw new Error(mainT('cloud.url'))
  return url.origin
}

function session(account: Account): Session {
  const raw = readSecret('account-' + account.id)
  if (!raw || !account.cloudUrl) throw expired()
  let saved: Session
  try { saved = JSON.parse(raw) } catch { throw expired() }
  if (saved.origin !== cloudOrigin(account.cloudUrl) || saved.email !== account.email.toLowerCase() ||
      !saved.token || !Number.isSafeInteger(saved.mailbox)) throw expired()
  return saved
}

async function api<T>(origin: string, route: string, token?: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(origin + '/api/' + route, {
    method, redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  if (res.status === 401 && token) throw expired()
  const json = await res.json().catch(() => null) as {code?: number; message?: string; data?: T} | null
  if (!json?.code) throw invalid()
  if (json.code === 401 && token) throw expired()
  if (!res.ok || json.code !== 200) {
    if (route === 'login') throw new Error(mainT('cloud.login'))
    throw new Error('Cloud Mail · ' + String(json.message || res.status).slice(0,160))
  }
  return json.data as T
}

// Store the scoped user session, never the submitted password or an administrator key.
export async function loginCloud(account: Account, password: string): Promise<string> {
  const origin = cloudOrigin(account.cloudUrl ?? '')
  if (!password) throw new Error(mainT('cloud.login'))
  const email = account.email.trim().toLowerCase()
  const login = await api<{token: string}>(origin, 'login', undefined, 'POST', { email, password })
  if (!login?.token || typeof login.token !== 'string') throw invalid()
  const info = await api<{account: {accountId: number; email: string}}>(origin, 'my/loginUserInfo', login.token)
  const mailbox = info?.account?.accountId
  if (!Number.isSafeInteger(mailbox) || mailbox <= 0 || info.account.email?.toLowerCase() !== email) throw invalid()
  const saved = { origin, email, mailbox, token: login.token }
  await page(saved, 'INBOX', 1)
  return JSON.stringify(saved)
}

export async function testCloudLogin(account: Account, password: string) {
  const temporary: Session = JSON.parse(await loginCloud(account, password))
  // A test should not keep an extra active session on the user's server.
  await api(temporary.origin, 'logout', temporary.token, 'DELETE').catch(() => undefined)
}

function addresses(value: unknown): Address[] {
  if (typeof value === 'string') {
    try { value = JSON.parse(value) } catch { value = [value] }
  }
  if (!Array.isArray(value)) return []
  return value.map(item => ({name: String(item?.name || ''), email: String(typeof item === 'string' ? item : item?.address || item?.email || '')}))
    .filter(item => item.email.includes('@'))
}

function numericId(value: unknown) {
  const id = Number(value)
  if (!Number.isSafeInteger(id) || id < 1) throw invalid()
  return id
}

function summary(account: Account, folderPath: string, row: Row): MessageSummary {
  const uid = numericId(row.emailId)
  const id = account.id + '|' + folderPath + '|' + uid
  const previous = getMessage(id)
  const to = addresses(row.recipient)
  const time = String(row.createTime || '').replace(' ', 'T')
  const date = Date.parse(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(time) ? time + 'Z' : time)
  return {
    id, accountId: account.id, folderPath, uid, remoteId: String(uid),
    messageId: String(row.messageId || previous?.messageId || id),
    subject: String(row.subject || ''), date: Number.isFinite(date) ? date : 0,
    from: { name: String(row.name || ''), email: String(row.sendEmail || row.senderEmail || '') },
    to: to.length ? to : addresses(row.toEmail || account.email), cc: addresses(row.cc),
    snippet: String(row.summary || row.text || '').slice(0,300),
    unread: Number(row.type) === 0 && Number(row.unread) === 0, starred: Boolean(Number(row.isStar ?? row.starId)),
    answered: previous?.answered ?? false, draft: false, hasAttachments: !!previous?.attachments?.length,
    labels: previous?.labels ?? []
  }
}

async function page(s: Session, path: string, size: number, cursor = 0, search = '') {
  const query = new URLSearchParams({
    accountId: String(s.mailbox), allReceive: '0', type: path === 'SENT' ? '1' : '0',
    size: String(size), timeSort: '0', emailId: String(cursor),
    ...(search ? { text: search, searchType: 'subject' } : {})
  })
  const data = await api<{list: Row[]; total?: number}>(s.origin, 'email/list?' + query, s.token)
  if (!Array.isArray(data?.list)) throw invalid()
  return data
}

export async function syncCloudFolder(account: Account, path: string, search = '') {
  if (!['INBOX', 'SENT'].includes(path)) throw new Error(mainT('cloud.unsupported'))
  const saved = session(account)
  const items: MessageSummary[] = []
  let cursor = 0
  let total: number | undefined
  for (let n = 0; n < (search ? 1 : 4); n++) {
    const data = await page(saved, path, 50, cursor, search)
    if (n === 0) total = data.total
    for (const row of data.list) {
      const item = summary(account, path, row)
      if (cursor && item.uid >= cursor) throw invalid()
      cursor = item.uid
      items.push(item)
    }
    if (data.list.length < 50 || (total != null && items.length >= total)) break
  }
  if (!search) {
    const present = new Set(items.map(item => item.id))
    const old = listMessages({accountId:account.id, folderPath:path, limit:-1})
    const missing = old.filter(item => !present.has(item.id) && (items.length === total || (cursor && item.uid >= cursor)))
    if (missing.length) deleteMessages(missing.map(item => item.id))
  }
  for (const item of items) upsertMessage(item)
  return { items, total: total ?? items.length }
}

export async function syncCloud(account: Account, notify: (item: MessageSummary) => void): Promise<Folder[]> {
  const previous = listMessages({ accountId: account.id, folderPath: 'INBOX', limit: 1 })[0]
  const folders: Folder[] = []
  for (const path of ['INBOX', 'SENT']) {
    const { items, total } = await syncCloudFolder(account, path)
    if (path === 'INBOX' && account.lastSyncAt && items[0] && items[0].uid > (previous?.uid ?? 0)) notify(items[0])
    folders.push({ accountId: account.id, path, delimiter: '/', kind: path === 'INBOX' ? 'inbox' : 'sent',
      name: mainT(path === 'INBOX' ? 'cloud.inbox' : 'cloud.sent'), total, unread: items.filter(m => m.unread).length })
  }
  return folders
}

export async function cloudDetail(account: Account, base: MessageSummary): Promise<MessageDetail> {
  const s = session(account)
  const row = await api<Row>(s.origin, 'email/message?emailId=' + numericId(base.remoteId), s.token)
  if (!row || Number(row.accountId) !== s.mailbox || numericId(row.emailId) !== base.uid) throw invalid()
  const html = sanitizeEmailHtml(String(row.content || ''))
  const text = String(row.text || stripBodyHtml(html))
  const attachments = (Array.isArray(row.attList) ? row.attList : []).map(file => ({
    id: String(file.key), filename: String(file.filename || 'attachment'), size: Number(file.size || 0),
    contentType: String(file.mimeType || 'application/octet-stream'), contentId: file.contentId || undefined, inline: Number(file.type) === 1
  }))
  const detail: MessageDetail = {
    ...summary(account, base.folderPath, row), starred: base.starred, bcc: addresses(row.bcc), replyTo: [],
    html: html || '<pre>' + escapeBodyHtml(text) + '</pre>', text, rawHeaders: {}, references: [],
    inReplyTo: String(row.inReplyTo || '') || undefined, attachments, hasAttachments: attachments.length > 0,
    remoteImagesBlocked: true
  }
  upsertMessage(detail, detail)
  return detail
}

export async function cloudAttachment(account: Account, key: string) {
  const s = session(account)
  if (!/^attachments\/[\w.-]+$/.test(key) || key.includes('..')) throw invalid()
  const res = await fetch(s.origin + '/oss/' + key, { redirect: 'error', signal: AbortSignal.timeout(30000) })
  if (!res.ok || res.headers.get('content-type')?.includes('text/html')) throw new Error(mainT('err.attachmentUnreadable'))
  return Buffer.from(await res.arrayBuffer())
}

export async function trashCloud(account: Account, ids: string[]) {
  const s = session(account)
  await api(s.origin, 'email/delete?emailIds=' + ids.map(numericId).join(','), s.token, 'DELETE')
}

export async function cloudFlags(account: Account, ids: string[], flags: {seen?: boolean; flagged?: boolean}) {
  const s = session(account)
  const emailIds = ids.map(numericId)
  if (flags.seen !== undefined) await api(s.origin, 'email/read', s.token, 'PUT', {emailIds, unread: flags.seen ? 1 : 0})
  if (flags.flagged !== undefined) for (const emailId of emailIds) {
    if (flags.flagged) await api(s.origin, 'star/add', s.token, 'POST', {emailId})
    else await api(s.origin, 'star/cancel?emailId=' + emailId, s.token, 'DELETE')
  }
}

export async function sendCloud(account: Account, request: SendRequest, sender: string) {
  const s = session(account)
  if (sender.toLowerCase() !== s.email || request.calendarReply || request.attachments.some(a => a.contentId)) {
    throw new Error(mainT('cloud.unsupported'))
  }
  const source = request.sourceId ? getMessageSummary(request.sourceId) : undefined
  const reply = request.inReplyTo && source?.accountId === account.id && source.remoteId
  const attachments = await Promise.all(request.attachments.map(async file => ({
    filename: file.filename, type: file.contentType, content: (await fs.readFile(file.path)).toString('base64')
  })))
  const result = await api<Row[] | {emails?: Row[]; failedRecipients?: string[]}>(s.origin, 'email/send', s.token, 'POST', {
    accountId: s.mailbox, name: account.fullName || account.displayName, subject: request.subject,
    sendType: reply ? 'reply' : 'send', emailId: reply ? numericId(reply) : undefined,
    receiveEmail: request.to.map(a => a.email), ccEmail: request.cc.map(a => a.email), bccEmail: request.bcc.map(a => a.email),
    text: request.text, content: request.html || '<pre>' + escapeBodyHtml(request.text) + '</pre>', attachments
  })
  const sent = Array.isArray(result) ? result[0] : result?.emails?.[0]
  if (!sent || (!Array.isArray(result) && result.failedRecipients?.length) || Number(sent.status) === 8) throw new Error(mainT('cloud.sendFailed'))
  return String(sent.messageId || sent.emailId || '')
}
