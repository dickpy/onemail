import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { app } from 'electron'
import type { Attachment } from '../shared/types'

const textCache = new Map<string, Promise<string[]>>()
const digestCache = new Map<string, string>()
const searchableExtension = /\.(txt|csv|log|md|markdown|json|xml|html?|pdf|docx)$/i

export function clearAttachmentIndex() {
  textCache.clear()
  digestCache.clear()
}

export async function cachedDigest(file: string) {
  try {
    const stat = await fs.stat(file)
    const key = JSON.stringify([file, stat.size, stat.mtimeMs])
    const cached = digestCache.get(key)
    if (cached) return cached
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(file)) hash.update(chunk)
    const digest = hash.digest('hex')
    if (digestCache.size >= 512) digestCache.delete(digestCache.keys().next().value!)
    digestCache.set(key, digest)
    return digest
  } catch {
    return undefined
  }
}

export function cachedAttachment(id: string, part: string, name: string) {
  const key = createHash('sha256')
    .update(JSON.stringify([id, part]))
    .digest('hex')
  return path.join(app.getPath('userData'), 'attachments', key, path.basename(name))
}

function normalized(value: string): string {
  return value
    .replace(/(?<=[\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

async function extractPdf(file: string): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const data = new Uint8Array(await fs.readFile(file))
  const loadingTask = pdfjs.getDocument({ data, useSystemFonts: true })
  const document = await loadingTask.promise
  try {
    const pages: string[] = []
    for (let index = 1; index <= document.numPages; index += 1) {
      const page = await document.getPage(index)
      const content = await page.getTextContent()
      pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '))
    }
    return pages.join('\f')
  } finally {
    await loadingTask.destroy()
  }
}

export async function extract(file: string, extension: string): Promise<string> {
  if (extension === '.pdf') return extractPdf(file)
  if (extension === '.docx') {
    const mammoth = await import('mammoth')
    const result = await mammoth.extractRawText({ buffer: await fs.readFile(file) })
    return result.value
  }
  const value = await fs.readFile(file, 'utf8')
  return /\.html?$/i.test(extension)
    ? value.replace(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<[^>]+>/gi, ' ')
    : value
}

export function attachmentTextAvailable(attachment: Attachment): boolean {
  return Boolean(attachment.path && searchableExtension.test(path.extname(attachment.path)))
}

export async function attachmentTextSearch(attachment: Attachment, query: string) {
  if (!attachment.path || !attachmentTextAvailable(attachment) || !query.trim()) return
  const file = attachment.path
  const extension = path.extname(file).toLowerCase()
  const stat = await fs.stat(file).catch(() => undefined)
  if (!stat || stat.size > 32 * 1024 * 1024) return
  const key = JSON.stringify([file, stat.mtimeMs, stat.size])
  let pending = textCache.get(key)
  if (!pending) {
    pending = extract(file, extension)
      .then((text) => {
        if (text.length > 512000) textCache.delete(key)
        return text.split('\f').map(normalized)
      })
      .catch(() => {
        textCache.delete(key)
        return []
      })
    if (textCache.size >= 64) textCache.delete(textCache.keys().next().value!)
    textCache.set(key, pending)
  }
  const pages = await pending
  const needle = normalized(query).toLowerCase()
  for (const [number, content] of pages.entries()) {
    const offset = content.toLowerCase().indexOf(needle)
    if (offset < 0) continue
    const start = Math.max(0, offset - 32)
    const end = offset + needle.length + 56
    return {
      page: extension === '.pdf' ? number + 1 : undefined,
      excerpt: `${start ? '…' : ''}${content.slice(start, end)}${end < content.length ? '…' : ''}`
    }
  }
}
