import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Code2, Copy, Download, Eye, PanelsTopLeft } from 'lucide-react'
import { marked, type Token, type Tokens } from 'marked'
import './markdown.css'

const decoder = typeof document === 'undefined' ? null : document.createElement('textarea')

function decodeEntities(value: string): string {
  if (!decoder || !value.includes('&')) return value
  decoder.innerHTML = value
  return decoder.value
}

export function isMarkdownName(name = '', kind = ''): boolean {
  return kind === 'md' || kind === 'markdown' || /\.(md|markdown)$/i.test(name)
}

export function looksLikeHtml(text: string): boolean {
  const value = text.trim()
  if (!value) return false
  if (/^<!doctype\s+html/i.test(value) || /<html[\s>]/i.test(value) || /<body[\s>]/i.test(value)) return true
  return /<(div|section|article|header|main|table|style|h[1-6]|ul|ol|p)\b[^>]*>[\s\S]*<\/\1>/i.test(value)
}

export function isHtmlCode(lang = '', code = ''): boolean {
  const tag = lang.trim().split(/[\s:;]+/)[0].toLowerCase()
  if (tag === 'html' || tag === 'htm' || tag === 'xhtml') return true
  if (!tag && looksLikeHtml(code)) return true
  return false
}

function cleanStyleValue(value: string): string {
  return value.replace(/expression\s*\(|javascript:|vbscript:|-moz-binding/gi, '')
}

function cleanHtmlTree(root: ParentNode) {
  root.querySelectorAll('script,noscript,base,iframe,object,embed,template,meta,link').forEach(node => node.remove())
  root.querySelectorAll('form').forEach(form => {
    form.replaceWith(...Array.from(form.childNodes))
  })
  root.querySelectorAll('*').forEach(el => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      if (name.startsWith('on') || ['srcdoc', 'action', 'formaction', 'target', 'http-equiv', 'content-security-policy'].includes(name)) {
        el.removeAttribute(attr.name)
      } else if (name === 'style') {
        el.setAttribute(attr.name, cleanStyleValue(attr.value))
      } else if (['href', 'src', 'xlink:href', 'cite', 'data'].includes(name) && /^\s*(javascript|vbscript|data:text\/html)/i.test(attr.value)) {
        el.removeAttribute(attr.name)
      }
    }
  })
}

export function htmlPreviewDocument(raw: string): string {
  const template = document.createElement('template')
  template.innerHTML = raw
  cleanHtmlTree(template.content)
  const styles: string[] = []
  template.content.querySelectorAll('style').forEach(style => {
    styles.push(style.outerHTML)
    style.remove()
  })
  return `<!doctype html><html><head><meta charset="utf-8">` +
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'">` +
    `<style>*,*::before,*::after{box-sizing:border-box}body{margin:0;padding:18px 22px;font:14px/1.65 system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#1f2937;overflow-wrap:anywhere}table{border-collapse:collapse}th,td{border:1px solid #e2e8f0;padding:6px 10px}th{background:#f8fafc}img{max-width:100%;height:auto}a{color:#2563eb;text-decoration:none}</style>` +
    `${styles.join('')}</head><body>${template.innerHTML}</body></html>`
}

function titleFromHtml(html: string): string {
  return html.match(/<title[^>]*>([^<]{1,80})<\/title>/i)?.[1]?.trim() || ''
}

function downloadText(filename: string, content: string, mime = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export function CodeBlock({ code, lang, onOpenHtml, htmlName }: {
  code: string
  lang?: string
  onOpenHtml?: (html: string, name: string) => void
  htmlName?: string
}) {
  const { i18n } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  if (isHtmlCode(lang, code)) {
    return <HtmlPreviewCard html={code} name={htmlName} onOpenInDesk={onOpenHtml ? () => onOpenHtml(code, htmlName || defaultHtmlName(code)) : undefined} />
  }
  return <PlainCodeBlock code={code} lang={lang} zh={zh} />
}

function PlainCodeBlock({ code, lang, zh }: { code: string; lang?: string; zh: boolean }) {
  const [copied, setCopied] = useState(false)
  const label = (lang || '').trim().split(/\s+/)[0] || 'text'
  return (
    <div className="md-code">
      <div className="md-code-bar">
        <span>{label}</span>
        <button type="button" onClick={() => {
          void navigator.clipboard.writeText(code).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }).catch(() => {})
        }}>{copied ? <Check size={12} /> : <Copy size={12} />}{copied ? (zh ? '已复制' : 'Copied') : (zh ? '复制' : 'Copy')}</button>
      </div>
      <pre><code>{code}</code></pre>
    </div>
  )
}

function defaultHtmlName(html: string): string {
  const title = titleFromHtml(html).replace(/[\\/:*?"<>|]/g, '').trim()
  return `${title || 'Preview'}.html`
}

export function HtmlPreviewCard({ html, name, onOpenInDesk }: {
  html: string
  name?: string
  onOpenInDesk?: () => void
}) {
  const { i18n } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  const [source, setSource] = useState(false)
  const [settledHtml, setSettledHtml] = useState(html)
  useEffect(() => {
    const timer = setTimeout(() => setSettledHtml(html), 180)
    return () => clearTimeout(timer)
  }, [html])
  const srcDoc = useMemo(() => htmlPreviewDocument(settledHtml), [settledHtml])
  const height = useMemo(() => {
    const blocks = (settledHtml.match(/<(tr|li|p|h[1-6]|div|section|article)\b/gi) || []).length
    return Math.max(170, Math.min(520, 120 + blocks * 32))
  }, [settledHtml])
  const label = name || defaultHtmlName(html)
  return (
    <div className="html-preview-card">
      <div className="html-preview-bar">
        <Code2 size={15} className="html-preview-icon" />
        <span className="html-preview-title" title={label}>{label}</span>
        <button type="button" className="html-preview-toggle" onClick={() => setSource(value => !value)}>
          <Eye size={13} />{source ? (zh ? '预览' : 'Preview') : (zh ? '源码' : 'Source')}
        </button>
        {onOpenInDesk && (
          <button type="button" title={zh ? '在右侧工作区打开' : 'Open in workspace'} onClick={onOpenInDesk}>
            <PanelsTopLeft size={13} /><span>{zh ? '右侧打开' : 'Open right'}</span>
          </button>
        )}
        <button type="button" title={zh ? '导出 HTML' : 'Export HTML'} onClick={() => downloadText(label.endsWith('.html') ? label : `${label}.html`, srcDoc, 'text/html')}>
          <Download size={13} />
        </button>
      </div>
      {source ? (
        <pre className="html-preview-source"><code>{html}</code></pre>
      ) : (
        <iframe className="html-preview-frame" style={{ height }} sandbox="" srcDoc={srcDoc} title={label} />
      )}
    </div>
  )
}

function safeHref(href: string): string {
  const value = href.trim()
  return /^(https?:|mailto:|tel:)/i.test(value) ? value : ''
}

function plainTokenText(tokens: Token[] | undefined): string {
  if (!tokens) return ''
  return tokens.map(token => {
    if ('tokens' in token && token.tokens) return plainTokenText(token.tokens)
    if ('text' in token && typeof token.text === 'string') return decodeEntities(token.text)
    return ''
  }).join('')
}

export interface MarkdownContentProps {
  text: string
  className?: string
  renderText?: (value: string) => ReactNode
  onOpenHtml?: (html: string, name: string) => void
}

export function MarkdownContent({ text, className, renderText, onOpenHtml }: MarkdownContentProps) {
  const blocks = useMemo(() => marked.lexer(text || '', { gfm: true, breaks: true }), [text])

  function renderInline(tokens: Token[] | undefined): ReactNode {
    if (!tokens) return null
    return tokens.map((token, index) => {
      switch (token.type) {
        case 'text': {
          const typed = token as Tokens.Text
          if (typed.tokens?.length) return <Fragment key={index}>{renderInline(typed.tokens)}</Fragment>
          const value = decodeEntities(typed.text)
          return <Fragment key={index}>{renderText ? renderText(value) : value}</Fragment>
        }
        case 'strong':
          return <strong key={index}>{renderInline((token as Tokens.Strong).tokens)}</strong>
        case 'em':
          return <em key={index}>{renderInline((token as Tokens.Em).tokens)}</em>
        case 'del':
          return <del key={index}>{renderInline((token as Tokens.Del).tokens)}</del>
        case 'codespan':
          return <code key={index}>{(token as Tokens.Codespan).text}</code>
        case 'br':
          return <br key={index} />
        case 'link': {
          const link = token as Tokens.Link
          const href = safeHref(link.href)
          const children = renderInline(link.tokens)
          if (!href) return <span key={index}>{children}</span>
          return (
            <a key={index} href={href} title={link.title || href} onClick={event => {
              event.preventDefault()
              void window.onemail.openExternal(href)
            }}>{children}</a>
          )
        }
        case 'image': {
          const image = token as Tokens.Image
          return <span key={index} className="md-image-alt">[{decodeEntities(image.text) || 'image'}]</span>
        }
        case 'html':
          return <Fragment key={index}>{decodeEntities((token as Tokens.HTML).text)}</Fragment>
        case 'escape':
          return <Fragment key={index}>{(token as Tokens.Escape).text}</Fragment>
        default:
          if ('text' in token && typeof token.text === 'string') return <Fragment key={index}>{decodeEntities(token.text)}</Fragment>
          return null
      }
    })
  }

  function renderBlocks(tokens: Token[]): ReactNode {
    const out: ReactNode[] = []
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index]
      switch (token.type) {
        case 'space':
          break
        case 'heading': {
          const heading = token as Tokens.Heading
          const Tag = (`h${Math.min(4, Math.max(1, heading.depth))}`) as 'h1' | 'h2' | 'h3' | 'h4'
          const plain = plainTokenText(heading.tokens)
          out.push(<Tag key={index} data-heading={plain}>{renderInline(heading.tokens)}</Tag>)
          break
        }
        case 'paragraph':
          out.push(<p key={index}>{renderInline((token as Tokens.Paragraph).tokens)}</p>)
          break
        case 'text': {
          const textToken = token as Tokens.Text
          out.push(<p key={index}>{textToken.tokens ? renderInline(textToken.tokens) : decodeEntities(textToken.text)}</p>)
          break
        }
        case 'list': {
          const list = token as Tokens.List
          const ListTag = list.ordered ? 'ol' : 'ul'
          const start = list.ordered && typeof list.start === 'number' && list.start !== 1 ? list.start : undefined
          out.push(
            <ListTag key={index} start={start}>
              {list.items.map((item, itemIndex) => (
                <li key={itemIndex} className={item.task ? 'md-task' : undefined}>
                  {item.task && <input type="checkbox" checked={!!item.checked} readOnly disabled />}
                  {renderListItem(item)}
                </li>
              ))}
            </ListTag>,
          )
          break
        }
        case 'code': {
          const code = token as Tokens.Code
          out.push(<CodeBlock key={index} code={code.text} lang={code.lang || ''} onOpenHtml={onOpenHtml} />)
          break
        }
        case 'table': {
          const table = token as Tokens.Table
          out.push(
            <div key={index} className="md-table-wrap">
              <table>
                <thead>
                  <tr>{table.header.map((cell, cellIndex) => (
                    <th key={cellIndex} style={cell.align ? { textAlign: cell.align } : undefined}>{renderInline(cell.tokens)}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {table.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>{row.map((cell, cellIndex) => (
                      <td key={cellIndex} style={cell.align ? { textAlign: cell.align } : undefined}>{renderInline(cell.tokens)}</td>
                    ))}</tr>
                  ))}
                </tbody>
              </table>
            </div>,
          )
          break
        }
        case 'blockquote':
          out.push(<blockquote key={index}>{renderBlocks((token as Tokens.Blockquote).tokens)}</blockquote>)
          break
        case 'hr':
          out.push(<hr key={index} />)
          break
        case 'html': {
          let combined = (token as Tokens.HTML).text
          while (tokens[index + 1]?.type === 'html') {
            combined += (tokens[index + 1] as Tokens.HTML).text
            index++
          }
          if (looksLikeHtml(combined)) {
            out.push(<HtmlPreviewCard key={index} html={combined} onOpenInDesk={onOpenHtml ? () => onOpenHtml(combined, defaultHtmlName(combined)) : undefined} />)
          } else {
            out.push(<PlainCodeBlock key={index} code={combined.trim()} lang="html" zh={false} />)
          }
          break
        }
        default:
          if ('text' in token && typeof token.text === 'string') out.push(<p key={index}>{decodeEntities(token.text)}</p>)
      }
    }
    return out
  }

  function renderListItem(item: Tokens.ListItem): ReactNode {
    return item.tokens.map((child, childIndex) => {
      if (child.type === 'text') {
        const textToken = child as Tokens.Text
        return <Fragment key={childIndex}>{textToken.tokens ? renderInline(textToken.tokens) : decodeEntities(textToken.text)}</Fragment>
      }
      return <Fragment key={childIndex}>{renderBlocks([child])}</Fragment>
    })
  }

  return <div className={className ? `md-content ${className}` : 'md-content'}>{renderBlocks(blocks)}</div>
}
