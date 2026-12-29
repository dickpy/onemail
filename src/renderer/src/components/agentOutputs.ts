export type GeneratedOutputTab = {
  id: string
  name: string
  kind: string
  text: string
  generated?: boolean
}

const deliverableLangs = new Set(['html', 'htm', 'xhtml', 'markdown', 'md', 'csv'])

function normalizeDeliverableKind(lang: string): string {
  const tag = lang.toLowerCase()
  if (tag === 'htm' || tag === 'xhtml') return 'html'
  if (tag === 'markdown') return 'md'
  return tag
}

function containsHtml(text: string): boolean {
  const value = text.trim()
  if (!value) return false
  if (/^<!doctype\s+html/i.test(value) || /<html[\s>]/i.test(value) || /<body[\s>]/i.test(value)) return true
  return /<(div|section|article|header|main|table|style|h[1-6]|ul|ol|p)\b[^>]*>[\s\S]*<\/\1>/i.test(value)
}

function deliverableName(kind: string, body: string): string {
  const rawTitle = kind === 'html'
    ? body.match(/<title[^>]*>([^<]{1,80})<\/title>/i)?.[1] || body.match(/<h1[^>]*>([^<]{1,80})<\/h1>/i)?.[1] || ''
    : body.match(/^#\s+(.{1,80})$/m)?.[1] || ''
  const cleaned = rawTitle.replace(/[\\/:*?"<>|\r\n]/g, '').trim().replace(/\.(html?|markdown|md|csv)$/i, '').trim().slice(0, 60)
  return `${cleaned || 'Output'}.${kind}`
}

function pushDeliverable(tabs: GeneratedOutputTab[], kind: string, body: string) {
  const text = body.replace(/^\r?\n+/, '').replace(/\s+$/, '')
  if (!text) return
  const ext = kind === 'md' ? 'md' : kind
  tabs.push({ id: '', name: deliverableName(ext, text), kind: ext, text, generated: true })
}

export function outputs(text: string, key: string): { tabs: GeneratedOutputTab[]; prose: string } {
  const tabs: GeneratedOutputTab[] = []
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const proseLines: string[] = []
  for (let index = 0; index < lines.length; index++) {
    const open = lines[index].match(/^ {0,3}(`{3,}|~{3,})[ \t]*(.*)$/)
    if (open) {
      const markerChar = open[1][0]
      const markerLength = open[1].length
      const info = open[2].trim()
      const lang = (info.split(/[\s:,]+/)[0] || '').replace(/^\./, '').toLowerCase()
      const closePattern = new RegExp(`^ {0,3}${markerChar === '`' ? '\\`' : '~'}{${markerLength},}[ \\t]*$`)
      const bodyLines: string[] = []
      let end = -1
      for (let cursor = index + 1; cursor < lines.length; cursor++) {
        if (closePattern.test(lines[cursor])) {
          end = cursor
          break
        }
        bodyLines.push(lines[cursor])
      }
      const body = bodyLines.join('\n')
      const kind = deliverableLangs.has(lang)
        ? normalizeDeliverableKind(lang)
        : !lang && containsHtml(body) ? 'html' : ''
      const keepInProse = kind === 'html' || !kind
      if (kind) pushDeliverable(tabs, kind, body)
      if (keepInProse) {
        proseLines.push(lines[index])
        for (const line of bodyLines) proseLines.push(line)
        if (end >= 0) proseLines.push(lines[end])
      }
      index = end >= 0 ? end : lines.length - 1
      continue
    }

    const line = lines[index]
    if (!/^\s*(?:<!doctype\s+html|<html[\s>])/i.test(line)) {
      proseLines.push(lines[index])
      continue
    }
    const closeOffset = lines.slice(index, index + 3000).findIndex(item => /<\/html\s*>/i.test(item))
    if (closeOffset >= 0) {
      const end = index + closeOffset
      const closeMatch = /<\/html\s*>/i.exec(lines[end])!
      const lastLineHtml = lines[end].slice(0, closeMatch.index + closeMatch[0].length)
      const tail = lines[end].slice(closeMatch.index + closeMatch[0].length).trim()
      const htmlBlock = [...lines.slice(index, end), lastLineHtml].join('\n')
      pushDeliverable(tabs, 'html', htmlBlock)
      proseLines.push(...lines.slice(index, end), lastLineHtml)
      if (tail) proseLines.push(tail)
      index = end
      continue
    }
    const block = [line]
    while (index + 1 < lines.length) {
      const next = lines[index + 1]
      const looksTag = /^\s*<\/?[a-zA-Z!][^>]*>\s*$/.test(next) ||
        /^\s*(?:<[^>]+>)+[^<>]*(<\/[^>]+>\s*)+$/.test(next) ||
        /^\s*(?:\}|;|\*\/|<style|<\/style|<script|<\/script|@|\.[a-zA-Z_-]+)/.test(next) ||
        /^\s*[\w-]+\s*:\s*[^<>]+;?\s*$/.test(next)
      if (!next.trim()) {
        const after = lines.slice(index + 2).find(item => item.trim())
        if (after && !/^\s*</.test(after)) break
      }
      if (!next.trim() || looksTag) {
        block.push(next)
        index++
        continue
      }
      break
    }
    if (containsHtml(block.join('\n'))) pushDeliverable(tabs, 'html', block.join('\n'))
    proseLines.push(...block)
  }
  const prose = proseLines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  tabs.forEach((tab, i) => { tab.id = `${key}:${i}` })
  const nameCounts = new Map<string, number>()
  for (const tab of tabs) {
    const count = (nameCounts.get(tab.name) || 0) + 1
    nameCounts.set(tab.name, count)
    if (count > 1) tab.name = tab.name.replace(/(\.[a-z]+)$/i, ` ${count}$1`)
  }
  return { tabs, prose }
}
