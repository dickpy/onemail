import { syncInvitation } from './invitations'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { app } from 'electron'
import { ImapFlow, type FetchMessageObject, type ListResponse, type MessageAddressObject } from 'imapflow'
import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser'
import sanitizeHtml from 'sanitize-html'
import type {
  Account,
  Address,
  Attachment,
  Folder,
  FolderKind,
  MessageDetail,
  MessageSummary
} from '../shared/types'
import { accountSecret, getAccount } from './accounts'
import { getMessageSummary, getMeta, setMessageFlags, setMeta, upsertMessage, knownUids, resetMailbox } from './db'
import { currentText } from '../shared/mailTasks'
import { applyCategory } from './category'
import { getLabels } from './folders'
import { mainT } from './i18n'
import { getSettings } from './store'

const clients = new Map<string, ImapFlow>()
const idlers = new Map<string, AbortController>()
const idleClients = new Map<string, ImapFlow>()

export function messageKey(accountId: string, folderPath: string, uid: number): string {
  return `${accountId}|${folderPath}|${uid}`
}

function imapMessageKey(accountId:string, folderPath:string, uid:number) {
  const generation = getMeta(`imap-generation-${accountId}-${folderPath}`)
  return messageKey(accountId,folderPath,uid) + (generation ? `#${generation}` : '')
}

export function parseMessageKey(id: string): { accountId: string; folderPath: string; uid: number } | null {
  const last = id.lastIndexOf('|')
  const first = id.indexOf('|')
  if (last <= first) return null
  return {
    accountId: id.slice(0, first),
    folderPath: id.slice(first + 1, last),
    uid: Number(id.slice(last + 1).split('#')[0])
  }
}

function addressList(address: AddressObject | AddressObject[] | undefined): Address[] {
  if (!address) return []
  const values = Array.isArray(address) ? address : [address]
  const out: Address[] = []
  for (const item of values) {
    for (const entry of item.value ?? []) {
      out.push({ name: entry.name ?? '', email: entry.address ?? '' })
    }
  }
  return out
}

function firstAddress(address: AddressObject | AddressObject[] | undefined): Address {
  return addressList(address)[0] ?? { name: '', email: '' }
}

function messageAddressList(address: MessageAddressObject[] | undefined): Address[] {
  return (address ?? []).map((entry) => ({ name: entry.name ?? '', email: entry.address ?? '' }))
}

function firstMessageAddress(address: MessageAddressObject[] | undefined): Address {
  return messageAddressList(address)[0] ?? { name: '', email: '' }
}

async function createClient(account: Account): Promise<ImapFlow> {
  const secret = accountSecret(account)
  const auth = typeof secret === 'string'
    ? { user: account.imap.username ?? account.email, pass: secret }
    : { user: secret.user, accessToken: secret.accessToken }
  const client = new ImapFlow({
    host: account.imap.host,
    port: account.imap.port,
    secure: account.imap.secure,
    auth,
    logger: false,
    clientInfo: { name: 'onemail', version: app.getVersion(), vendor: 'onemail' },
    tls: {
      minVersion: 'TLSv1.2',
      servername: account.imap.host
    },
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 120_000,
    disableAutoIdle: true
  })
  client.on('error', (error) => {
    console.error(`[imap ${account.email}]`, error)
  })
  await client.connect()
  return client
}

export async function connect(account: Account): Promise<ImapFlow> {
  const existing = clients.get(account.id)
  if (existing && existing.usable) return existing
  if (existing) {
    try {
      await existing.logout()
    } catch {
      // ignored
    }
    clients.delete(account.id)
  }
  const client = await createClient(account)
  clients.set(account.id, client)
  return client
}

export async function stopIdle(accountId: string): Promise<void> {
  idlers.get(accountId)?.abort()
  idlers.delete(accountId)
  const idleClient = idleClients.get(accountId)
  idleClients.delete(accountId)
  if (idleClient) {
    try {
      await idleClient.logout()
    } catch {
      // ignored
    }
  }
}

export async function disconnect(accountId: string): Promise<void> {
  await stopIdle(accountId)
  const client = clients.get(accountId)
  clients.delete(accountId)
  if (client) {
    try {
      await client.logout()
    } catch {
      // ignored
    }
  }
}

function classifyFolder(item: ListResponse): FolderKind {
  const special = (item.specialUse ?? '').toLowerCase()
  if (special.includes('\\inbox')) return 'inbox'
  if (special.includes('\\sent')) return 'sent'
  if (special.includes('\\draft')) return 'drafts'
  if (special.includes('\\trash')) return 'trash'
  if (special.includes('\\junk') || special.includes('\\spam')) return 'spam'
  if (special.includes('\\archive') || special.includes('\\all')) return 'archive'
  if (special.includes('\\flagged')) return 'flagged'
  const name = item.name.toLowerCase()
  if (name === 'inbox') return 'inbox'
  if (/^(sent|sent items|sent mail|已发送)/.test(name)) return 'sent'
  if (/^(drafts|草稿)/.test(name)) return 'drafts'
  if (/^(trash|deleted|deleted items|已删除)/.test(name)) return 'trash'
  if (/^(spam|junk|垃圾)/.test(name)) return 'spam'
  if (/^(archive|all mail|归档)/.test(name)) return 'archive'
  return 'custom'
}

export async function listFolders(account: Account): Promise<Folder[]> {
  const client = await connect(account)
  const list = await client.list()
  const folders: Folder[] = []
  for (const item of list) {
    if (item.flags?.has('\\Noselect')) continue
    let total = 0
    let unread = 0
    try {
      const status = await client.status(item.path, { messages: true, unseen: true })
      if (status) {
        total = status.messages ?? 0
        unread = status.unseen ?? 0
      }
    } catch {
      // some servers do not allow STATUS on every folder
    }
    folders.push({
      accountId: account.id,
      path: item.path,
      name: item.name,
      delimiter: item.delimiter ?? '/',
      kind: classifyFolder(item),
      specialUse: item.specialUse,
      total,
      unread,
      parentPath: item.parentPath
    })
  }
  return folders
}

function summaryFromFetch(
  account: Account,
  folderPath: string,
  message: FetchMessageObject,
  category?: string
): MessageSummary {
  const envelope = message.envelope
  const flags = message.flags ?? new Set<string>()
  const id = imapMessageKey(account.id, folderPath, message.uid)
  const existing = getMessageSummary(id)
  const envelopeDate = envelope?.date ? new Date(envelope.date).getTime() : Number.NaN
  const internalDate = message.internalDate ? new Date(message.internalDate).getTime() : Number.NaN
  const date = Number.isFinite(envelopeDate)
    ? envelopeDate
    : Number.isFinite(internalDate)
      ? internalDate
      : Date.now()
  const attachments = attachmentParts(message.bodyStructure)
  return applyCategory({
    id,
    accountId: account.id,
    folderPath,
    uid: message.uid,
    messageId: envelope?.messageId ?? '',
    threadId: envelope?.inReplyTo ?? undefined,
    subject: envelope?.subject ?? '',
    from: firstMessageAddress(envelope?.from),
    to: messageAddressList(envelope?.to),
    cc: messageAddressList(envelope?.cc),
    date,
    snippet: existing?.snippet || '',
    unread: !flags.has('\\Seen'),
    starred: flags.has('\\Flagged'),
    answered: flags.has('\\Answered'),
    draft: flags.has('\\Draft'),
    hasAttachments: attachments.length>0 || !!existing?.hasAttachments,
    attachments,
    labels: mergeLabels(existing?.labels, labelsFromFlags(account, flags)),
    category,
    size: message.size,
    accountColor: account.color,
    accountEmail: account.email
  })
}

function labelsFromFlags(account: Account, flags: Set<string>): string[] {
  const known = new Map(getLabels(account.id).map((label) => [label.serverName.toLowerCase(), label.name]))
  const labels: string[] = []
  for (const flag of flags) {
    if (flag.startsWith('\\')) continue
    const name = known.get(flag.toLowerCase()) ?? decodeLabelKeyword(flag)
    if (name && !labels.includes(name)) labels.push(name)
  }
  return labels
}

function decodeLabelKeyword(keyword: string): string | undefined {
  const prefix = /^\$onemail_/i.exec(keyword)?.[0]
  if (!prefix) return undefined
  const hex = keyword.slice(prefix.length)
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return undefined
  return Buffer.from(hex, 'hex').toString('utf8')
}

function mergeLabels(existing: string[] | undefined, incoming: string[]): string[] {
  return [...new Set([...(existing ?? []), ...incoming])]
}

function attachmentParts(node:FetchMessageObject['bodyStructure']):Attachment[] {
  if (!node) return []
  if (node.childNodes?.length) return node.childNodes.flatMap(attachmentParts)
  const filename=node.dispositionParameters?.filename || node.parameters?.name
  if (node.disposition==='inline' || !filename && node.disposition!=='attachment') return []
  return [{id:`part:${node.part || '1'}`,filename:filename || 'attachment',contentType:node.type,size:node.size || 0}]
}

export async function downloadPart(account:Account,mail:MessageDetail,part:string) {
  const client=await connect(account)
  const lock=await client.getMailboxLock(mail.folderPath)
  try {
    const result=await client.download(String(mail.uid),part.slice(5),{uid:true})
    if (!result.content) throw new Error(mainT('err.attachmentUnreadable'))
    const chunks:Buffer[]=[]
    for await (const chunk of result.content) chunks.push(Buffer.from(chunk))
    return Buffer.concat(chunks)
  } finally { lock.release() }
}

async function fetchByUid(client: ImapFlow, uids: number[]): Promise<FetchMessageObject[]> {
  const messages: FetchMessageObject[] = []
  const batchSize = 200
  for (let index = 0; index < uids.length; index += batchSize) {
    const range = uids.slice(index, index + batchSize).join(',')
    if (!range) continue
    for await (const message of client.fetch(range, {
      uid: true,
      envelope: true,
      internalDate: true,
      flags: true,
      bodyStructure: true,
      size: true
    }, { uid: true })) {
      messages.push(message)
    }
  }
  return messages
}

async function fillPreviews(client: ImapFlow, summaries: MessageSummary[]) {
  const pending = summaries.filter(mail => !mail.snippet && !mail.draft).slice(0,60)
  if (!pending.length) return
  const byUid = new Map(pending.map(item => [item.uid, item]))
  try {
    const range = pending.map(item => item.uid).join(',')
    for await (const part of client.fetch(range,{uid:true, source:{start:0,maxLength:24576}},{uid:true})) {
      const item = byUid.get(part.uid)
      if (!item || !part.source) continue
      const parsed = await simpleParser(part.source, {skipImageLinks:true, skipTextToHtml:true}).catch(()=>undefined)
      if (parsed?.text) item.snippet = currentText(parsed.text).replace(/\s+/g,' ').slice(0,500)
    }
  } catch (error) {
    console.warn('[imap preview]',error instanceof Error ? error.message : String(error))
  }
}

async function recentUids(client: ImapFlow, limit: number, windowDays = 60): Promise<number[]> {
  const since = new Date(Date.now() - Math.max(7, windowDays) * 24 * 3600 * 1000)
  const result = await client.search({ since }, { uid: true })
  const matched = Array.isArray(result) ? result : []
  return limit ? matched.slice(-limit) : matched
}

function uidMetaKey(accountId: string, folderPath: string): string {
  return `imap-uid-${accountId}-${folderPath}`
}

function uidValidityMetaKey(accountId: string, folderPath: string): string {
  return `imap-uidvalidity-${accountId}-${folderPath}`
}

export async function syncFolder(
  account: Account,
  folderPath: string,
  limit = 250,
  onNew?: (message: MessageSummary) => void,
  refreshRecent = true,
  windowDays = 60,
  previews = true
): Promise<MessageSummary[]> {
  const client = await connect(account)
  const lock = await client.getMailboxLock(folderPath)
  const summaries: MessageSummary[] = []
  try {
    if (!client.mailbox) return summaries
    const exists = Number(client.mailbox.exists ?? 0)
    const uidValidity = String(client.mailbox.uidValidity ?? '')
    const storedValidity = getMeta(uidValidityMetaKey(account.id, folderPath))
    const validityChanged = Boolean(storedValidity && uidValidity && storedValidity !== uidValidity)
    if (validityChanged) resetMailbox(account.id, folderPath, uidValidity)
    if (!exists) {
      const lastUid = String(Math.max(0, Number(client.mailbox.uidNext ?? 1) - 1))
      if (uidValidity && getMeta(uidValidityMetaKey(account.id, folderPath)) !== uidValidity) {
        setMeta(uidValidityMetaKey(account.id, folderPath), uidValidity)
      }
      if (getMeta(uidMetaKey(account.id, folderPath)) !== lastUid) {
        setMeta(uidMetaKey(account.id, folderPath), lastUid)
      }
      return summaries
    }
    const uidNext = Number(client.mailbox.uidNext ?? exists + 1)
    const storedLast = Number(getMeta(uidMetaKey(account.id, folderPath)) ?? 0)
    const reset = !storedValidity || !storedLast || validityChanged || storedLast >= uidNext
    let messages: FetchMessageObject[] = []
    if (refreshRecent || reset) {
      const uids = await recentUids(client, 0, windowDays)
      const known = reset ? new Set<number>() : knownUids(account.id,folderPath)
      const pending=uids.filter((uid,index)=>!known.has(uid) || index>=uids.length-80).reverse()
      for (let index=0;index<pending.length;index+=200) {
        const descriptors=await fetchByUid(client,pending.slice(index,index+200))
        const batch = descriptors.map(item => summaryFromFetch(account,folderPath,item)).sort((a,b)=>b.uid-a.uid)
        if (!index && previews) await fillPreviews(client,batch)
        for (const summary of batch) {
          if (upsertMessage(summary) && !reset && summary.uid>storedLast) onNew?.(summary)
          if (summaries.length<limit) summaries.push(summary)
        }
      }
    } else {
      if (uidNext > storedLast + 1) {
        for await (const message of client.fetch(`${storedLast + 1}:*`, {
          uid: true,
          envelope: true,
          internalDate: true,
          flags: true,
          bodyStructure: true,
          size: true
        }, { uid: true })) {
          messages.push(message)
        }
      }
    }
    const collected = messages
      .map((message) => summaryFromFetch(account, folderPath, message))
      .sort((left, right) => right.date - left.date)
    const seen = new Set<number>()
    await fillPreviews(client,collected)
    for (const summary of collected) {
      if (seen.has(summary.uid)) continue
      seen.add(summary.uid)
      summaries.push(summary)
      if (upsertMessage(summary) && !reset) onNew?.(summary)
    }
    if (uidValidity && storedValidity !== uidValidity) {
      setMeta(uidValidityMetaKey(account.id, folderPath), uidValidity)
    }
    const highestFetched = collected.reduce((highest,item)=>Math.max(highest,item.uid),reset?0:storedLast)
    const nextLastUid = String(Math.max(highestFetched,uidNext-1))
    if (getMeta(uidMetaKey(account.id, folderPath)) !== nextLastUid) {
      setMeta(uidMetaKey(account.id, folderPath), nextLastUid)
    }
  } finally {
    lock.release()
  }
  return summaries.sort((left,right)=>right.date-left.date).slice(0,limit)
}

export async function syncAllFolders(account: Account, onNew?: (message: MessageSummary) => void, windowDays = 60) {
  const folders = await listFolders(account)
  const folderSync = getSettings().folderSync || {}
  const preferred = folders
    .filter((folder) => ['inbox', 'sent', 'drafts', 'spam', 'trash', 'archive', 'custom'].includes(folder.kind) &&
      (['inbox', 'sent', 'drafts'].includes(folder.kind) || folderSync[`${account.id}:${folder.path}`] !== false))
    .sort((left, right) => (left.kind === 'inbox' ? -1 : right.kind === 'inbox' ? 1 : 0))
  const errors:string[]=[]
  for (const folder of preferred) {
    try {
      await syncFolder(account, folder.path, folder.kind === 'inbox' ? 500 : 250, folder.kind === 'inbox' ? onNew : undefined, true, windowDays, ['sent','inbox'].includes(folder.kind))
    } catch (error) {
      errors.push(`${folder.name} · ${error instanceof Error?error.message:String(error)}`)
    }
  }
  return {folders,errors}
}

export async function searchImap(account: Account, text: string, limit = 50): Promise<MessageSummary[]> {
  const query = text.trim()
  if (!query) return []
  const client = await connect(account)
  const folders = await listFolders(account)
  const preferred = folders
    .filter((folder) => ['inbox', 'sent', 'archive', 'custom'].includes(folder.kind))
    .sort((left, right) => (left.kind === 'inbox' ? -1 : right.kind === 'inbox' ? 1 : 0))
  const errors:string[]=[]
  const results: MessageSummary[] = []
  const seen = new Set<string>()
  for (const folder of preferred) {
    if (results.length >= limit) break
    const lock = await client.getMailboxLock(folder.path)
    try {
      const ids = await client.search({
        or: [
          { subject: query },
          { from: query },
          { body: query }
        ]
      }, { uid: true })
      const uids = (Array.isArray(ids) ? ids : []).slice(-Math.max(1, limit - results.length))
      const messages = uids.length ? await fetchByUid(client, uids) : []
      for (const message of messages) {
        const summary = summaryFromFetch(account, folder.path, message)
        if (seen.has(summary.id)) continue
        seen.add(summary.id)
        upsertMessage(summary)
        results.push(summary)
      }
    } catch (error) {
      errors.push(`${folder.name} · ${error instanceof Error?error.message:String(error)}`)
    } finally {
      lock.release()
    }
  }
  if (errors.length && !results.length) throw new Error(errors.join('\n'))
  return results.sort((left, right) => right.date - left.date).slice(0, limit)
}

function safeFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 180) || 'attachment'
}

async function saveAttachment(content: Buffer, filename: string, messageId: string): Promise<string> {
  const dir = path.join(app.getPath('userData'), 'attachments', crypto.createHash('sha1').update(messageId).digest('hex'))
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `${crypto.randomUUID()}-${safeFilename(filename)}`)
  fs.writeFileSync(file, content)
  return file
}

function sanitizeMessageHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['html', 'head', 'body', 'style', 'font', 'center']),
    allowedAttributes: {
      '*': ['style', 'class', 'id', 'title', 'align', 'dir', 'lang', 'width', 'height', 'bgcolor', 'color', 'face'],
      a: ['href', 'name', 'target', 'rel'],
      img: ['src', 'alt', 'title', 'width', 'height', 'style', 'class', 'data-onemail-src'],
      table: ['width', 'height', 'cellpadding', 'cellspacing', 'border', 'align', 'bgcolor', 'style'],
      td: ['width', 'height', 'colspan', 'rowspan', 'align', 'valign', 'bgcolor', 'style'],
      font: ['color', 'face', 'size']
    },
    allowedSchemes: ['http', 'https', 'mailto', 'cid', 'data'],
    allowVulnerableTags: true,
    transformTags: {
      a: (tagName, attribs) => {
        const href = attribs.href ?? ''
        if (/^https?:/i.test(href)) {
          return { tagName, attribs: { ...attribs, target: '_blank', rel: 'noopener noreferrer' } }
        }
        return { tagName, attribs }
      }
    }
  })
}

export async function fetchMessage(account: Account, folderPath: string, uid: number): Promise<MessageDetail> {
  const client = await connect(account)
  const lock = await client.getMailboxLock(folderPath)
  try {
    const message = await client.fetchOne(String(uid), { source: true, flags: true, envelope: true, internalDate: true, size: true }, { uid: true })
    if (!message || !message.source) throw new Error(mainT('err.mailGone'))
    const parsed = await simpleParser(message.source)
    const flags = message.flags ?? new Set<string>()
    const id = imapMessageKey(account.id, folderPath, uid)
    const attachments: Attachment[] = []
    for (const attachment of parsed.attachments ?? []) {
      const file = await saveAttachment(attachment.content, attachment.filename ?? 'attachment', id)
      attachments.push({
        id: crypto.createHash('sha1').update(`${attachment.filename}:${attachment.size}`).digest('hex').slice(0, 16)
          + (attachments.some(item => item.filename === attachment.filename && item.size === attachment.size) ? `-${attachments.length}` : ''),
        filename: attachment.filename ?? 'attachment',
        contentType: attachment.contentType ?? 'application/octet-stream',
        size: attachment.size,
        contentId: attachment.cid ?? undefined,
        inline: Boolean(attachment.contentDisposition === 'inline' || attachment.cid),
        path: file
      })
    }
    const headers: Record<string, string> = {}
    parsed.headerLines?.forEach((line) => {
      const key = line.key.toLowerCase()
      headers[key] = headers[key] ? `${headers[key]}, ${line.line}` : line.line
    })
    const calendar = parsed.attachments?.find((attachment) => attachment.contentType === 'text/calendar')
    const parsedDate = parsed.date ? parsed.date.getTime() : Number.NaN
    const detail: MessageDetail = {
      ...summaryFromFetch(account, folderPath, message),
      ...(Number.isFinite(parsedDate) ? { date: parsedDate } : {}),
      unread: !flags.has('\\Seen'),
      starred: flags.has('\\Flagged'),
      answered: flags.has('\\Answered'),
      draft: flags.has('\\Draft'),
      to: addressList(parsed.to),
      cc: addressList(parsed.cc),
      bcc: addressList(parsed.bcc),
      replyTo: addressList(parsed.replyTo),
      text: parsed.text ?? '',
      snippet: currentText(parsed.text || String(parsed.html || '').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim().slice(0,500),
      html: sanitizeMessageHtml(parsed.html || escapeHtml(parsed.text ?? '')),
      rawHeaders: headers,
      hasAttachments:attachments.some(item=>!item.inline),
      attachments,
      inReplyTo: parsed.inReplyTo ?? undefined,
      references: Array.isArray(parsed.references) ? parsed.references : parsed.references ? [parsed.references] : [],
      listUnsubscribe: headers['list-unsubscribe'],
      listUnsubscribePost: headers['list-unsubscribe-post'],
      calendarText: calendar?.content.toString('utf8'),
      remoteImagesBlocked: true
    }
    upsertMessage(detail, detail)
    syncInvitation(detail)
    return detail
  } finally {
    lock.release()
  }
}

export async function fetchRawMessage(account: Account, folderPath: string, uid: number): Promise<Buffer> {
  const client = await connect(account)
  const lock = await client.getMailboxLock(folderPath)
  try {
    const message = await client.fetchOne(String(uid), { source: true }, { uid: true })
    if (!message || !message.source) throw new Error(mainT('err.mailGone'))
    return message.source
  } finally {
    lock.release()
  }
}

function escapeHtml(text: string): string {
  return `<div style="white-space:pre-wrap;word-break:break-word;font-family:inherit;font-size:inherit">${text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')}</div>`
}

export async function setFlags(
  account: Account,
  folderPath: string,
  uids: number[],
  flags: { seen?: boolean; flagged?: boolean; answered?: boolean }
): Promise<void> {
  const client = await connect(account)
  const lock = await client.getMailboxLock(folderPath)
  try {
    const range = uids.join(',')
    if (flags.seen !== undefined) {
      if (flags.seen) await client.messageFlagsAdd(range, ['\\Seen'], { uid: true })
      else await client.messageFlagsRemove(range, ['\\Seen'], { uid: true })
    }
    if (flags.flagged !== undefined) {
      if (flags.flagged) await client.messageFlagsAdd(range, ['\\Flagged'], { uid: true })
      else await client.messageFlagsRemove(range, ['\\Flagged'], { uid: true })
    }
    if (flags.answered !== undefined) {
      if (flags.answered) await client.messageFlagsAdd(range, ['\\Answered'], { uid: true })
      else await client.messageFlagsRemove(range, ['\\Answered'], { uid: true })
    }
  } finally {
    lock.release()
  }
}

export async function moveMessages(account: Account, source: string, uids: number[], target: string): Promise<void> {
  const client = await connect(account)
  const lock = await client.getMailboxLock(source)
  try {
    const result = await client.messageMove(uids.join(','), target, { uid: true })
    if (!result) throw new Error(mainT('err.moveUnconfirmed'))
  } finally {
    lock.release()
  }
}

export async function copyMessages(account: Account, source: string, uids: number[], target: string): Promise<void> {
  const client = await connect(account)
  const lock = await client.getMailboxLock(source)
  try {
    await client.messageCopy(uids.join(','), target, { uid: true })
  } finally {
    lock.release()
  }
}

export async function deleteMessages(account: Account, source: string, uids: number[]): Promise<void> {
  const client = await connect(account)
  const lock = await client.getMailboxLock(source)
  try {
    await client.messageDelete(uids.join(','), { uid: true })
  } finally {
    lock.release()
  }
}

export async function appendMessage(
  account: Account,
  folderPath: string,
  raw: Buffer,
  flags: string[] = []
): Promise<{ uid?: number; uidValidity?: bigint } | undefined> {
  const client = await connect(account)
  const result = await client.append(folderPath, raw, flags)
  if (!result) return undefined
  return { uid: result.uid, uidValidity: result.uidValidity }
}

export async function addKeywords(account: Account, folderPath: string, uids: number[], keywords: string[]): Promise<void> {
  const client = await connect(account)
  const lock = await client.getMailboxLock(folderPath)
  try {
    await client.messageFlagsAdd(uids.join(','), keywords, { uid: true })
  } finally {
    lock.release()
  }
}

export async function removeKeywords(account: Account, folderPath: string, uids: number[], keywords: string[]): Promise<void> {
  const client = await connect(account)
  const lock = await client.getMailboxLock(folderPath)
  try {
    await client.messageFlagsRemove(uids.join(','), keywords, { uid: true })
  } finally {
    lock.release()
  }
}

export async function startIdle(account: Account, onArrival: () => void): Promise<void> {
  const current = idlers.get(account.id)
  const currentClient = idleClients.get(account.id)
  if (current && !current.signal.aborted && currentClient?.usable) return
  current?.abort()
  if (currentClient) {
    idleClients.delete(account.id)
    try {
      await currentClient.logout()
    } catch {
      // ignored
    }
  }
  const controller = new AbortController()
  idlers.set(account.id, controller)
  void (async () => {
    let firstConnection = true
    while (!controller.signal.aborted) {
      let client: ImapFlow | null = null
      try {
        client = await createClient(account)
        idleClients.set(account.id, client)
        client.on('exists', (event) => {
          if (event.count > 0) onArrival()
        })
        await client.mailboxOpen('INBOX')
        if (!firstConnection) onArrival()
        firstConnection = false
        while (!controller.signal.aborted && client.usable) {
          const started = Date.now()
          await client.idle()
          if (Date.now() - started < 1000) await new Promise((resolve) => setTimeout(resolve, 1000))
        }
      } catch (error) {
        if (!controller.signal.aborted) console.error(`[idle ${account.email}]`, error)
      } finally {
        if (idleClients.get(account.id) === client) idleClients.delete(account.id)
        try {
          await client?.logout()
        } catch {
          // ignored
        }
      }
      if (!controller.signal.aborted) await new Promise((resolve) => setTimeout(resolve, 3000))
    }
  })()
}

export async function testImap(account: Account): Promise<void> {
  const client = await connect(account)
  await client.list()
  await disconnect(account.id)
}

export function clearImapClients(): void {
  for (const controller of idlers.values()) controller.abort()
  idlers.clear()
  for (const client of idleClients.values()) void client.logout().catch(() => {})
  idleClients.clear()
  clients.clear()
}
