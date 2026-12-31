import { moveMail, updateFlags } from './mailActions'
import http from 'node:http'
import { app } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Account, AgentActivity, CalendarEvent, MessageDetail, MessageSummary, Settings, TaskView } from '../shared/types'
import { getAccount, getAccounts } from './accounts'
import {
  deleteMessages as dbDelete,
  activeAccountIds,
  agentCanAccess,
  getMessage,
  listMessages,
  searchMessages,
  setMessageFlags,
  setMessageLabels,
  setMessagePinned,
  setMessageSnooze
} from './db'
import { getSettings, readJson, saveSettings, writeJson } from './store'
import { mainT } from './i18n'
import { bindJob, currentJob, mustStayLocal, registerMailSources } from './aiRuntime'
import { emit } from './events'
import { mailText,redactCodes } from '../shared/mailTasks'
import { getFolders, getLabels } from './folders'
import { parseMessageKey, moveMessages as imapMove, deleteMessages as imapDelete, setFlags as imapSetFlags } from './imap'
import { gmailModify, gmailSetFlags } from './gmail'
import { graphMove, graphDelete, graphSetFlags } from './graph'
import { requestApproval } from './approvals'
import { sendMail } from './smtp'
import { prepare as prepareAttachment } from './attachments'
import { extract } from './attachmentText'
import { previewOfficeDocument } from './documentPreview'
import { stripBodyHtml } from './mailBody'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'

let server: http.Server | null = null
let port = 8765

function activityList(): AgentActivity[] {
  return readJson<AgentActivity[]>('agent-activity', [])
}

function recordActivity(activity: Omit<AgentActivity, 'id' | 'time'>): AgentActivity {
  const entry: AgentActivity = { ...activity, id: crypto.randomUUID(), time: Date.now() }
  writeJson('agent-activity', [entry, ...activityList()].slice(0, 200))
  return entry
}

export function listAgentActivity(): AgentActivity[] {
  return activityList()
}

export async function undoAgentActivity(id: string): Promise<{ ok: boolean; message: string }> {
  const items = activityList()
  const activity = items.find(item => item.id === id)
  if (!activity?.undoable || !activity.changes?.length) return { ok: false, message: mainT('mcp.undoUnavailable') }
  for (const change of activity.changes) {
    const mail = getMessage(change.id)
    if (!mail) return { ok: false, message: mainT('mcp.undoMailChanged') }
    await updateFlags([change.id], { seen: !change.unread, flagged: change.starred })
    setMessagePinned([change.id], change.pinned)
    setMessageLabels([change.id], change.labels)
  }
  activity.undoable = false
  writeJson('agent-activity', items)
  emit({ type: 'mail-changed' })
  return { ok: true, message: mainT('mcp.undone') }
}

export interface McpStatus {
  running: boolean
  port: number
  url: string
}

interface JsonRpcRequest {
  jsonrpc: '2.0'
  id?: string | number | null
  method: string
  params?: Record<string, unknown>
}

export const MCP_TOOLS = [
  {
    name: 'list_calendar',
    description: 'List calendar events on a local date, defaults to today.',
    inputSchema: { type:'object', properties: { date:{ type:'string', description:'YYYY-MM-DD' } } }
  },
  {
    name: 'list_accounts',
    description: 'List the mail accounts available in onemail.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'list_mail',
    description: 'List recent mail, optionally in one account or folder.',
    inputSchema: {
      type: 'object',
      properties: {
        account_id: { type: 'string' },
        folder: { type: 'string' },
        limit: { type: 'number' }
      }
    }
  },
  {
    name: 'search_mail',
    description: 'Search mail. Text supports after:YYYY-MM-DD before:YYYY-MM-DD has:attachment. Use task needsReply, action, waiting or important for follow-up.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        account_id: { type:'string' },
        task: { type:'string', enum:['needsReply','action','waiting','important','snoozed'] },
        from: { type: 'string' },
        label: { type: 'string' },
        unread: { type: 'boolean' },
        starred: { type: 'boolean' },
        limit: { type: 'number' }
      }
    }
  },
  {
    name: 'read_mail',
    description: 'Read one message by id.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }
  },
  {
    name: 'read_attachment',
    description: 'Read text from one non-inline attachment. Call only when the user needs attachment contents.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Message id' },
        attachment_id: { type: 'string' },
        offset: { type: 'number', description: 'Character offset for long attachments, defaults to 0' }
      },
      required: ['id', 'attachment_id']
    }
  },
  {
    name: 'archive_mail',
    description: 'Archive messages. Requires user approval.',
    inputSchema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' } } }, required: ['ids'] }
  },
  {
    name: 'delete_mail',
    description: 'Move messages to Trash. Requires user approval.',
    inputSchema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' } } }, required: ['ids'] }
  },
  {
    name: 'mark_read',
    description: 'Mark messages read or unread. Requires user approval.',
    inputSchema: {
      type: 'object',
      properties: { ids: { type: 'array', items: { type: 'string' } }, read: { type: 'boolean' } },
      required: ['ids']
    }
  },
  {
    name: 'star_mail',
    description: 'Star or unstar messages. Requires user approval.',
    inputSchema: {
      type: 'object',
      properties: { ids: { type: 'array', items: { type: 'string' } }, starred: { type: 'boolean' } },
      required: ['ids']
    }
  },
  {
    name: 'pin_mail',
    description: 'Pin or unpin messages. Requires user approval.',
    inputSchema: {
      type: 'object',
      properties: { ids: { type: 'array', items: { type: 'string' } }, pinned: { type: 'boolean' } },
      required: ['ids']
    }
  },
  {
    name: 'label_mail',
    description: 'Add or remove a label. Requires user approval.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' } },
        label: { type: 'string' },
        add: { type: 'boolean' }
      },
      required: ['ids', 'label']
    }
  },
  {
    name: 'snooze_mail',
    description: 'Snooze messages until an ISO date. Requires user approval.',
    inputSchema: {
      type: 'object',
      properties: { ids: { type: 'array', items: { type: 'string' } }, until: { type: 'string' } },
      required: ['ids', 'until']
    }
  },
  {
    name: 'send_mail',
    description: 'Send a message. Requires explicit user approval in onemail.',
    inputSchema: {
      type: 'object',
      properties: {
        account_id: { type: 'string' },
        to: { type: 'array', items: { type: 'string' } },
        subject: { type: 'string' },
        body: { type: 'string' }
      },
      required: ['to', 'subject', 'body']
    }
  },
  {
    name: 'draft_mail',
    description: 'Create a draft in Drafts without sending it.',
    inputSchema: {
      type: 'object',
      properties: {
        account_id: { type: 'string' },
        to: { type: 'array', items: { type: 'string' } },
        subject: { type: 'string' },
        body: { type: 'string' }
      },
      required: ['to', 'subject', 'body']
    }
  },
  {
    name: 'find_settings',
    description: 'Find onemail settings by name.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } } }
  },
  {
    name: 'change_setting',
    description: 'Change one whitelisted onemail setting.',
    inputSchema: {
      type: 'object',
      properties: { key: { type: 'string' }, value: {} },
      required: ['key', 'value']
    }
  }
]

const BACKGROUND_READ_TOOLS = new Set([
  'list_accounts',
  'list_mail',
  'read_mail',
  'read_attachment',
  'search_mail',
  'list_calendar'
])

const READ_ONLY_TOOLS = new Set([
  ...BACKGROUND_READ_TOOLS,
  'find_settings'
])

export function availableMcpTools() {
  if (currentJob()?.backgroundTask) {
    return MCP_TOOLS.filter((tool) => BACKGROUND_READ_TOOLS.has(tool.name))
  }
  if (getSettings().mcp.readOnly) {
    return MCP_TOOLS.filter((tool) => READ_ONLY_TOOLS.has(tool.name))
  }
  return MCP_TOOLS
}

function result(id: unknown, value: unknown) {
  return { jsonrpc: '2.0', id, result: value }
}

function error(id: unknown, code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

function textResult(id: unknown, text: string) {
  return result(id, { content: [{ type: 'text', text }] })
}

function idsOf(args: Record<string, unknown>): string[] {
  return Array.isArray(args.ids) ? args.ids.map(String) : []
}

function detailsOf(ids: string[]): MessageDetail[] {
  return ids.map((id) => getMessage(id)).filter((message): message is MessageDetail => Boolean(message))
}

function groups(ids: string[]): Map<string, { account: Account; folder: string; uids: number[]; remoteIds: string[]; messages: MessageSummary[] }> {
  const map = new Map<string, { account: Account; folder: string; uids: number[]; remoteIds: string[]; messages: MessageSummary[] }>()
  for (const id of ids) {
    const parsed = parseMessageKey(id)
    if (!parsed) continue
    const account = getAccount(parsed.accountId)
    const detail = getMessage(id)
    if (!account || !detail) continue
    const key = `${account.id}|${parsed.folderPath}`
    const group = map.get(key) ?? { account, folder: parsed.folderPath, uids: [], remoteIds: [], messages: [] }
    group.uids.push(parsed.uid)
    group.messages.push(detail)
    if (detail.remoteId) group.remoteIds.push(detail.remoteId)
    map.set(key, group)
  }
  return map
}

async function approve(tool: string, args: Record<string, unknown>, summary: string): Promise<boolean> {
  const settings = getSettings()
  if (settings.mcp.readOnly) return false
  return await requestApproval(tool, args, summary)
}

async function handleWrite(name: string, args: Record<string, unknown>): Promise<{ ok: boolean; message: string }> {
  let ids = idsOf(args)
  if (name === 'send_mail') {
    const account = args.account_id
      ? getAccount(String(args.account_id))
      : getAccounts().find((item) => item.enabled && item.auth === 'password')
    if (!account) return { ok: false, message: mainT('mcp.noAccount') }
    const to = (Array.isArray(args.to) ? args.to : []).map(String).map((email) => ({ name: '', email }))
    const body = String(args.body ?? '')
    const approved = await approve(name, args, mainT('mcp.sendSummary', { account: account.email, to: to.map((item) => item.email).join(', '), subject: String(args.subject ?? '') }))
    if (!approved) return { ok: false, message: mainT('mcp.notApprovedSend') }
    const request = {
      accountId: account.id,
      to,
      cc: [],
      bcc: [],
      subject: String(args.subject ?? ''),
      text: body,
      html: `<div style="white-space:pre-wrap">${body.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>`,
      references: [],
      attachments: []
    }
    if (account.sync === 'ews' || account.sync === 'cloudmail') {
      const { deliverMail } = await import('./scheduled')
      await deliverMail(request)
    } else {
      await sendMail(account, request)
    }
    recordActivity({ tool: name, summary: mainT('mcp.sent'), count: 1, undoable: false })
    return { ok: true, message: mainT('mcp.sent') }
  }
  if (name === 'draft_mail') {
    const account = args.account_id
      ? getAccount(String(args.account_id))
      : getAccounts().find((item) => item.enabled)
    if (!account) return { ok: false, message: mainT('mcp.noAccount') }
    const approved = await approve(name, args, mainT('mcp.draftPrompt', { subject: String(args.subject ?? '') }))
    if (!approved) return { ok: false, message: mainT('mcp.notApproved') }
    const body = String(args.body ?? '')
    const draft = {
      id: crypto.randomUUID(),
      accountId: account.id,
      mode: 'new' as const,
      to: (Array.isArray(args.to) ? args.to : []).map(String).map((email) => ({ name: '', email })),
      cc: [],
      bcc: [],
      from: account.email,
      subject: String(args.subject ?? ''),
      text: body,
      html: `<div style="white-space:pre-wrap">${body.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>`,
      references: [],
      attachments: [],
      updatedAt: Date.now()
    }
    const { publishDraft } = await import('./drafts')
    const published = await publishDraft(account, draft)
    const { saveDraftRow } = await import('./db')
    saveDraftRow(published.id, published.accountId, published.updatedAt, JSON.stringify(published))
    recordActivity({ tool: name, summary: mainT('mcp.draftCreated', { id: published.id }), count: 1, undoable: false })
    return { ok: true, message: mainT('mcp.draftCreated', { id: published.id }) }
  }
  if (!ids.length) return { ok: false, message: mainT('mcp.missingIds') }
  const first = getMessage(ids[0])
  const summary = first
    ? mainT('mcp.batchSummary', { count: ids.length })
    : mainT('mcp.actionSummary', { name, count: ids.length })
  const approved = await approve(name, args, summary)
  if (!approved) return { ok: false, message: mainT('mcp.notApprovedReadonly') }
  ids = idsOf(args)
  const details = detailsOf(ids)
  const visible = activeAccountIds({accountIds:currentJob()?.accounts})
  if (details.length !== ids.length || details.some(mail => !visible.includes(mail.accountId))) throw new Error(mainT('mcp.selectionChanged'))
  if (details.some(mail => !agentCanAccess(mail))) throw new Error(mainT('mcp.mailOutOfScope'))
  const before = details.map(mail => ({
    id: mail.id, unread: mail.unread, starred: mail.starred, pinned: !!mail.pinned, labels: [...mail.labels]
  }))

  if (name === 'mark_read') {
    const seen = args.read !== false
    await updateFlags(ids,{ seen })
    recordActivity({ tool: name, summary: seen ? mainT('mcp.markedRead') : mainT('mcp.markedUnread'), count: ids.length, undoable: true, changes: before })
    return { ok: true, message: seen ? mainT('mcp.markedRead') : mainT('mcp.markedUnread') }
  }
  if (name === 'star_mail') {
    const starred = args.starred !== false
    await updateFlags(ids,{ flagged: starred })
    recordActivity({ tool: name, summary: starred ? mainT('mcp.starred') : mainT('mcp.unstarred'), count: ids.length, undoable: true, changes: before })
    return { ok: true, message: starred ? mainT('mcp.starred') : mainT('mcp.unstarred') }
  }
  if (name === 'pin_mail') {
    setMessagePinned(ids, args.pinned !== false)
    recordActivity({ tool: name, summary: mainT('mcp.pinned'), count: ids.length, undoable: true, changes: before })
    return { ok: true, message: mainT('mcp.pinned') }
  }
  if (name === 'snooze_mail') {
    const until = Date.parse(String(args.until ?? ''))
    if (!Number.isFinite(until)) return { ok: false, message: mainT('mcp.invalidUntil') }
    setMessageSnooze(ids, until)
    recordActivity({ tool: name, summary: mainT('mcp.snoozed'), count: ids.length, undoable: false })
    return { ok: true, message: mainT('mcp.snoozed') }
  }
  if (name === 'label_mail') {
    const labelName = String(args.label ?? '')
    const add = args.add !== false
    for (const group of groups(ids).values()) {
      const label = getLabels(group.account.id).find((item) => item.name === labelName)
      if (group.account.sync === 'gmail' && label) {
        await gmailModify(group.account, group.remoteIds, add ? [label.serverName] : [], add ? [] : [label.serverName])
      }
    }
    for (const detail of details) {
      const labels = new Set(detail.labels)
      if (add) labels.add(labelName)
      else labels.delete(labelName)
      setMessageLabels([detail.id], [...labels])
    }
    recordActivity({ tool: name, summary: add ? mainT('mcp.labelAdded') : mainT('mcp.labelRemoved'), count: ids.length, undoable: true, changes: before })
    return { ok: true, message: add ? mainT('mcp.labelAdded') : mainT('mcp.labelRemoved') }
  }
  if (name === 'archive_mail' || name === 'delete_mail') {
    await moveMail(ids,name === 'archive_mail' ? 'archive' : 'delete')
    const message = mainT('mcp.moved', { action: name === 'archive_mail' ? mainT('mcp.archived') : mainT('mcp.trashed'), count: ids.length })
    recordActivity({ tool: name, summary: message, count: ids.length, undoable: false })
    return { ok: true, message }
  }
  return { ok: false, message: mainT('mcp.unknownAction', { name }) }
}

async function handle(request: JsonRpcRequest): Promise<unknown> {
  if (request.method === 'initialize') {
    return result(request.id, {
      protocolVersion: '2025-03-26',
      capabilities: { tools: {} },
      serverInfo: { name: 'onemail', version: app.getVersion() }
    })
  }
  if (request.method === 'notifications/initialized') return null
  if (request.method === 'tools/list') return result(request.id, { tools: availableMcpTools() })
  if (request.method === 'tools/call') {
    const params = request.params ?? {}
    const name = String(params.name ?? '')
    const args = (params.arguments ?? {}) as Record<string, unknown>
    try {
      return result(request.id, await callMcpTool(name, args))
    } catch (toolError) {
      return error(request.id, 500, toolError instanceof Error ? toolError.message : String(toolError))
    }
  }
  return error(request.id, -32601, `Unknown method: ${request.method}`)
}

export async function callMcpTool(name: string, args: Record<string, unknown>): Promise<{ content: { type: 'text'; text: string }[] }> {
  const job = currentJob()
  const ai = getSettings().ai
  job?.signal.throwIfAborted()
  if (job && !ai.allowMailContent) throw new Error(mainT('mcp.noMailPermission'))
  const accountIds = activeAccountIds({accountIds:job?.accounts}).filter(id => job || (!ai.localOnly && !ai.localAccountIds.includes(id)))
  if (!accountIds.length && name !== 'list_accounts' && name !== 'find_settings') throw new Error(mainT('mcp.noMailInScope'))
  if (args.account_id && !accountIds.includes(String(args.account_id))) throw new Error(mainT('mcp.accountOutOfScope'))
  if (['send_mail','draft_mail'].includes(name) && !args.account_id) {
    if (accountIds.length !== 1) throw new Error(mainT('mcp.chooseSender'))
    args.account_id = accountIds[0]
  }
  const ids = name === 'read_mail' || name === 'read_attachment' ? [String(args.id)] : idsOf(args)
  for (const id of ids) {
    const mail = getMessage(id)
    if (!mail || !accountIds.includes(mail.accountId) || !agentCanAccess(mail)) throw new Error(mainT('mcp.mailOutOfScope'))
  }
  const limit = Math.min(100,Math.max(1,Number(args.limit) || 30))
  const restricted = Object.keys(getSettings().agentFolders || {}).length > 0
  const fetchLimit = restricted ? Math.min(500, limit * 10) : limit
  const mailResult = (mails: MessageSummary[], detail = false) => {
    mails = mails.filter(agentCanAccess).slice(0, detail ? 1 : limit)
    const sourceIds = registerMailSources(mails)
    const data = mails.map(mail => ({
      source: sourceIds?.get(mail.id),
      id:mail.id, accountId:mail.accountId, from:mail.from, date:new Date(mail.date).toISOString(), subject:mail.subject,
      labels:mail.labels, unread:mail.unread, starred:mail.starred, category:mail.category, task:mail.task,
      ...(detail ? {to:mail.to,cc:mail.cc,text:mailText(mail).slice(0,10000)} : {snippet:mail.snippet.slice(0,240)})
    }))
    const text = redactCodes(JSON.stringify(detail ? data[0] : data))
    return {content:[{type:'text' as const,text}]}
  }
  if (name === 'list_calendar') {
    const date = args.date ? new Date(`${String(args.date)}T00:00:00`) : new Date()
    const start = date.setHours(0,0,0,0)
    const end = date.setDate(date.getDate()+1)
    const events = readJson<CalendarEvent[]>('calendar',[]).filter(event =>
      event.start < end && event.end > start && (!event.accountId || accountIds.includes(event.accountId)))
    return { content:[{ type:'text', text:JSON.stringify(events.map(({title,start,end,location}) => ({title,start,end,location}))) }] }
  }
  if (name === 'list_accounts') {
    return { content: [{ type: 'text', text: JSON.stringify(getAccounts().filter(item => accountIds.includes(item.id)).map((account) => ({
      id: account.id,
      email: account.email,
      provider: account.provider,
      sync: account.sync,
      enabled: account.enabled
    })), null, 2) }] }
  }
  if (name === 'list_mail') {
    return mailResult(listMessages({
      accountIds,
      accountId: args.account_id ? String(args.account_id) : undefined,
      folderPath: args.folder ? String(args.folder) : undefined,
      limit: fetchLimit
    }))
  }
  if (name === 'search_mail') {
    return mailResult(searchMessages({
      accountIds, accountId:args.account_id ? String(args.account_id) : undefined,
      task:['needsReply','action','waiting','important','snoozed'].includes(String(args.task)) ? args.task as TaskView : undefined,
      text: String(args.text ?? ''),
      from: args.from ? String(args.from) : undefined,
      label: args.label ? String(args.label) : undefined,
      unread: args.unread as boolean | undefined,
      starred: args.starred as boolean | undefined,
      limit: fetchLimit
    }))
  }
  if (name === 'read_mail') {
    const detail = getMessage(String(args.id ?? ''))
    if (!detail) throw new Error('Message not found')
    const result = mailResult([detail], true)
    try {
      const data = JSON.parse(result.content[0].text) as Record<string, unknown>
      data.attachments = (detail.attachments ?? [])
        .filter(item => !item.inline)
        .map(item => ({ id: item.id, filename: item.filename, contentType: item.contentType, size: item.size }))
      result.content[0].text = JSON.stringify(data)
    } catch {
      // keep original result when serialization is unexpected
    }
    return result
  }
  if (name === 'read_attachment') {
    const detail = getMessage(String(args.id ?? ''))
    if (!detail) throw new Error('Message not found')
    const attachmentId = String(args.attachment_id ?? '')
    const part = (detail.attachments ?? []).find(item => item.id === attachmentId && !item.inline)
    if (!part) throw new Error(mainT('err.attachmentNotFound'))
    const file = await prepareAttachment(detail.id, part.id)
    const size = (await fs.promises.stat(file)).size
    if (size > 32 * 1024 * 1024) throw new Error(mainT('err.attachmentUnreadable'))
    const ext = path.extname(part.filename || file).toLowerCase()
    let text = ''
    const office = await previewOfficeDocument(file, ext).catch(() => null)
    if (office?.kind === 'document') text = stripBodyHtml(office.content)
    else text = await extract(file, ext)
    const offset = Math.max(0, Math.floor(Number(args.offset) || 0))
    const chunkSize = 10000
    const chunk = text.slice(offset, offset + chunkSize)
    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({
          filename: part.filename,
          offset,
          totalLength: text.length,
          truncated: offset + chunk.length < text.length,
          text: chunk
        })
      }]
    }
  }
  if (name === 'find_settings') {
    const query = String(args.query ?? '').toLowerCase()
    const flat: Record<string, unknown> = {}
    const walk = (value: unknown, prefix: string) => {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        for (const [key, child] of Object.entries(value)) walk(child, prefix ? `${prefix}.${key}` : key)
      } else {
        flat[prefix] = value
      }
    }
    walk(getSettings(), '')
    const matches = Object.fromEntries(Object.entries(flat).filter(([key]) =>
      !/code|secret|key|token|channel|signature|writing|localaccount|peraccount|oauth|lan\./i.test(key) && (!query || key.toLowerCase().includes(query))))
    return { content: [{ type: 'text', text: JSON.stringify(matches, null, 2) }] }
  }
  if (name === 'change_setting') {
    const key = String(args.key ?? '')
    const allowed = /^(notifications\.(enabled|onlyVip|sound|showPreview)|reading\.(markReadOnOpen|loadRemoteImages|conversationView|translationTarget)|smartInbox\.enabled|sync\.(idle|syncOnLaunch|intervalSeconds)|sounds\.(newMail|sent|error))$/
    if (!allowed.test(key)) throw new Error(mainT('mcp.settingProtected'))
    const approved = await approve(name, args, mainT('mcp.settingPrompt', { key }))
    if (!approved) throw new Error(mainT('mcp.settingNotApproved'))
    const settings = getSettings() as unknown as Record<string, unknown>
    const parts = key.split('.')
    let target = settings
    for (const part of parts.slice(0, -1)) target = target[part] as Record<string, unknown>
    target[parts[parts.length - 1]] = args.value
    saveSettings(settings as unknown as Settings)
    return { content: [{ type: 'text', text: mainT('mcp.settingChanged', { key, value: JSON.stringify(args.value) }) }] }
  }
  if (MCP_TOOLS.some((tool) => tool.name === name)) {
    const outcome = await handleWrite(name, args)
    if (!outcome.ok) throw new Error(outcome.message)
    emit({type:'mail-changed'})
    return { content: [{ type: 'text', text: `${outcome.message}${ids.length ? mainT('mcp.approvedCount', { approved: idsOf(args).length, total: ids.length }) : ''}` }] }
  }
  throw new Error(`Unknown tool: ${name}`)
}

const scopedJobs = new Map<string, () => Server>()

export function scopedMcpStatus(sessionId: string, signal: AbortSignal) {
  const status = getMcpStatus()
  if (!status.running) return status
  if (mustStayLocal() || currentJob()?.sessionId !== sessionId) throw new Error(mainT('mcp.externalUnavailable'))
  const token = crypto.randomUUID()
  scopedJobs.set(token,bindJob(() => createSdkServer(true)))
  signal.addEventListener('abort',() => scopedJobs.delete(token),{once:true})
  return { ...status, url:`${status.url}/${token}` }
}

function createSdkServer(scoped = false): Server {
  const sdk = new Server(
    { name: 'onemail', version: app.getVersion() },
    { capabilities: { tools: {} } }
  )
  sdk.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: availableMcpTools() }))
  if (scoped && !currentJob()) throw new Error(mainT('mcp.sessionClosed'))
  const run = bindJob(callMcpTool)
  sdk.setRequestHandler(CallToolRequestSchema, async (request) => {
    return await run(request.params.name, (request.params.arguments ?? {}) as Record<string, unknown>)
  })
  return sdk
}

export function getMcpStatus(): McpStatus {
  const settings = getSettings()
  const running = Boolean(server?.listening)
  const activePort = running ? port : settings.mcp.port
  return { running, port: activePort, url: `http://127.0.0.1:${activePort}/mcp` }
}

export async function startMcpServer(): Promise<{ ok: boolean; port: number; url: string }> {
  const settings = getSettings()
  if (!settings.mcp.enabled) throw new Error(mainT('mcp.disabled'))
  if (server) {
    if (server.listening && port === settings.mcp.port) {
      return { ok: true, port, url: `http://127.0.0.1:${port}/mcp` }
    }
    await stopMcpServer()
  }
  port = settings.mcp.port
  const created = http.createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    const scoped = scopedJobs.get(url.pathname.slice(5))
    if (url.pathname.startsWith('/mcp/') && !scoped) {
      response.writeHead(403).end()
      return
    }
    if (url.pathname === '/mcp' || scoped) {
      try {
        let parsedBody: unknown
        if (request.method === 'POST') {
          const chunks: Buffer[] = []
          for await (const chunk of request) chunks.push(Buffer.from(chunk))
          const raw = Buffer.concat(chunks).toString('utf8')
          parsedBody = raw ? JSON.parse(raw) : undefined
        }
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
        const sdk = scoped ? scoped() : createSdkServer()
        await sdk.connect(transport)
        response.on('close', () => {
          void transport.close()
          void sdk.close()
        })
        await transport.handleRequest(request, response, parsedBody)
      } catch (requestError) {
        if (!response.headersSent) {
          response.writeHead(500, { 'content-type': 'application/json' })
          response.end(JSON.stringify(error(null, -32603, requestError instanceof Error ? requestError.message : String(requestError))))
        }
      }
      return
    }
    if (request.method === 'GET') {
      response.writeHead(200, { 'content-type': 'application/json' })
  response.end(JSON.stringify({ name: 'onemail', version: app.getVersion() }))
      return
    }
    if (request.method !== 'POST') {
      response.writeHead(405).end()
      return
    }
    let body = ''
    request.on('data', (chunk) => { body += chunk })
    request.on('end', async () => {
      try {
        const payload = JSON.parse(body) as JsonRpcRequest | JsonRpcRequest[]
        const output = Array.isArray(payload)
          ? (await Promise.all(payload.map(handle))).filter(Boolean)
          : await handle(payload)
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(output === null ? '' : JSON.stringify(output))
      } catch (requestError) {
        response.writeHead(400, { 'content-type': 'application/json' })
        response.end(JSON.stringify(error(null, -32700, String(requestError))))
      }
    })
  })
  server = created
  try {
    await new Promise<void>((resolve, reject) => {
      const onError = (error: NodeJS.ErrnoException) => {
        created.off('listening', onListening)
        reject(error)
      }
      const onListening = () => {
        created.off('error', onError)
        resolve()
      }
      created.once('error', onError)
      created.once('listening', onListening)
      created.listen(port, '127.0.0.1')
    })
  } catch (error) {
    server = null
    try {
      created.close()
    } catch {
      // ignore
    }
    const code = (error as NodeJS.ErrnoException)?.code
    if (code === 'EADDRINUSE') throw new Error(mainT('mcp.portInUse', { port }))
    if (code === 'EACCES') throw new Error(mainT('mcp.portDenied', { port }))
    throw error
  }
  return { ok: true, port, url: `http://127.0.0.1:${port}/mcp` }
}

export async function stopMcpServer(): Promise<void> {
  if (!server) return
  const active = server
  server = null
  await new Promise<void>((resolve) => {
    active.close(() => resolve())
    active.closeAllConnections?.()
  })
}

export function codexConfigPath(): string {
  const home = process.env.CODEX_HOME?.trim() || path.join(os.homedir(), '.codex')
  return path.join(home, 'config.toml')
}

function stripServerTable(source: string, name: string): string[] {
  const lines = source.split(/\r?\n/)
  const kept: string[] = []
  let skipping = false
  for (const line of lines) {
    const trimmed = line.trim()
    if (new RegExp(`^\\[\\s*mcp_servers\\s*\\.\\s*${name}(\\s*\\.|\\s*\\])`).test(trimmed)) {
      skipping = true
      continue
    }
    if (skipping && trimmed.startsWith('[')) skipping = false
    if (!skipping) kept.push(line)
  }
  return kept
}

export async function configureCodex(): Promise<{ path: string; url: string }> {
  const settings = getSettings()
  if (!settings.mcp.enabled) {
    saveSettings({ ...settings, mcp: { ...settings.mcp, enabled: true } })
  }
  if (!getMcpStatus().running) await startMcpServer()
  const status = getMcpStatus()
  const file = codexConfigPath()
  const exists = fs.existsSync(file)
  const original = exists ? fs.readFileSync(file, 'utf8') : ''
  const eol = original.includes('\r\n') ? '\r\n' : '\n'
  const lines = stripServerTable(original, 'onemail')
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop()
  const addition = [`[mcp_servers.onemail]`, `url = "${status.url}"`]
  const next = `${lines.join(eol)}${lines.length ? eol + eol : ''}${addition.join(eol)}${eol}`
  fs.mkdirSync(path.dirname(file), { recursive: true })
  if (next !== original) fs.writeFileSync(file, next, 'utf8')
  return { path: file, url: status.url }
}
