import { PassThrough } from 'node:stream'
import mailsplit from '@zone-eu/mailsplit'
import type { MimeNode, RewriterNode, SplitterChunk } from '@zone-eu/mailsplit'
import { simpleParser, type ParsedMail } from 'mailparser'
import sanitizeHtml from 'sanitize-html'

const { Splitter, Rewriter, Joiner } = mailsplit

function isBodyPart(node: MimeNode): boolean {
  const type = (node.contentType || 'text/plain').toLowerCase()
  if (type.startsWith('multipart/')) return true
  if (type !== 'text/plain' && type !== 'text/html') return false
  if (node.disposition === 'attachment' || node.filename) return false
  if (node.headers && 'getFirst' in node.headers && typeof node.headers.getFirst === 'function' && node.headers.getFirst('Content-ID')) return false
  return true
}

function bodyOnlySource(source: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const splitter = new Splitter({ ignoreEmbedded: true })
    const keepNodes = new Set<MimeNode>()
    const inspect = new PassThrough({ objectMode: true })
    inspect.on('data', (chunk: SplitterChunk) => {
      if (chunk.type !== 'node') return
      if (isBodyPart(chunk)) keepNodes.add(chunk)
    })
    const rewriter = new Rewriter((node: MimeNode) => !keepNodes.has(node))
    rewriter.on('node', ({ node, decoder, encoder }: RewriterNode) => {
      decoder.on('error', () => {})
      encoder.on('error', () => {})
      node.setContentType('application/octet-stream')
      if (node.headers && 'update' in node.headers) node.headers.update('Content-Disposition', 'attachment')
      node.setFilename('body-skip.bin')
      decoder.resume()
      decoder.on('end', () => encoder.end())
    })
    const joiner = new Joiner()
    const chunks: Buffer[] = []
    joiner.on('data', (chunk: Buffer) => chunks.push(chunk))
    ;(joiner as unknown as NodeJS.EventEmitter).once('end', () => resolve(Buffer.concat(chunks)))
    for (const stream of [splitter, rewriter, joiner] as unknown as NodeJS.EventEmitter[]) {
      stream.on('error', (error: Error) => reject(error))
    }
    splitter.pipe(inspect).pipe(rewriter).pipe(joiner)
    splitter.end(source)
  })
}

export function escapeBodyHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function stripBodyHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(?:p|div|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function sanitizeEmailHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'html', 'head', 'body', 'style', 'font', 'center']),
    allowedAttributes: {
      '*': ['style', 'class', 'id', 'title', 'align', 'dir', 'lang', 'width', 'height', 'bgcolor', 'color', 'face'],
      a: ['href', 'name', 'target', 'rel'],
      img: ['src', 'alt', 'title', 'width', 'height', 'style', 'class', 'data-onemail-src'],
      table: ['width', 'height', 'cellpadding', 'cellspacing', 'border', 'align', 'bgcolor', 'style'],
      td: ['width', 'height', 'colspan', 'rowspan', 'align', 'valign', 'bgcolor', 'style'],
      th: ['width', 'height', 'colspan', 'rowspan', 'align', 'valign', 'bgcolor', 'style'],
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

export interface MailBodies {
  text: string
  html: string
  attachments: ParsedMail['attachments']
  headerLines: ParsedMail['headerLines']
  headers: ParsedMail['headers']
  date?: Date
  inReplyTo?: string
  references?: string[] | string
  full: ParsedMail
}

export async function parseMailBodies(source: Buffer): Promise<MailBodies> {
  const [full, strippedRaw] = await Promise.all([
    simpleParser(source),
    bodyOnlySource(source).catch(() => source)
  ])
  const body = strippedRaw === source
    ? { text: full.text || '', html: full.html || '' }
    : await simpleParser(strippedRaw, { keepCidLinks: true }).then((parsed) => ({
        text: parsed.text || '',
        html: parsed.html || ''
      })).catch(() => ({ text: full.text || '', html: full.html || '' }))

  const rawHtml = body.html.trim()
  const text = (body.text || '').trim() || stripBodyHtml(rawHtml)
  const html = rawHtml
    ? sanitizeEmailHtml(rawHtml)
    : text
      ? `<div style="white-space:pre-wrap">${escapeBodyHtml(text)}</div>`
      : ''
  return {
    text,
    html,
    attachments: full.attachments ?? [],
    headerLines: full.headerLines ?? [],
    headers: full.headers,
    date: full.date,
    inReplyTo: full.inReplyTo,
    references: full.references,
    full
  }
}
