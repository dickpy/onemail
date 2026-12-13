import fs from 'node:fs/promises'
import path from 'node:path'
import type { Attachment } from '../shared/types'

const textCache = new Map<string, Promise<string>>()
const searchableExtension = /\.(txt|csv|log|md|json|xml|html?|pdf|docx)$/i

function normalized(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase()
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
      pages.push(content.items.map((item) => 'str' in item ? item.str : '').join(' '))
    }
    return pages.join('\n')
  } finally {
    await loadingTask.destroy()
  }
}

async function extract(file: string, extension: string): Promise<string> {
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

export async function attachmentTextSearch(attachment: Attachment, query: string): Promise<boolean> {
  if (!attachment.path || !attachmentTextAvailable(attachment) || !query.trim()) return false
  const file = attachment.path
  const extension = path.extname(file).toLowerCase()
  let pending = textCache.get(file)
  if (!pending) {
    pending = extract(file, extension).catch(() => '')
    textCache.set(file, pending)
  }
  return normalized(await pending).includes(normalized(query))
}
