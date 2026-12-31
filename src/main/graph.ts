import { mailFetch } from './mailRoute'
import { syncInvitation } from './invitations'
import type { Account, Address, Attachment, AutoReplySettings, Folder, MessageDetail, MessageSummary } from '../shared/types'
import { validAccessToken } from './oauth'
import { getAccount } from './accounts'
import { messageKey } from './imap'
import { deleteByRemoteIds, getMeta, setMeta, upsertMessage } from './db'
import { applyCategory } from './category'
import { mainT } from './i18n'
import { escapeBodyHtml, sanitizeEmailHtml, stripBodyHtml } from './mailBody'

const BASE = 'https://graph.microsoft.com/v1.0'

async function api(account: Account, path: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const owner = account.sharedMailboxOwnerId ? getAccount(account.sharedMailboxOwnerId) : undefined
  const token = await validAccessToken(owner || account)
  if (account.sharedMailboxOwnerId) path = path.replace(/^\/me(?=\/|\?|$)/, `/users/${encodeURIComponent(account.email)}`)
  const response = await mailFetch(account.mailProxy, `${BASE}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      prefer: 'IdType="ImmutableId"',
      ...(init?.headers ?? {})
    }
  })
  if (!response.ok) {
    const text = await response.text()
    throw new Error(mainT('err.microsoftRequest', { status: response.status, detail: text.slice(0, 400) }))
  }
  if (response.status === 202 || response.status === 204) return {}
  return await response.json() as Record<string, unknown>
}

function hashId(value: string): number {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function address(value: unknown): Address {
  const email = (value as { emailAddress?: { name?: string; address?: string } } | undefined)?.emailAddress
  return { name: email?.name ?? '', email: email?.address ?? '' }
}

function addresses(value: unknown): Address[] {
  if (!Array.isArray(value)) return []
  return value.map(address).filter((item) => item.email)
}

function summaryFromGraph(account: Account, folderPath: string, item: Record<string, unknown>): MessageSummary {
  const id = String(item.id ?? '')
  return applyCategory({
    id: messageKey(account.id, folderPath, hashId(id)),
    accountId: account.id,
    folderPath,
    uid: hashId(id),
    remoteId: id,
    messageId: String(item.internetMessageId ?? ''),
    threadId: String(item.conversationId ?? ''),
    subject: String(item.subject ?? ''),
    from: address(item.from),
    to: addresses(item.toRecipients),
    cc: addresses(item.ccRecipients),
    date: item.receivedDateTime ? Date.parse(String(item.receivedDateTime)) : Date.now(),
    snippet: String(item.bodyPreview ?? ''),
    unread: item.isRead === false,
    starred: (item.flag as { flagStatus?: string } | undefined)?.flagStatus === 'flagged',
    answered: false,
    draft: item.isDraft === true,
    hasAttachments: item.hasAttachments === true,
    attachments: Array.isArray(item.attachments) ? graphAttachments(item.attachments) : undefined,
    labels: Array.isArray(item.categories) ? item.categories.map(String) : [],
    accountColor: account.color,
    accountEmail: account.email
  })
}

export async function listGraphFolders(account: Account): Promise<Folder[]> {
  const json = await api(
    account,
    '/me/mailFolders?$top=100&$select=id,displayName,parentFolderId,childFolderCount,totalItemCount,unreadItemCount'
  )
  const items = (json.value ?? []) as Record<string, unknown>[]
  return items.map((item) => {
    const name = String(item.displayName ?? '')
    const lower = name.toLowerCase()
    const kind = lower === 'inbox' ? 'inbox'
      : /^(sent|sent items)/.test(lower) ? 'sent'
        : /^drafts/.test(lower) ? 'drafts'
          : /^(deleted|trash)/.test(lower) ? 'trash'
            : /^(junk|spam)/.test(lower) ? 'spam'
              : /^archive/.test(lower) ? 'archive' : 'custom'
    return {
      accountId: account.id,
      path: String(item.id ?? ''),
      name,
      delimiter: '/',
      kind,
      total: Number(item.totalItemCount ?? 0),
      unread: Number(item.unreadItemCount ?? 0),
      parentPath: item.parentFolderId ? String(item.parentFolderId) : undefined
    } as Folder
  })
}

export async function testGraphConnection(account: Account): Promise<void> {
  await api(account, '/me/mailFolders?$top=1&$select=id,displayName')
}

const SUMMARY_SELECT = [
  'id',
  'subject',
  'from',
  'toRecipients',
  'ccRecipients',
  'bccRecipients',
  'replyTo',
  'receivedDateTime',
  'isRead',
  'flag',
  'internetMessageId',
  'bodyPreview',
  'hasAttachments',
  'isDraft',
  'categories'
].join(',')

export async function syncGraphFolder(account: Account, folderId: string, limit = 100): Promise<MessageSummary[]> {
  const params = new URLSearchParams({
    '$top': String(limit),
    '$select': SUMMARY_SELECT,
    '$expand': 'attachments($select=id,name,contentType,size,isInline,contentId)',
    '$orderby': 'receivedDateTime desc'
  })
  const json = await api(account, `/me/mailFolders/${encodeURIComponent(folderId)}/messages?${params}`)
  const items = (json.value ?? []) as Record<string, unknown>[]
  return items.map((item) => {
    const summary = summaryFromGraph(account, folderId, item)
    upsertMessage(summary)
    return summary
  })
}

export async function searchGraph(account: Account, query: string, limit = 50): Promise<MessageSummary[]> {
  const params = new URLSearchParams({
    '$search': `"${query.replace(/"/g, '\\"')}"`,
    '$top': String(limit),
    '$select': SUMMARY_SELECT
  })
  const json = await api(account, `/me/messages?${params}`)
  return ((json.value ?? []) as Record<string, unknown>[]).map((item) => {
    const summary = summaryFromGraph(account, 'INBOX', item)
    upsertMessage(summary)
    return summary
  })
}

export async function syncGraphDelta(
  account: Account,
  folderId: string,
  existingDeltaLink?: string
): Promise<{ deltaLink?: string; messages: MessageSummary[]; deleted: number }> {
  let link = existingDeltaLink
  if (!link) {
    const params = new URLSearchParams({ '$select': SUMMARY_SELECT, '$top': '100' })
    link = `/me/mailFolders/${encodeURIComponent(folderId)}/messages/delta?${params}`
  }
  const messages: MessageSummary[] = []
  let deleted = 0
  let next: string | undefined = link
  let deltaLink: string | undefined
  let guard = 0
  while (next && guard < 20) {
    guard += 1
    const json = await api(account, next.startsWith('http') ? next.replace(BASE, '') : next)
    for (const item of (json.value ?? []) as Record<string, unknown>[]) {
      if (item['@removed']) {
        const remoteId = String(item.id ?? '')
        if (remoteId) {
          deleteByRemoteIds(account.id, [remoteId])
          deleted += 1
        }
        continue
      }
      const summary = summaryFromGraph(account, folderId, item)
      upsertMessage(summary)
      messages.push(summary)
    }
    deltaLink = json['@odata.deltaLink'] ? String(json['@odata.deltaLink']) : deltaLink
    next = json['@odata.nextLink'] ? String(json['@odata.nextLink']) : undefined
  }
  if (deltaLink) setMeta(`graph-delta-${account.id}-${folderId}`, deltaLink)
  return { deltaLink, messages, deleted }
}

function graphAttachments(items:Record<string,unknown>[]): Attachment[] {
  return items.map(attachment=>({
    id:String(attachment.id ?? ''),
    filename:String(attachment.name ?? 'attachment'),
    contentType:String(attachment.contentType ?? 'application/octet-stream'),
    size:Number(attachment.size ?? 0),
    contentId:attachment.contentId ? String(attachment.contentId) : undefined,
    inline:attachment.isInline===true
  }))
}

export async function fetchGraphMessage(account: Account, folderPath: string, id: string): Promise<MessageDetail> {
  const params = new URLSearchParams({
    '$select': `${SUMMARY_SELECT},body,internetMessageHeaders`,
    '$expand': 'attachments($select=id,name,contentType,size,isInline,contentId)'
  })
  const item = await api(account, `/me/messages/${encodeURIComponent(id)}?${params}`)
  const summary = summaryFromGraph(account, folderPath, item)
  const body = (item.body ?? {}) as { contentType?: string; content?: string }
  const attachments = summary.attachments || []
  const headerMap: Record<string, string> = {}
  for (const header of (item.internetMessageHeaders ?? []) as { name?: string; value?: string }[]) {
    if (header.name) headerMap[header.name.toLowerCase()] = header.value ?? ''
  }
  const detail: MessageDetail = {
    ...summary,
    bcc: addresses(item.bccRecipients),
    replyTo: addresses(item.replyTo),
    text: body.contentType === 'text' ? String(body.content ?? '') : stripBodyHtml(String(body.content ?? '')),
    html: body.contentType === 'html'
      ? sanitizeEmailHtml(String(body.content ?? ''))
      : `<div style="white-space:pre-wrap">${escapeBodyHtml(String(body.content ?? ''))}</div>`,
    rawHeaders: headerMap,
    attachments,
    inReplyTo: headerMap['in-reply-to'] || undefined,
    references: headerMap.references ? headerMap.references.split(/\s+/) : [],
    listUnsubscribe: headerMap['list-unsubscribe'],
    listUnsubscribePost: headerMap['list-unsubscribe-post'],
    remoteImagesBlocked: true
  }
  const invite=attachments.find(file=>/\.ics$/i.test(file.filename) || file.contentType==='text/calendar')
  if (invite && invite.size<=1000000) {
    detail.calendarText=(await graphDownloadAttachment(account,id,invite.id).catch(()=>undefined))?.toString('utf8')
  }
  upsertMessage(detail, detail)
  syncInvitation(detail)
  return detail
}

export async function graphSetFlags(
  account: Account,
  ids: string[],
  flags: { seen?: boolean; flagged?: boolean }
): Promise<void> {
  for (const id of ids) {
    const body: Record<string, unknown> = {}
    if (flags.seen !== undefined) body.isRead = flags.seen
    if (flags.flagged !== undefined) body.flag = { flagStatus: flags.flagged ? 'flagged' : 'notFlagged' }
    await api(account, `/me/messages/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body)
    })
  }
}

export async function graphMove(account: Account, ids: string[], destinationId: string): Promise<void> {
  for (const id of ids) {
    await api(account, `/me/messages/${encodeURIComponent(id)}/move`, {
      method: 'POST',
      body: JSON.stringify({ destinationId })
    })
  }
}

export async function graphCopy(account: Account, ids: string[], destinationId: string): Promise<void> {
  for (const id of ids) {
    await api(account, `/me/messages/${encodeURIComponent(id)}/copy`, {
      method: 'POST',
      body: JSON.stringify({ destinationId })
    })
  }
}

export async function graphDelete(account: Account, ids: string[]): Promise<void> {
  for (const id of ids) {
    await api(account, `/me/messages/${encodeURIComponent(id)}`, { method: 'DELETE' })
  }
}

export async function graphSend(account: Account, message: Record<string, unknown>): Promise<void> {
  await api(account, '/me/sendMail', {
    method: 'POST',
    body: JSON.stringify({ message, saveToSentItems: true })
  })
}

export async function graphSendMime(account:Account,raw:Buffer) {
  await api(account,'/me/sendMail',{method:'POST',headers:{'content-type':'text/plain'},body:raw.toString('base64')})
}

export async function graphCreateDraft(account: Account, message: Record<string, unknown>): Promise<string> {
  const json = await api(account, '/me/messages', {
    method: 'POST',
    body: JSON.stringify({ ...message, isDraft: true })
  })
  return String(json.id ?? '')
}

export async function graphUpdateDraft(account: Account, id: string, message: Record<string, unknown>): Promise<string> {
  const json = await api(account, `/me/messages/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(message)
  })
  return String(json.id ?? id)
}

export async function graphDownloadAttachment(account: Account, messageId: string, attachmentId: string): Promise<Buffer> {
  const json = await api(account, `/me/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`)
  return Buffer.from(String(json.contentBytes ?? ''), 'base64')
}

export async function graphRawMessage(account: Account, messageId: string): Promise<Buffer> {
  const token = await validAccessToken(account)
  const response = await mailFetch(account.mailProxy, `${BASE}/me/messages/${encodeURIComponent(messageId)}/$value`, {
    headers: { authorization: `Bearer ${token}` }
  })
  if (!response.ok) throw new Error(mainT('err.microsoftStatus', { status: response.status }))
  return Buffer.from(await response.arrayBuffer())
}

export async function graphCreateFolder(account: Account, displayName: string): Promise<string> {
  const json = await api(account, '/me/mailFolders', {
    method: 'POST',
    body: JSON.stringify({ displayName })
  })
  return String(json.id ?? '')
}

export async function graphRenameFolder(account: Account, folderId: string, displayName: string): Promise<void> {
  await api(account, `/me/mailFolders/${encodeURIComponent(folderId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ displayName })
  })
}

export async function graphDeleteFolder(account: Account, folderId: string): Promise<void> {
  await api(account, `/me/mailFolders/${encodeURIComponent(folderId)}`, { method: 'DELETE' })
}

export async function graphGetAutoReply(account: Account): Promise<AutoReplySettings> {
  const json = await api(account, '/me/mailboxSettings?$select=automaticRepliesSetting')
  const setting = (json.automaticRepliesSetting || {}) as Record<string, unknown>
  const scheduledStart = setting.scheduledStartDateTime as { dateTime?: string } | undefined
  const scheduledEnd = setting.scheduledEndDateTime as { dateTime?: string } | undefined
  return {
    status: ['alwaysEnabled', 'scheduled'].includes(String(setting.status)) ? String(setting.status) as AutoReplySettings['status'] : 'disabled',
    externalAudience: ['none', 'contactsOnly', 'all'].includes(String(setting.externalAudience)) ? String(setting.externalAudience) as AutoReplySettings['externalAudience'] : 'none',
    internalReplyMessage: String(setting.internalReplyMessage || ''),
    externalReplyMessage: String(setting.externalReplyMessage || ''),
    scheduledStartDateTime: scheduledStart?.dateTime,
    scheduledEndDateTime: scheduledEnd?.dateTime
  }
}

export async function graphSetAutoReply(account: Account, config: AutoReplySettings): Promise<AutoReplySettings> {
  const dateTime = (value?: string) => value ? {
    dateTime: new Date(value).toISOString().replace(/\.\d{3}Z$/, ''),
    timeZone: 'UTC'
  } : undefined
  const setting = {
    status: config.status,
    externalAudience: config.externalAudience,
    internalReplyMessage: config.internalReplyMessage,
    externalReplyMessage: config.externalReplyMessage,
    ...(config.status === 'scheduled' ? {
      scheduledStartDateTime: dateTime(config.scheduledStartDateTime),
      scheduledEndDateTime: dateTime(config.scheduledEndDateTime)
    } : {})
  }
  await api(account, '/me/mailboxSettings', { method: 'PATCH', body: JSON.stringify({ automaticRepliesSetting: setting }) })
  return { ...config, scheduledStartDateTime: dateTime(config.scheduledStartDateTime)?.dateTime, scheduledEndDateTime: dateTime(config.scheduledEndDateTime)?.dateTime }
}

export async function graphProbeSharedMailbox(owner: Account, email: string): Promise<void> {
  const probe: Account = { ...owner, email, sharedMailboxOwnerId: owner.id }
  await api(probe, '/me/mailFolders?$top=1&$select=id,displayName')
}
