import { syncInvitation } from './invitations'
import crypto from 'node:crypto'
import type { Account, Address, Attachment, Folder, MessageDetail, MessageSummary } from '../shared/types'
import { validAccessToken } from './oauth'
import { messageKey } from './imap'
import { deleteByRemoteIds, getMeta, setMeta, upsertMessage } from './db'
import { applyCategory } from './category'
import { mainT } from './i18n'

const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me/'

async function api(account: Account, path: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const token = await validAccessToken(account)
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      ...(init?.headers ?? {})
    }
  })
  if (!response.ok) {
    const text = await response.text()
    throw new Error(mainT('err.googleRequest', { status: response.status, detail: text.slice(0, 400) }))
  }
  return await response.json() as Record<string, unknown>
}

function header(headers: { name?: string; value?: string }[] | undefined, name: string): string {
  return headers?.find((item) => item.name?.toLowerCase() === name.toLowerCase())?.value ?? ''
}

function parseAddress(value: string): Address[] {
  if (!value) return []
  return value.split(',').map((part) => {
    const match = part.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>/)
    if (match) return { name: match[1].trim(), email: match[2].trim() }
    return { name: '', email: part.trim() }
  })
}

function decodeBase64Url(data?: string): Buffer {
  if (!data) return Buffer.alloc(0)
  return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
}

interface GmailPart {
  partId?: string
  mimeType?: string
  filename?: string
  headers?: { name?: string; value?: string }[]
  body?: { attachmentId?: string; size?: number; data?: string }
  parts?: GmailPart[]
}

function collectBodies(part: GmailPart | undefined, out: { html?: string; text?: string; attachments: GmailPart[] }): void {
  if (!part) return
  if (part.mimeType === 'text/html' && part.body?.data) out.html = decodeBase64Url(part.body.data).toString('utf8')
  if (part.mimeType === 'text/plain' && part.body?.data) out.text = decodeBase64Url(part.body.data).toString('utf8')
  if (part.filename || part.body?.attachmentId || part.mimeType==='text/calendar') out.attachments.push(part)
  for (const child of part.parts ?? []) collectBodies(child, out)
}

// Include MIME part descriptors without downloading encoded bodies during list sync.
const partFields = 'partId,mimeType,filename,headers,body(attachmentId,size)'
const partTree = Array.from({length:4}).reduce<string>(tree=>`${partFields},parts(${tree})`,partFields)
const summaryFields = new URLSearchParams({
  format:'full',
  fields:`id,threadId,labelIds,snippet,internalDate,sizeEstimate,payload(${partTree})`
})

function gmailAttachments(parts:GmailPart[]): Attachment[] {
  return parts.flatMap(part=>part.body?.attachmentId ? [{
    id:part.body.attachmentId, filename:part.filename || 'attachment', size:part.body.size ?? 0,
    contentType:part.mimeType || 'application/octet-stream',
    contentId:header(part.headers,'Content-ID').replace(/^<|>$/g,'') || undefined,
    inline:/^inline/i.test(header(part.headers,'Content-Disposition')) ||
      !!header(part.headers,'Content-ID') && !!part.mimeType?.startsWith('image/')
  }] : [])
}

function summaryFromGmail(account: Account, folderPath: string, item: Record<string, unknown>): MessageSummary {
  const payload = (item.payload ?? {}) as GmailPart
  const headers = payload.headers
  const from = parseAddress(header(headers, 'From'))[0] ?? { name: '', email: '' }
  const dateHeader = header(headers, 'Date')
  const internal = Number(item.internalDate ?? Date.now())
  const labels = (item.labelIds as string[] | undefined) ?? []
  const bodies: { html?: string; text?: string; attachments: GmailPart[] } = { attachments: [] }
  collectBodies(payload, bodies)
  const remoteId = String(item.id ?? '')
  const attachments = gmailAttachments(bodies.attachments)
  const summary: MessageSummary = {
    id: messageKey(account.id, folderPath, hashId(remoteId)),
    accountId: account.id,
    folderPath,
    uid: hashId(remoteId),
    remoteId,
    messageId: header(headers, 'Message-ID'),
    threadId: item.threadId ? String(item.threadId) : undefined,
    subject: header(headers, 'Subject'),
    from,
    to: parseAddress(header(headers, 'To')),
    cc: parseAddress(header(headers, 'Cc')),
    date: Number.isFinite(internal) ? internal : Date.parse(dateHeader) || Date.now(),
    snippet: String(item.snippet ?? ''),
    unread: labels.includes('UNREAD'),
    starred: labels.includes('STARRED'),
    answered: false,
    draft: labels.includes('DRAFT'),
    hasAttachments: attachments.some(file=>!file.inline),
    attachments,
    labels: labels.filter((label) => label.startsWith('Label_') || !['INBOX', 'UNREAD', 'STARRED', 'SENT', 'DRAFT', 'TRASH', 'SPAM', 'IMPORTANT'].includes(label)),
    listUnsubscribe: header(headers, 'List-Unsubscribe') || undefined,
    size: Number(item.sizeEstimate ?? 0),
    accountColor: account.color,
    accountEmail: account.email
  }
  return applyCategory(summary)
}

function hashId(value: string): number {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export async function listGmailFolders(account: Account): Promise<Folder[]> {
  const json = await api(account, 'labels')
  const labels = (json.labels ?? []) as { id?: string; name?: string; type?: string; messagesTotal?: number; messagesUnread?: number }[]
  return labels.map((label) => {
    const name = label.name ?? label.id ?? ''
    const kind = label.id === 'INBOX' ? 'inbox'
      : label.id === 'SENT' ? 'sent'
        : label.id === 'DRAFT' ? 'drafts'
          : label.id === 'TRASH' ? 'trash'
            : label.id === 'SPAM' ? 'spam'
              : label.id === 'STARRED' ? 'flagged'
                : label.id === 'IMPORTANT' ? 'archive' : 'custom'
    return {
      accountId: account.id,
      path: label.id ?? name,
      name,
      delimiter: '/',
      kind,
      specialUse: label.id,
      total: label.messagesTotal ?? 0,
      unread: label.messagesUnread ?? 0
    } as Folder
  })
}

export async function testGmailConnection(account: Account): Promise<void> {
  await api(account, 'profile')
}

export async function syncGmailFolder(account: Account, labelId: string, limit = 100): Promise<MessageSummary[]> {
  const params = new URLSearchParams({ maxResults: String(limit) })
  if (labelId) params.set('labelIds', labelId)
  const list = await api(account, `messages?${params}`)
  const ids = ((list.messages ?? []) as { id?: string }[]).map((item) => item.id).filter(Boolean) as string[]
  const summaries: MessageSummary[] = []
  for (const id of ids) {
    try {
      const item = await api(account, `messages/${id}?${summaryFields}`)
      const summary = summaryFromGmail(account, labelId, item)
      summaries.push(summary)
      upsertMessage(summary)
    } catch (error) {
      console.error('[gmail message]', error)
    }
  }
  return summaries
}

export async function searchGmail(account: Account, query: string, limit = 50): Promise<MessageSummary[]> {
  const params = new URLSearchParams({ maxResults: String(limit), q: query })
  const list = await api(account, `messages?${params}`)
  const ids = ((list.messages ?? []) as { id?: string }[]).map((item) => item.id).filter(Boolean) as string[]
  const summaries: MessageSummary[] = []
  for (const id of ids) {
    const item = await api(account, `messages/${id}?${summaryFields}`)
    const summary = summaryFromGmail(account, 'INBOX', item)
    summaries.push(summary)
    upsertMessage(summary)
  }
  return summaries
}

export async function gmailHistory(account: Account): Promise<string | undefined> {
  const json = await api(account, 'profile')
  return json.historyId ? String(json.historyId) : undefined
}

export async function syncGmailIncremental(
  account: Account,
  startHistoryId: string,
  folderPath = 'INBOX'
): Promise<{ historyId?: string; added: MessageSummary[]; deleted: number }> {
  const params = new URLSearchParams({
    startHistoryId,
    historyTypes: 'messageAdded,messageDeleted,labelAdded,labelRemoved',
    maxResults: '500'
  })
  const json = await api(account, `history?${params}`)
  const addedIds = new Set<string>()
  const deletedIds = new Set<string>()
  for (const item of (json.history ?? []) as Record<string, unknown>[]) {
    for (const entry of (item.messagesAdded ?? []) as { message?: { id?: string } }[]) {
      if (entry.message?.id) addedIds.add(entry.message.id)
    }
    for (const entry of (item.messagesDeleted ?? []) as { message?: { id?: string } }[]) {
      if (entry.message?.id) deletedIds.add(entry.message.id)
    }
  }
  const added: MessageSummary[] = []
  for (const id of addedIds) {
    try {
      const item = await api(account, `messages/${id}?${summaryFields}`)
      const summary = summaryFromGmail(account, folderPath, item)
      upsertMessage(summary)
      added.push(summary)
    } catch (error) {
      console.error('[gmail history message]', error)
    }
  }
  deleteByRemoteIds(account.id, [...deletedIds])
  const nextHistory = json.historyId ? String(json.historyId) : startHistoryId
  setMeta(`gmail-history-${account.id}`, nextHistory)
  return { historyId: nextHistory, added, deleted: deletedIds.size }
}

export async function fetchGmailMessage(account: Account, folderPath: string, id: string): Promise<MessageDetail> {
  const item = await api(account, `messages/${id}?format=full`)
  const summary = summaryFromGmail(account, folderPath, item)
  const payload = (item.payload ?? {}) as GmailPart
  const bodies: { html?: string; text?: string; attachments: GmailPart[] } = { attachments: [] }
  collectBodies(payload, bodies)
  const attachments = summary.attachments || []
  let calendarText:string|undefined
  for (const part of bodies.attachments) {
    if (part.mimeType==='text/calendar' || /\.ics$/i.test(part.filename || '')) {
      if (part.body?.data) calendarText=decodeBase64Url(part.body.data).toString('utf8')
      else if (part.body?.attachmentId && (part.body.size ?? 0)<=1000000) {
        calendarText=(await gmailDownloadAttachment(account,id,part.body.attachmentId).catch(()=>undefined))?.toString('utf8')
      }
    }
  }
  const headers: Record<string, string> = {}
  for (const headerItem of payload.headers ?? []) {
    if (headerItem.name) headers[headerItem.name.toLowerCase()] = headerItem.value ?? ''
  }
  const detail: MessageDetail = {
    ...summary,
    bcc: [],
    replyTo: parseAddress(header(payload.headers, 'Reply-To')),
    text: bodies.text ?? '',
    html: bodies.html ?? `<div style="white-space:pre-wrap">${escapeHtml(bodies.text ?? '')}</div>`,
    rawHeaders: headers,
    calendarText,
    attachments,
    inReplyTo: header(payload.headers, 'In-Reply-To') || undefined,
    references: header(payload.headers, 'References') ? header(payload.headers, 'References').split(/\s+/) : [],
    listUnsubscribe: headers['list-unsubscribe'],
    listUnsubscribePost: headers['list-unsubscribe-post'],
    remoteImagesBlocked: true
  }
  upsertMessage(detail, detail)
  syncInvitation(detail)
  return detail
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export async function gmailSetFlags(
  account: Account,
  folderPath: string,
  ids: string[],
  flags: { seen?: boolean; flagged?: boolean; answered?: boolean }
): Promise<void> {
  const add: string[] = []
  const remove: string[] = []
  if (flags.seen !== undefined) (flags.seen ? remove : add).push('UNREAD')
  if (flags.flagged !== undefined) (flags.flagged ? add : remove).push('STARRED')
  const body: Record<string, unknown> = { ids, addLabelIds: add, removeLabelIds: remove }
  await api(account, 'messages/batchModify', { method: 'POST', body: JSON.stringify(body) })
}

export async function gmailCreateLabel(account: Account, name: string): Promise<string> {
  const json = await api(account, 'labels', {
    method: 'POST',
    body: JSON.stringify({
      name: `onemail/${name}`,
      labelListVisibility: 'labelShow',
      messageListVisibility: 'show'
    })
  })
    return String(json.id ?? `onemail/${name}`)
}

export async function gmailRenameLabel(account: Account, id: string, name: string): Promise<void> {
  await api(account, `labels/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ name })
  })
}

export async function gmailDeleteLabel(account: Account, id: string): Promise<void> {
  await api(account, `labels/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function gmailModify(account: Account, ids: string[], add: string[], remove: string[]): Promise<void> {
  await api(account, 'messages/batchModify', {
    method: 'POST',
    body: JSON.stringify({ ids, addLabelIds: add, removeLabelIds: remove })
  })
}

export async function gmailDelete(account: Account, ids: string[]): Promise<void> {
  await api(account, 'messages/batchDelete', { method: 'POST', body: JSON.stringify({ ids }) })
}

export async function gmailSend(account: Account, raw: Buffer): Promise<string> {
  const body = JSON.stringify({ raw: raw.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') })
  const json = await api(account, 'messages/send', { method: 'POST', body })
  return String(json.id ?? '')
}

export async function gmailDownloadAttachment(account: Account, messageId: string, attachmentId: string): Promise<Buffer> {
  const json = await api(account, `messages/${messageId}/attachments/${attachmentId}`)
  return decodeBase64Url(String(json.data ?? ''))
}

export async function gmailRawMessage(account: Account, messageId: string): Promise<Buffer> {
  const json = await api(account, `messages/${encodeURIComponent(messageId)}?format=raw`)
  return decodeBase64Url(String(json.raw ?? ''))
}

export async function gmailCreateDraft(account: Account, raw: Buffer): Promise<string> {
  const body = JSON.stringify({
    message: { raw: raw.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
  })
  const json = await api(account, 'drafts', { method: 'POST', body })
  return String(json.id ?? '')
}

export async function gmailUpdateDraft(account: Account, id: string, raw: Buffer): Promise<string> {
  const body = JSON.stringify({
    message: { raw: raw.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
  })
  const json = await api(account, `drafts/${encodeURIComponent(id)}`, { method: 'PUT', body })
  return String(json.id ?? id)
}

export async function gmailDeleteDraft(account: Account, id: string): Promise<void> {
  await api(account, `drafts/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export function gmailAttachmentId(messageId: string, attachmentId: string): string {
  return crypto.createHash('sha1').update(`${messageId}:${attachmentId}`).digest('hex')
}
