import { app, dialog, ipcMain, shell } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { KbCategory, KbDocPreview, KbDocument, KbImportResult, KbLibraryData } from '../shared/types'
import { readJson, writeJson } from './store'
import { extract } from './attachmentText'
import { previewOfficeDocument } from './documentPreview'
import { emit } from './events'

// Enriched fields attached to KbDocument objects sent to the renderer:
//   excerpt: first 500 chars of extracted plain text (for list previews / quick matching)
//   text:    up to 80,000 chars of extracted plain text (for full-text client search)
// The full text index is persisted separately under <userData>/library/text/<id>.txt.
export type KbDocumentWithText = KbDocument & { excerpt: string; text: string }

interface KbStoreFile {
  schemaVersion: 1
  docs: KbDocument[]
  categories: KbCategory[]
}

const MAX_FILE_BYTES = 30 * 1024 * 1024
const MAX_STORED_TEXT = 120_000
const MAX_RETURN_TEXT = 80_000
export const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'pptx', 'xlsx', 'txt', 'md', 'markdown', 'csv', 'json', 'html', 'htm']
const PALETTE = ['#4b7db0', '#3f8a68', '#b8853a', '#7b6cab', '#b85f73', '#3d8c92']
const DEFAULT_CATEGORIES: { name: string; color: string }[] = [
  { name: '工作资料', color: '#4b7db0' },
  { name: '培训学习', color: '#3f8a68' },
  { name: '财务制度', color: '#b8853a' },
  { name: '技术文档', color: '#7b6cab' }
]

let registered = false
let storeCache: KbStoreFile | null = null
const textCache = new Map<string, string>()

function storeFilePath(): string {
  return path.join(app.getPath('userData'), 'data', 'kb-library.json')
}

function filesDir(): string {
  const dir = path.join(app.getPath('userData'), 'library', 'files')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function textDir(): string {
  const dir = path.join(app.getPath('userData'), 'library', 'text')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function sourceFile(doc: KbDocument): string {
  const base = filesDir()
  const resolved = path.resolve(base, `${doc.id}.${doc.ext}`)
  if (!resolved.startsWith(base + path.sep)) throw new Error('非法的文件路径')
  return resolved
}

function textFile(id: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('非法的文档 ID')
  return path.join(textDir(), `${id}.txt`)
}

function readIndex(id: string): string {
  const cached = textCache.get(id)
  if (cached !== undefined) return cached.slice(0, MAX_RETURN_TEXT)
  try {
    const value = fs.readFileSync(textFile(id), 'utf8').slice(0, MAX_STORED_TEXT)
    textCache.set(id, value)
    return value.slice(0, MAX_RETURN_TEXT)
  } catch {
    return ''
  }
}

function writeIndex(id: string, text: string): void {
  const sliced = text.slice(0, MAX_STORED_TEXT)
  textCache.set(id, sliced)
  fs.writeFileSync(textFile(id), sliced, 'utf8')
}

function removeFileQuietly(file: string): void {
  try {
    if (fs.existsSync(file)) fs.unlinkSync(file)
  } catch {
    // ignore locked / missing files during cleanup
  }
}

function withText(doc: KbDocument): KbDocumentWithText {
  const text = readIndex(doc.id)
  return { ...doc, text, excerpt: text.replace(/\s+/g, ' ').trim().slice(0, 500) }
}

function loadStore(): KbStoreFile {
  if (storeCache) return storeCache
  const exists = fs.existsSync(storeFilePath())
  const raw = readJson<Partial<KbStoreFile>>('kb-library', {})
  const now = Date.now()
  const categories = Array.isArray(raw.categories)
    ? raw.categories.filter(item => item && typeof item.name === 'string')
    : []
  const docs = Array.isArray(raw.docs)
    ? raw.docs.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string')
        .map(item => ({
          ...item,
          ext: String(item.ext || '').replace(/^\./, '').toLowerCase(),
          tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
          note: item.note || '',
          starred: Boolean(item.starred),
          category: item.category || '',
          ...(item.sourceMail && typeof item.sourceMail.messageId === 'string' ? { sourceMail: item.sourceMail } : {})
        }))
    : []
  const store: KbStoreFile = {
    schemaVersion: 1,
    docs,
    categories: categories.map((item, index) => ({
      ...item,
      id: item.id || crypto.randomUUID(),
      color: item.color || PALETTE[index % PALETTE.length],
      sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : index,
      createdAt: item.createdAt || now,
      updatedAt: item.updatedAt || now
    }))
  }
  if (!exists) {
    store.categories = DEFAULT_CATEGORIES.map((item, index) => ({
      id: crypto.randomUUID(),
      name: item.name,
      color: item.color,
      sortOrder: index,
      createdAt: now,
      updatedAt: now
    }))
    saveStore(store)
  }
  storeCache = store
  return store
}

function saveStore(store: KbStoreFile): void {
  storeCache = store
  writeJson('kb-library', store)
}

function stripHtml(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of tags) {
    const value = String(item ?? '').trim().slice(0, 30)
    if (!value) continue
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(value)
    if (out.length >= 20) break
  }
  return out
}

function cleanCategoryName(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 40) : ''
}

export function ensureKbCategory(name: string): void {
  const clean = cleanCategoryName(name)
  if (!clean) return
  const store = loadStore()
  if (store.categories.some(item => item.name === clean)) return
  const now = Date.now()
  const maxOrder = store.categories.reduce((max, item) => Math.max(max, item.sortOrder), -1)
  store.categories.push({
    id: crypto.randomUUID(),
    name: clean,
    color: PALETTE[store.categories.length % PALETTE.length],
    sortOrder: maxOrder + 1,
    createdAt: now,
    updatedAt: now
  })
  saveStore(store)
}

function cleanDisplayName(raw: string, ext: string): string {
  const trimmed = raw.trim().replace(/[\\/:*?"<>|\r\n]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!trimmed) throw new Error('文档名称不能为空')
  const parsed = path.parse(trimmed)
  const base = (parsed.ext && /^\.[a-z0-9]{1,10}$/i.test(parsed.ext) ? parsed.name : trimmed).trim().slice(0, 150) || '未命名'
  return `${base}.${ext}`
}

function countWords(text: string): number {
  const compact = text.replace(/\s+/g, '')
  return compact.length
}

async function extractPlainText(file: string, ext: string): Promise<string> {
  if (ext === 'pdf' || ext === 'docx') {
    const text = await extract(file, `.${ext}`)
    return text.replace(/\s+/g, ' ').trim()
  }
  if (ext === 'xlsx' || ext === 'pptx') {
    const office = await previewOfficeDocument(file, `.${ext}`)
    return office ? stripHtml(office.content) : ''
  }
  const raw = await fs.promises.readFile(file, 'utf8')
  if (ext === 'html' || ext === 'htm') return stripHtml(raw)
  if (ext === 'json') {
    try {
      return JSON.stringify(JSON.parse(raw)).replace(/\s+/g, ' ').slice(0, MAX_STORED_TEXT)
    } catch {
      return raw.replace(/\s+/g, ' ').trim()
    }
  }
  return raw.replace(/\s+/g, ' ').trim()
}

async function importOne(
  store: KbStoreFile,
  srcPath: string,
  category: string,
  tags: string[],
  options?: {
    displayName?: string
    sourceMail?: KbDocument['sourceMail']
    appendTags?: string[]
  }
): Promise<{ doc: KbDocument; duplicate: boolean }> {
  const rawName = (options?.displayName || path.basename(srcPath)).trim()
  const rawExt = path.extname(rawName).slice(1).toLowerCase()
  const ext = rawExt === 'htm' ? 'html' : rawExt
  if (!ALLOWED_EXTENSIONS.includes(ext)) throw new Error(`不支持的文件格式 .${ext || '未知'}，支持 PDF、Word、Excel、PPT、TXT、MD、CSV、JSON、HTML`)
  const stat = await fs.promises.stat(srcPath).catch(() => undefined)
  if (!stat || !stat.isFile()) throw new Error('找不到该文件或文件已被移动')
  if (stat.size === 0) throw new Error('文件为空，无法导入')
  if (stat.size > MAX_FILE_BYTES) throw new Error('文件超过 30 MB 上限')

  const buffer = await fs.promises.readFile(srcPath)
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex')
  const existing = store.docs.find(item => item.sha256 === sha256 && item.size === stat.size)
  if (existing && fs.existsSync(sourceFile(existing))) {
    if (options?.sourceMail) {
      const mergedTags = cleanTags([...existing.tags, ...tags, ...(options.appendTags || [])])
      existing.tags = mergedTags
      if (!existing.sourceMail) existing.sourceMail = options.sourceMail
      existing.updatedAt = Date.now()
      saveStore(store)
    }
    return { doc: existing, duplicate: true }
  }

  const now = Date.now()
  const id = crypto.randomUUID()
  const mergedTags = cleanTags([...tags, ...(options?.appendTags || [])])
  const doc: KbDocument = {
    id,
    name: cleanDisplayName(rawName, ext),
    ext,
    category,
    tags: mergedTags,
    size: stat.size,
    sha256,
    note: '',
    starred: false,
    wordCount: 0,
    createdAt: now,
    updatedAt: now,
    ...(options?.sourceMail ? { sourceMail: options.sourceMail } : {})
  }
  const dest = sourceFile(doc)
  try {
    await fs.promises.copyFile(srcPath, dest)
    const text = await extractPlainText(dest, ext)
    writeIndex(id, text)
    doc.wordCount = countWords(text)
  } catch (error) {
    removeFileQuietly(dest)
    removeFileQuietly(textFile(id))
    throw new Error(`解析文件内容失败：${error instanceof Error ? error.message : String(error)}`)
  }
  store.docs.push(doc)
  return { doc, duplicate: false }
}

export async function importMailAttachmentFile(input: {
  filePath: string
  filename: string
  category: string
  tags: string[]
  sourceMail: NonNullable<KbDocument['sourceMail']>
}): Promise<{ doc: KbDocument; duplicate: boolean }> {
  const store = loadStore()
  const result = await importOne(store, input.filePath, input.category, input.tags, {
    displayName: input.filename,
    sourceMail: input.sourceMail,
  })
  saveStore(store)
  emit({ type: 'kb-library-changed', payload: { imported: result.duplicate ? 0 : 1 } })
  return result
}

function findDoc(store: KbStoreFile, id: string): KbDocument {
  const doc = store.docs.find(item => item.id === id)
  if (!doc) throw new Error('未找到该文档，可能已被删除')
  return doc
}

function requireIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return []
  return [...new Set(ids.filter((item): item is string => typeof item === 'string'))]
}

function uniqueDestination(directory: string, filename: string): string {
  const parsed = path.parse(filename)
  for (let index = 0; ; index++) {
    const candidate = path.join(directory, `${parsed.name}${index ? ` (${index})` : ''}${parsed.ext}`)
    if (!fs.existsSync(candidate)) return candidate
  }
}

async function listLibrary(): Promise<KbLibraryData> {
  const store = loadStore()
  const docs = [...store.docs].sort((a, b) => b.updatedAt - a.updatedAt)
  const categories = [...store.categories].sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt)
  return {
    docs: docs.map(withText),
    categories,
    totalBytes: docs.reduce((sum, doc) => sum + (Number(doc.size) || 0), 0)
  }
}

async function importFiles(input: { filePaths?: string[]; category?: string; tags?: string[] } = {}): Promise<KbImportResult> {
  let filePaths = Array.isArray(input.filePaths) ? input.filePaths.filter(Boolean) : []
  if (!filePaths.length) {
    const picked = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '文档文件', extensions: ALLOWED_EXTENSIONS }]
    })
    if (picked.canceled || !picked.filePaths.length) return { imported: [], errors: [] }
    filePaths = picked.filePaths
  }
  const store = loadStore()
  const category = cleanCategoryName(input.category)
  const tags = cleanTags(input.tags)
  const imported: KbDocument[] = []
  const errors: { name: string; message: string }[] = []
  let dirty = false

  for (const filePath of filePaths) {
    try {
      const { doc, duplicate } = await importOne(store, filePath, category, tags)
      if (!duplicate) dirty = true
      imported.push(withText(doc))
    } catch (error) {
      errors.push({ name: path.basename(filePath), message: error instanceof Error ? error.message : String(error) })
    }
  }
  if (dirty) saveStore(store)
  return { imported, errors }
}

async function createNote(input: { name: string; content?: string; category?: string; tags?: string[] }): Promise<KbDocumentWithText> {
  if (!input || typeof input.name !== 'string' || !input.name.trim()) throw new Error('请输入笔记名称')
  const content = typeof input.content === 'string' ? input.content : ''
  const buffer = Buffer.from(content, 'utf8')
  if (buffer.byteLength > MAX_FILE_BYTES) throw new Error('笔记内容超过 30 MB 上限')
  const store = loadStore()
  const id = crypto.randomUUID()
  const now = Date.now()
  const doc: KbDocument = {
    id,
    name: cleanDisplayName(input.name, 'md'),
    ext: 'md',
    category: cleanCategoryName(input.category),
    tags: cleanTags(input.tags),
    size: buffer.byteLength,
    sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    note: '',
    starred: false,
    wordCount: countWords(content),
    createdAt: now,
    updatedAt: now
  }
  await fs.promises.writeFile(sourceFile(doc), buffer)
  writeIndex(id, content)
  store.docs.push(doc)
  saveStore(store)
  return withText(doc)
}

function updateDoc(
  id: string,
  patch: Partial<Pick<KbDocument, 'name' | 'category' | 'tags' | 'note' | 'starred'>>
): KbDocumentWithText {
  const store = loadStore()
  const doc = findDoc(store, id)
  if (!patch || typeof patch !== 'object') throw new Error('无效的修改内容')
  if (patch.name !== undefined) doc.name = cleanDisplayName(String(patch.name), doc.ext)
  if (patch.category !== undefined) doc.category = cleanCategoryName(patch.category)
  if (patch.tags !== undefined) doc.tags = cleanTags(patch.tags)
  if (patch.note !== undefined) doc.note = String(patch.note ?? '').slice(0, 10_000)
  if (patch.starred !== undefined) doc.starred = Boolean(patch.starred)
  doc.updatedAt = Date.now()
  saveStore(store)
  return withText(doc)
}

function updateDocs(
  idsInput: string[],
  patch: Partial<Pick<KbDocument, 'category' | 'tags' | 'starred'>> & { addTags?: string[] }
): void {
  const ids = requireIds(idsInput)
  if (!ids.length || !patch || typeof patch !== 'object') return
  const store = loadStore()
  const idSet = new Set(ids)
  let changed = false
  const now = Date.now()
  const addTags = cleanTags(patch.addTags)
  for (const doc of store.docs) {
    if (!idSet.has(doc.id)) continue
    if (patch.category !== undefined) doc.category = cleanCategoryName(patch.category)
    if (patch.tags !== undefined) doc.tags = cleanTags(patch.tags)
    if (addTags.length) doc.tags = cleanTags([...doc.tags, ...addTags])
    if (patch.starred !== undefined) doc.starred = Boolean(patch.starred)
    doc.updatedAt = now
    changed = true
  }
  if (changed) saveStore(store)
}

async function deleteDocs(idsInput: string[]): Promise<void> {
  const ids = new Set(requireIds(idsInput))
  if (!ids.size) return
  const store = loadStore()
  const toDelete = store.docs.filter(doc => ids.has(doc.id))
  store.docs = store.docs.filter(doc => !ids.has(doc.id))
  for (const doc of toDelete) {
    removeFileQuietly(sourceFile(doc))
    removeFileQuietly(textFile(doc.id))
    textCache.delete(doc.id)
  }
  saveStore(store)
}

function saveCategory(input: { id?: string; name: string; color?: string }): KbCategory {
  const name = cleanCategoryName(input?.name)
  if (!name) throw new Error('请输入分类名称')
  const store = loadStore()
  const now = Date.now()
  const color = typeof input.color === 'string' && input.color.trim() ? input.color.trim() : undefined

  if (input.id) {
    const category = store.categories.find(item => item.id === input.id)
    if (!category) throw new Error('未找到该分类')
    const duplicate = store.categories.find(item => item.id !== input.id && item.name.toLowerCase() === name.toLowerCase())
    if (duplicate) throw new Error('已存在同名分类')
    const previousName = category.name
    category.name = name
    if (color) category.color = color
    category.updatedAt = now
    if (previousName !== name) {
      for (const doc of store.docs) {
        if (doc.category === previousName) {
          doc.category = name
          doc.updatedAt = now
        }
      }
    }
    saveStore(store)
    return category
  }

  const existing = store.categories.find(item => item.name.toLowerCase() === name.toLowerCase())
  if (existing) {
    if (color && existing.color !== color) {
      existing.color = color
      existing.updatedAt = now
      saveStore(store)
    }
    return existing
  }
  const maxOrder = store.categories.reduce((max, item) => Math.max(max, item.sortOrder), -1)
  const category: KbCategory = {
    id: crypto.randomUUID(),
    name,
    color: color || PALETTE[store.categories.length % PALETTE.length],
    sortOrder: maxOrder + 1,
    createdAt: now,
    updatedAt: now
  }
  store.categories.push(category)
  saveStore(store)
  return category
}

function deleteCategory(id: string): void {
  const store = loadStore()
  const category = store.categories.find(item => item.id === id)
  if (!category) return
  store.categories = store.categories.filter(item => item.id !== id)
  const now = Date.now()
  for (const doc of store.docs) {
    if (doc.category === category.name) {
      doc.category = ''
      doc.updatedAt = now
    }
  }
  saveStore(store)
}

async function previewDoc(id: string): Promise<KbDocPreview> {
  const store = loadStore()
  const doc = findDoc(store, id)
  const file = sourceFile(doc)
  if (!fs.existsSync(file)) throw new Error('本地源文件不存在或已被移动')
  const textIndex = readIndex(id)

  if (doc.ext === 'pdf') {
    const data = await fs.promises.readFile(file)
    return { kind: 'pdf', content: data.toString('base64'), text: textIndex }
  }
  if (doc.ext === 'docx' || doc.ext === 'xlsx' || doc.ext === 'pptx') {
    const office = await previewOfficeDocument(file, `.${doc.ext}`, path.basename(doc.name, `.${doc.ext}`))
    if (office) return { kind: 'document', content: office.content, text: textIndex }
    const fallback = await extractPlainText(file, doc.ext)
    return { kind: 'text', content: fallback, text: fallback }
  }
  if (doc.ext === 'csv') {
    const raw = await fs.promises.readFile(file, 'utf8')
    return { kind: 'csv', content: raw, text: raw }
  }
  if (doc.ext === 'html' || doc.ext === 'htm') {
    const raw = await fs.promises.readFile(file, 'utf8')
    return { kind: 'html', content: raw, text: stripHtml(raw) }
  }
  const raw = await fs.promises.readFile(file, 'utf8')
  return { kind: 'text', content: raw, text: raw }
}

async function exportDocs(idsInput: string[]): Promise<number> {
  const ids = requireIds(idsInput)
  if (!ids.length) return 0
  const store = loadStore()
  const docs = ids
    .map(id => store.docs.find(item => item.id === id))
    .filter((doc): doc is KbDocument => doc !== undefined)
    .filter(doc => fs.existsSync(sourceFile(doc)))
  if (!docs.length) return 0

  if (docs.length === 1) {
    const doc = docs[0]
    const result = await dialog.showSaveDialog({ defaultPath: doc.name })
    if (result.canceled || !result.filePath) return 0
    await fs.promises.copyFile(sourceFile(doc), result.filePath)
    return 1
  }

  const picked = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
  if (picked.canceled || !picked.filePaths[0]) return 0
  const directory = picked.filePaths[0]
  let count = 0
  for (const doc of docs) {
    try {
      await fs.promises.copyFile(sourceFile(doc), uniqueDestination(directory, doc.name))
      count++
    } catch {
      // continue with remaining files
    }
  }
  return count
}

async function openDocFile(id: string): Promise<void> {
  const store = loadStore()
  const doc = findDoc(store, id)
  const file = sourceFile(doc)
  if (!fs.existsSync(file)) throw new Error('本地源文件不存在或已被移动')
  const error = await shell.openPath(file)
  if (error) throw new Error(`无法打开文件：${error}`)
}

export function registerKbHandlers(): void {
  if (registered) return
  registered = true
  ipcMain.handle('kb:list', () => listLibrary())
  ipcMain.handle('kb:import-files', (_event, input: { filePaths?: string[]; category?: string; tags?: string[] }) => importFiles(input))
  ipcMain.handle('kb:create-note', (_event, input: { name: string; content?: string; category?: string; tags?: string[] }) => createNote(input))
  ipcMain.handle('kb:update-doc', (_event, id: string, patch: Partial<Pick<KbDocument, 'name' | 'category' | 'tags' | 'note' | 'starred'>>) => updateDoc(id, patch))
  ipcMain.handle('kb:update-docs', (_event, ids: string[], patch: Partial<Pick<KbDocument, 'category' | 'tags' | 'starred'>> & { addTags?: string[] }) => updateDocs(ids, patch))
  ipcMain.handle('kb:delete-docs', (_event, ids: string[]) => deleteDocs(ids))
  ipcMain.handle('kb:save-category', (_event, input: { id?: string; name: string; color?: string }) => saveCategory(input))
  ipcMain.handle('kb:delete-category', (_event, id: string) => deleteCategory(id))
  ipcMain.handle('kb:preview', (_event, id: string) => previewDoc(id))
  ipcMain.handle('kb:export-docs', (_event, ids: string[]) => exportDocs(ids))
  ipcMain.handle('kb:open-file', (_event, id: string) => openDocFile(id))
}
