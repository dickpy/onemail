import { ImagePart } from './ImagePart'
import { Translate } from './Translate'
import { createElement, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { parseDocument } from 'htmlparser2'
import { isTag, isText, type ChildNode } from 'domhandler'
import { ImageOff, ShieldCheck, Languages, AlignLeft } from 'lucide-react'
import { native, local, type Letter } from './data'
import './reader.css'

// Rebuild the visible content only. Never give the WebView a sender-controlled document,
// CSS, navigation target, resource URL or event handler.
const skip = new Set(
  'head title script style link iframe frame svg math form input button textarea select object embed video audio canvas template noscript'.split(
    ' ',
  ),
)
const allowed = new Set(
  'div p span br strong b i em u del s sub sup hr pre code h1 h2 h3 h4 h5 h6 ul ol li dl dt dd table caption thead tbody tfoot tr td th small big mark q cite abbr time'.split(
    ' ',
  ),
)
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|rgba?\([0-9.,\s%]+\)|[a-z]{3,20})$/i
const TRAILING = /[),.;:!?，。；：！？）】》」』]+$/u
// Keep a tiny, safe subset of presentational hints so real newsletters stay legible
// without handing any sender CSS to the WebView.
function hints(a: Record<string, string | undefined>): CSSProperties | undefined {
  const style = a.style || ''
  const out: CSSProperties = {}
  const align = (
    a.align ||
    /text-align\s*:\s*(left|center|right|justify)/i.exec(style)?.[1] ||
    ''
  ).toLowerCase()
  if (['left', 'center', 'right', 'justify'].includes(align))
    out.textAlign = align as CSSProperties['textAlign']
  const color = (/(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(style)?.[1] || a.color || '').trim()
  if (color && color.length <= 32 && SAFE_COLOR.test(color)) out.color = color
  const background = (/(?:^|;)\s*background-color\s*:\s*([^;]+)/i.exec(style)?.[1] || a.bgcolor || '').trim()
  if (background && background.length <= 32 && SAFE_COLOR.test(background)) out.backgroundColor = background
  if (/font-weight\s*:\s*(bold|[5-9]00|1000)/i.test(style)) out.fontWeight = 650
  if (/font-style\s*:\s*italic/i.test(style)) out.fontStyle = 'italic'
  if (/text-decoration(?:-line)?\s*:\s*line-through/i.test(style)) out.textDecoration = 'line-through'
  else if (/text-decoration(?:-line)?\s*:\s*underline/i.test(style)) out.textDecoration = 'underline'
  return Object.keys(out).length ? out : undefined
}
function link(raw: string, children: ReactNode, key: number) {
  try {
    const u = new URL(raw)
    if (u.protocol === 'https:' && !u.username && !u.password && u.href.length <= 4096) {
      const open = () => {
        if (window.Onemail) void native('openLink', { url: u.href }).catch(() => alert('无法打开此链接'))
        else if (confirm('在新窗口打开？\n' + u.href)) window.open(u.href, '_blank', 'noopener,noreferrer')
      }
      return (
        <a
          key={key}
          role="link"
          tabIndex={0}
          onClick={open}
          onKeyDown={(e) => {
            if (e.key === 'Enter') open()
          }}
        >
          {children}
        </a>
      )
    }
  } catch {}
  return <span key={key}>{children}</span>
}
function quote(children: ReactNode, key: number) {
  return (
    <details key={key}>
      <summary>查看引用内容</summary>
      <blockquote>{children}</blockquote>
    </details>
  )
}
function formatPlain(text: string) {
  const nodes: ReactNode[] = []
  const pattern = /https:\/\/[^\s<>"']+/gi
  let last = 0
  let index = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text))) {
    const raw = match[0]
    const url = raw.replace(TRAILING, '')
    if (match.index > last) nodes.push(text.slice(last, match.index))
    nodes.push(link(url, url, ++index))
    const rest = raw.slice(url.length)
    if (rest) nodes.push(rest)
    last = match.index + raw.length
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}
function plain(body: string) {
  const at = body.search(
    /\n(?=>|On [^\n]{1,300} wrote:\s*$|在 [^\n]{1,300}写道[:：]\s*$|-{3,}\s*(?:Original Message|原始邮件)\s*-{3,})/im,
  )
  return at > 0 && body.slice(0, at).trim() ? (
    <>
      {formatPlain(body.slice(0, at))}
      {quote(formatPlain(body.slice(at + 1)), 1)}
    </>
  ) : (
    formatPlain(body)
  )
}
export function rich(m: Pick<Letter, 'html' | 'inline'>, images = false) {
  let blocked = 0
  let remote = 0
  if (!m.html) return
  let count = 0
  let visible = false
  function walk(nodes: ChildNode[], depth = 0, layout = false): ReactNode[] {
    if (depth > 48) throw Error('Too deeply nested')
    return nodes.map((n): ReactNode => {
      const key = ++count
      if (count > 12000) throw Error('Too many elements')
      if (isText(n)) {
        if (n.data.trim()) visible = true
        return n.data
      }
      if (!isTag(n)) return null
      const tag = n.name
      const a = n.attribs
      if (
        skip.has(tag) ||
        a.hidden !== undefined ||
        /display\s*:\s*none|visibility\s*:\s*hidden/i.test(a.style || '')
      )
        return null
      if (tag === 'img') {
        const src = a.src || ''
        const url = /^cid:/i.test(src) ? m.inline?.[src.slice(4)] : undefined
        if (typeof url === 'string' && /^data:image\/(png|jpeg|gif|webp);base64,/.test(url)) {
          visible = true
          return <img key={key} src={url} alt={a.alt || ''} loading="lazy" />
        }
        if (/^https:\/\//i.test(src)) {
          // Tracking pixels stay silent; real remote images get a calm, countable placeholder.
          const readSize = (attr: string | undefined, name: string) => {
            const explicit = /^\d+(?:\.\d+)?(?:px)?$/i.test(attr?.trim() || '') ? parseFloat(attr!) : NaN
            if (!Number.isNaN(explicit)) return explicit
            const styled = parseFloat(
              new RegExp('(?:^|;)\\s*' + name + '\\s*:\\s*([\\d.]+)px', 'i').exec(a.style || '')?.[1] || '',
            )
            return styled
          }
          const width = readSize(a.width, 'width')
          const height = readSize(a.height, 'height')
          const tiny = width <= 2 || height <= 2
          const quiet = !a.alt?.trim() && (width <= 48 || height <= 48)
          if (tiny || quiet) return null
          if (remote++ >= 16)
            return a.alt ? (
              <span className="image-alt" key={key}>
                {a.alt}
              </span>
            ) : null
          if (images) {
            visible = true
            return <ImagePart key={key + src} width={width} height={height} url={src} alt={a.alt || ''} />
          }
          blocked++
          visible = true
          const label = a.alt?.trim() || ''
          if (!label && blocked > 1) return null
          return (
            <span key={key} className="blocked-img" role="img" aria-label={label || '已拦截的外部图片'}>
              <ImageOff size={15} aria-hidden="true" />
              <em>{label || '外部图片已拦截'}</em>
            </span>
          )
        }
        if (a.alt?.trim()) visible = true
        return a.alt ? (
          <span className="image-alt" key={key}>
            {a.alt}
          </span>
        ) : null
      }
      if (tag === 'br' || tag === 'hr') return createElement(tag, { key })
      const style = hints(a)
      const flat = tag === 'table' ? a.role === 'presentation' || a.role === 'none' : layout
      const children = walk(n.children, depth + 1, flat)
      if (tag === 'a') return link(a.href || '', children, key)
      if (tag === 'blockquote' || /\bgmail_quote\b/.test(a.class || '')) return quote(children, key)
      if (tag === 'center')
        return (
          <div key={key} style={{ textAlign: 'center' }}>
            {children}
          </div>
        )
      if (tag === 'font')
        return (
          <span key={key} style={style}>
            {children}
          </span>
        )
      if (!allowed.has(tag)) return children
      if (flat && /^(table|thead|tbody|tr|td|th|tfoot|caption)$/.test(tag))
        return (
          <div key={key} style={style}>
            {children}
          </div>
        )
      if (tag === 'table')
        return (
          <div key={key} className="table-scroll">
            <table style={style}>{children}</table>
          </div>
        )
      const span = (s: string) => Math.min(30, Math.max(1, parseInt(s) || 1))
      const props: Record<string, unknown> = { key }
      if (style) props.style = style
      if (tag === 'td' || tag === 'th') {
        props.colSpan = span(a.colspan)
        props.rowSpan = span(a.rowspan)
      }
      return createElement(tag, props, children)
    })
  }
  try {
    const nodes = walk(parseDocument(m.html).children)
    if (visible || blocked) return { nodes, blocked }
  } catch {
    /* Malformed or oversized documents fall back to the text alternative. */
  }
}
export function MailBody({ m }: { m: Letter }) {
  const [images, allow] = useState(() => local('external-images', false))
  const [translate, open] = useState(false)
  const [hidden, hide] = useState(false)
  const html = useMemo(() => rich(m, images), [m.html, m.inline, images])
  const [text, showText] = useState(false)
  const [size, resize] = useState(() => Number(localStorage.getItem('reading-size')) || 0)
  const formatted = !!html && !text
  function showImages() {
    allow(true)
  }
  return (
    <section className="reading">
      <div className="read-tools">
        <button
          aria-pressed={translate}
          onClick={() => {
            open(!translate)
            hide(false)
          }}
        >
          <Languages size={16} />
          {translate ? '收起翻译' : '翻译'}
        </button>
        {html && (
          <button onClick={() => showText(!text)}>
            <AlignLeft size={15} />
            {text ? '恢复排版' : '纯文本'}
          </button>
        )}
        <button
          aria-label="调整正文字号"
          onClick={() => {
            const next = (size + 1) % 3
            resize(next)
            localStorage.setItem('reading-size', String(next))
          }}
        >
          A<span>A</span> · {['标准', '大', '特大'][size]}
        </button>
      </div>
      {translate && <Translate mail={m} hide={hide} />}
      {!hidden && formatted && html.blocked > 0 && (
        <div className="privacy-images" role="note">
          <span className="privacy-icon" aria-hidden="true">
            <ShieldCheck size={17} />
          </span>
          <div>
            <b>已拦截 {html.blocked} 张外部图片</b>
            <small>加载图片可能让发件人知道你已读</small>
          </div>
          <button onClick={showImages}>仅本次显示</button>
        </div>
      )}
      <div
        hidden={hidden}
        dir="auto"
        className={'body ' + (formatted ? 'rich' : 'plain')}
        style={{ fontSize: [16, 18, 21][size] }}
      >
        {formatted ? html.nodes : plain(m.body || '')}
      </div>
      {m.incomplete && <small>正文可能不完整，请在原邮箱中查看全文。</small>}
    </section>
  )
}
