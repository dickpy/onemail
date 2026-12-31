import { app } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import initSqlJs, { type Database, type SqlValue } from 'sql.js'
import { mainT } from './i18n'
import type {
  AgentEngine,
  AgentMessage,
  AgentSource,
  AgentSession,
  Attachment,
  Contact,
  AttachmentQuery,
  MailAttachmentItem,
  MailRange,
  TaskView,
  ListQuery,
  MessageDetail,
  MessageSummary,
  RuleResult,
  SearchQuery
} from '../shared/types'
import { getFolders } from './folders'
import { getAccounts } from './accounts'
import { getSettings, readJson } from './store'
import { expectsResponse, isAutomatic, mailTasks, mailText, promiseText } from '../shared/mailTasks'
import { coreInfo, cardCandidates, invoiceFor, displayAmount } from '../shared/mailInfo'
import { attachmentTextAvailable, attachmentTextSearch,cachedAttachment, cachedDigest } from './attachmentText'

let db: Database
let dbFile: string
let savedVersion: string | undefined
let upsert: ReturnType<Database['prepare']> | undefined

function databaseVersion() {
  return JSON.stringify([rows('PRAGMA schema_version')[0].schema_version, changeCount()])
}

function changeCount() {
  return Number(rows('SELECT total_changes() AS n')[0].n)
}
let saveTimer: NodeJS.Timeout | null = null

export function activeAccountIds(range: MailRange & { accountId?: string } = {}): string[] {
  return getAccounts()
    .filter(account => account.enabled && !account.hidden &&
      (!range.accountId || range.accountId === account.id) &&
      (!range.accountIds || range.accountIds.includes(account.id)))
    .map((account) => account.id)
    .sort()
}

export function agentCanAccess(mail: Pick<MessageDetail, 'accountId' | 'folderPath'>): boolean {
  const allowed = getSettings().agentFolders || {}
  if (!Object.prototype.hasOwnProperty.call(allowed, mail.accountId)) return true
  const folders = allowed[mail.accountId] || []
  return folders.includes('*') || folders.includes(mail.folderPath)
}

export function agentSource(mail: MessageSummary, number: number): AgentSource {
  return {
    id: mail.id, number, subject: mail.subject || mail.from.email,
    sender: mail.from.name || mail.from.email, date: mail.date, snippet: mail.snippet.slice(0, 160)
  }
}

export function rangeKey(range: MailRange = {}) {
  return JSON.stringify(activeAccountIds(range))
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
  upsert = undefined
  countCache.clear()
  savedVersion = databaseVersion()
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
    CREATE TABLE IF NOT EXISTS rule_runs (id TEXT PRIMARY KEY, rule_id TEXT, time INTEGER, json TEXT);
    CREATE INDEX IF NOT EXISTS idx_rule_runs ON rule_runs(rule_id, time DESC);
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
    needs_action: 'INTEGER DEFAULT 0', deadline: 'TEXT', priority: 'INTEGER DEFAULT 0', task_version: 'INTEGER DEFAULT 0',
    due_at:'INTEGER', completed:'INTEGER DEFAULT 0', recipients:'TEXT', awaits_reply:'INTEGER DEFAULT 0',
    automatic:'INTEGER DEFAULT 0', card_hint:'TEXT', has_promise:'INTEGER DEFAULT 0', card_preference:'TEXT'
  }
  for (const [name, type] of Object.entries(fields)) {
    if (!columns.has(name)) db.run(`ALTER TABLE messages ADD COLUMN ${name} ${type}`)
  }
  if (!rows('PRAGMA table_info(agent_sessions)').some(column => column.name === 'scope')) {
    db.run("ALTER TABLE agent_sessions ADD COLUMN scope TEXT DEFAULT ''")
  }
  if (!rows('PRAGMA table_info(agent_messages)').some(column => column.name === 'source_ids')) {
    db.run("ALTER TABLE agent_messages ADD COLUMN source_ids TEXT DEFAULT '[]'")
  }
  if (!rows('PRAGMA table_info(agent_sessions)').some(column => column.name === 'pinned')) {
    db.run('ALTER TABLE agent_sessions ADD COLUMN pinned INTEGER DEFAULT 0')
  }
  db.run(`CREATE INDEX IF NOT EXISTS idx_mail_order ON messages(account_id, folder_path, pinned DESC, date DESC, id);
    CREATE INDEX IF NOT EXISTS idx_mail_search_order ON messages(account_id, date DESC, id);
    CREATE INDEX IF NOT EXISTS idx_mail_thread ON messages(account_id, thread_id, date);
    CREATE INDEX IF NOT EXISTS idx_mail_internet_id ON messages(account_id, internet_id);
    CREATE INDEX IF NOT EXISTS idx_mail_snooze ON messages(snoozed_until);
    CREATE INDEX IF NOT EXISTS idx_mail_category ON messages(account_id, category, date DESC);`)
  // Assign an immutable local arrival number. SQLite can reuse the highest deleted rowid.
  if(!columns.has('arrival_no')){
    db.run('BEGIN')
    try{
      db.run('ALTER TABLE messages ADD COLUMN arrival_no INTEGER')
      db.run('UPDATE messages SET arrival_no=rowid')
      db.run('COMMIT')
    }catch(e){db.run('ROLLBACK');throw e}
  }
  db.run(`CREATE INDEX IF NOT EXISTS idx_mail_arrival ON messages(arrival_no);
    CREATE TABLE IF NOT EXISTS arrival_cursor (id INTEGER PRIMARY KEY, n INTEGER);
    INSERT OR IGNORE INTO arrival_cursor SELECT 1,COALESCE(MAX(arrival_no),0) FROM messages;
    CREATE TRIGGER IF NOT EXISTS mail_arrived AFTER INSERT ON messages BEGIN
      UPDATE arrival_cursor SET n=n+1 WHERE id=1;
      UPDATE messages SET arrival_no=(SELECT n FROM arrival_cursor WHERE id=1) WHERE id=NEW.id;
    END;`)
  // Populate the compact list index for databases created before actionable inboxes.
  db.run('BEGIN')
  try {
    for (;;) {
      const batch = rows('SELECT id,json,card_preference FROM messages WHERE task_version IS NULL OR task_version < 6 LIMIT 300')
      if (!batch.length) break
      for (const row of batch) {
        const mail = JSON.parse(String(row.json)) as MessageDetail
        mail.cardPreference = row.card_preference as MessageSummary['cardPreference']
        const text = mailText(mail)
        const task = mailTasks(mail, text)
        db.run(`UPDATE messages SET internet_id=?, thread_id=?, answered=MAX(answered,?), needs_reply=?, needs_action=?, deadline=?,
          due_at=?,recipients=?,awaits_reply=?,automatic=?,card_hint=?,has_promise=?,task_version=6 WHERE id=?`,
          [mail.messageId || String(row.id), mail.threadId || '', Number(!!mail.answered), Number(task.reply),
            Number(task.requiresAction),task.due || null,task.dueAt ?? null,...indexedFields(mail, text),String(row.id)])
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
  // Explicit sync/quit flushes can precede the pending debounced save.
  const version = databaseVersion()
  if (version === savedVersion && fs.existsSync(dbFile)) return
  upsert?.free()
  upsert = undefined
  // sql.js reopens the connection on export, resetting total_changes().
  // Invalidate before I/O so a failed write can always be retried.
  savedVersion = undefined
  countCache.clear()
  const data = db.export()
  const temp = `${dbFile}.tmp`
  fs.writeFileSync(temp, data)
  fs.renameSync(temp, dbFile)
  savedVersion = databaseVersion()
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
}

function rows(sql: string, params: SqlValue[] = []): Record<string, SqlValue>[] {
  const stmt = db.prepare(sql)
  try {
    stmt.bind(params)
    const out: Record<string, SqlValue>[] = []
    if (!stmt.step()) return out
    const names = stmt.getColumnNames()
    do {
      const values = stmt.get()
      const row: Record<string, SqlValue> = {}
      for (let i = 0; i < names.length; i++) row[names[i]] = values[i]
      out.push(row)
    } while (stmt.step())
    return out
  } finally {
    stmt.free()
  }
}

function cardHint(message:MessageSummary) {
  const info = coreInfo(message)
  if (!info || info.kind==='otp' || info.kind==='parcel') return null
  const event=info.event
  return JSON.stringify({kind:info.kind,value:info.value,details:info.details,
    start:event && !event.uncertain ? event.start : undefined, allDay:event?.allDay, cancelled:event?.cancelled})
}

export function chooseCard(id:string,internetId:string,kind:MessageSummary['cardPreference']) {
  const mail = getMessage(id)
  if (!mail || !activeAccountIds().includes(mail.accountId) || mail.messageId!==internetId) throw new Error(mainT('err.mailChanged'))
  if (kind && kind!=='none' && !Array.from(cardCandidates(mail)).some(item=>item.kind===kind)) throw new Error(mainT('err.mailChanged'))
  db.run('UPDATE messages SET card_preference=?,card_hint=? WHERE id=?',[kind ?? null,cardHint({...mail,cardPreference:kind}),id])
  persistSoon()
  return getMessageSummary(id)!
}

function indexedFields(message:MessageSummary, text: string):SqlValue[] {
  return [
    JSON.stringify({to:message.to || [],cc:message.cc || []}),
    Number(expectsResponse(message.subject,text)),Number(isAutomatic(message)),cardHint(message),Number(!!promiseText(message.snippet))
  ]
}

export function upsertMessage(message: MessageDetail | MessageSummary, detail?: MessageDetail): boolean {
  const existing = rows(detail ? 'SELECT internet_id,card_preference FROM messages WHERE id = ?' :
    'SELECT internet_id,json,card_preference FROM messages WHERE id = ?', [message.id])[0]
  const cardPreference = existing?.internet_id === (message.messageId || message.id)
    ? existing.card_preference as MessageSummary['cardPreference'] : message.cardPreference
  const previous = existing && !detail && existing.internet_id === (message.messageId || message.id)
    ? JSON.parse(String(existing.json)) as MessageDetail : undefined
  const content = detail || (previous?.html != null ? previous : {
    ...message, snippet:message.snippet || previous?.snippet || '',
    attachments:message.attachments ?? (message.hasAttachments ? previous?.attachments : undefined)
  })
  const text = mailText(content)
  const task = mailTasks(message, text)
  const payload = JSON.stringify(content)
  upsert ??= db.prepare(
    `INSERT INTO messages (id, account_id, folder_path, uid, remote_id, date, subject, from_name, from_email, snippet,
      unread, starred, draft, has_attachments, labels, category, category_source, pinned, snoozed_until, size, json,
      internet_id, thread_id, answered, needs_reply, needs_action, deadline, task_version,
      due_at,recipients,awaits_reply,automatic,card_hint,has_promise,card_preference)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 6, ?, ?, ?, ?, ?, ?, ?)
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
      needs_reply = excluded.needs_reply, needs_action = excluded.needs_action, deadline = excluded.deadline,
      due_at=excluded.due_at, recipients=excluded.recipients, awaits_reply=excluded.awaits_reply,
      automatic=excluded.automatic,card_hint=excluded.card_hint,has_promise=excluded.has_promise,task_version=excluded.task_version,
      card_preference=excluded.card_preference,
      size = excluded.size,
      json = excluded.json`)
  upsert.run(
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
      content.hasAttachments || (content as MessageDetail).attachments?.length ? 1 : 0,
      JSON.stringify(message.labels ?? []),
      message.category ?? null,
      message.categorySource ?? 'rule',
      message.pinned ? 1 : 0,
      message.snoozedUntil ?? null,
      message.size ?? null,
      payload, message.messageId || message.id, message.threadId || '', Number(!!message.answered),
      Number(task.reply), Number(task.requiresAction), task.due ?? null,
      task.dueAt ?? null,...indexedFields({...content,cardPreference}, text),cardPreference ?? null,message.pinned == null ? null : Number(message.pinned)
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
    ...(row.recipients ? JSON.parse(String(row.recipients)) : {to:[],cc:[]}),
    date: Number(row.date),
    snippet: String(row.snippet ?? ''),
    unread: Boolean(row.unread),
    starred: Boolean(row.starred),
    answered: Boolean(row.answered),
    deadline: row.deadline ? String(row.deadline) : undefined,
    dueAt:row.due_at ? Number(row.due_at) : undefined,
    completed:Boolean(row.completed),
    cardHint:row.card_hint ? JSON.parse(String(row.card_hint)) : undefined,
    cardPreference: row.card_preference ? row.card_preference as MessageSummary['cardPreference'] : undefined,
    task: row.completed || row.answered ? 'other' : row.needs_reply ? 'reply' : row.needs_action ? 'action' : 'other',
    important: Boolean(row.priority),
    attachmentTotal: row.attachment_total == null ? undefined : Number(row.attachment_total),
    firstAttachment: row.first_attachment_id || row.first_attachment_filename ? {
      id: String(row.first_attachment_id ?? ''),
      filename: String(row.first_attachment_filename ?? ''),
      contentType: String(row.first_attachment_content_type ?? 'application/octet-stream'),
      size: Number(row.first_attachment_size ?? 0)
    } as Attachment : undefined,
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
  internet_id, thread_id, answered, needs_reply, needs_action, deadline, priority,due_at,recipients,completed,card_hint,card_preference,
  json_extract(json,'$.attachments[0].id') AS first_attachment_id,
  json_extract(json,'$.attachments[0].filename') AS first_attachment_filename,
  json_extract(json,'$.attachments[0].contentType') AS first_attachment_content_type,
  json_extract(json,'$.attachments[0].size') AS first_attachment_size,
  json_array_length(json,'$.attachments') AS attachment_total`

function folderFilter(kinds: string[], params: SqlValue[], source = getFolders()) {
  const folders = source.filter(folder => kinds.includes(folder.kind))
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
      return `${folderFilter(['sent'], params)} AND awaits_reply=1 AND completed=0 AND NOT EXISTS (SELECT 1 FROM messages newer
        WHERE newer.account_id = messages.account_id AND newer.date > messages.date AND newer.draft = 0 AND newer.automatic=0
        AND LOWER(newer.from_email)<>LOWER(messages.from_email)
        AND (newer.thread_id = messages.internet_id OR (messages.thread_id <> '' AND newer.thread_id = messages.thread_id)))`
    case 'needsReply': return `${folderFilter(['inbox'], params)} AND needs_reply=1 AND answered=0 AND completed=0`
    case 'action': return `${folderFilter(['inbox'], params)} AND needs_action=1 AND needs_reply=0 AND answered=0 AND completed=0`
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

// One entry per counter. Include external folder/contact filters and expire on
// the first snooze boundary, even when no database write occurs.
type Counts = Record<string, number>
const countCache = new Map<string, { key: string; at: number; until: number; counts: Counts }>()

function counter(name: string, inputs: unknown) {
  const at = Date.now()
  const key = JSON.stringify([changeCount(), inputs])
  const previous = countCache.get(name)
  const hit = previous && previous.key === key && at >= previous.at && at < previous.until
  return {
    at,
    cached: hit ? { ...previous.counts } : undefined,
    save(counts: Counts) {
      const next = rows('SELECT MIN(snoozed_until) AS n FROM messages WHERE snoozed_until > ?', [at])[0].n
      countCache.set(name, { key, at, until: Number(next ?? Infinity), counts: { ...counts } })
      return counts
    }
  }
}

export function mailCounts(range: MailRange) {
  const ids = activeAccountIds(range)
  const counts: Record<string, number> = {}
  if (!ids.length) return counts
  const params: SqlValue[] = []
  const folders = getFolders()
  const filters = {
    inbox: folderFilter(['inbox'], params, folders),
    vip: vipFilter(params),
    sent: folderFilter(['sent'], params, folders),
    drafts: folderFilter(['drafts'], params, folders)
  }
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  params.push(start.getTime(), end.getTime())
  const cache = counter('mail', [filters, params, ids])
  if (cache.cached) return cache.cached
  const grouped = rows(`SELECT ${filters.inbox} AS in_inbox, ${filters.vip} AS vip, ${filters.sent} AS sent,
    ${filters.drafts} AS in_drafts, category, COUNT(*) AS total, SUM(unread) AS unread, SUM(starred) AS starred,
    SUM(needs_reply AND NOT answered AND NOT completed) AS reply, SUM(needs_action AND NOT needs_reply AND NOT answered AND NOT completed) AS actions,
    SUM(date >= ? AND date < ?) AS received_today, SUM(priority OR pinned OR starred) AS important
    FROM messages WHERE account_id IN (${ids.map(() => '?')}) AND (snoozed_until IS NULL OR snoozed_until<=?)
    GROUP BY in_inbox,vip,sent,in_drafts,category`, [...params,...ids,cache.at])
  function add(key: string, value: SqlValue) { counts[key] = (counts[key] || 0) + Number(value) }
  for (const row of grouped) {
    if (row.in_inbox) {
      add('inbox',row.unread)
      add('receivedToday',row.received_today)
      add('all',row.total)
      add('needsReply',row.reply)
      add('action',row.actions)
      add('important',row.vip ? row.total : row.important)
      add(String(row.category || 'Primary'),row.total)
    }
    if (row.in_drafts) add('drafts',row.total)
    add('starred',row.starred)
  }
  add('snoozed',rows(`SELECT COUNT(*) AS n FROM messages WHERE account_id IN (${ids.map(() => '?')}) AND snoozed_until>?`,[...ids,cache.at])[0].n)
  add('drafts',rows(`SELECT COUNT(*) AS n FROM drafts WHERE account_id IN (${ids.map(() => '?')})`,ids)[0].n)
  return cache.save(counts)
}

export function mailUnreadByAccount(): Record<string, number> {
  const ids = activeAccountIds()
  const counts: Record<string, number> = {}
  if (!ids.length) return counts
  const params: SqlValue[] = []
  const folders = folderFilter(['inbox'], params)
  const cache = counter('unread', [folders, params, ids])
  if (cache.cached) return cache.cached
  const result = rows(`SELECT account_id, COUNT(*) AS unread FROM messages
    WHERE ${folders} AND unread=1 AND (snoozed_until IS NULL OR snoozed_until<=?) AND account_id IN (${ids.map(() => '?').join(',')})
    GROUP BY account_id`, [...params,cache.at, ...ids])
  for (const accountId of ids) counts[accountId] = 0
  for (const row of result) counts[String(row.account_id)] = Number(row.unread)
  return cache.save(counts)
}

// Local insertion order avoids losing delayed IMAP deliveries with older Date headers.
export function mailCursor() {
  return Number(rows('SELECT n FROM arrival_cursor WHERE id=1',[])[0]?.n||0)
}
export function arrivalsSince(cursor:number, accountId:string, last:number){
  const {where,params}=baseFilters({accountId})
  where.push(folderFilter(folderKinds.inbox,params),'arrival_no > ?','arrival_no <= ?')
  return rows('SELECT arrival_no AS seq,'+summaryColumns+' FROM messages WHERE '+where.join(' AND ')+
    ' ORDER BY arrival_no LIMIT 300',[...params,cursor,last]).map(row=>({seq:Number(row.seq),mail:rowToSummary(row)}))
}

export function listMessages(query: ListQuery, terms: string[] = []): MessageSummary[] {
  const { where, params } = baseFilters(query)
  for (const term of terms) {
    // Literal substrings, including % and _, within the selected mailboxes and folders.
    where.push(`(instr(lower(subject), ?) OR instr(lower(from_name), ?) OR instr(lower(from_email), ?)
      OR instr(lower(snippet), ?) OR instr(lower(json_extract(json,'$.text')), ?))`)
    const value = term.toLowerCase()
    params.push(value, value, value, value, value)
  }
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

// Remote operations need routing fields only, never the message body.
export function messageRoutes(ids: string[]) {
  const routes = new Map<string, { id: string; accountId: string; folderPath: string; uid: number; remoteId?: string }>()
  for (let start = 0; start < ids.length; start += 500) {
    const batch = ids.slice(start, start + 500)
    const data = rows(`SELECT id, account_id, folder_path, uid, remote_id FROM messages
      WHERE id IN (${batch.map(() => '?')}) AND json IS NOT NULL AND json != ''`, batch)
    for (const row of data) {
      const id = String(row.id)
      routes.set(id, { id, accountId: String(row.account_id), folderPath: String(row.folder_path),
        uid: Number(row.uid), remoteId: row.remote_id ? String(row.remote_id) : undefined })
    }
  }
  return routes
}

export function getMessageSummary(id: string): MessageSummary | undefined {
  const row = rows(`SELECT ${summaryColumns} FROM messages WHERE id = ? LIMIT 1`, [id])[0]
  return row ? rowToSummary(row) : undefined
}

export function listThread(messageId: string): MessageSummary[] {
  const root = getMessageSummary(messageId)
  if (!root) return []
  if (root.threadId) {
    return rows(
      `SELECT ${summaryColumns} FROM messages
       WHERE account_id = ? AND draft = 0 AND (thread_id = ? OR internet_id = ?)
       ORDER BY date ASC, id ASC LIMIT 500`,
      [root.accountId, root.threadId, root.messageId]
    ).map(rowToSummary)
  }
  return [root]
}

export function ruleResult(id: string): RuleResult | undefined {
  const row = rows('SELECT json FROM rule_runs WHERE id=?', [id])[0]
  return row && JSON.parse(String(row.json))
}

export function ruleHistory(ruleId: string): RuleResult[] {
  return rows('SELECT json FROM rule_runs WHERE rule_id=? ORDER BY time DESC LIMIT 100', [ruleId])
    .map(row => JSON.parse(String(row.json)))
}

export function saveRuleResult(result: RuleResult) {
  db.run('INSERT OR REPLACE INTO rule_runs VALUES(?,?,?,?)', [result.id, result.ruleId, result.time, JSON.stringify(result)])
  persistSoon()
}

export function taskMessages(range:MailRange, trackedIds:string[], earliestUnlinked?:number) {
  const ids = activeAccountIds(range)
  if (!ids.length) return []
  const params:SqlValue[] = [...ids]
  const incoming = folderFilter(['inbox'],params)
  const outgoing = folderFilter(['sent'],params)
  const tracked = trackedIds.length ? ` OR internet_id IN (${trackedIds.map(()=>'?')})` : ''
  params.push(...trackedIds)
  if (earliestUnlinked) params.push(earliestUnlinked)
  return rows(`SELECT ${summaryColumns} FROM messages WHERE account_id IN (${ids.map(()=>'?')}) AND draft=0 AND
    ((${incoming} AND ((needs_reply OR needs_action) AND NOT answered OR completed OR snoozed_until>0))
    OR (${outgoing} AND (awaits_reply OR has_promise OR completed ${tracked} ${earliestUnlinked?' OR date>=?':''}))) ORDER BY date DESC`,params).map(rowToSummary)
}

export function threadReplies(accountId:string, keys:string[]) {
  const result = new Map<string,Map<string,number>>()
  for (let offset=0; offset<keys.length; offset+=500) {
    const batch = keys.slice(offset,offset+500)
    for (const row of rows(`SELECT thread_id, LOWER(from_email) AS sender, MAX(date) AS latest FROM messages
      WHERE account_id=? AND draft=0 AND automatic=0 AND thread_id IN (${batch.map(()=>'?')})
      GROUP BY thread_id,LOWER(from_email)`,[accountId,...batch])) {
      const thread = String(row.thread_id)
      const senders = result.get(thread) || new Map<string,number>()
      senders.set(String(row.sender),Number(row.latest))
      result.set(thread,senders)
    }
  }
  return result
}

export function setTaskState(id:string, completed:boolean, until?:number) {
  db.run('UPDATE messages SET completed=?,snoozed_until=? WHERE id=?',[Number(completed),until ?? null,id])
  persistSoon()
}

export function searchMessages(query: SearchQuery): MessageSummary[] {
  if (/\s+OR\s+/.test(query.text)) {
    const merged = query.text.split(/\s+OR\s+/).flatMap(text => searchMessages({ ...query, text, limit: -1 }))
    const unique = [...new Map(merged.map(mail => [mail.id, mail])).values()].sort((a, b) => b.date - a.date)
    return unique.slice(query.offset ?? 0, (query.offset ?? 0) + (query.limit ?? 100))
  }
  const { where, params } = baseFilters(query)
  let text = query.text.trim()
  const operators: Record<string, string> = {}
  const excluded = [...text.matchAll(/(?:^|\s)-((?:from|to|subject|label|filename):("[^"]+"|\S+))/gi)]
  for (const match of excluded) text = text.replace(match[0], ' ')
  for (const match of excluded) {
    const key = match[1].split(':')[0].toLowerCase()
    const value = match[1].slice(key.length + 1).replace(/^"|"$/g, '').toLowerCase()
    if (key === 'from') {
      where.push('NOT (LOWER(from_email) LIKE ? OR LOWER(from_name) LIKE ?)'); params.push(`%${value}%`, `%${value}%`)
    } else if (key === 'to') {
      where.push("NOT EXISTS (SELECT 1 FROM json_each(messages.recipients, '$.to') WHERE LOWER(COALESCE(json_extract(value,'$.email'),'')) LIKE ? OR LOWER(COALESCE(json_extract(value,'$.name'),'')) LIKE ?)")
      params.push(`%${value}%`, `%${value}%`)
    } else if (key === 'subject') {
      where.push("LOWER(subject) NOT LIKE ?"); params.push(`%${value}%`)
    } else if (key === 'label') {
      where.push("LOWER(labels) NOT LIKE ?"); params.push(`%${value}%`)
    } else if (key === 'filename') {
      where.push("NOT EXISTS (SELECT 1 FROM json_each(json_extract(messages.json,'$.attachments')) WHERE LOWER(COALESCE(json_extract(value,'$.filename'),'')) LIKE ?)")
      params.push(`%${value}%`)
    }
  }
  const operatorPattern = /\b(from|to|subject|label|has|is|after|before|filename|larger|smaller|newer_than|older_than):("[^"]+"|\S+)/gi
  for (const match of text.matchAll(operatorPattern)) {
    operators[match[1].toLowerCase()] = match[2].replace(/^"|"$/g, '')
  }
  text = text.replace(operatorPattern, '').trim()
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
    where.push("EXISTS (SELECT 1 FROM json_each(messages.recipients, '$.to') WHERE json_extract(value,'$.email') LIKE ? OR json_extract(value,'$.name') LIKE ?)")
    params.push(`%${operators.to}%`,`%${operators.to}%`)
  }
  if (query.person) {
    where.push(`(LOWER(from_email)=? OR EXISTS (SELECT 1 FROM json_tree(messages.recipients) WHERE key='email' AND LOWER(value)=?))`)
    params.push(query.person.toLowerCase(),query.person.toLowerCase())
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
  if (operators.after && Number.isFinite(Date.parse(`${operators.after}T00:00:00`))) {
    where.push('date >= ?')
    params.push(Date.parse(`${operators.after}T00:00:00`))
  }
  if (operators.before && Number.isFinite(Date.parse(`${operators.before}T00:00:00`))) {
    where.push('date < ?')
    params.push(Date.parse(`${operators.before}T00:00:00`))
  }
  if (operators.filename) {
    where.push("EXISTS (SELECT 1 FROM json_each(json_extract(messages.json,'$.attachments')) WHERE LOWER(COALESCE(json_extract(value,'$.filename'),'')) LIKE ?)")
    params.push(`%${operators.filename.toLowerCase()}%`)
  }
  const unitBytes: Record<string, number> = { b: 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3 }
  const byteSize = (value: string) => {
    const match = value.match(/^(\d+(?:\.\d+)?)([bkmg]?)$/i)
    return match ? Number(match[1]) * unitBytes[(match[2] || 'b').toLowerCase()] : NaN
  }
  if (operators.larger && Number.isFinite(byteSize(operators.larger))) {
    where.push('size >= ?'); params.push(byteSize(operators.larger))
  }
  if (operators.smaller && Number.isFinite(byteSize(operators.smaller))) {
    where.push('size < ?'); params.push(byteSize(operators.smaller))
  }
  const ageMs = (value: string) => {
    const match = value.match(/^(\d+)([dmy])$/i)
    if (!match) return NaN
    const days = Number(match[1]) * (match[2].toLowerCase() === 'd' ? 1 : match[2].toLowerCase() === 'm' ? 30 : 365)
    return days * 86400000
  }
  if (operators.newer_than && Number.isFinite(ageMs(operators.newer_than))) {
    where.push('date >= ?'); params.push(Date.now() - ageMs(operators.newer_than))
  }
  if (operators.older_than && Number.isFinite(ageMs(operators.older_than))) {
    where.push('date < ?'); params.push(Date.now() - ageMs(operators.older_than))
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

export async function listAttachmentItems(query: AttachmentQuery, signal?:AbortSignal): Promise<MailAttachmentItem[]> {
  const ids = activeAccountIds(query)
  if (!ids.length) return []
  const where = [`account_id IN (${ids.map(() => '?').join(',')})`, 'draft = 0', 'has_attachments = 1']
  const params: SqlValue[] = [...ids]
  const limit = Math.max(1,query.limit ?? 500)
  const offset = Math.max(0, query.offset ?? 0)
  if (query.after) {where.push('date>=?');params.push(query.after)}
  if (query.before) {where.push('date<?');params.push(query.before)}
  if (query.sender?.trim()) {
    const sender=query.sender.trim().toLowerCase()
    where.push('(instr(lower(from_name),?)>0 OR instr(lower(from_email),?)>0)')
    params.push(sender,sender)
  }
  const paid = new Set(readJson<string[]>('reimbursements',[]))
  const searchContent = getSettings().sync.searchCachedAttachments !== false
  const bodyMatches=new Set<string>()
  const needle=query.text?.trim().toLowerCase()
  const accounts = new Map(getAccounts().map((account) => [account.id, account]))
  const items = rows(`SELECT id, account_id, date, subject, snippet, from_name, from_email, json
    FROM messages WHERE ${where.join(' AND ')} ORDER BY date DESC, id`, params)
    .flatMap((row) => {
      let mail: MessageDetail
      try {
        mail = JSON.parse(String(row.json)) as MessageDetail
      } catch {
        return []
      }
      const account = accounts.get(String(row.account_id))
      if (!account) return []
      if (query.person && ![mail.from,...mail.to || [],...mail.cc || []].some(person=>person?.email?.toLowerCase()===query.person?.toLowerCase())) return []
      const info = invoiceFor(mail)
      if (needle && mailText(mail).toLowerCase().includes(needle)) bodyMatches.add(mail.id)
      return (mail.attachments ?? []).filter((attachment) => !attachment.inline).flatMap((attachment) => {
        const filename = attachment.filename.toLowerCase()
        const cached=cachedAttachment(mail.id,attachment.id,attachment.filename)
        if (fs.existsSync(cached)) attachment.path=cached
        else if (attachment.path && !fs.existsSync(attachment.path)) delete attachment.path
        const kind = info?.kind==='invoice' && info.attachmentIds.includes(attachment.id)
          ? 'invoice'
          : filename.match(/\.(pdf|docx?|xlsx?|pptx?|odt|ods|txt|csv|rtf)$/)
            ? 'document'
            : filename.match(/\.(png|jpe?g|gif|webp|bmp|svg)$/)
              ? 'image'
              : filename.match(/\.(zip|7z|rar|tar|gz)$/)
                ? 'archive'
                : 'other'
        if (query.kind && query.kind !== 'all' && query.kind !== kind) return []
        const singleInvoice=info?.kind==='invoice' && new Set(mail.attachments.filter(file=>info.attachmentIds.includes(file.id))
          .map(file=>path.parse(file.filename).name)).size===1
        const invoiceNumber=singleInvoice ? info?.invoiceNumber:filename.match(/\d{8,24}/)?.[0]
        const identity=invoiceNumber || [mail.id,path.parse(filename).name]
        const legacyKey=JSON.stringify([mail.accountId,identity])
        const amount=singleInvoice ? info?.value || undefined : undefined
        const issued=singleInvoice ? info?.invoiceDate : undefined
        const key=JSON.stringify([mail.accountId,mail.from.email.toLowerCase(),identity,
          displayAmount(amount || '').replace(/[,\s]/g,''),issued])
        return [{
          messageId: String(row.id),
          accountId: String(row.account_id),
          accountEmail: account.email,
          subject: String(row.subject ?? ''),
          sender: { name: String(row.from_name ?? ''), email: String(row.from_email ?? '') },
          date: Number(row.date),
          attachment,
          contentIndexed: searchContent && attachmentTextAvailable(attachment),
          invoice: kind === 'invoice' ? {
            amount,
            invoiceNumber,issuer:info?.details[0],key,legacyKey,settled:paid.has(key) || paid.has(legacyKey),
            date:issued
          } : undefined
        } satisfies MailAttachmentItem]
      })
    }) as MailAttachmentItem[]
  const invoices=new Map<string,MailAttachmentItem[]>()
  for (const item of items) {
    if (!item.invoice) continue
    const identity=JSON.stringify([item.invoice.legacyKey,item.sender.email.toLowerCase()])
    const group=invoices.get(identity) || []
    group.push(item)
    invoices.set(identity,group)
  }
  for (const group of invoices.values()) {
    const amounts=new Set(group.map(item=>item.invoice?.amount).filter(Boolean))
    const dates=new Set(group.map(item=>item.invoice?.date).filter(Boolean))
    const conflict=amounts.size>1 || dates.size>1
    const repeats=new Set(group.map(item=>item.messageId)).size>1
    for (const item of group) {
      const invoice=item.invoice!
      if (conflict) invoice.settled=paid.has(invoice.key)
      invoice.review=conflict || repeats || !invoice.amount || !invoice.date || !invoice.invoiceNumber
    }
  }
  const candidates=query.reviewOnly? items.filter(item=>item.invoice?.review) : items
  if (!needle) return identifyDuplicates(candidates.slice(offset,offset+limit),signal)
  const matches: MailAttachmentItem[] = []
  for (const item of candidates) {
    if (signal?.aborted) return []
    const metadata = `${item.subject} ${item.sender.name} ${item.sender.email} ${item.attachment.filename}`.toLowerCase()
    const visibleMatch=bodyMatches.has(item.messageId) || metadata.includes(needle)
    if (!visibleMatch && searchContent && needle.length>=2) item.match=await attachmentTextSearch(item.attachment,needle)
    if (visibleMatch || item.match) matches.push(item)
    if (matches.length>=offset+limit) break
  }
  return identifyDuplicates(matches.slice(offset),signal)
}

async function identifyDuplicates(items:MailAttachmentItem[],signal?:AbortSignal) {
  const files = new Map<string,MailAttachmentItem[]>()
  for (const item of items) {
    if (!item.attachment.path) continue
    const key = `${item.accountId}|${item.attachment.size}`
    const group = files.get(key) || []
    group.push(item)
    files.set(key,group)
  }
  for (const group of files.values()) {
    if (group.length < 2) continue
    for (const item of group) {
      if (signal?.aborted) return []
      item.digest = await cachedDigest(item.attachment.path!)
    }
  }
  return items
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

export function unreadMessageIdsForFolders(targets: { accountId: string; folderPath: string }[]): string[] {
  const ids: string[] = []
  const seen = new Set<string>()
  for (const target of targets) {
    const key = `${target.accountId}\u0000${target.folderPath}`
    if (seen.has(key)) continue
    seen.add(key)
    for (const row of rows('SELECT id FROM messages WHERE account_id = ? AND folder_path = ? AND unread = 1', [
      target.accountId,
      target.folderPath
    ])) ids.push(String(row.id))
  }
  return ids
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

export function knownUids(accountId:string,folderPath:string) {
  return new Set(rows('SELECT uid FROM messages WHERE account_id=? AND folder_path=?',[accountId,folderPath]).map(row=>Number(row.uid)))
}

export function resetMailbox(accountId:string, folderPath:string, validity:string) {
  db.run('DELETE FROM messages WHERE account_id=? AND folder_path=?', [accountId,folderPath])
  setMeta(`imap-generation-${accountId}-${folderPath}`,validity)
  setMeta(`imap-uidvalidity-${accountId}-${folderPath}`,validity)
  setMeta(`imap-uid-${accountId}-${folderPath}`,'0')
  persistSoon()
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
    return rows('SELECT * FROM agent_sessions WHERE scope=? OR (scope=\'\' AND ?=1) ORDER BY pinned DESC, updated_at DESC LIMIT ?', [rangeKey(range), Number(!range.accountIds),limit]).map((row) => ({
    id: String(row.id),
    title: String(row.title),
    pinned: Boolean(row.pinned),
    engine: String(row.engine) as AgentEngine,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at)
  }))
}

export function appendAgentMessage(
  sessionId: string,
  role: AgentMessage['role'],
  content: string,
  at = Date.now(),
  sourceIds: string[] = []
): AgentMessage {
  const message: AgentMessage = {
    id: crypto.randomUUID(),
    sessionId,
    role,
    content,
    createdAt: at
  }
  db.run('INSERT INTO agent_messages (id, session_id, role, content, created_at, source_ids) VALUES (?, ?, ?, ?, ?, ?)', [
    message.id,
    message.sessionId,
    message.role,
    message.content,
    message.createdAt,
    JSON.stringify(sourceIds)
  ])
  db.run('UPDATE agent_sessions SET updated_at = ? WHERE id = ?', [at, sessionId])
  persistSoon()
  return message
}

export function listAgentMessages(sessionId: string, limit = 200, range?: MailRange, includeProcess = false): AgentMessage[] {
  if (range) {
    const stored = rows('SELECT scope FROM agent_sessions WHERE id=?',[sessionId])[0]
    if (stored && stored.scope !== rangeKey(range) && (stored.scope || range.accountIds)) return []
  }
  const accounts = range && activeAccountIds(range)
  const resolveSources = (value: SqlValue): AgentSource[] => {
    if (!accounts || !value || value === '[]') return []
    const ids: string[] = JSON.parse(String(value))
    return ids.flatMap((id, index) => {
      const mail = getMessageSummary(id)
      return mail && accounts.includes(mail.accountId) && agentCanAccess(mail) ? [agentSource(mail, index + 1)] : []
    })
  }
  const roleFilter = includeProcess ? '' : "AND role != 'process'"
  const query = `SELECT * FROM (
    SELECT rowid AS rid, * FROM agent_messages WHERE session_id = ? ${roleFilter} ORDER BY created_at DESC, rowid DESC LIMIT ?
  ) ORDER BY created_at ASC, rid ASC`
  return rows(query, [sessionId, limit]).map((row) => ({
    id: String(row.id),
    sessionId: String(row.session_id),
    role: String(row.role) as AgentMessage['role'],
    sources: resolveSources(row.source_ids),
    content: String(row.content),
    createdAt: Number(row.created_at)
  }))
}

export function updateAgentSession(id: string, change: { title?: string; pinned?: boolean; remove?: boolean }, range: MailRange = {}) {
  const row = rows('SELECT scope FROM agent_sessions WHERE id=?', [id])[0]
  if (!row || (row.scope !== rangeKey(range) && (row.scope || range.accountIds))) throw new Error(mainT('err.sessionScopeChanged'))
  if (change.remove) return deleteAgentSession(id)
  const title = change.title?.trim().slice(0, 100)
  if (title) db.run('UPDATE agent_sessions SET title=? WHERE id=?', [title, id])
  if (typeof change.pinned === 'boolean') db.run('UPDATE agent_sessions SET pinned=? WHERE id=?', [Number(change.pinned), id])
  persistSoon()
}

export function deleteAgentSession(id: string): void {
  db.run('DELETE FROM agent_messages WHERE session_id = ?', [id])
  db.run('DELETE FROM agent_sessions WHERE id = ?', [id])
  persistSoon()
}
