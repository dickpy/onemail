import fs from 'node:fs/promises'
import path from 'node:path'
import type { AttachmentPreview } from '../shared/types'
import { mainT } from './i18n'

const MAX_ROWS = 240
const MAX_COLUMNS = 36
const MAX_SLIDES = 200

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&amp;/g, '&')
}

function xmlText(value: string): string {
  return decodeXml(value.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
}

function attribute(tag: string, name: string): string | undefined {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = tag.match(new RegExp(`\\b${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'))
  return match ? decodeXml(match[1] ?? match[2] ?? '') : undefined
}

function documentShell(title: string, content: string, kind: 'word' | 'excel' | 'powerpoint'): string {
  return `<!doctype html><html><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <style>
    :root{color-scheme:light;font-family:"Segoe UI Variable","Segoe UI","Microsoft YaHei UI",sans-serif;color:#1d2737;background:#fff}
    *{box-sizing:border-box}html,body{margin:0;min-height:100%}body{padding:28px 32px 54px;font-size:14px;line-height:1.65;background:
      radial-gradient(760px 320px at 50% -20%,rgba(15,129,254,.07),transparent 72%),#fff}
    main{max-width:1040px;margin:0 auto}.doc-kicker{margin:0 0 5px;color:#6a7890;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
    .doc-title{margin:0 0 24px;font-size:24px;line-height:1.2;letter-spacing:-.025em;color:#172033}
    .word-body{font-size:15px;line-height:1.78;color:#263244}.word-body p{margin:0 0 .9em}.word-body h1,.word-body h2,.word-body h3{line-height:1.3;color:#172033;margin:1.3em 0 .55em}
    .word-body h1{font-size:25px}.word-body h2{font-size:21px}.word-body h3{font-size:17px}.word-body table{border-collapse:collapse;max-width:100%;margin:16px 0}
    .word-body td,.word-body th{border:1px solid #dce2eb;padding:8px 10px;vertical-align:top}.word-body img{max-width:100%;height:auto}.word-body blockquote{margin-left:0;padding-left:16px;border-left:3px solid #cbd5e4;color:#5c6980}
    .sheet{margin:0 0 28px;border:1px solid #e1e7f0;border-radius:16px;overflow:hidden;background:#fff;box-shadow:0 12px 36px -30px rgba(22,38,64,.35)}
    .sheet summary{display:flex;align-items:center;gap:10px;padding:12px 15px;background:#f7f9fc;border-bottom:1px solid #e1e7f0;font-weight:650;cursor:pointer;color:#21304a}
    .sheet summary span{margin-left:auto;color:#7a879b;font-size:11px;font-weight:600}.sheet-scroll{max-height:62vh;overflow:auto}.sheet-table{border-collapse:separate;border-spacing:0;min-width:100%;font-size:12.5px}
    .sheet-table th,.sheet-table td{min-width:92px;max-width:320px;padding:8px 10px;border-right:1px solid #e8edf4;border-bottom:1px solid #e8edf4;text-align:left;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere;background:#fff}
    .sheet-table th{position:sticky;top:0;z-index:1;background:#f3f7fc;color:#53627a;font-size:11px;letter-spacing:.04em}.sheet-table tr:first-child td{background:#f8fbff;font-weight:600;color:#1d2b42}
    .sheet-table td.row-head,.sheet-table th.row-head{position:sticky;left:0;z-index:2;min-width:45px;width:45px;text-align:right;background:#f7f9fc;color:#8491a5;font-variant-numeric:tabular-nums}
    .sheet-table th.row-head{z-index:3}.sheet-empty{padding:24px;color:#7a879b;text-align:center}
    .slides{display:grid;gap:18px}.slide{display:grid;grid-template-columns:58px minmax(0,1fr);border:1px solid #dfe6ef;border-radius:16px;overflow:hidden;background:#fff;box-shadow:0 12px 34px -28px rgba(22,38,64,.38)}
    .slide-number{display:grid;place-items:center;background:#f4f7fb;border-right:1px solid #e3e9f1;color:#6f7e93;font-size:12px;font-weight:700}.slide-content{padding:24px 26px;min-height:150px;aspect-ratio:16/9;overflow:auto}
    .slide-content h2{margin:0 0 14px;font-size:22px;line-height:1.3;color:#172033}.slide-content p{margin:0 0 .65em;color:#344158}.slide-content .slide-copy{font-size:14px;line-height:1.65;white-space:pre-wrap}
    .doc-note{margin:18px 0 0;color:#718096;font-size:12px}.${kind === 'excel' ? 'main{max-width:none}' : ''}
  </style></head><body><main>
    <p class="doc-kicker">${kind === 'word' ? mainT('preview.word') : kind === 'excel' ? mainT('preview.excel') : mainT('preview.powerpoint')}</p>
    <h1 class="doc-title">${escapeHtml(title)}</h1>${content}
  </main></body></html>`
}

async function wordPreview(file: string, title: string): Promise<AttachmentPreview> {
  const mammoth = await import('mammoth')
  const sanitize = (await import('sanitize-html')).default
  const result = await mammoth.convertToHtml({ buffer: await fs.readFile(file) })
  const body = sanitize(result.value, {
    allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'blockquote', 'pre', 'code',
      'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a', 'hr', 'img'],
    allowedAttributes: { a: ['href', 'title'], table: ['border'], td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan'], img: ['src', 'alt', 'width', 'height'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['data'] },
    transformTags: { a: (_tagName, attribs) => ({ tagName: 'a', attribs: { ...attribs, target: '_blank', rel: 'noreferrer' } }) }
  })
  return { kind: 'document', content: documentShell(title, `<article class="word-body">${body}</article>`, 'word') }
}

function columnNumber(reference: string): number {
  const letters = reference.match(/^[A-Z]+/i)?.[0]?.toUpperCase() ?? 'A'
  let value = 0
  for (const letter of letters) value = value * 26 + letter.charCodeAt(0) - 64
  return Math.max(1, value)
}

function sharedStrings(xml: string | undefined): string[] {
  if (!xml) return []
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/gi)].map(match =>
    [...match[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gi)].map(item => decodeXml(item[1])).join('')
  )
}

function excelCellValue(xml: string, type: string | undefined, shared: string[]): string {
  const inline = [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gi)].map(match => decodeXml(match[1])).join('')
  const value = xml.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/i)?.[1]
  const formula = xml.match(/<f(?:\s[^>]*)?>([\s\S]*?)<\/f>/i)?.[1]
  if (type === 's' && value !== undefined) return shared[Number(value)] ?? ''
  if (type === 'inlineStr') return inline
  if (type === 'b' && value !== undefined) return value === '1' ? 'TRUE' : 'FALSE'
  if (value !== undefined) return decodeXml(value)
  if (formula) return `=${decodeXml(formula)}`
  return inline
}

function excelSheetHtml(name: string, xml: string, shared: string[]): string {
  const rows: string[][] = []
  let truncated = false
  for (const rowMatch of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/gi)) {
    if (rows.length >= MAX_ROWS) {
      truncated = true
      break
    }
    const cells: string[] = []
    for (const cellMatch of rowMatch[2].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>|<c\b([^>]*)\/>/gi)) {
      const attrs = cellMatch[1] ?? cellMatch[3] ?? ''
      const reference = attribute(attrs, 'r') ?? ''
      const column = reference ? columnNumber(reference) : cells.length + 1
      if (column > MAX_COLUMNS) {
        truncated = true
        continue
      }
      while (cells.length < column - 1) cells.push('')
      cells[column - 1] = excelCellValue(cellMatch[2] ?? '', attribute(attrs, 't'), shared)
    }
    rows.push(cells)
  }
  const width = Math.min(MAX_COLUMNS, Math.max(1, ...rows.map(row => row.length)))
  const header = `<tr><th class="row-head">#</th>${Array.from({ length: width }, (_value, index) =>
    `<th>${String.fromCharCode(65 + index % 26)}</th>`).join('')}</tr>`
  const body = rows.map((row, rowIndex) => `<tr><td class="row-head">${rowIndex + 1}</td>${Array.from({ length: width }, (_value, index) =>
    `<td>${escapeHtml(row[index] ?? '')}</td>`).join('')}</tr>`).join('')
  return `<details class="sheet" open><summary>${escapeHtml(name)}<span>${escapeHtml(mainT('preview.rowsColumns', {
    rows: `${rows.length}${truncated ? '+' : ''}`,
    columns: `${width}${truncated ? '+' : ''}`
  }))}</span></summary>
    <div class="sheet-scroll"><table class="sheet-table">${header}${body || `<tr><td class="sheet-empty" colspan="${width + 1}">${escapeHtml(mainT('preview.noValues'))}</td></tr>`}</table></div></details>`
}

async function excelPreview(file: string, title: string): Promise<AttachmentPreview> {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(await fs.readFile(file))
  const workbook = await zip.file('xl/workbook.xml')?.async('text')
  const relationships = await zip.file('xl/_rels/workbook.xml.rels')?.async('text')
  const shared = sharedStrings(await zip.file('xl/sharedStrings.xml')?.async('text'))
  const targets = new Map<string, string>()
  for (const match of relationships?.matchAll(/<Relationship\b([^>]*)\/?>/gi) ?? []) {
    const id = attribute(match[1], 'Id')
    const target = attribute(match[1], 'Target')
    if (id && target) targets.set(id, target.startsWith('/') ? target.slice(1) : path.posix.join('xl', target))
  }
  const sheets = [...(workbook?.matchAll(/<sheet\b([^>]*)\/?>/gi) ?? [])].map((match, index) => ({
    name: attribute(match[1], 'name') ?? `Sheet ${index + 1}`,
    path: targets.get(attribute(match[1], 'r:id') ?? '') ?? `xl/worksheets/sheet${index + 1}.xml`
  }))
  const sections: string[] = []
  for (const sheet of sheets.slice(0, 30)) {
    const xml = await zip.file(sheet.path)?.async('text')
    if (xml) sections.push(excelSheetHtml(sheet.name, xml, shared))
  }
  if (!sections.length) sections.push(`<p class="doc-note">${escapeHtml(mainT('preview.noWorksheets'))}</p>`)
  return { kind: 'document', content: documentShell(title, sections.join(''), 'excel') }
}

function slideText(xml: string): string[] {
  const paragraphs: string[] = []
  for (const paragraph of xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi)) {
    const value = [...paragraph[1].matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/gi)].map(match => decodeXml(match[1])).join('').trim()
    if (value) paragraphs.push(value)
  }
  return paragraphs
}

async function powerpointPreview(file: string, title: string): Promise<AttachmentPreview> {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(await fs.readFile(file))
  const slides = Object.keys(zip.files)
    .map(name => ({ name, number: Number(name.match(/^ppt\/slides\/slide(\d+)\.xml$/i)?.[1] ?? 0) }))
    .filter(item => item.number > 0)
    .sort((a, b) => a.number - b.number)
    .slice(0, MAX_SLIDES)
  const rendered: string[] = []
  for (const slide of slides) {
    const xml = await zip.file(slide.name)?.async('text')
    if (!xml) continue
    const lines = slideText(xml)
    const heading = lines.shift() ?? `Slide ${slide.number}`
    const copy = lines.map(escapeHtml).join('\n')
    rendered.push(`<section class="slide"><div class="slide-number">${slide.number}</div><div class="slide-content"><h2>${escapeHtml(heading)}</h2>${copy ? `<div class="slide-copy">${copy}</div>` : ''}</div></section>`)
  }
  const note = rendered.length ? '' : `<p class="doc-note">${escapeHtml(mainT('preview.noValues'))}</p>`
  const truncation = slides.length === MAX_SLIDES ? `<p class="doc-note">${escapeHtml(mainT('preview.firstSlides', { count: MAX_SLIDES }))}</p>` : ''
  return { kind: 'document', content: documentShell(title, `<div class="slides">${rendered.join('')}</div>${note}${truncation}`, 'powerpoint') }
}

export async function previewOfficeDocument(file: string, extension: string, displayTitle?: string): Promise<AttachmentPreview | null> {
  const title = displayTitle?.trim() || path.basename(file, extension)
  if (extension === '.docx') return wordPreview(file, title)
  if (extension === '.xlsx') return excelPreview(file, title)
  if (extension === '.pptx') return powerpointPreview(file, title)
  return null
}
