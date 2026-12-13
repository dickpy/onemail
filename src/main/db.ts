import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import initSqlJs, { type Database, type SqlValue } from 'sql.js'
import type { ListQuery, MessageDetail, MessageSummary, SearchQuery } from '../shared/types'
import { getFolders } from './folders'
import { getAccounts } from './accounts'

let db: Database
let dbFile: string
let saveTimer: NodeJS.Timeout | null = null

function activeAccountIds(): string[] {
  return getAccounts()
    .filter((account) => account.enabled && !account.hidden)
    .map((account) => account.id)
}

export async function initDatabase(): Promise<void> {
  const wasmFile = app.isPackaged
    ? path.join(process.resourcesPath, 'sql-wasm.wasm')
    : require.resolve('sql.js/dist/sql-wasm.wasm')
  const SQL = await initSqlJs({
    locateFile: () => wasmFile
  })
  const dir = path.join(process.env.APPDATA ?? app.getPath('appData'), 'onemail-windows', 'data')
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
  `)
  try {
    db.run('ALTER TABLE messages ADD COLUMN remote_id TEXT')
  } catch {
    // column already exists
  }
  db.run(`
    UPDATE messages SET
      subject = replace(subject, 'onemail', 'onemail'),
      from_name = replace(from_name, 'onemail', 'onemail'),
      snippet = replace(snippet, 'onemail', 'onemail'),
      json = replace(json, 'onemail', 'onemail')
    WHERE account_id = 'demo-account'
      AND (subject LIKE '%onemail%' OR from_name LIKE '%onemail%' OR snippet LIKE '%onemail%' OR json LIKE '%onemail%')
  `)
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
  const json = detail ? JSON.stringify(detail) : null
  const existing = rows('SELECT json FROM messages WHERE id = ?', [message.id])[0]
  const existingJson = existing?.json ? String(existing.json) : null
  const payload = json ?? existingJson ?? JSON.stringify(message)
  db.run(
    `INSERT INTO messages (id, account_id, folder_path, uid, remote_id, date, subject, from_name, from_email, snippet,
      unread, starred, draft, has_attachments, labels, category, pinned, snoozed_until, size, json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
      folder_path = excluded.folder_path,
      uid = excluded.uid,
      remote_id = excluded.remote_id,
      date = excluded.date,
      subject = excluded.subject,
      from_name = excluded.from_name,
      from_email = excluded.from_email,
      snippet = excluded.snippet,
      unread = excluded.unread,
      starred = excluded.starred,
      draft = excluded.draft,
      has_attachments = excluded.has_attachments,
      labels = excluded.labels,
      category = excluded.category,
      pinned = excluded.pinned,
      snoozed_until = excluded.snoozed_until,
      size = excluded.size,
      json = excluded.json`,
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
      message.pinned ? 1 : 0,
      message.snoozedUntil ?? null,
      message.size ?? null,
      payload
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
    messageId: String(row.id),
    subject: String(row.subject ?? ''),
    from: { name: String(row.from_name ?? ''), email: String(row.from_email ?? '') },
    to: [],
    cc: [],
    date: Number(row.date),
    snippet: String(row.snippet ?? ''),
    unread: Boolean(row.unread),
    starred: Boolean(row.starred),
    answered: false,
    draft: Boolean(row.draft),
    hasAttachments: Boolean(row.has_attachments),
    labels: JSON.parse(String(row.labels ?? '[]')) as string[],
    category: row.category ? String(row.category) : undefined,
    pinned: Boolean(row.pinned),
    snoozedUntil: row.snoozed_until ? Number(row.snoozed_until) : undefined,
    size: row.size ? Number(row.size) : undefined
  }
}

export function listMessages(query: ListQuery): MessageSummary[] {
  const where: string[] = []
  const params: SqlValue[] = []
  where.push('(snoozed_until IS NULL OR snoozed_until <= ?)')
  params.push(Date.now())
  if (query.accountId) {
    const requested = getAccounts().find((account) => account.id === query.accountId && account.enabled && !account.hidden)
    if (requested) {
      where.push('account_id = ?')
      params.push(query.accountId)
    } else {
      where.push('1 = 0')
    }
  } else {
    const visible = activeAccountIds()
    if (visible.length) {
      where.push(`account_id IN (${visible.map(() => '?').join(',')})`)
      params.push(...visible)
    } else {
      where.push('1 = 0')
    }
  }
  if (query.folderPath) {
    where.push('folder_path = ?')
    params.push(query.folderPath)
  }
  if (query.unified) {
    const folderKinds: Record<string, string[]> = {
      inbox: ['inbox'],
      sent: ['sent'],
      drafts: ['drafts'],
      spam: ['spam'],
      trash: ['trash'],
      archive: ['archive', 'all'],
      all: []
    }
    const kinds = folderKinds[query.unified] ?? []
    const folders = getFolders()
      .filter((folder) => kinds.includes(folder.kind))
      .map((folder) => folder.path)
    if (folders.length) {
      where.push(`folder_path IN (${folders.map(() => '?').join(',')})`)
      params.push(...folders)
    } else if (query.unified !== 'all') {
      where.push('1 = 0')
    }
  }
  if (query.category) {
    where.push('category = ?')
    params.push(query.category)
  }
  if (query.starred !== undefined) {
    where.push('starred = ?')
    params.push(query.starred ? 1 : 0)
  }
  const sql = `SELECT * FROM messages ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY pinned DESC, date DESC LIMIT ? OFFSET ?`
  params.push(query.limit ?? 100, query.offset ?? 0)
  return rows(sql, params).map(rowToSummary)
}

export function getMessageSummary(id: string): MessageSummary | undefined {
  const row = rows('SELECT * FROM messages WHERE id = ? LIMIT 1', [id])[0]
  return row ? rowToSummary(row) : undefined
}

export function searchMessages(query: SearchQuery): MessageSummary[] {
  const where: string[] = []
  const params: SqlValue[] = []
  where.push('(snoozed_until IS NULL OR snoozed_until <= ?)')
  params.push(Date.now())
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
    where.push('date > ?')
    params.push(Date.parse(operators.after))
  }
  if (operators.before) {
    where.push('date < ?')
    params.push(Date.parse(operators.before))
  }
  if (query.accountId) {
    const requested = getAccounts().find((account) => account.id === query.accountId && account.enabled && !account.hidden)
    if (requested) {
      where.push('account_id = ?')
      params.push(query.accountId)
    } else {
      where.push('1 = 0')
    }
  } else {
    const visible = activeAccountIds()
    if (visible.length) {
      where.push(`account_id IN (${visible.map(() => '?').join(',')})`)
      params.push(...visible)
    } else {
      where.push('1 = 0')
    }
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
    where.push('date > ?')
    params.push(query.after)
  }
  if (query.label) {
    where.push('labels LIKE ?')
    params.push(`%${query.label}%`)
  }
  const sql = `SELECT * FROM messages ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY date DESC LIMIT ? OFFSET ?`
  params.push(query.limit ?? 100, query.offset ?? 0)
  return rows(sql, params).map(rowToSummary)
}

export function getMessage(id: string): MessageDetail | null {
  const row = rows('SELECT json FROM messages WHERE id = ?', [id])[0]
  if (!row?.json) return null
  return JSON.parse(String(row.json)) as MessageDetail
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

export function setMessageFlags(ids: string[], flags: { seen?: boolean; flagged?: boolean; draft?: boolean }): void {
  for (const id of ids) {
    const detail = getMessage(id)
    if (!detail) continue
    if (flags.seen !== undefined) detail.unread = !flags.seen
    if (flags.flagged !== undefined) detail.starred = flags.flagged
    if (flags.draft !== undefined) detail.draft = flags.draft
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

export function setMessagePinned(ids: string[], pinned: boolean): void {
  for (const id of ids) {
    const detail = getMessage(id)
    if (!detail) continue
    detail.pinned = pinned
    upsertMessage(detail, detail)
  }
}

export function setMessageSnooze(ids: string[], until: number | undefined): void {
  for (const id of ids) {
    const detail = getMessage(id)
    if (!detail) continue
    detail.snoozedUntil = until
    upsertMessage(detail, detail)
  }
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
     ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, json = excluded.json`,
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
