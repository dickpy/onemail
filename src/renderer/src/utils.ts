import { format, isThisYear, isToday, isYesterday } from 'date-fns'
import { enUS, zhCN } from 'date-fns/locale'
import type { Address } from '../../shared/types'
import i18n from './i18n'

export function cn(...values: (string | false | null | undefined)[]): string {
  return values.filter(Boolean).join(' ')
}

export function formatMessageDate(timestamp: number): string {
  const date = new Date(timestamp)
  if (isToday(date)) return format(date, 'HH:mm')
  if (isYesterday(date)) return i18n.t('common.yesterday')
  if (isThisYear(date)) return format(date, i18n.language === 'en' ? 'MMM d' : 'M月d日')
  return format(date, 'yyyy/M/d')
}

export function formatFullDate(timestamp: number): string {
  return i18n.language === 'en'
    ? format(new Date(timestamp), 'EEEE, MMM d, yyyy HH:mm', { locale: enUS })
    : format(new Date(timestamp), 'yyyy年M月d日 EEEE HH:mm', { locale: zhCN })
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return `${(bytes / 1024 ** exponent).toFixed(exponent ? 1 : 0)} ${units[exponent]}`
}

export function initials(name: string, email = ''): string {
  const source = name.trim() || email.trim()
  if (!source) return '?'
  const words = source.split(/\s+/).filter(Boolean)
  if (words.length >= 2 && /^[\w\u4e00-\u9fa5]/.test(words[0])) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

const palette = ['#4b6bfb', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#ef4444', '#6366f1']

export function colorFor(value: string, colors = palette): string {
  let hash = 0
  for (let index = 0; index < value.length; index += 1) hash = (hash * 31 + value.charCodeAt(index)) | 0
  return colors[Math.abs(hash) % colors.length]
}

export function addressLine(address: Address): string {
  return address.name ? `${address.name} <${address.email}>` : address.email
}

export function displayLabel(name: string): string {
  const key = name.trim().toLowerCase()
  const translationKey = `common.label.${key}`
  const translated = i18n.t(translationKey)
  return translated === translationKey ? name : translated
}

export function displayCategory(name: string): string {
  const translationKey = `common.category.${name}`
  const translated = i18n.t(translationKey)
  return translated === translationKey ? name : translated
}

export function parseAddresses(text: string): Address[] {
  return text
    .split(/[,;]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/)
      if (match) return { name: match[1].trim(), email: match[2].trim() }
      return { name: '', email: part }
    })
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function emailBody(html: string): string {
  const styles = [...html.matchAll(/<style\b[^>]*>[\s\S]*?<\/style>/gi)].map(match => match[0]).join('')
  const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? html
  return `${styles}${body}`
    .replace(/<!doctype[^>]*>/gi, '')
    .replace(/<(?:script|noscript|iframe|object|embed|form)\b[\s\S]*?<\/(?:script|noscript|iframe|object|embed|form)>/gi, '')
    .replace(/<(?:base|meta|link)\b[^>]*>/gi, '')
}

function foldQuotedReplies(body: string): string {
  return body.replace(/<blockquote\b([^>]*)>([\s\S]*?)<\/blockquote>/gi, (block, attrs: string, inner: string) => {
    const text = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    if (text.length < 120) return block
    const show = escapeHtml(i18n.t('mail.reader.showQuoted'))
    const hide = escapeHtml(i18n.t('mail.reader.hideQuoted'))
    const marked = `<blockquote${attrs} data-onemail-prepared="true">${inner}</blockquote>`
    return `<button type="button" class="onemail-quote-toggle" aria-expanded="false" data-show-label="${show}" data-hide-label="${hide}">${show}</button><div class="onemail-quoted">${marked}</div>`
  })
}

export function htmlDocument(html: string, options: {
  dark: boolean
  blockImages: boolean
  blockTrackers?: boolean
  fontSize: number
  preserveColors?: boolean
  foldQuotes?: boolean
}): string {
  let body = emailBody(html)
  const authoredBody = /(?:class=["'][^"']*\bonemail-compose-body\b|data-onemail-(?:compose|reply)-body)/.test(body)
  if (options.blockTrackers) {
    const tracker = /(\/open\.(gif|png|php|aspx|jsp)|pixel\.|mailtrack\.io|gmass\.co|lemlist\.com|mixmax\.com|sidekickopen|\/track\/open|\/tracking\/pixel|\/trk\/open)/i
    body = body.replace(/<img\b[^>]*\bsrc\s*=\s*(["'])(.*?)\1[^>]*>/gi, (match, _quote, src: string) => {
      return tracker.test(src) ? '' : match
    })
  }
  if (options.blockImages) {
    body = body.replace(/<img\b([^>]*?)\bsrc\s*=\s*(["'])(.*?)\2/gi, (_match, attrs: string, _quote, src: string) => {
      if (src.startsWith('data:') || src.startsWith('cid:')) return `<img${attrs}src="${src}"`
      return `<img${attrs}data-onemail-src="${src.replace(/"/g, '&quot;')}" src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="`
    })
  }
  if (options.foldQuotes !== false) body = foldQuotedReplies(body)
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data: cid: ${options.blockImages ? '' : 'https: http:'}">
  <base target="_blank">
  <style>
    :root { color-scheme: ${options.dark ? 'dark' : 'light'}; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; min-width: 0; background: ${options.preserveColors ? '#fff' : 'transparent'} !important; }
    body { display: flow-root; }
    body { font: ${options.fontSize}px/1.82 "Segoe UI Variable","Segoe UI","Microsoft YaHei UI",sans-serif;
      color: ${options.dark && !options.preserveColors ? '#e8e8ec' : '#202024'}; overflow-wrap:anywhere; word-break:break-word;
      text-rendering:optimizeLegibility; -webkit-font-smoothing:antialiased; }
    ${authoredBody ? '' : `:is(body, p, div, td, span)[style*="font-size"] { font-size: ${options.fontSize}px !important; line-height: 1.7 !important; }`}
    body > :is(div, section, article, main, p, pre, figure), td > div { max-width: 100% !important; min-width: 0 !important; }
    body > :is(p, ul, ol, blockquote, pre) { max-width: 76ch !important; }
    figure { margin-inline: 0; }
    img { vertical-align: middle; }
    pre { tab-size: 4; margin-inline: 0; max-width: 100%; }
    ${options.dark && !options.preserveColors ? 'body,body :is(div,p,span,td,th,table,tr,li,blockquote,font,h1,h2,h3) { background-color:transparent !important; color:#e2e6ef !important; }' : ''}
    p { margin:0 0 .82em; } p:last-child { margin-bottom:0; }
    h1,h2,h3,h4 { color:${options.preserveColors ? 'inherit' : options.dark ? '#f2f5fb' : '#182235'}; line-height:1.35; margin:1.2em 0 .55em; }
    h1 { font-size:1.65em; } h2 { font-size:1.4em; } h3 { font-size:1.18em; }
    a { color:${options.dark ? '#9fb1ff' : '#3158e8'}; text-decoration-thickness:1px; text-underline-offset:2px; }
    img,svg,video { max-width:100% !important; height:auto !important; }
    table { min-width:0 !important; max-width:100% !important; border-collapse:collapse; }
    table[width],td[width],th[width] { max-width:100% !important; }
    td,th { min-width:0 !important; overflow-wrap:anywhere; vertical-align:top; }
    td[nowrap], th[nowrap] { white-space:normal; }
    img[style*="width"],table[style*="width"] { max-width:100% !important; }
    ul,ol { padding-left:1.55em; } li+li { margin-top:.25em; }
    blockquote { border-left:3px solid ${options.dark ? '#414757' : '#d7deea'}; margin:1em 0; padding:2px 0 2px 14px; color:${options.dark ? '#aab2c2' : '#5e6a7d'}; }
    pre,code { white-space:pre-wrap; overflow-wrap:anywhere; }
    hr { border:0; border-top:1px solid ${options.dark ? '#353b47' : '#e4e9f1'}; margin:1.2em 0; }
    .onemail-quote-toggle { display:block; margin:14px 0; padding:7px 10px; border:1px solid ${options.dark ? '#35353d' : '#e2e2e9'};
      border-radius:8px; background:transparent; color:${options.dark ? '#a8a8b3' : '#666671'}; font:12px "Segoe UI",sans-serif; cursor:pointer; }
    .onemail-quote-toggle:hover { background:${options.dark ? '#282c34' : '#f5f7fb'}; }
    .onemail-quoted { display:none; }
    .onemail-quoted.open { display:block; }
  </style></head><body>${body}</body></html>`
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export function playNotificationSound(kind: 'new-mail' | 'sent' | 'error', volume = 0.5): void {
  try {
    const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const context = new AudioContextClass()
    const now = context.currentTime
    const tones = kind === 'new-mail'
      ? [[880, 0], [1320, 0.13]]
      : kind === 'sent'
        ? [[660, 0], [990, 0.1]]
        : [[220, 0], [196, 0.18]]
    for (const [frequency, delay] of tones) {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0, now + delay)
      gain.gain.linearRampToValueAtTime(volume * 0.16, now + delay + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.22)
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start(now + delay)
      oscillator.stop(now + delay + 0.25)
    }
    setTimeout(() => void context.close(), 1000)
  } catch {
    // sound is optional
  }
}

export function parseIcsDate(value: string | undefined): number | null {
  if (!value) return null
  const match = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/)
  if (!match) return null
  const [, year, month, day, hour = '0', minute = '0', second = '0', zulu] = match
  const utc = zulu ? Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second)) : new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second)).getTime()
  return utc
}

export function parseIcs(text: string) {
  const unfold = text.replace(/\r?\n[ \t]/g, '')
  const event = unfold.match(/BEGIN:VEVENT([\s\S]*?)END:VEVENT/)?.[1]
  if (!event) return null
  const field = (name: string) => {
    const match = event.match(new RegExp(`^${name}(?:;[^:]*)?:(.*)$`, 'mi'))
    return match?.[1]?.trim()
  }
  return {
    title: field('SUMMARY') ?? i18n.t('common.event'),
    start: parseIcsDate(field('DTSTART')) ?? Date.now(),
    end: parseIcsDate(field('DTEND')) ?? (parseIcsDate(field('DTSTART')) ?? Date.now()) + 60 * 60 * 1000,
    location: field('LOCATION'),
    notes: field('DESCRIPTION')?.replace(/\\n/g, '\n')
  }
}

export function needsReply(message: {
  from: { name: string; email: string }
  subject: string
  snippet: string
  answered: boolean
  draft: boolean
}): boolean {
  if (message.answered || message.draft) return false
  const email = message.from.email.toLowerCase()
  if (!email || /no-?reply|notifications?@|newsletter|mailer-daemon|bounce/i.test(email)) return false
  return /[?？]|could you|can you|would you|please|kindly|请|能否|麻烦|帮忙|确认|回复我/i.test(`${message.subject} ${message.snippet}`)
}

export function matchesShortcut(event: KeyboardEvent, shortcut: string | undefined): boolean {
  if (!shortcut) return false
  const parts = shortcut.split('+').map((part) => part.trim().toLowerCase())
  const key = parts[parts.length - 1]
  const wantsCtrl = parts.includes('ctrl') || parts.includes('cmd') || parts.includes('⌘')
  const wantsShift = parts.includes('shift')
  const wantsAlt = parts.includes('alt') || parts.includes('option')
  if (wantsCtrl !== (event.ctrlKey || event.metaKey)) return false
  if (wantsShift !== event.shiftKey) return false
  if (wantsAlt !== event.altKey) return false
  return event.key.toLowerCase() === key || (key === 'delete' && event.key === 'Backspace')
}
