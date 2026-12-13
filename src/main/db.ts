import { app } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import initSqlJs, { type Database, type SqlValue } from 'sql.js'
import { mainT } from './i18n'
import type {
  AgentEngine,
  AgentMessage,
  AgentSession,
  Contact,
  AttachmentQuery,
  MailAttachmentItem,
  MailRange,
  TaskView,
  Workspace,
  ListQuery,
  MessageDetail,
  MessageSummary,
  SearchQuery
} from '../shared/types'
import { getFolders } from './folders'
import { getAccounts } from './accounts'
import { readJson } from './store'
import { mailTasks, mailText } from '../shared/mailTasks'
import { coreInfo } from '../shared/mailInfo'
import { attachmentTextAvailable, attachmentTextSearch } from './attachmentText'

let db: Database
let dbFile: string
let saveTimer: NodeJS.Timeout | null = null

export function activeAccountIds(range: MailRange & { accountId?: string } = {}): string[] {
  const workspace = range.workspaceId
    ? readJson<Workspace[]>('workspaces', []).find(item => item.id === range.workspaceId)
    : undefined
  return getAccounts()
    .filter(account => account.enabled && !account.hidden &&
      (!range.workspaceId || workspace?.accountIds.includes(account.id)) &&
      (!range.accountId || range.accountId === account.id) &&
      (!range.accountIds || range.accountIds.includes(account.id)))
    .map((account) => account.id)
    .sort()
}

export function rangeKey(range: MailRange = {}) {
  return JSON.stringify([range.workspaceId || '', activeAccountIds(range)])
}

export async function initDatabase(): Promise<void> {
  const wasmFile = app.isPackaged
    ? path.join(process.resourcesPath, 'sql-wasm.wasm')
    : require.resolve('sql.js/dist/sql-wasm.wasm')
  const SQL = await initSqlJs({
    locateFile: () => wasmFile
  })
  const dir = path.join(app.getPath('userData'), 'data')
  fs.mkdirSync(dir, { recursive: true })
  dbFile = path.join(dir, 'mail.sqlite')
  db = fs.existsSync(dbFile) ? new SQL.Database(fs.readFileSync(dbFile)) : new SQL.Database()
  db.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      folder_path TEXT NOT NULL,
      uid INTEGER NOT NULL,
      remote_id TEXT,
      date INTEGER NOT NULL,
      subject TEXT,
      from_name TEXT,
      from_email TEXT,
      snippet TEXT,
      unread INTEGER DEFAULT 0,
      starred INTEGER DEFAULT 0,
      draft INTEGER DEFAULT 0,
      has_attachments INTEGER DEFAULT 0,
      labels TEXT DEFAULT '[]',
      category TEXT,
      category_source TEXT DEFAULT 'rule',
      pinned INTEGER DEFAULT 0,
      snoozed_until INTEGER,
      size INTEGER,
      json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_messages_account ON messages(account_id);
    CREATE INDEX IF NOT EXISTS idx_messages_folder ON messages(account_id, folder_path);
    CREATE INDEX IF NOT EXISTS idx_messages_date ON messages(date DESC);
    CREATE INDEX IF NOT EXISTS idx_messages_subject ON messages(subject);
    CREATE TABLE IF NOT EXISTS drafts (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS agent_sessions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      engine TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS agent_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_agent_messages_session ON agent_messages(session_id, created_at);
  `)
  try {
    db.run('ALTER TABLE messages ADD COLUMN remote_id TEXT')
  } catch {
    // column already exists
  }
  try {
    db.run("ALTER TABLE messages ADD COLUMN category_source TEXT DEFAULT 'rule'")
  } catch {
    // column already exists
  }
  const columns = new Set(rows('PRAGMA table_info(messages)').map(column => column.name))
  const fields: Record<string, string> = {
    internet_id: 'TEXT', thread_id: 'TEXT', answered: 'INTEGER DEFAULT 0', needs_reply: 'INTEGER DEFAULT 0',
    needs_action: 'INTEGER DEFAULT 0', deadline: 'TEXT', priority: 'INTEGER DEFAULT 0', task_version: 'INTEGER DEFAULT 0'
  }
  for (const [name, type] of Object.entries(fields)) {
    if (!columns.has(name)) db.run(`ALTER TABLE messages ADD COLUMN ${name} ${type}`)
  }
  if (!rows('PRAGMA table_info(agent_sessions)').some(column => column.name === 'scope')) {
    db.run("ALTER TABLE agent_sessions ADD COLUMN scope TEXT DEFAULT ''")
  }
  db.run(`CREATE INDEX IF NOT EXISTS idx_mail_order ON messages(account_id, folder_path, pinned DESC, date DESC, id);
    CREATE INDEX IF NOT EXISTS idx_mail_thread ON messages(account_id, thread_id, date);
    CREATE INDEX IF NOT EXISTS idx_mail_internet_id ON messages(account_id, internet_id);
    CREATE INDEX IF NOT EXISTS idx_mail_snooze ON messages(snoozed_until);
    CREATE INDEX IF NOT EXISTS idx_mail_category ON messages(account_id, category, date DESC);`)
  // Populate the compact list index for databases created before actionable inboxes.
  db.run('BEGIN')
  try {
    for (;;) {
      const batch = rows('SELECT id,json FROM messages WHERE task_version IS NULL OR task_version < 2 LIMIT 300')
      if (!batch.length) break
      for (const row of batch) {
        const mail = JSON.parse(String(row.json)) as MessageDetail
        const task = mailTasks(mail, mailText(mail))
        db.run(`UPDATE messages SET internet_id=?, thread_id=?, answered=?, needs_reply=?, needs_action=?, deadline=?, task_version=2 WHERE id=?`,
          [mail.messageId || String(row.id), mail.threadId || '', Number(!!mail.answered), Number(task.reply),
            Number(task.requiresAction), task.due || null, String(row.id)])
      }
    }
    db.run('COMMIT')
  } catch (error) {
    db.run('ROLLBACK')
    throw error
  }
  persistSoon()
}

export function persistSoon(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    persistNow()
  }, 800)
}

export function persistNow(): void {
  if (!db) return
  const data = Buffer.from(db.export())
  const temp = `${dbFile}.tmp`
  fs.writeFileSync(temp, data)
  fs.renameSync(temp, dbFile)
}

function rows(sql: string, params: SqlValue[] = []): Record<string, SqlValue>[] {
  const stmt = db.prepare(sql)
  stmt.bind(params)
  const out: Record<string, SqlValue>[] = []
  while (stmt.step()) out.push(stmt.getAsObject())
  stmt.free()
  return out
}

export function upsertMessage(message: MessageDetail | MessageSummary, detail?: MessageDetail): boolean {
  const existing = rows('SELECT id FROM messages WHERE id = ?', [message.id])[0]
  const payload = JSON.stringify(detail ?? message)
  const task = mailTasks(message, detail ? mailText(detail) : undefined)
  db.run(
    `INSERT INTO messages (id, account_id, folder_path, uid, remote_id, date, subject, from_name, from_email, snippet,
      unread, starred, draft, has_attachments, labels, category, category_source, pinned, snoozed_until, size, json,
      internet_id, thread_id, answered, needs_reply, needs_action, deadline, task_version)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
      folder_path = excluded.folder_path,
      uid = excluded.uid,
      remote_id = excluded.remote_id,
      date = excluded.date,
      subject = excluded.subject,
      from_name = excluded.from_name,
      from_email = excluded.from_email,
      snippet = COALESCE(NULLIF(excluded.snippet,''),messages.snippet),
      unread = excluded.unread,
      starred = excluded.starred,
      draft = excluded.draft,
      has_attachments = excluded.has_attachments,
      labels = excluded.labels,
      category = CASE WHEN messages.category_source IN ('llm', 'user') THEN messages.category ELSE excluded.category END,
      category_source = CASE WHEN messages.category_source IN ('llm', 'user') THEN messages.category_source ELSE excluded.category_source END,
      pinned = COALESCE(?,messages.pinned),
      snoozed_until = COALESCE(excluded.snoozed_until,messages.snoozed_until),
      internet_id = excluded.internet_id,
      thread_id = COALESCE(NULLIF(excluded.thread_id,''),messages.thread_id),
      answered = MAX(messages.answered,excluded.answered),
      needs_reply = MAX(messages.needs_reply,excluded.needs_reply),
      needs_action = MAX(messages.needs_action,excluded.needs_action),
      deadline = COALESCE(excluded.deadline,messages.deadline),
      task_version = 2,
      size = excluded.size,
      json = CASE WHEN ? THEN excluded.json ELSE messages.json END`,
    [
      message.id,
      message.accountId,
      message.folderPath,
      message.uid,
      message.remoteId ?? null,
      message.date,
      message.subject,
      message.from.name,
      message.from.email,
      message.snippet,
      message.unread ? 1 : 0,
      message.starred ? 1 : 0,
      message.draft ? 1 : 0,
      message.hasAttachments ? 1 : 0,
      JSON.stringify(message.labels ?? []),
      message.category ?? null,
      message.categorySource ?? 'rule',
      message.pinned ? 1 : 0,
      message.snoozedUntil ?? null,
      message.size ?? null,
      payload, message.messageId || message.id, message.threadId || '', Number(!!message.answered),
      Number(task.reply), Number(task.requiresAction), task.due ?? null,
      2, message.pinned == null ? null : Number(message.pinned), Number(!!detail)
    ]
  )
  persistSoon()
  return !existing
}

function rowToSummary(row: Record<string, SqlValue>): MessageSummary {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    folderPath: String(row.folder_path),
    uid: Number(row.uid),
    remoteId: row.remote_id ? String(row.remote_id) : undefined,
    messageId: String(row.internet_id || row.id),
    threadId: row.thread_id ? String(row.thread_id) : undefined,
    subject: String(row.subject ?? ''),
    from: { name: String(row.from_name ?? ''), email: String(row.from_email ?? '') },
    to: [],
    cc: [],
    date: Number(row.date),
    snippet: String(row.snippet ?? ''),
    unread: Boolean(row.unread),
    starred: Boolean(row.starred),
    answered: Boolean(row.answered),
    deadline: row.deadline ? String(row.deadline) : undefined,
    task: row.needs_reply && !row.answered ? 'reply' : row.needs_action ? 'action' : 'other',
    important: Boolean(row.priority),
    draft: Boolean(row.draft),
    hasAttachments: Boolean(row.has_attachments),
    labels: JSON.parse(String(row.labels ?? '[]')) as string[],
    category: row.category ? String(row.category) : undefined,
    categorySource: row.category_source ? String(row.category_source) as MessageSummary['categorySource'] : undefined,
    pinned: Boolean(row.pinned),
    snoozedUntil: row.snoozed_until ? Number(row.snoozed_until) : undefined,
    size: row.size ? Number(row.size) : undefined
  }
}

const summaryColumns = `id, account_id, folder_path, uid, remote_id, date, subject, from_name, from_email, snippet,
  unread, starred, draft, has_attachments, labels, category, category_source, pinned, snoozed_until, size,
  internet_id, thread_id, answered, needs_reply, needs_action, deadline, priority`

function folderFilter(kinds: string[], params: SqlValue[]) {
  const folders = getFolders().filter(folder => kinds.includes(folder.kind))
  if (!folders.length) return '0'
  const terms = folders.map(folder => {
    params.push(folder.accountId, folder.path)
    return '(account_id = ? AND folder_path = ?)'
  })
  return `(${terms.join(' OR ')})`
}

function vipFilter(params: SqlValue[]) {
  const vip = readJson<Contact[]>('contacts', []).filter(item => item.vip && !item.blocked).map(item => item.email.toLowerCase())
  if (!vip.length) return '0'
  params.push(...vip)
  return `LOWER(from_email) IN (${vip.map(() => '?')})`
}

function taskFilter(task: TaskView, params: SqlValue[]) {
  switch (task) {
    case 'snoozed': return 'snoozed_until > ?'
    case 'waiting':
      return `${folderFilter(['sent'], params)} AND NOT EXISTS (SELECT 1 FROM messages newer
        WHERE newer.account_id = messages.account_id AND newer.date > messages.date AND newer.draft = 0
        AND (newer.thread_id = messages.internet_id OR (messages.thread_id <> '' AND newer.thread_id = messages.thread_id)))`
    case 'needsReply': return `${folderFilter(['inbox'], params)} AND needs_reply=1 AND answered=0`
    case 'action': return `${folderFilter(['inbox'], params)} AND needs_action=1 AND answered=0`
    case 'vip': return vipFilter(params)
    case 'important': return `${folderFilter(['inbox'], params)} AND (priority=1 OR pinned=1 OR starred=1 OR ${vipFilter(params)})`
  }
}

function baseFilters(query: ListQuery | SearchQuery) {
  const accounts = activeAccountIds(query)
  const params: SqlValue[] = [...accounts, Date.now()]
  const where = [accounts.length ? `account_id IN (${accounts.map(() => '?')})` : '0']
  if (query.task === 'snoozed') where.push('snoozed_until > ?')
  else {
    where.push('(snoozed_until IS NULL OR snoozed_until <= ?)')
    if (query.task) where.push(`(${taskFilter(query.task, params)})`)
  }
  return { where, params }
}

const folderKinds = {
  inbox: ['inbox'], sent: ['sent'], drafts: ['drafts'], spam: ['spam'], trash: ['trash'],
  archive: ['archive', 'all'], all: []
}

export function mailCounts(range: MailRange) {
  const ids = activeAccountIds(range)
  const counts: Record<string, number> = {}
  if (!ids.length) return counts
  const params: SqlValue[] = []
  const filters = {
    inbox: folderFilter(['inbox'], params),
    vip: vipFilter(params),
    sent: folderFilter(['sent'], params),
    drafts: folderFilter(['drafts'], params)
  }
  const grouped = rows(`SELECT ${filters.inbox} AS in_inbox, ${filters.vip} AS vip, ${filters.sent} AS sent,
    ${filters.drafts} AS in_drafts, category, COUNT(*) AS total, SUM(unread) AS unread, SUM(starred) AS starred,
    SUM(needs_reply AND NOT answered) AS reply, SUM(needs_action AND NOT answered) AS actions,
    SUM(priority OR pinned OR starred) AS important
    FROM messages WHERE account_id IN (${ids.map(() => '?')}) AND (snoozed_until IS NULL OR snoozed_until<=?)
    GROUP BY in_inbox,vip,sent,in_drafts,category`, [...params,...ids,Date.now()])
  function add(key: string, value: SqlValue) { counts[key] = (counts[key] || 0) + Number(value) }
  for (const row of grouped) {
    if (row.in_inbox) {
      add('inbox',row.unread)
      add('all',row.total)
      add('needsReply',row.reply)
      add('action',row.actions)
      add('important',row.vip ? row.total : row.important)
      add(String(row.category || 'Primary'),row.total)
    }
    if (row.in_drafts) add('drafts',row.total)
    add('starred',row.starred)
  }
  add('snoozed',rows(`SELECT COUNT(*) AS n FROM messages WHERE account_id IN (${ids.map(() => '?')}) AND snoozed_until>?`,[...ids,Date.now()])[0].n)
  add('drafts',rows(`SELECT COUNT(*) AS n FROM drafts WHERE account_id IN (${ids.map(() => '?')})`,ids)[0].n)
  return counts
}

export function mailUnreadByAccount(): Record<string, number> {
  const ids = activeAccountIds()
  const counts: Record<string, number> = {}
  if (!ids.length) return counts
  const params: SqlValue[] = []
  const folders = folderFilter(['inbox'], params)
  const result = rows(`SELECT account_id, COUNT(*) AS unread FROM messages
    WHERE ${folders} AND unread=1 AND account_id IN (${ids.map(() => '?').join(',')})
    GROUP BY account_id`, [...params, ...ids])
  for (const accountId of ids) counts[accountId] = 0
  for (const row of result) counts[String(row.account_id)] = Number(row.unread)
  return counts
}

export function listMessages(query: ListQuery): MessageSummary[] {
  const { where, params } = baseFilters(query)
  if (query.folderPath) {
    where.push('folder_path = ?')
    params.push(query.folderPath)
  }
  if (query.unified && query.unified !== 'all') where.push(folderFilter(folderKinds[query.unified],params))
  if (query.after != null) { where.push('date >= ?'); params.push(query.after) }
  if (query.before != null) { where.push('date < ?'); params.push(query.before) }
  if (query.unread != null) { where.push('unread = ?'); params.push(Number(query.unread)) }
  if (query.category) {
    where.push("COALESCE(category,'Primary') = ?")
    params.push(query.category)
  }
  if (query.starred !== undefined) {
    where.push('starred = ?')
    params.push(query.starred ? 1 : 0)
  }
  if (query.label) {
    const escaped = query.label.replace(/[\\%_]/g, '\\$&')
    where.push("labels LIKE ? ESCAPE '\\'")
    params.push(`%"${escaped}"%`)
  }
  const order = query.newestFirst ? 'date DESC' : query.task === 'snoozed' ? 'snoozed_until' : 'pinned DESC, date DESC'
  const sql = `SELECT ${summaryColumns} FROM messages WHERE ${where.join(' AND ')} ORDER BY ${order}, id LIMIT ? OFFSET ?`
  params.push(query.limit ?? 100, query.offset ?? 0)
  return rows(sql, params).map(rowToSummary)
}

export function getMessageSummary(id: string): MessageSummary | undefined {
  const row = rows(`SELECT ${summaryColumns} FROM messages WHERE id = ? LIMIT 1`, [id])[0]
  return row ? rowToSummary(row) : undefined
}

export function searchMessages(query: SearchQuery): MessageSummary[] {
  const { where, params } = baseFilters(query)
  let text = query.text.trim()
  const operators: Record<string, string> = {}
  for (const match of text.matchAll(/\b(from|to|subject|label|has|is|after|before):("[^"]+"|\S+)/gi)) {
    operators[match[1].toLowerCase()] = match[2].replace(/^"|"$/g, '')
  }
  text = text.replace(/\b(from|to|subject|label|has|is|after|before):("[^"]+"|\S+)/gi, '').trim()
  if (text) {
    where.push('(subject LIKE ? OR from_name LIKE ? OR from_email LIKE ? OR snippet LIKE ? OR json LIKE ?)')
    const like = `%${text}%`
    params.push(like, like, like, like, like)
  }
  if (operators.from) {
    where.push('(from_email LIKE ? OR from_name LIKE ?)')
    params.push(`%${operators.from}%`, `%${operators.from}%`)
  }
  if (operators.to) {
    where.push('json LIKE ?')
    params.push(`%${operators.to}%`)
  }
  if (operators.subject) {
    where.push('subject LIKE ?')
    params.push(`%${operators.subject}%`)
  }
  if (operators.label) {
    where.push('labels LIKE ?')
    params.push(`%${operators.label}%`)
  }
  if (operators.has === 'attachment') {
    where.push('has_attachments = 1')
  }
  if (operators.is === 'unread') where.push('unread = 1')
  if (operators.is === 'read') where.push('unread = 0')
  if (operators.is === 'starred') where.push('starred = 1')
  if (operators.after) {
    where.push('date >= ?')
    params.push(Date.parse(`${operators.after}T00:00:00`))
  }
  if (operators.before) {
    where.push('date < ?')
    params.push(Date.parse(`${operators.before}T00:00:00`))
  }
  if (query.folderPath) {
    where.push('folder_path = ?')
    params.push(query.folderPath)
  }
  if (query.from) {
    where.push('(from_email LIKE ? OR from_name LIKE ?)')
    params.push(`%${query.from}%`, `%${query.from}%`)
  }
  if (query.unread !== undefined) {
    where.push('unread = ?')
    params.push(query.unread ? 1 : 0)
  }
  if (query.starred !== undefined) {
    where.push('starred = ?')
    params.push(query.starred ? 1 : 0)
  }
  if (query.hasAttachment !== undefined) {
    where.push('has_attachments = ?')
    params.push(query.hasAttachment ? 1 : 0)
  }
  if (query.before) {
    where.push('date < ?')
    params.push(query.before)
  }
  if (query.after) {
    where.push('date >= ?')
    params.push(query.after)
  }
  if (query.label) {
    where.push('labels LIKE ?')
    params.push(`%${query.label}%`)
  }
  const sql = `SELECT ${summaryColumns} FROM messages ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY date DESC, id LIMIT ? OFFSET ?`
  params.push(query.limit ?? 100, query.offset ?? 0)
  return rows(sql, params).map(rowToSummary)
}

export async function listAttachmentItems(query: AttachmentQuery): Promise<MailAttachmentItem[]> {
  const ids = activeAccountIds(query)
  if (!ids.length) return []
  const where = [`account_id IN (${ids.map(() => '?').join(',')})`, 'draft = 0', 'has_attachments = 1']
  const params: SqlValue[] = [...ids]
  const limit = Math.max(1, Math.min(2_000, query.limit ?? 500))
  const offset = Math.max(0, query.offset ?? 0)
  params.push(limit, offset)
  const accounts = new Map(getAccounts().map((account) => [account.id, account]))
  const items = rows(`SELECT id, account_id, date, subject, snippet, from_name, from_email, json
    FROM messages WHERE ${where.join(' AND ')} ORDER BY date DESC, id LIMIT ? OFFSET ?`, params)
    .flatMap((row) => {
      let mail: MessageDetail
      try {
        mail = JSON.parse(String(row.json)) as MessageDetail
      } catch {
        return []
      }
      const account = accounts.get(String(row.account_id))
      if (!account) return []
      const info = coreInfo(mail)
      return (mail.attachments ?? []).filter((attachment) => !attachment.inline).flatMap((attachment) => {
        const filename = attachment.filename.toLowerCase()
        const kind = filename.match(/\.(pdf|ofd|xml)$/) && info?.kind === 'invoice'
          ? 'invoice'
          : filename.match(/\.(pdf|docx?|xlsx?|pptx?|odt|ods|txt|csv|rtf)$/)
            ? 'document'
            : filename.match(/\.(png|jpe?g|gif|webp|bmp|svg)$/)
              ? 'image'
              : filename.match(/\.(zip|7z|rar|tar|gz)$/)
                ? 'archive'
                : info?.kind === 'invoice'
                  ? 'invoice'
                  : 'other'
        if (query.kind && query.kind !== 'all' && query.kind !== kind) return []
        return [{
          messageId: String(row.id),
          accountId: String(row.account_id),
          accountEmail: account.email,
          subject: String(row.subject ?? ''),
          sender: { name: String(row.from_name ?? ''), email: String(row.from_email ?? '') },
          date: Number(row.date),
          attachment,
          contentIndexed: attachmentTextAvailable(attachment),
          invoice: kind === 'invoice' ? {
            amount: info?.value || undefined,
            invoiceNumber: info?.details.find((detail) => /^[A-Z0-9-]{6,24}$/i.test(detail)),
            date: info?.details.find((detail) => /\d{4}[-/.年]\d{1,2}/.test(detail))
          } : undefined
        } satisfies MailAttachmentItem]
      })
    }) as MailAttachmentItem[]
  if (!query.text?.trim()) return items
  const needle = query.text.trim().toLowerCase()
  const matches: MailAttachmentItem[] = []
  for (const item of items.slice(0, 500)) {
    const metadata = `${item.subject} ${item.sender.name} ${item.sender.email} ${item.attachment.filename}`.toLowerCase()
    if (metadata.includes(needle) || (needle.length >= 2 && await attachmentTextSearch(item.attachment, query.text))) matches.push(item)
  }
  return matches
}

export function getMessage(id: string): MessageDetail | null {
  const row = rows('SELECT * FROM messages WHERE id = ? LIMIT 1', [id])[0]
  if (!row?.json) return null
  const detail = JSON.parse(String(row.json)) as MessageDetail
  return { ...detail, ...rowToSummary(row), to: detail.to ?? [], cc: detail.cc ?? [] }
}

export function setPriority(ids: string[], important: boolean) {
  if (ids.length) {
    db.run(`UPDATE messages SET priority=? WHERE id IN (${ids.map(() => '?')})`, [Number(important), ...ids])
    persistSoon()
  }
}

export function markAnswered(accountId: string, messageId?: string) {
  if (!messageId) return
  db.run('UPDATE messages SET answered=1 WHERE account_id=? AND internet_id=?', [accountId, messageId])
  persistSoon()
}

export function dueReminders(now: number) {
  const ids = activeAccountIds()
  if (!ids.length) return []
  const due = rows(`SELECT ${summaryColumns} FROM messages WHERE snoozed_until>0 AND snoozed_until<=?
    AND account_id IN (${ids.map(() => '?')})`, [now,...ids]).map(rowToSummary)
  if (due.length) setMessageSnooze(due.map(item => item.id),undefined)
  return due
}

export function deleteMessages(ids: string[]): void {
  if (!ids.length) return
  db.run(`DELETE FROM messages WHERE id IN (${ids.map(() => '?').join(',')})`, ids)
  persistSoon()
}

export function deleteByRemoteIds(accountId: string, remoteIds: string[]): void {
  if (!remoteIds.length) return
  db.run(
    `DELETE FROM messages WHERE account_id = ? AND remote_id IN (${remoteIds.map(() => '?').join(',')})`,
    [accountId, ...remoteIds]
  )
  persistSoon()
}

export function setMessageFlags(ids: string[], flags: { seen?: boolean; flagged?: boolean; draft?: boolean; answered?:boolean }): void {
  for (const id of ids) {
    const detail = getMessage(id)
    if (!detail) continue
    if (flags.seen !== undefined) detail.unread = !flags.seen
    if (flags.flagged !== undefined) detail.starred = flags.flagged
    if (flags.draft !== undefined) detail.draft = flags.draft
    if (flags.answered !== undefined) detail.answered = flags.answered
    upsertMessage(detail, detail)
  }
  persistSoon()
}

export function setMessageLabels(ids: string[], labels: string[]): void {
  for (const id of ids) {
    const detail = getMessage(id)
    if (detail) {
      detail.labels = labels
      upsertMessage(detail, detail)
    } else {
      db.run('UPDATE messages SET labels = ? WHERE id = ?', [JSON.stringify(labels), id])
    }
  }
  persistSoon()
}

export function setMessageCategory(
  ids: string[],
  category: string,
  source: 'rule' | 'llm' | 'user'
): void {
  if (!ids.length) return
  db.run(
    `UPDATE messages SET category = ?, category_source = ? WHERE id IN (${ids.map(() => '?').join(',')})`,
    [category, source, ...ids]
  )
  for (const id of ids) {
    const detail = getMessage(id)
    if (!detail) continue
    detail.category = category
    detail.categorySource = source
    db.run('UPDATE messages SET json = ? WHERE id = ?', [JSON.stringify(detail), id])
  }
  persistSoon()
}

export function listCategoryCorrections(limit = 8, accountIds = activeAccountIds()): { fromEmail: string; subject: string; category: string }[] {
  return rows(
    `SELECT from_email, subject, category FROM messages WHERE category_source = 'user' AND account_id IN (${accountIds.map(() => '?')}) ORDER BY date DESC LIMIT ?`,
    [...accountIds,limit]
  ).map((row) => ({
    fromEmail: String(row.from_email ?? ''),
    subject: String(row.subject ?? ''),
    category: String(row.category ?? '')
  }))
}

export function setMessagePinned(ids: string[], pinned: boolean): void {
  for (const id of ids) {
    const detail = getMessage(id)
    if (!detail) continue
    detail.pinned = pinned
    upsertMessage(detail, detail)
  }
}

export function setMessageSnooze(ids: string[], until: number | undefined): void {
  if (!ids.length) return
  db.run(`UPDATE messages SET snoozed_until=? WHERE id IN (${ids.map(() => '?')})`, [until || null, ...ids])
  persistSoon()
}

export function unreadCounts(): Record<string, number> {
  const out: Record<string, number> = {}
  const visible = activeAccountIds()
  if (!visible.length) return out
  const list = rows(
    `SELECT account_id, COUNT(*) AS n FROM messages WHERE unread = 1 AND account_id IN (${visible.map(() => '?').join(',')}) GROUP BY account_id`,
    visible
  )
  for (const row of list) {
    out[String(row.account_id)] = Number(row.n)
  }
  return out
}

export function folderUnread(accountId: string, folderPath: string): number {
  const row = rows('SELECT COUNT(*) AS n FROM messages WHERE account_id = ? AND folder_path = ? AND unread = 1', [
    accountId,
    folderPath
  ])[0]
  return row ? Number(row.n) : 0
}

export function messageCount(accountId?: string): number {
  const row = accountId
    ? rows('SELECT COUNT(*) AS n FROM messages WHERE account_id = ?', [accountId])[0]
    : (() => {
        const visible = activeAccountIds()
        return visible.length
          ? rows(`SELECT COUNT(*) AS n FROM messages WHERE account_id IN (${visible.map(() => '?').join(',')})`, visible)[0]
          : undefined
      })()
  return row ? Number(row.n) : 0
}

export function folderMessageCount(accountId: string, folderPath: string): number {
  const row = rows('SELECT COUNT(*) AS n FROM messages WHERE account_id = ? AND folder_path = ?', [
    accountId,
    folderPath
  ])[0]
  return row ? Number(row.n) : 0
}

export function saveDraftRow(id: string, accountId: string, updatedAt: number, json: string): void {
  db.run(
    `INSERT INTO drafts (id, account_id, updated_at, json) VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET account_id=excluded.account_id, updated_at=excluded.updated_at, json=excluded.json
     WHERE excluded.updated_at >= drafts.updated_at`,
    [id, accountId, updatedAt, json]
  )
  persistSoon()
}

export function listDraftRows(): { id: string; accountId: string; updatedAt: number; json: string }[] {
  return rows('SELECT * FROM drafts ORDER BY updated_at DESC').map((row) => ({
    id: String(row.id),
    accountId: String(row.account_id),
    updatedAt: Number(row.updated_at),
    json: String(row.json)
  }))
}

export function deleteDraftRow(id: string): void {
  db.run('DELETE FROM drafts WHERE id = ?', [id])
  persistSoon()
}

export function getMeta(key: string): string | undefined {
  const row = rows('SELECT value FROM meta WHERE key = ?', [key])[0]
  return row ? String(row.value) : undefined
}

export function setMeta(key: string, value: string): void {
  db.run('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value])
  persistSoon()
}

export function upsertAgentSession(id: string, title: string, engine: AgentEngine, scope = rangeKey(), at = Date.now()): AgentSession {
  const existing = rows('SELECT * FROM agent_sessions WHERE id = ?', [id])[0]
  if (existing) {
    if (existing.scope !== scope) throw new Error(mainT('err.sessionScopeChanged'))
    db.run('UPDATE agent_sessions SET engine = ?, updated_at = ? WHERE id = ?', [engine, at, id])
    persistSoon()
    return {
      id,
      title: String(existing.title),
      engine,
      createdAt: Number(existing.created_at),
      updatedAt: at
    }
  }
  db.run('INSERT INTO agent_sessions (id, title, engine, created_at, updated_at, scope) VALUES (?, ?, ?, ?, ?, ?)', [
    id,
    title,
    engine,
    at,
    at,
    scope
  ])
  persistSoon()
  return { id, title, engine, createdAt: at, updatedAt: at }
}

export function listAgentSessions(limit = 30, range: MailRange = {}): AgentSession[] {
  return rows('SELECT * FROM agent_sessions WHERE scope=? OR (scope=\'\' AND ?=1) ORDER BY updated_at DESC LIMIT ?', [rangeKey(range), Number(!range.workspaceId && !range.accountIds),limit]).map((row) => ({
    id: String(row.id),
    title: String(row.title),
    engine: String(row.engine) as AgentEngine,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at)
  }))
}

export function appendAgentMessage(
  sessionId: string,
  role: AgentMessage['role'],
  content: string,
  at = Date.now()
): AgentMessage {
  const message: AgentMessage = {
    id: crypto.randomUUID(),
    sessionId,
    role,
    content,
    createdAt: at
  }
  db.run('INSERT INTO agent_messages (id, session_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)', [
    message.id,
    message.sessionId,
    message.role,
    message.content,
    message.createdAt
  ])
  db.run('UPDATE agent_sessions SET updated_at = ? WHERE id = ?', [at, sessionId])
  persistSoon()
  return message
}

export function listAgentMessages(sessionId: string, limit = 200, range?: MailRange): AgentMessage[] {
  if (range) {
    const stored = rows('SELECT scope FROM agent_sessions WHERE id=?',[sessionId])[0]
    if (stored && stored.scope !== rangeKey(range) && (stored.scope || range.workspaceId || range.accountIds)) return []
  }
  const query = `SELECT * FROM (
    SELECT rowid AS rid, * FROM agent_messages WHERE session_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?
  ) ORDER BY created_at ASC, rid ASC`
  return rows(query, [sessionId, limit]).map((row) => ({
    id: String(row.id),
    sessionId: String(row.session_id),
    role: String(row.role) as AgentMessage['role'],
    content: String(row.content),
    createdAt: Number(row.created_at)
  }))
}

export function deleteAgentSession(id: string): void {
  db.run('DELETE FROM agent_messages WHERE session_id = ?', [id])
  db.run('DELETE FROM agent_sessions WHERE id = ?', [id])
  persistSoon()
}
