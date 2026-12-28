import type { MailBodyStyle } from '../../shared/types'

export const EMAIL_BODY_FONTS: Record<MailBodyStyle['fontFamily'], string> = {
  sans: 'Segoe UI Variable, Segoe UI, Microsoft YaHei UI, sans-serif',
  serif: 'SimSun, Noto Serif SC, Georgia, serif',
  mono: 'Cascadia Mono, Consolas, monospace'
}

export const DEFAULT_EMAIL_BODY_STYLE: MailBodyStyle = {
  fontSize: 15,
  lineHeight: 1.85,
  fontFamily: 'sans',
  textAlign: 'left'
}

export const COMPOSER_EMAIL_BODY_STYLE: MailBodyStyle = {
  fontSize: 14,
  lineHeight: 1.6,
  fontFamily: 'sans',
  textAlign: 'left'
}

export const EMAIL_BODY_MARKER = 'onemail-compose-body'

function setDefaultStyle(element: HTMLElement, property: string, value: string): void {
  if (!element.style.getPropertyValue(property)) element.style.setProperty(property, value)
}

function preserveRuns(value: string): string {
  return value.split(/(\r?\n)/).map((part) => {
    if (/^\r?\n$/.test(part)) return part
    let rest = part
    let leading = ''
    const match = rest.match(/^ +/)
    if (match) {
      leading = '\u00a0'.repeat(match[0].length)
      rest = rest.slice(match[0].length)
    }
    return leading + rest.replace(/ {2,}/g, spaces => ` ${'\u00a0'.repeat(spaces.length - 1)}`)
  }).join('')
}

function normalizeContent(content: DocumentFragment): void {
  for (const element of Array.from(content.querySelectorAll<HTMLElement>('p, div'))) {
    setDefaultStyle(element, 'margin-bottom', '.72em')
  }
  for (const element of Array.from(content.querySelectorAll<HTMLElement>('ul, ol'))) {
    setDefaultStyle(element, 'padding-left', '1.6em')
    setDefaultStyle(element, 'margin', '.45em 0')
  }
  for (const element of Array.from(content.querySelectorAll<HTMLElement>('blockquote'))) {
    setDefaultStyle(element, 'margin', '.8em 0')
    setDefaultStyle(element, 'padding-left', '12px')
    setDefaultStyle(element, 'border-left', '3px solid #d7deea')
    setDefaultStyle(element, 'color', '#5e6a7d')
  }
  const headingStyles: Record<string, readonly [string, string, string]> = {
    H1: ['24px', '1.3', '.55em 0 .35em'],
    H2: ['20px', '1.35', '.55em 0 .35em'],
    H3: ['17px', '1.4', '.5em 0 .3em']
  }
  for (const element of Array.from(content.querySelectorAll<HTMLElement>('h1, h2, h3'))) {
    const style = headingStyles[element.tagName]
    if (!style) continue
    setDefaultStyle(element, 'font-size', style[0])
    setDefaultStyle(element, 'line-height', style[1])
    setDefaultStyle(element, 'margin', style[2])
  }
  for (const element of Array.from(content.querySelectorAll<HTMLElement>('hr'))) {
    setDefaultStyle(element, 'border', '0')
    setDefaultStyle(element, 'border-top', '1px solid #d7deea')
    setDefaultStyle(element, 'margin', '14px 0')
  }
  for (const element of Array.from(content.querySelectorAll<HTMLElement>('a'))) {
    setDefaultStyle(element, 'color', '#3158e8')
    setDefaultStyle(element, 'text-decoration', 'underline')
  }
  for (const element of Array.from(content.querySelectorAll<HTMLElement>('img'))) {
    setDefaultStyle(element, 'max-width', '100%')
    setDefaultStyle(element, 'height', 'auto')
  }

  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT)
  const textNodes: Text[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement
    if (!parent?.closest('pre, code')) textNodes.push(node as Text)
  }
  for (const node of textNodes) {
    const value = node.data.replace(/\r\n?/g, '\n').replace(/\t/g, '    ')
    const next = preserveRuns(value)
    if (next !== node.data) node.data = next
  }
}

export function composeEmailBodyHtml(
  fragment: string,
  style: MailBodyStyle,
  kind: 'compose' | 'reply'
): string {
  const template = document.createElement('template')
  template.innerHTML = fragment || '<br>'
  normalizeContent(template.content)

  const body = document.createElement('div')
  body.className = EMAIL_BODY_MARKER
  body.setAttribute('data-onemail-compose-body', kind)
  if (kind === 'reply') body.setAttribute('data-onemail-reply-body', 'true')
  body.setAttribute(
    'style',
    [
      `font-family:${EMAIL_BODY_FONTS[style.fontFamily]}`,
      `font-size:${style.fontSize}px`,
      `line-height:${style.lineHeight}`,
      `text-align:${style.textAlign}`,
      'white-space:pre-wrap',
      'overflow-wrap:anywhere',
      'word-break:break-word'
    ].join(';')
  )
  body.appendChild(template.content)
  return body.outerHTML
}

export function unwrapEmailBodyHtml(html: string): string {
  if (!html) return ''
  const template = document.createElement('template')
  template.innerHTML = html
  const first = template.content.firstElementChild
  if (template.content.children.length !== 1 || !(first instanceof HTMLElement) || first.tagName !== 'DIV') return html
  if (
    first.classList.contains(EMAIL_BODY_MARKER) ||
    first.hasAttribute('data-onemail-compose-body') ||
    first.hasAttribute('data-onemail-reply-body')
  ) return first.innerHTML
  const style = first.getAttribute('style') || ''
  return /font-family\s*:/.test(style) && /line-height\s*:/.test(style) ? first.innerHTML : html
}
