import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Account, MessageDetail, MessageSummary, Settings } from '../shared/types'
import { getAccount, getAccounts } from './accounts'
import {
  deleteMessages as dbDelete,
  getMessage,
  listMessages,
  searchMessages,
  setMessageFlags,
  setMessageLabels,
  setMessagePinned,
  setMessageSnooze
} from './db'
import { getSettings, saveSettings } from './store'
import { getFolders, getLabels } from './folders'
import { parseMessageKey, moveMessages as imapMove, deleteMessages as imapDelete, setFlags as imapSetFlags } from './imap'
import { gmailModify, gmailSetFlags } from './gmail'
import { graphMove, graphDelete, graphSetFlags } from './graph'
import { requestApproval } from './approvals'
import { sendMail } from './smtp'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'

let server: http.Server | null = null
let port = 8765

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

const TOOLS = [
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
    description: 'Search mail by text, sender, label or flags.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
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
  const ids = idsOf(args)
  if (name === 'send_mail') {
    const account = args.account_id
      ? getAccount(String(args.account_id))
      : getAccounts().find((item) => item.enabled && item.auth === 'password')
    if (!account) return { ok: false, message: '没有可用账户' }
    const to = (Array.isArray(args.to) ? args.to : []).map(String).map((email) => ({ name: '', email }))
    const body = String(args.body ?? '')
    const approved = await approve(name, args, `发送邮件给 ${to.map((item) => item.email).join(', ')}：${String(args.subject ?? '')}`)
    if (!approved) return { ok: false, message: '用户未批准发送' }
    await sendMail(account, {
      accountId: account.id,
      to,
      cc: [],
      bcc: [],
      subject: String(args.subject ?? ''),
      text: body,
      html: `<div style="white-space:pre-wrap">${body.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>`,
      references: [],
      attachments: []
    })
    return { ok: true, message: '已发送' }
  }
  if (name === 'draft_mail') {
    const account = args.account_id
      ? getAccount(String(args.account_id))
      : getAccounts().find((item) => item.enabled)
    if (!account) return { ok: false, message: '没有可用账户' }
    const approved = await approve(name, args, `创建草稿：${String(args.subject ?? '')}`)
    if (!approved) return { ok: false, message: '用户未批准' }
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
    return { ok: true, message: `草稿已创建：${published.id}` }
  }
  if (!ids.length) return { ok: false, message: '缺少 ids' }
  const details = detailsOf(ids)
  const first = details[0]
  const summary = first
    ? `${name}：${details.length} 封，例如“${first.subject || first.from.email}”`
    : `${name}：${ids.length} 封`
  const approved = await approve(name, args, summary)
  if (!approved) return { ok: false, message: '用户未批准或当前为只读模式' }

  if (name === 'mark_read') {
    const seen = args.read !== false
    for (const group of groups(ids).values()) {
      if (!group.account.enabled) continue
      if (group.account.sync === 'graph') await graphSetFlags(group.account, group.remoteIds, { seen })
      else if (group.account.sync === 'gmail') await gmailSetFlags(group.account, group.folder, group.remoteIds, { seen })
      else await imapSetFlags(group.account, group.folder, group.uids, { seen })
    }
    setMessageFlags(ids, { seen })
    return { ok: true, message: seen ? '已标记为已读' : '已标记为未读' }
  }
  if (name === 'star_mail') {
    const starred = args.starred !== false
    for (const group of groups(ids).values()) {
      if (!group.account.enabled) continue
      if (group.account.sync === 'graph') await graphSetFlags(group.account, group.remoteIds, { flagged: starred })
      else if (group.account.sync === 'gmail') await gmailSetFlags(group.account, group.folder, group.remoteIds, { flagged: starred })
      else await imapSetFlags(group.account, group.folder, group.uids, { flagged: starred })
    }
    setMessageFlags(ids, { flagged: starred })
    return { ok: true, message: starred ? '已加星标' : '已取消星标' }
  }
  if (name === 'pin_mail') {
    setMessagePinned(ids, args.pinned !== false)
    return { ok: true, message: '已更新置顶' }
  }
  if (name === 'snooze_mail') {
    const until = Date.parse(String(args.until ?? ''))
    if (!Number.isFinite(until)) return { ok: false, message: 'until 不是有效日期' }
    setMessageSnooze(ids, until)
    return { ok: true, message: '已延后' }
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
    return { ok: true, message: add ? '已加标签' : '已移除标签' }
  }
  if (name === 'archive_mail' || name === 'delete_mail') {
    for (const group of groups(ids).values()) {
      const folders = getFolders(group.account.id)
      const target = name === 'archive_mail'
        ? folders.find((folder) => folder.kind === 'archive')
        : folders.find((folder) => folder.kind === 'trash')
      if (!group.account.enabled) continue
      if (group.account.sync === 'graph') {
        if (name === 'delete_mail') await graphDelete(group.account, group.remoteIds)
        else if (target) await graphMove(group.account, group.remoteIds, target.path)
      } else if (group.account.sync === 'gmail') {
        if (name === 'archive_mail') await gmailModify(group.account, group.remoteIds, [], ['INBOX'])
        else await gmailModify(group.account, group.remoteIds, ['TRASH'], ['INBOX'])
      } else if (target) {
        await imapMove(group.account, group.folder, group.uids, target.path)
      } else if (name === 'delete_mail') {
        await imapDelete(group.account, group.folder, group.uids)
      }
    }
    dbDelete(ids)
    return { ok: true, message: name === 'archive_mail' ? '已归档' : '已移到垃圾箱' }
  }
  return { ok: false, message: `未知写操作：${name}` }
}

async function handle(request: JsonRpcRequest): Promise<unknown> {
  if (request.method === 'initialize') {
    return result(request.id, {
      protocolVersion: '2025-03-26',
      capabilities: { tools: {} },
      serverInfo: { name: 'onemail', version: '1.6.2' }
    })
  }
  if (request.method === 'notifications/initialized') return null
  if (request.method === 'tools/list') return result(request.id, { tools: TOOLS })
  if (request.method === 'tools/call') {
    const params = request.params ?? {}
    const name = String(params.name ?? '')
    const args = (params.arguments ?? {}) as Record<string, unknown>
    try {
      return result(request.id, await callTool(name, args))
    } catch (toolError) {
      return error(request.id, 500, toolError instanceof Error ? toolError.message : String(toolError))
    }
  }
  return error(request.id, -32601, `Unknown method: ${request.method}`)
}

async function callTool(name: string, args: Record<string, unknown>): Promise<{ content: { type: 'text'; text: string }[] }> {
  if (name === 'list_accounts') {
    return { content: [{ type: 'text', text: JSON.stringify(getAccounts().map((account) => ({
      id: account.id,
      email: account.email,
      provider: account.provider,
      sync: account.sync,
      enabled: account.enabled
    })), null, 2) }] }
  }
  if (name === 'list_mail') {
    return { content: [{ type: 'text', text: JSON.stringify(listMessages({
      accountId: args.account_id ? String(args.account_id) : undefined,
      folderPath: args.folder ? String(args.folder) : undefined,
      limit: Number(args.limit ?? 30)
    }), null, 2) }] }
  }
  if (name === 'search_mail') {
    return { content: [{ type: 'text', text: JSON.stringify(searchMessages({
      text: String(args.text ?? ''),
      from: args.from ? String(args.from) : undefined,
      label: args.label ? String(args.label) : undefined,
      unread: args.unread as boolean | undefined,
      starred: args.starred as boolean | undefined,
      limit: Number(args.limit ?? 30)
    }), null, 2) }] }
  }
  if (name === 'read_mail') {
    const detail = getMessage(String(args.id ?? ''))
    if (!detail) throw new Error('Message not found')
    return { content: [{ type: 'text', text: JSON.stringify(detail, null, 2) }] }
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
    const matches = Object.fromEntries(Object.entries(flat).filter(([key]) => !query || key.toLowerCase().includes(query)))
    return { content: [{ type: 'text', text: JSON.stringify(matches, null, 2) }] }
  }
  if (name === 'change_setting') {
    const key = String(args.key ?? '')
    const allowed = /^(notifications\.(enabled|onlyVip|sound|showPreview)|reading\.(markReadOnOpen|loadRemoteImages|conversationView|translationTarget)|smartInbox\.enabled|sync\.(idle|syncOnLaunch|intervalSeconds)|sounds\.(newMail|sent|error)|ai\.(provider|model|allowMailContent|localOnly))$/
    if (!allowed.test(key)) throw new Error('这个设置不允许由代理修改')
    const settings = getSettings() as unknown as Record<string, unknown>
    const parts = key.split('.')
    let target = settings
    for (const part of parts.slice(0, -1)) target = target[part] as Record<string, unknown>
    target[parts[parts.length - 1]] = args.value
    saveSettings(settings as unknown as Settings)
    return { content: [{ type: 'text', text: `已修改 ${key} = ${JSON.stringify(args.value)}` }] }
  }
  if (TOOLS.some((tool) => tool.name === name)) {
    const outcome = await handleWrite(name, args)
    if (!outcome.ok) throw new Error(outcome.message)
    return { content: [{ type: 'text', text: outcome.message }] }
  }
  throw new Error(`Unknown tool: ${name}`)
}

function createSdkServer(): Server {
  const sdk = new Server(
    { name: 'onemail', version: '1.6.2' },
    { capabilities: { tools: {} } }
  )
  sdk.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }))
  sdk.setRequestHandler(CallToolRequestSchema, async (request) => {
    return await callTool(request.params.name, (request.params.arguments ?? {}) as Record<string, unknown>)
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
  if (!settings.mcp.enabled) throw new Error('MCP 未启用，请先在设置 → MCP 中打开')
  if (server) {
    if (server.listening && port === settings.mcp.port) {
      return { ok: true, port, url: `http://127.0.0.1:${port}/mcp` }
    }
    await stopMcpServer()
  }
  port = settings.mcp.port
  const created = http.createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (url.pathname === '/mcp') {
      try {
        let parsedBody: unknown
        if (request.method === 'POST') {
          const chunks: Buffer[] = []
          for await (const chunk of request) chunks.push(Buffer.from(chunk))
          const raw = Buffer.concat(chunks).toString('utf8')
          parsedBody = raw ? JSON.parse(raw) : undefined
        }
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
        const sdk = createSdkServer()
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
  response.end(JSON.stringify({ name: 'onemail', version: '1.6.2' }))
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
    if (code === 'EADDRINUSE') throw new Error(`端口 ${port} 已被占用，请换一个端口`)
    if (code === 'EACCES') throw new Error(`没有权限监听端口 ${port}，请换一个端口`)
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
