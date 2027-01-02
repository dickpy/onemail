import { Translate, ImagePart } from './Translate'
import { createElement, useMemo, useState, type ReactNode } from 'react'
import { parseDocument } from 'htmlparser2'
import { isTag, isText, type ChildNode } from 'domhandler'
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
  'div p span br strong b i em u del s sub sup hr pre code h1 h2 h3 h4 h5 h6 ul ol li dl dt dd table caption thead tbody tfoot tr td th'.split(
    ' ',
  ),
)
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
function plain(body: string) {
  const format = (text: string) =>
    text.split(/(https:\/\/[^\s<>"，。]+)/gi).map((s, i) => (i % 2 ? link(s, s, i) : s))
  const at = body.search(/\n(?=>|On [^\n]{1,300} wrote:\s*$|-{3,}\s*(?:Original Message|原始邮件)\s*-{3,})/im)
  return at > 0 && body.slice(0, at).trim() ? (
    <>
      {format(body.slice(0, at))}
      {quote(format(body.slice(at + 1)), 1)}
    </>
  ) : (
    format(body)
  )
}
export function rich(m: Pick<Letter, 'html' | 'inline'>, images = false) {
  let remote = 0
  if (!m.html) return
  let count = 0,
    visible = false,
    blocked = false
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
      const tag = n.name,
        a = n.attribs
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
        if (/^https:\/\//i.test(src) && remote++ < 16) {
          if (images) {
            visible = true
            return <ImagePart key={key} url={src} alt={a.alt || ''} />
          }
          blocked = true
        }
        if (a.alt?.trim()) visible = true
        return a.alt ? (
          <span className="image-alt" key={key}>
            {a.alt}
          </span>
        ) : null
      }
      if (tag === 'br' || tag === 'hr') return createElement(tag, { key })
      const flat = tag === 'table' ? a.role === 'presentation' || a.role === 'none' : layout
      const children = walk(n.children, depth + 1, flat)
      if (tag === 'a') return link(a.href || '', children, key)
      if (tag === 'blockquote' || /\bgmail_quote\b/.test(a.class || '')) return quote(children, key)
      if (!allowed.has(tag)) return children
      if (flat && /^(table|thead|tbody|tr|td|th|tfoot|caption)$/.test(tag))
        return <div key={key}>{children}</div>
      if (tag === 'table')
        return (
          <div key={key} className="table-scroll">
            <table>{children}</table>
          </div>
        )
      const span = (s: string) => Math.min(30, Math.max(1, parseInt(s) || 1))
      const props =
        tag === 'td' || tag === 'th' ? { key, colSpan: span(a.colspan), rowSpan: span(a.rowspan) } : { key }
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
          {translate ? '收起翻译' : '翻译'}
        </button>
        {html && <button onClick={() => showText(!text)}>{text ? '恢复排版' : '纯文本'}</button>}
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
      {!hidden && formatted && html.blocked && (
        <small>
          已拦截外部图片，防止跟踪阅读记录{' '}
          <button className="blue" onClick={() => allow(true)}>
            仅本次显示
          </button>
        </small>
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
