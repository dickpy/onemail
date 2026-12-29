import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import {
  ArrowLeft, Check, ChevronLeft, ChevronRight, Clock3, Download, Edit3, ExternalLink, Mail,
  FileText, Folder, Info, LayoutGrid, List, Loader2, Maximize2, MoreHorizontal,
  PanelLeftClose, PanelRightClose, Paperclip, PenLine, Plus, Search, ShieldCheck, Star, Tag, Trash2, Upload, X
} from 'lucide-react'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { KbCategory, KbDocPreview, KbDocument, KbImportResult } from '../../../shared/types'
import { useApp } from '../store'
import { confirmAction, promptValue } from './PromptDialog'
import { MarkdownContent, isMarkdownName, htmlPreviewDocument } from './ui/MarkdownContent'
import { KbAutoImportPanel } from './KbAutoImportPanel'
import './library.css'

type Doc = KbDocument & { text?: string; excerpt?: string }
type ScopeFilter = 'all' | 'recent' | 'star'
type SortMode = 'updated' | 'name' | 'size'
type ViewMode = 'list' | 'grid'

const CATEGORY_COLORS = ['#4b7db0', '#3f8a68', '#b8853a', '#7b6cab', '#b85f73', '#3d8c92']
const SUPPORTED_EXTS = new Set(['pdf', 'docx', 'xlsx', 'pptx', 'txt', 'md', 'markdown', 'csv', 'json', 'html'])

const TYPE_LABELS: Record<string, { zh: string; en: string }> = {
  pdf: { zh: 'PDF', en: 'PDF' },
  word: { zh: 'Word', en: 'Word' },
  excel: { zh: 'Excel', en: 'Excel' },
  ppt: { zh: 'PPT', en: 'PPT' },
  md: { zh: 'Markdown', en: 'Markdown' },
  text: { zh: '文本 / 其他', en: 'Text & other' }
}

function typeGroup(ext: string): string {
  if (ext === 'pdf') return 'pdf'
  if (ext === 'docx') return 'word'
  if (ext === 'xlsx') return 'excel'
  if (ext === 'pptx') return 'ppt'
  if (ext === 'md' || ext === 'markdown') return 'md'
  return 'text'
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`
}

function formatDate(value: number, zh: boolean): string {
  const date = new Date(value)
  const now = new Date()
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const hm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  if (value >= startToday) return zh ? `今天 ${hm}` : `Today ${hm}`
  if (value >= startToday - 86400000) return zh ? `昨天 ${hm}` : `Yesterday ${hm}`
  return date.toLocaleDateString(zh ? 'zh-CN' : 'en-US', { month: '2-digit', day: '2-digit' })
}

function formatFullDate(value: number, zh: boolean): string {
  return new Date(value).toLocaleString(zh ? 'zh-CN' : 'en-US', { hour12: false })
}

function portalHost(): HTMLElement {
  return document.body
}

function badgeClass(ext: string): string {
  return ext === 'doc' ? 'docx' : ext
}

function FileBadge({ ext, small = false }: { ext: string; small?: boolean }) {
  return <span className={`kb-badge ${badgeClass(ext)}${small ? ' sm' : ''}`}>{ext.toUpperCase().slice(0, 4)}</span>
}

function StarButton({ starred, onClick, className = '' }: { starred: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      className={`kb-icon-btn kb-row-star${starred ? ' on' : ''} ${className}`}
      title={starred ? '取消收藏' : '收藏'}
      aria-pressed={starred}
      onClick={event => { event.stopPropagation(); onClick() }}
    >
      <Star />
    </button>
  )
}

// ---------------- PDF viewer ----------------
function PdfViewer({ base64, docId, zoom, onPageCount, onPageChange, pageRequest }: {
  base64: string
  docId: string
  zoom: number
  onPageCount?: (count: number) => void
  onPageChange?: (page: number) => void
  pageRequest?: { page: number; nonce: number }
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(1)
  const [count, setCount] = useState(0)
  const [error, setError] = useState('')
  const [pdfDoc, setPdfDoc] = useState<import('pdfjs-dist').PDFDocumentProxy>()
  const [boxWidth, setBoxWidth] = useState(560)

  useEffect(() => {
    setPage(1)
    onPageChange?.(1)
  }, [base64, onPageChange])

  useEffect(() => {
    if (pageRequest) {
      setPage(pageRequest.page)
      onPageChange?.(pageRequest.page)
    }
  }, [pageRequest, onPageChange])

  useEffect(() => {
    const node = boxRef.current
    if (!node) return
    const update = () => setBoxWidth(Math.max(200, node.clientWidth - 28))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let disposed = false
    let task: import('pdfjs-dist').PDFDocumentLoadingTask | undefined
    setError('')
    setPdfDoc(undefined)
    const bytes = Uint8Array.from(atob(base64), ch => ch.charCodeAt(0))
    void import('pdfjs-dist')
      .then(async pdf => {
        if (disposed) return
        pdf.GlobalWorkerOptions.workerSrc = workerUrl
        task = pdf.getDocument({ data: bytes, useSystemFonts: true })
        const loaded = await task.promise
        if (!disposed) {
          setPdfDoc(loaded)
          setCount(loaded.numPages)
          onPageCount?.(loaded.numPages)
        }
      })
      .catch(err => { if (!disposed) setError(err instanceof Error ? err.message : String(err)) })
    return () => {
      disposed = true
      void task?.destroy()
    }
  }, [base64, docId, onPageCount])

  useEffect(() => {
    if (!pdfDoc || !page || page > pdfDoc.numPages) return
    let cancelled = false
    let renderTask: import('pdfjs-dist').RenderTask | undefined
    void pdfDoc.getPage(page)
      .then(p => {
        if (cancelled || !canvasRef.current) return
        const baseViewport = p.getViewport({ scale: 1 })
        const fitScale = boxWidth / Math.max(1, baseViewport.width)
        const viewport = p.getViewport({ scale: fitScale * zoom })
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const canvas = canvasRef.current
        canvas.width = Math.floor(viewport.width * dpr)
        canvas.height = Math.floor(viewport.height * dpr)
        canvas.style.width = `${Math.floor(viewport.width)}px`
        canvas.style.height = `${Math.floor(viewport.height)}px`
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        renderTask = p.render({ canvas, canvasContext: ctx, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined })
        return renderTask.promise
      })
      .catch(err => {
        if (!cancelled && err?.name !== 'RenderingCancelledException') setError(String(err?.message || err))
      })
    return () => {
      cancelled = true
      renderTask?.cancel()
    }
  }, [pdfDoc, page, zoom, boxWidth])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }} data-pdf-total={count} data-pdf-page={page}>
      <div className="kb-preview-bar">
        <span>PDF</span>
        <div className="kb-preview-bar-btns">
          <button type="button" disabled={page <= 1} onClick={() => { const next = Math.max(1, page - 1); setPage(next); onPageChange?.(next) }} title="上一页"><ChevronLeft size={13} /></button>
          <span>{page} / {count || '-'}</span>
          <button type="button" disabled={!count || page >= count} onClick={() => { const next = Math.min(count, page + 1); setPage(next); onPageChange?.(next) }} title="下一页"><ChevronRight size={13} /></button>
        </div>
      </div>
      <div className="kb-preview-body" ref={boxRef} style={{ display: 'block', overflow: 'auto' }}>
        {error ? <div className="kb-center-msg">{error}</div> : (
          <div className="kb-pdf-canvas-box"><canvas ref={canvasRef} /></div>
        )}
      </div>
    </div>
  )
}

// ---------------- CSV / Markdown / HTML helpers ----------------
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++ }
      else quoted = !quoted
    } else if (!quoted && (ch === ',' || ch === '\n')) {
      row.push(cell.replace(/\r$/, ''))
      cell = ''
      if (ch === '\n') { if (row.some(c => c !== '') || rows.length) rows.push(row); row = [] }
    } else cell += ch
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row) }
  return rows
}

function CsvTable({ content }: { content: string }) {
  const rows = useMemo(() => parseCsv(content), [content])
  const limitRows = rows.slice(0, 500)
  const truncated = rows.length > 500 || rows.some(r => r.length > 30)
  return (
    <div className="kb-table-wrap">
      <table className="kb-table">
        <tbody>
          {limitRows.map((r, i) => i === 0 ? (
            <tr key={i}>{r.slice(0, 30).map((v, j) => <th key={j}>{v}</th>)}</tr>
          ) : (
            <tr key={i}>{r.slice(0, 30).map((v, j) => <td key={j}>{v}</td>)}</tr>
          ))}
        </tbody>
      </table>
      {truncated && <div style={{ padding: '8px 10px', fontSize: 11, color: 'var(--kb-faint)' }}>仅显示前 500 行 / 30 列，完整数据可导出后用 Excel 查看</div>}
    </div>
  )
}

function extractOutline(preview: KbDocPreview, ext: string): { text: string; level: number }[] {
  const items: { text: string; level: number }[] = []
  if (preview.kind === 'document') {
    const tpl = document.createElement('template')
    tpl.innerHTML = preview.content
    tpl.content.querySelectorAll('h1,h2,h3,summary').forEach(el => {
      const tag = el.tagName.toLowerCase()
      const text = (el.textContent || '').trim().slice(0, 60)
      if (text) items.push({ text, level: tag === 'h1' ? 1 : tag === 'h2' || tag === 'summary' ? 2 : 3 })
    })
    return items.slice(0, 40)
  }
  if (preview.kind === 'html') {
    const tpl = document.createElement('template')
    tpl.innerHTML = preview.content
    tpl.content.querySelectorAll('h1,h2,h3').forEach(el => {
      const text = (el.textContent || '').trim().slice(0, 60)
      if (text) items.push({ text, level: Number(el.tagName[1]) })
    })
    return items.slice(0, 40)
  }
  if (ext === 'md' || ext === 'markdown') {
    for (const line of preview.content.split(/\r?\n/)) {
      const m = line.match(/^(#{1,3})\s+(.+)$/)
      if (m) items.push({ text: m[2].slice(0, 60), level: m[1].length })
    }
  }
  return items.slice(0, 40)
}

// ---------------- Shared preview renderer ----------------
function DocPreviewRenderer({ doc, zoom, mode, setMode }: {
  doc: Doc
  zoom: number
  mode: string
  setMode: (mode: string) => void
}) {
  const [preview, setPreview] = useState<KbDocPreview>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    setPreview(undefined)
    void window.onemail.kbPreview(doc.id)
      .then(result => {
        if (!alive) return
        setPreview(result)
        if (result.kind === 'csv') setMode('table')
        else if (doc.ext === 'md' || doc.ext === 'markdown') setMode('preview')
        else setMode('default')
      })
      .catch(err => { if (alive) setError(err instanceof Error ? err.message : String(err)) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [doc.id])

  if (loading) return <div className="kb-center-msg"><Loader2 size={20} className="kb-spin" /><span>正在加载预览…</span></div>
  if (error) return <div className="kb-center-msg"><Info size={20} /><span>预览加载失败：{error}</span><span style={{ fontSize: 11 }}>可尝试导出或用系统程序打开</span></div>
  if (!preview) return <div className="kb-center-msg">暂无预览</div>

  const isMd = isMarkdownName(doc.name, doc.ext)

  if (preview.kind === 'pdf') {
    return (
      <div className="kb-preview-card">
        <PdfViewer base64={preview.content} docId={doc.id} zoom={zoom} />
      </div>
    )
  }

  let body: ReactNode
  if (preview.kind === 'document') {
    body = <iframe className="kb-frame" sandbox="" srcDoc={preview.content} title={doc.name} />
  } else if (preview.kind === 'csv') {
    body = mode === 'raw' ? <pre className="kb-pre">{preview.content}</pre> : <CsvTable content={preview.content} />
  } else if (preview.kind === 'html') {
    body = mode === 'raw'
      ? <pre className="kb-pre">{preview.content}</pre>
      : <iframe className="kb-frame" sandbox="" srcDoc={htmlPreviewDocument(preview.content)} title={doc.name} />
  } else if (preview.kind === 'text') {
    body = isMd && mode !== 'raw'
      ? <div className="kb-md"><MarkdownContent text={preview.content} /></div>
      : <pre className="kb-pre">{preview.content}</pre>
  } else {
    body = <div className="kb-center-msg"><FileText size={24} /><span>该格式暂不支持在线预览</span><span>可点击「用系统打开」或「导出」查看完整原文件</span></div>
  }

  const showRawToggle = preview.kind === 'csv' || preview.kind === 'html' || isMd || preview.kind === 'document'

  return (
    <div className="kb-preview-card">
      <div className="kb-preview-bar">
        <span>{preview.kind === 'csv' ? (mode === 'raw' ? 'CSV 原文' : '表格预览') : isMd ? (mode === 'raw' ? 'Markdown 原文' : '排版预览') : preview.kind === 'document' ? '文档预览' : '纯文本预览'}</span>
        {showRawToggle && (
          <div className="kb-preview-bar-btns">
            {preview.kind === 'csv' && (
              <>
                <button type="button" className={mode !== 'raw' ? 'on' : ''} onClick={() => setMode('table')}>表格</button>
                <button type="button" className={mode === 'raw' ? 'on' : ''} onClick={() => setMode('raw')}>原文</button>
              </>
            )}
            {(isMd || preview.kind === 'html') && (
              <>
                <button type="button" className={mode !== 'raw' ? 'on' : ''} onClick={() => setMode('preview')}>预览</button>
                <button type="button" className={mode === 'raw' ? 'on' : ''} onClick={() => setMode('raw')}>纯文本</button>
              </>
            )}
          </div>
        )}
      </div>
      <div className="kb-preview-body" style={zoom !== 1 && preview.kind === 'text' ? { zoom } : undefined}>
        {body}
      </div>
    </div>
  )
}

// ---------------- Tag editor ----------------
function TagEditor({ tags, onChange, placeholder }: { tags: string[]; onChange: (next: string[]) => void; placeholder?: string }) {
  const [draft, setDraft] = useState('')
  const [adding, setAdding] = useState(false)
  const add = () => {
    const value = draft.trim().replace(/^#/, '')
    if (value && !tags.includes(value)) onChange([...tags, value])
    setDraft('')
    setAdding(false)
  }
  return (
    <div className="kb-tags">
      {tags.map(tag => (
        <span key={tag} className="kb-tag">
          <span>{tag}</span>
          <button type="button" aria-label={`移除标签 ${tag}`} onClick={() => onChange(tags.filter(t => t !== tag))}><X /></button>
        </span>
      ))}
      {adding ? (
        <input
          className="kb-tag-input"
          autoFocus
          value={draft}
          placeholder="标签名"
          onChange={e => setDraft(e.target.value)}
          onBlur={add}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add() }
            else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDraft(''); setAdding(false) }
          }}
        />
      ) : (
        <button type="button" className="kb-tag-add" onClick={() => setAdding(true)}>{placeholder || '+ 添加'}</button>
      )}
    </div>
  )
}

// ---------------- Info panel (right column / reader side) ----------------
function DocInfoPanel({ doc, categories, onPatch, onRename }: {
  doc: Doc
  categories: KbCategory[]
  onPatch: (id: string, patch: Partial<Pick<KbDocument, 'name' | 'category' | 'tags' | 'note' | 'starred'>>) => Promise<void>
  onRename: () => void
}) {
  const [note, setNote] = useState(doc.note || '')
  const [savedHint, setSavedHint] = useState('')
  useEffect(() => { setNote(doc.note || '') }, [doc.id, doc.note])

  const saveNote = () => {
    if (note !== (doc.note || '')) {
      void onPatch(doc.id, { note }).then(() => {
        setSavedHint('已自动保存')
        setTimeout(() => setSavedHint(''), 1800)
      })
    }
  }

  return (
    <div className="kb-info-scroll">
      {doc.sourceMail && (
        <div className="kb-info-section kb-source-mail">
          <div className="kb-info-label"><span>来源邮件</span></div>
          <div className="kb-source-mail-subject" title={doc.sourceMail.subject}>{doc.sourceMail.subject || '(无主题)'}</div>
          <div className="kb-source-mail-meta">{doc.sourceMail.from}{doc.sourceMail.fromEmail ? ` <${doc.sourceMail.fromEmail}>` : ''}</div>
          <div className="kb-source-mail-meta">{doc.sourceMail.date ? new Date(doc.sourceMail.date).toLocaleString('zh-CN') : ''}</div>
          <button type="button" className="kb-btn sm" style={{ marginTop: 8, width: '100%' }} onClick={() => { void useApp.getState().openMessage(doc.sourceMail!.messageId) }}>
            <Mail size={13} />查看原邮件
          </button>
        </div>
      )}
      <div className="kb-info-section">
        <div className="kb-info-label"><span>所属分类</span></div>
        <select className="kb-field-select" style={{ height: 32 }} value={doc.category || ''} onChange={e => void onPatch(doc.id, { category: e.target.value })}>
          <option value="">未分类</option>
          {categories.map(cat => <option key={cat.id} value={cat.name}>{cat.name}</option>)}
          {doc.category && !categories.some(cat => cat.name === doc.category) && <option value={doc.category}>{doc.category}</option>}
        </select>
      </div>
      <div className="kb-info-section">
        <div className="kb-info-label"><span>标签</span></div>
        <TagEditor tags={doc.tags} onChange={next => void onPatch(doc.id, { tags: next })} />
      </div>
      <div className="kb-info-section">
        <div className="kb-info-label"><span>我的备注</span><small>{savedHint}</small></div>
        <textarea className="kb-note-area" value={note} placeholder="记录这份资料的要点、来源或使用场景…" onChange={e => setNote(e.target.value)} onBlur={saveNote} />
      </div>
      <div className="kb-info-section">
        <div className="kb-info-label"><span>文件信息</span><button type="button" className="kb-tag-add" onClick={onRename}>重命名</button></div>
        <dl className="kb-info-grid">
          <dt>格式</dt><dd>{doc.ext.toUpperCase()}</dd>
          <dt>大小</dt><dd>{formatBytes(doc.size)}{doc.wordCount ? ` · 约 ${doc.wordCount.toLocaleString()} 字` : ''}</dd>
          <dt>导入时间</dt><dd>{formatFullDate(doc.createdAt, true)}</dd>
          <dt>最近修改</dt><dd>{formatFullDate(doc.updatedAt, true)}</dd>
          {doc.sha256 && <><dt>哈希校验</dt><dd style={{ fontFamily: 'Consolas, monospace', fontSize: 10.5 }}>{doc.sha256.slice(0, 16)}…</dd></>}
        </dl>
      </div>
    </div>
  )
}

// ---------------- Fullscreen reader ----------------
function FullscreenReader({ doc, categories, onClose, onPatch, onExport, onOpenFile, onRename }: {
  doc: Doc
  categories: KbCategory[]
  onClose: () => void
  onPatch: (id: string, patch: Partial<Pick<KbDocument, 'name' | 'category' | 'tags' | 'note' | 'starred'>>) => Promise<void>
  onExport: (id: string) => void
  onOpenFile: (id: string) => void
  onRename: () => void
}) {
  const [zoom, setZoom] = useState(1)
  const [mode, setMode] = useState('default')
  const [preview, setPreview] = useState<KbDocPreview>()
  const [outlineOpen, setOutlineOpen] = useState(true)
  const [sideOpen, setSideOpen] = useState(true)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    rootRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  useEffect(() => {
    let alive = true
    void window.onemail.kbPreview(doc.id).then(p => { if (alive) setPreview(p) }).catch(() => {})
    return () => { alive = false }
  }, [doc.id])

  const outline = useMemo(() => preview ? extractOutline(preview, doc.ext) : [], [preview, doc.ext])

  const jumpTo = (text: string) => {
    const frame = document.querySelector('.kb-reader-paper iframe') as HTMLIFrameElement | null
    const docNode = frame?.contentDocument
    if (docNode) {
      const els = Array.from(docNode.querySelectorAll('h1,h2,h3,summary'))
      const target = els.find(el => (el.textContent || '').trim().slice(0, 60).includes(text.slice(0, 20)))
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    const root = document.querySelector('.kb-reader-paper .kb-preview-body')
    const headings = Array.from(root?.querySelectorAll('[data-heading]') ?? []) as HTMLElement[]
    const target = headings.find(el => (el.getAttribute('data-heading') || '') === text)
    if (target && root) {
      const top = target.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop
      root.scrollTo({ top: Math.max(0, top - 8), behavior: 'smooth' })
    }
  }

  return (
    <div className="kb-reader-portal">
      <div ref={rootRef} tabIndex={-1} className="kb-reader" onKeyDownCapture={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() } }}>
        <div className="kb-reader-top">
          <button type="button" className="kb-btn sm kb-back-btn" onClick={onClose}
            onMouseDown={e => { if (e.button === 0) { e.preventDefault(); onClose() } }}>
            <ArrowLeft /><span>返回文档库</span>
          </button>
          <span style={{ width: 1, height: 18, background: 'var(--kb-border)' }} />
          <button type="button" className="kb-icon-btn" title="切换目录栏" onClick={() => setOutlineOpen(v => !v)}><PanelLeftClose size={15} /></button>
          <FileBadge ext={doc.ext} small />
          <span className="kb-reader-title" title={doc.name}>{doc.name}</span>
          <StarButton starred={doc.starred} onClick={() => void onPatch(doc.id, { starred: !doc.starred })} />
          <div className="kb-reader-center">
            <button type="button" className="kb-icon-btn" title="缩小" disabled={zoom <= 0.6} onClick={() => setZoom(z => Math.max(0.6, Number((z - 0.1).toFixed(2))))}>−</button>
            <span style={{ minWidth: 40, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
            <button type="button" className="kb-icon-btn" title="放大" disabled={zoom >= 2} onClick={() => setZoom(z => Math.min(2, Number((z + 0.1).toFixed(2))))}>＋</button>
          </div>
          <button type="button" className="kb-btn sm" onClick={() => onExport(doc.id)}><Download /><span>导出</span></button>
          <button type="button" className="kb-btn sm" onClick={() => onOpenFile(doc.id)}><ExternalLink /><span>系统打开</span></button>
          <span className="kb-reader-top-actions">
            <button type="button" className="kb-icon-btn" title="切换信息栏" onClick={() => setSideOpen(v => !v)}><PanelRightClose size={15} /></button>
            <button type="button" className="kb-icon-btn" title="关闭全屏阅读" onClick={onClose}><X size={16} /></button>
          </span>
        </div>
        <div className="kb-reader-body">
          {outlineOpen && (
            <div className="kb-outline">
              <div className="kb-outline-title">文档大纲</div>
              {outline.length ? outline.map((item, i) => (
                <button key={i} type="button" className={`kb-outline-item lv${item.level}`} title={item.text} onClick={() => jumpTo(item.text)}>{item.text}</button>
              )) : (
                <div style={{ fontSize: 12, color: 'var(--kb-faint)', padding: '6px 8px', lineHeight: 1.6 }}>当前文档暂无可提取的标题大纲，可直接滚动阅读正文。</div>
              )}
            </div>
          )}
          <div className="kb-reader-canvas">
            <div className="kb-reader-paper">
              <DocPreviewRenderer doc={doc} zoom={zoom} mode={mode} setMode={setMode} />
            </div>
          </div>
          {sideOpen && (
            <div className="kb-reader-side" style={{ padding: 0, display: 'flex', flexDirection: 'column' }}>
              <DocInfoPanel doc={doc} categories={categories} onPatch={onPatch} onRename={onRename} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ---------------- Import modal (for drag-dropped files) ----------------
function ImportDropModal({ files, categories, initialCategory, onClose, onDone }: {
  files: File[]
  categories: KbCategory[]
  initialCategory: string
  onClose: () => void
  onDone: (result: KbImportResult) => Promise<void>
}) {
  const [items, setItems] = useState<File[]>(files)
  const [category, setCategory] = useState(initialCategory)
  const [newCategory, setNewCategory] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [tagDraft, setTagDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    if (!items.length || busy) return
    setBusy(true)
    setError('')
    try {
      const pendingTag = tagDraft.trim()
      const finalTags = pendingTag && !tags.includes(pendingTag) ? [...tags, pendingTag] : tags
      let targetCategory = category
      if (category === '__new__') {
        const name = newCategory.trim()
        if (!name) { setError('请填写新分类名称'); setBusy(false); return }
        const created = await window.onemail.kbSaveCategory({ name })
        targetCategory = created.name
      }
      const filePaths = items.map(file => window.onemail.filePath(file)).filter(Boolean)
      if (!filePaths.length) { setError('无法读取拖入文件的本机路径，请改用「导入文档」按钮选择文件'); setBusy(false); return }
      const result = await window.onemail.kbImportFiles({ filePaths, category: targetCategory, tags: finalTags })
      await onDone(result)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <div className="kb-modal-portal">
      <div className="kb-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose() }}>
        <div className="kb-modal-card" role="dialog" aria-modal="true" aria-label="导入文档">
          <div className="kb-modal-head">
            <div><h3>导入文档到知识库</h3><p>已选择 {items.length} 个文件，确认分类和标签后开始导入</p></div>
            <button type="button" className="kb-icon-btn" onClick={onClose} disabled={busy}><X size={16} /></button>
          </div>
          <div className="kb-modal-body">
            <div className="kb-drop-hint"><Upload /><span>支持 PDF、Word、Excel、PPT、Markdown、TXT、CSV、JSON、HTML，单个不超过 30 MB</span></div>
            <div className="kb-import-list">
              {items.map((file, i) => (
                <div key={`${file.name}-${i}`} className="kb-import-item">
                  <FileBadge ext={file.name.split('.').pop() || 'file'} small />
                  <span className="kb-import-name" title={file.name}>{file.name}</span>
                  <span className="kb-import-size">{formatBytes(file.size)}</span>
                  <button type="button" className="kb-icon-btn" disabled={busy} onClick={() => setItems(prev => prev.filter((_, idx) => idx !== i))} title="移除"><X size={13} /></button>
                </div>
              ))}
            </div>
            <div className="kb-field">
              <label className="kb-field-label">导入到分类</label>
              <select className="kb-field-select" value={category} onChange={e => setCategory(e.target.value)}>
                <option value="">未分类</option>
                {categories.map(cat => <option key={cat.id} value={cat.name}>{cat.name}</option>)}
                <option value="__new__">＋ 新建分类…</option>
              </select>
            </div>
            {category === '__new__' && (
              <div className="kb-field">
                <input className="kb-input" autoFocus value={newCategory} placeholder="输入新分类名称" onChange={e => setNewCategory(e.target.value)} />
              </div>
            )}
            <div className="kb-field">
              <label className="kb-field-label">添加标签（可选）</label>
              <div className="kb-tags">
                {tags.map(tag => (
                  <span key={tag} className="kb-tag">{tag}<button type="button" onClick={() => setTags(prev => prev.filter(t => t !== tag))}><X /></button></span>
                ))}
                <input
                  className="kb-tag-input"
                  style={{ width: 140, borderColor: 'var(--kb-border)' }}
                  value={tagDraft}
                  placeholder="输入后回车添加"
                  onChange={e => setTagDraft(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      const v = tagDraft.trim()
                      if (v && !tags.includes(v)) setTags([...tags, v])
                      setTagDraft('')
                    }
                  }}
                />
              </div>
            </div>
            {error && <div style={{ color: '#dc2626', fontSize: 12, marginTop: 8 }}>{error}</div>}
          </div>
          <div className="kb-modal-foot">
            <div className="kb-privacy"><ShieldCheck /><span>仅保存在本机知识库，保留源文件格式</span></div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="kb-btn" disabled={busy} onClick={onClose}>取消</button>
              <button type="button" className="kb-btn primary" disabled={busy || !items.length} onClick={() => void submit()}>
                {busy ? <Loader2 className="kb-spin" /> : <Upload />}
                <span>{busy ? '正在导入…' : `导入 ${items.length} 个文件`}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    portalHost()
  )
}

// ---------------- New note modal ----------------
function NewNoteModal({ categories, initialCategory, onClose, onCreated }: {
  categories: KbCategory[]
  initialCategory: string
  onClose: () => void
  onCreated: (doc: KbDocument) => Promise<void>
}) {
  const [name, setName] = useState('')
  const [content, setContent] = useState('')
  const [category, setCategory] = useState(initialCategory)
  const [tagsText, setTagsText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || busy) return
    setBusy(true)
    setError('')
    try {
      const tags = tagsText.split(/[,，、\s]+/).map(s => s.trim()).filter(Boolean)
      const doc = await window.onemail.kbCreateNote({ name: trimmed, content, category, tags })
      await onCreated(doc)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return createPortal(
    <div className="kb-modal-portal">
      <div className="kb-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose() }}>
        <form className="kb-modal-card" role="dialog" aria-modal="true" aria-label="新建笔记" onSubmit={e => void submit(e)}>
          <div className="kb-modal-head">
            <div><h3>新建本地笔记</h3><p>笔记会保存为 Markdown 文件，纳入文档库统一管理</p></div>
            <button type="button" className="kb-icon-btn" onClick={onClose} disabled={busy}><X size={16} /></button>
          </div>
          <div className="kb-modal-body">
            <div className="kb-field">
              <label className="kb-field-label">笔记标题</label>
              <input className="kb-input" autoFocus value={name} placeholder="例如：12 月供应商评审纪要" onChange={e => setName(e.target.value)} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="kb-field">
                <label className="kb-field-label">所属分类</label>
                <select className="kb-field-select" value={category} onChange={e => setCategory(e.target.value)}>
                  <option value="">未分类</option>
                  {categories.map(cat => <option key={cat.id} value={cat.name}>{cat.name}</option>)}
                </select>
              </div>
              <div className="kb-field">
                <label className="kb-field-label">标签（用逗号分隔）</label>
                <input className="kb-input" value={tagsText} placeholder="采购, 纪要" onChange={e => setTagsText(e.target.value)} />
              </div>
            </div>
            <div className="kb-field">
              <label className="kb-field-label">正文内容（支持 Markdown）</label>
              <textarea className="kb-textarea" value={content} placeholder={'# 会议要点\n\n- 第一项结论\n- 下一步行动…'} onChange={e => setContent(e.target.value)} />
            </div>
            {error && <div style={{ color: '#dc2626', fontSize: 12 }}>{error}</div>}
          </div>
          <div className="kb-modal-foot">
            <div className="kb-privacy"><ShieldCheck /><span>保存在本机知识库目录</span></div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="kb-btn" disabled={busy} onClick={onClose}>取消</button>
              <button type="submit" className="kb-btn primary" disabled={busy || !name.trim()}>{busy ? '保存中…' : '创建笔记'}</button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    portalHost()
  )
}

// ---------------- Main component ----------------
export function LibraryView({ onCountChange }: { onCountChange?: (count: number) => void }) {
  const { i18n } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  const t2 = useCallback((cn: string, en: string) => (zh ? cn : en), [zh])
  const toast = useApp(state => state.toast)

  const [docs, setDocs] = useState<Doc[]>([])
  const [categories, setCategories] = useState<KbCategory[]>([])
  const [totalBytes, setTotalBytes] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [importBusy, setImportBusy] = useState(false)
  const [importErrors, setImportErrors] = useState<{ name: string; message: string }[]>([])
  const [notice, setNotice] = useState('')

  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all')
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null)
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [sortMode, setSortMode] = useState<SortMode>('updated')
  const [viewMode, setViewMode] = useState<ViewMode>('list')

  const [selectedId, setSelectedId] = useState<string | undefined>()
  const [checkedIds, setCheckedIds] = useState<string[]>([])
  const [detailTab, setDetailTab] = useState<'preview' | 'info'>('preview')
  const [previewMode, setPreviewMode] = useState('default')
  const [previewZoom, setPreviewZoom] = useState(1)
  const [readerDocId, setReaderDocId] = useState<string>()
  const [autoImportOpen, setAutoImportOpen] = useState(false)
  const [autoImportActiveCount, setAutoImportActiveCount] = useState(0)
  const [mailSourceOnly, setMailSourceOnly] = useState(false)
  const accounts = useApp(state => state.accounts)

  useEffect(() => {
    const closeReader = () => setReaderDocId(undefined)
    window.addEventListener('onemail:close-kb-reader', closeReader)
    return () => window.removeEventListener('onemail:close-kb-reader', closeReader)
  }, [])

  const [menuForId, setMenuForId] = useState<string>()
  const [creatingCategory, setCreatingCategory] = useState(false)
  const [categoryDraft, setCategoryDraft] = useState('')
  const [editingCategoryId, setEditingCategoryId] = useState<string>()
  const [editingCategoryDraft, setEditingCategoryDraft] = useState('')
  const [dropActive, setDropActive] = useState(false)
  const [dropTargetCat, setDropTargetCat] = useState<string | null>(null)
  const [dropFiles, setDropFiles] = useState<File[] | null>(null)
  const [dropCategory, setDropCategory] = useState('')
  const [noteModalOpen, setNoteModalOpen] = useState(false)

  const searchRef = useRef<HTMLInputElement>(null)
  const lastClickIndex = useRef<number>(-1)
  const dragDepth = useRef(0)
  const dropTargetCatRef = useRef<string | null>(null)
  const setHoverCategory = (value: string | null) => {
    dropTargetCatRef.current = value
    setDropTargetCat(value)
  }

  const refresh = useCallback(async () => {
    try {
      const data = await window.onemail.kbList()
      const list = data.docs as Doc[]
      setDocs(list)
      setCategories(data.categories)
      setTotalBytes(data.totalBytes)
      onCountChange?.(list.length)
      setSelectedId(prev => prev && list.some(d => d.id === prev) ? prev : undefined)
      setCheckedIds(prev => prev.filter(id => list.some(d => d.id === id)))
      setLoadError('')
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [onCountChange])

  useEffect(() => { void refresh() }, [refresh])

  useEffect(() => {
    void window.onemail.kbAutoImportGet().then(state => {
      setAutoImportActiveCount(state.enabled ? state.rules.filter(rule => rule.enabled).length : 0)
    }).catch(() => {})
    return window.onemail.onEvent(event => {
      if (event.type !== 'kb-library-changed') return
      void refresh()
      void window.onemail.kbAutoImportGet().then(state => {
        setAutoImportActiveCount(state.enabled ? state.rules.filter(rule => rule.enabled).length : 0)
      }).catch(() => {})
    })
  }, [refresh])

  const applyImportResult = useCallback(async (result: KbImportResult) => {
    await refresh()
    if (result.errors?.length) setImportErrors(result.errors)
    else setImportErrors([])
    if (result.imported?.length) {
      setSelectedId(result.imported[0].id)
      setCheckedIds([])
      setScopeFilter('all')
      setCategoryFilter(null)
      setTagFilter(null)
      setTypeFilter('all')
      setQuery('')
      setNotice(t2(`已导入 ${result.imported.length} 个文档`, `Imported ${result.imported.length} file(s)`))
      toast('success', t2(`已导入 ${result.imported.length} 个文档到知识库`, `Imported ${result.imported.length} file(s) into Library`))
      setTimeout(() => setNotice(''), 3500)
    }
  }, [refresh, t2, toast])

  const directImport = useCallback(async (category: string) => {
    if (importBusy) return
    setImportBusy(true)
    try {
      const result = await window.onemail.kbImportFiles({ category })
      await applyImportResult(result)
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err))
    } finally {
      setImportBusy(false)
    }
  }, [importBusy, applyImportResult, toast])

  // Drag & drop interception in CAPTURE phase to beat App.tsx's global mail-compose drop handler
  useEffect(() => {
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')
    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      e.stopPropagation()
      dragDepth.current++
      setDropActive(true)
    }
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      e.stopPropagation()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    }
    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (dragDepth.current === 0) {
        setDropActive(false)
        setHoverCategory(null)
      }
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      e.stopPropagation()
      dragDepth.current = 0
      setDropActive(false)
      const targetCat = dropTargetCatRef.current
      setHoverCategory(null)
      const files = Array.from(e.dataTransfer?.files ?? []).filter(file => {
        const ext = file.name.split('.').pop()?.toLowerCase() || ''
        return SUPPORTED_EXTS.has(ext)
      })
      if (!files.length) {
        toast('info', t2('仅支持 PDF、Word、Excel、PPT、Markdown、TXT、CSV、JSON、HTML 文件', 'Supported formats: PDF, Word, Excel, PowerPoint, Markdown, TXT, CSV, JSON, HTML'))
        return
      }
      if (targetCat !== null) {
        void (async () => {
          setImportBusy(true)
          try {
            const filePaths = files.map(file => window.onemail.filePath(file)).filter(Boolean)
            const result = await window.onemail.kbImportFiles({ filePaths, category: targetCat })
            await applyImportResult(result)
          } catch (err) {
            toast('error', err instanceof Error ? err.message : String(err))
          } finally {
            setImportBusy(false)
          }
        })()
      } else {
        setDropCategory(categoryFilter ?? '')
        setDropFiles(files)
      }
    }
    window.addEventListener('dragenter', onDragEnter, true)
    window.addEventListener('dragover', onDragOver, true)
    window.addEventListener('dragleave', onDragLeave, true)
    window.addEventListener('drop', onDrop, true)
    return () => {
      window.removeEventListener('dragenter', onDragEnter, true)
      window.removeEventListener('dragover', onDragOver, true)
      window.removeEventListener('dragleave', onDragLeave, true)
      window.removeEventListener('drop', onDrop, true)
    }
  }, [categoryFilter, applyImportResult, toast, t2])

  // Ctrl+F focus search + Ctrl+K interception in capture phase (window bubble handlers never see them)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase()
        if (key === 'f') {
          e.preventDefault()
          e.stopPropagation()
          searchRef.current?.focus()
          searchRef.current?.select()
        } else if (key === 'k') {
          e.preventDefault()
          e.stopPropagation()
          searchRef.current?.focus()
          searchRef.current?.select()
        }
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [])

  // Close row menus on outside click
  useEffect(() => {
    if (!menuForId) return
    const close = () => setMenuForId(undefined)
    const timer = setTimeout(() => document.addEventListener('click', close), 0)
    return () => { clearTimeout(timer); document.removeEventListener('click', close) }
  }, [menuForId])

  const patchDoc = useCallback(async (id: string, patch: Partial<Pick<KbDocument, 'name' | 'category' | 'tags' | 'note' | 'starred'>>) => {
    try {
      const updated = await window.onemail.kbUpdateDoc(id, patch)
      setDocs(prev => prev.map(d => d.id === id ? { ...d, ...updated } : d))
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err))
    }
  }, [toast])

  const renameDoc = useCallback(async (doc: Doc) => {
    const next = await promptValue(t2('重命名文档（保留原文件格式）', 'Rename document (keeps original extension)'), doc.name)
    if (next && next.trim() && next.trim() !== doc.name) {
      await patchDoc(doc.id, { name: next.trim() })
    }
  }, [patchDoc, t2])

  const exportDocs = useCallback(async (ids: string[]) => {
    if (!ids.length) return
    try {
      const count = await window.onemail.kbExportDocs(ids)
      if (count > 0) {
        setNotice(t2(`已导出 ${count} 个原文件`, `Exported ${count} original file(s)`))
        setTimeout(() => setNotice(''), 3000)
      }
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err))
    }
  }, [toast, t2])

  const openFile = useCallback(async (id: string) => {
    try { await window.onemail.kbOpenFile(id) }
    catch (err) { toast('error', err instanceof Error ? err.message : String(err)) }
  }, [toast])

  const deleteDocs = useCallback(async (ids: string[]) => {
    if (!ids.length) return
    if (!await confirmAction(`${t2(`确定从文档库移除这 ${ids.length} 篇文档吗？`, `Remove ${ids.length} document(s) from Library?`)}\n${t2('知识库内的文件副本将被删除，电脑上的原始文件不受影响。', 'Copies inside Library will be deleted; your original files on disk are not affected.')}`, true)) return
    try {
      await window.onemail.kbDeleteDocs(ids)
      setCheckedIds(prev => prev.filter(id => !ids.includes(id)))
      if (selectedId && ids.includes(selectedId)) setSelectedId(undefined)
      if (readerDocId && ids.includes(readerDocId)) setReaderDocId(undefined)
      await refresh()
      setNotice(t2(`已移除 ${ids.length} 篇文档`, `Removed ${ids.length} document(s)`))
      setTimeout(() => setNotice(''), 3000)
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err))
    }
  }, [selectedId, readerDocId, refresh, toast, t2])

  const batchAddTags = useCallback(async (ids: string[], tags: string[]) => {
    if (!ids.length || !tags.length) return
    try {
      await window.onemail.kbUpdateDocs(ids, { addTags: tags } as Record<string, unknown>)
      await refresh()
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err))
    }
  }, [refresh, toast])

  // Escape handling in capture phase so App.tsx never exits the assistant
  const handleEscapeCapture = useCallback((e: React.KeyboardEvent) => {
    if (e.key !== 'Escape') return
    if (e.nativeEvent.isComposing) return
    let consumed = true
    if (dropFiles) setDropFiles(null)
    else if (noteModalOpen) setNoteModalOpen(false)
    else if (readerDocId) setReaderDocId(undefined)
    else if (menuForId) setMenuForId(undefined)
    else if (creatingCategory || editingCategoryId) { setCreatingCategory(false); setEditingCategoryId(undefined) }
    else if (checkedIds.length) setCheckedIds([])
    else if (query || tagFilter || typeFilter !== 'all') { setQuery(''); setTagFilter(null); setTypeFilter('all') }
    else consumed = false
    if (consumed) {
      e.preventDefault()
      e.stopPropagation()
    }
  }, [dropFiles, noteModalOpen, readerDocId, menuForId, creatingCategory, editingCategoryId, checkedIds, query, tagFilter, typeFilter])

  // Derived filter data
  const tagCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const doc of docs) for (const tag of doc.tags || []) map.set(tag, (map.get(tag) || 0) + 1)
    return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 20)
  }, [docs])

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const doc of docs) map.set(doc.category || '', (map.get(doc.category || '') || 0) + 1)
    return map
  }, [docs])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const weekAgo = Date.now() - 7 * 86400000
    const list = docs.filter(doc => {
      if (mailSourceOnly && !doc.sourceMail) return false
      if (categoryFilter !== null && doc.category !== categoryFilter) return false
      if (scopeFilter === 'star' && !doc.starred) return false
      if (scopeFilter === 'recent' && doc.createdAt < weekAgo && doc.updatedAt < weekAgo) return false
      if (tagFilter && !(doc.tags || []).includes(tagFilter)) return false
      if (typeFilter !== 'all' && typeGroup(doc.ext) !== typeFilter) return false
      if (q) {
        const hay = `${doc.name}\n${doc.tags?.join(' ') || ''}\n${doc.note || ''}\n${doc.text || doc.excerpt || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    return list.sort((a, b) => {
      if (sortMode === 'name') return a.name.localeCompare(b.name, zh ? 'zh-CN' : 'en')
      if (sortMode === 'size') return b.size - a.size
      return (b.createdAt || b.updatedAt) - (a.createdAt || a.updatedAt)
    })
  }, [docs, categoryFilter, scopeFilter, tagFilter, typeFilter, query, sortMode, zh, mailSourceOnly])

  const selectedDoc = useMemo(() => docs.find(d => d.id === selectedId), [docs, selectedId])
  const readerDoc = useMemo(() => docs.find(d => d.id === readerDocId), [docs, readerDocId])
  const mailDocs = useMemo(() => docs.filter(doc => !!doc.sourceMail).sort((a, b) => b.createdAt - a.createdAt), [docs])
  const openSourceMail = useCallback(async (messageId: string) => {
    await useApp.getState().openMessage(messageId)
  }, [])

  const crumbTitle = mailSourceOnly
    ? t2('来自邮件附件', 'From mail attachments')
    : categoryFilter !== null
    ? (categoryFilter || t2('未分类', 'Uncategorized'))
    : tagFilter
      ? `${t2('标签：', 'Tag: ')}${tagFilter}`
      : scopeFilter === 'recent' ? t2('最近导入', 'Recently imported')
      : scopeFilter === 'star' ? t2('我的收藏', 'Starred')
      : t2('全部文档', 'All documents')

  const resetFilters = () => {
    setAutoImportOpen(false)
    setScopeFilter('all')
    setCategoryFilter(null)
    setTagFilter(null)
    setTypeFilter('all')
    setQuery('')
    setMailSourceOnly(false)
  }

  const toggleCheck = (id: string) => {
    setCheckedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  const handleRowClick = (doc: Doc, index: number, event: React.MouseEvent) => {
    if (event.ctrlKey || event.metaKey) {
      toggleCheck(doc.id)
      lastClickIndex.current = index
      return
    }
    if (event.shiftKey && lastClickIndex.current >= 0) {
      const [start, end] = [Math.min(lastClickIndex.current, index), Math.max(lastClickIndex.current, index)]
      const ids = filtered.slice(start, end + 1).map(d => d.id)
      setCheckedIds(prev => [...new Set([...prev, ...ids])])
      return
    }
    setSelectedId(doc.id)
    setDetailTab('preview')
    lastClickIndex.current = index
  }

  const currentCategoryName = categoryFilter !== null ? categoryFilter : ''

  // Category inline create/rename helpers
  const submitNewCategory = async () => {
    const name = categoryDraft.trim()
    setCategoryDraft('')
    setCreatingCategory(false)
    if (!name) return
    try {
      const color = CATEGORY_COLORS[categories.length % CATEGORY_COLORS.length]
      await window.onemail.kbSaveCategory({ name, color })
      await refresh()
      setCategoryFilter(name)
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err))
    }
  }

  const submitRenameCategory = async () => {
    const name = editingCategoryDraft.trim()
    const id = editingCategoryId
    setEditingCategoryId(undefined)
    setEditingCategoryDraft('')
    if (!id || !name) return
    try {
      const saved = await window.onemail.kbSaveCategory({ id, name })
      if (categoryFilter !== null) {
        const oldName = categories.find(c => c.id === id)?.name
        if (oldName && categoryFilter === oldName) setCategoryFilter(saved.name)
      }
      await refresh()
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err))
    }
  }

  const saveCategoryBtn = (
    <button type="button" className="kb-mini-add" title={t2('新建分类', 'New category')} onClick={() => { setCreatingCategory(true); setCategoryDraft('') }}><Plus /></button>
  )

  return (
    <div
      className="kb-view"
      data-testid="kb-view"
      onKeyDownCapture={handleEscapeCapture}
    >
      <div className="kb-top">
        <div className="kb-heading">
          <div className="kb-heading-icon"><Folder size={19} /></div>
          <div>
            <h2>{t2('文档与知识库', 'Documents & Library')}</h2>
            <div className="kb-sub">{t2('集中管理本地参考资料与文件', 'Organize your local reference documents')}</div>
          </div>
        </div>
        <div className="kb-search">
          <Search />
          <input ref={searchRef} value={query} placeholder={t2('搜索文档名称、正文内容、备注或标签…', 'Search title, content, notes or tags…')} onChange={e => setQuery(e.target.value)} />
          {query ? <button type="button" className="kb-icon-btn" style={{ width: 22, height: 22 }} onClick={() => setQuery('')}><X size={12} /></button> : <span className="kb-kbd">Ctrl F</span>}
        </div>
        <button type="button" className="kb-btn" onClick={() => setNoteModalOpen(true)}>
          <PenLine /><span>{t2('新建笔记', 'New note')}</span>
        </button>
        <button type="button" className="kb-btn primary" disabled={importBusy} onClick={() => void directImport(currentCategoryName)} title={t2('支持拖拽文件直接导入', 'You can also drag and drop files here')}>
          {importBusy ? <Loader2 className="kb-spin" /> : <Upload />}
          <span>{importBusy ? t2('导入中…', 'Importing…') : t2('导入文档', 'Import files')}</span>
        </button>
      </div>

      {(loadError || importErrors.length > 0 || notice) && (
        <>
          {loadError && (
            <div className="kb-banner" style={{ borderColor: 'color-mix(in srgb,#dc2626 30%,transparent)' }}>
              <div><b>加载失败：</b>{loadError}</div>
              <button type="button" className="kb-icon-btn" onClick={() => void refresh()} title="重试"><MoreHorizontal size={14} /></button>
            </div>
          )}
          {importErrors.length > 0 && (
            <div className="kb-banner" role="alert">
              <div>
                <b>{t2(`有 ${importErrors.length} 个文件未能导入：`, `${importErrors.length} file(s) could not be imported:`)}</b>
                {importErrors.map((item, i) => <div key={i}>{item.name}：{item.message}</div>)}
              </div>
              <button type="button" className="kb-icon-btn" onClick={() => setImportErrors([])}><X size={14} /></button>
            </div>
          )}
          {notice && !loadError && !importErrors.length && (
            <div className="kb-banner" style={{ background: 'var(--kb-tint)', borderColor: 'var(--kb-border)' }}>
              <div style={{ color: 'var(--kb-tone)' }}>{notice}</div>
            </div>
          )}
        </>
      )}

      <div className="kb-body">
        {/* Left navigation */}
        <div className="kb-tree">
          <div className="kb-tree-group">{t2('资料库', 'Library')}</div>
          <button type="button" className={`kb-tree-item${!autoImportOpen && scopeFilter === 'all' && categoryFilter === null && !tagFilter && !mailSourceOnly ? ' active' : ''}`} onClick={() => { setAutoImportOpen(false); resetFilters() }}>
            <FileText /><span className="kb-tree-label">{t2('全部文档', 'All documents')}</span><span className="kb-tree-count">{docs.length}</span>
          </button>
          <button type="button" data-testid="kb-auto-import-nav" className={`kb-tree-item${autoImportOpen ? ' active' : ''}`} onClick={() => { setReaderDocId(undefined); setAutoImportOpen(true) }}>
            <Paperclip /><span className="kb-tree-label">{t2('邮件自动收集', 'Mail auto-collect')}</span>
            {autoImportActiveCount > 0
              ? <span className="kb-tree-count kb-auto-dot" title={t2('自动收集已开启', 'Auto-import active')}>{autoImportActiveCount}</span>
              : <span className="kb-tree-off">{t2('关', 'Off')}</span>}
          </button>
          <button type="button" className={`kb-tree-item${!autoImportOpen && mailSourceOnly ? ' active' : ''}`} onClick={() => { setAutoImportOpen(false); resetFilters(); setMailSourceOnly(true) }}>
            <Mail /><span className="kb-tree-label">{t2('邮件附件文档', 'Mail attachments')}</span><span className="kb-tree-count">{mailDocs.length || ''}</span>
          </button>
          <button type="button" className={`kb-tree-item${!autoImportOpen && scopeFilter === 'recent' && categoryFilter === null ? ' active' : ''}`} onClick={() => { setAutoImportOpen(false); resetFilters(); setScopeFilter('recent') }}>
            <Clock3 /><span className="kb-tree-label">{t2('最近导入', 'Recently imported')}</span>
          </button>
          <button type="button" className={`kb-tree-item${!autoImportOpen && scopeFilter === 'star' && categoryFilter === null ? ' active' : ''}`} onClick={() => { setAutoImportOpen(false); resetFilters(); setScopeFilter('star') }}>
            <Star /><span className="kb-tree-label">{t2('我的收藏', 'Starred')}</span><span className="kb-tree-count">{docs.filter(d => d.starred).length || ''}</span>
          </button>

          <div className="kb-tree-group"><span>{t2('分类目录', 'Categories')}</span>{saveCategoryBtn}</div>
          {creatingCategory && (
            <div style={{ padding: '2px 6px 5px' }}>
              <input
                className="kb-inline-input"
                autoFocus
                value={categoryDraft}
                placeholder={t2('分类名称，回车确认', 'Name, Enter to save')}
                onChange={e => setCategoryDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void submitNewCategory() }
                  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setCreatingCategory(false) }
                }}
                onBlur={() => void submitNewCategory()}
              />
            </div>
          )}
          {categories.map((cat, index) => {
            const active = categoryFilter === cat.name
            const isEditing = editingCategoryId === cat.id
            return (
              <div
                key={cat.id}
                className={`kb-tree-item${active ? ' active' : ''}${dropTargetCat === cat.name ? ' drop-target' : ''}`}
                style={{ position: 'relative' }}
                onClick={() => {
                  if (isEditing) return
                  resetFilters()
                  setCategoryFilter(cat.name)
                }}
                onDragOver={e => {
                  e.preventDefault()
                  e.stopPropagation()
                  if (e.dataTransfer.types.includes('Files')) { e.dataTransfer.dropEffect = 'copy'; setHoverCategory(cat.name) }
                }}
                onDragLeave={e => { e.stopPropagation(); if (dropTargetCatRef.current === cat.name) setHoverCategory(null) }}
              >
                {isEditing ? (
                  <input
                    className="kb-inline-input"
                    autoFocus
                    value={editingCategoryDraft}
                    onClick={e => e.stopPropagation()}
                    onChange={e => setEditingCategoryDraft(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void submitRenameCategory() }
                      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEditingCategoryId(undefined) }
                    }}
                    onBlur={() => void submitRenameCategory()}
                  />
                ) : (
                  <>
                    <span className="kb-cat-dot" style={{ background: cat.color || CATEGORY_COLORS[index % CATEGORY_COLORS.length] }} />
                    <span className="kb-tree-label" title={cat.name}>{cat.name}</span>
                    <span className="kb-tree-actions" onClick={e => e.stopPropagation()}>
                      <button type="button" title={t2('重命名分类', 'Rename category')} onClick={() => { setEditingCategoryId(cat.id); setEditingCategoryDraft(cat.name) }}><Edit3 /></button>
                      <button type="button" title={t2('删除分类（文档归入未分类）', 'Delete category (docs become uncategorized)')} onClick={async () => {
                        if (!await confirmAction(`${t2(`删除分类「${cat.name}」？`, `Delete category "${cat.name}"?`)}\n${t2('其中文档不会删除，只会归入未分类。', 'Documents inside will not be deleted, only moved to uncategorized.')}`, true)) return
                        try {
                          await window.onemail.kbDeleteCategory(cat.id)
                          if (categoryFilter === cat.name) setCategoryFilter(null)
                          await refresh()
                        } catch (err) { toast('error', String(err)) }
                      }}><Trash2 /></button>
                    </span>
                    <span className="kb-tree-count">{categoryCounts.get(cat.name) || 0}</span>
                  </>
                )}
              </div>
            )
          })}
          {(categoryCounts.get('') || 0) > 0 && (
            <button type="button" className={`kb-tree-item${categoryFilter === '' ? ' active' : ''}`} onClick={() => { resetFilters(); setCategoryFilter('') }}>
              <span className="kb-cat-dot" style={{ background: '#9aa5b4' }} /><span className="kb-tree-label">{t2('未分类', 'Uncategorized')}</span><span className="kb-tree-count">{categoryCounts.get('') || 0}</span>
            </button>
          )}

          {tagCounts.length > 0 && (
            <>
              <div className="kb-tree-group"><span>{t2('标签', 'Tags')}</span></div>
              {tagCounts.map(([tag, count]) => (
                <button
                  key={tag}
                  type="button"
                  className={`kb-tree-item${tagFilter === tag ? ' active' : ''}`}
                  onClick={() => { setTagFilter(prev => prev === tag ? null : tag) }}
                >
                  <Tag /><span className="kb-tree-label">{tag}</span><span className="kb-tree-count">{count}</span>
                </button>
              ))}
            </>
          )}

          <div className="kb-tree-group">{t2('文件类型', 'File types')}</div>
          <div className="kb-type-chips">
            {[{ key: 'all', label: t2('全部', 'All') }, { key: 'pdf', label: 'PDF' }, { key: 'word', label: 'Word' }, { key: 'excel', label: 'Excel' }, { key: 'ppt', label: 'PPT' }, { key: 'md', label: 'MD' }].map(item => (
              <button key={item.key} type="button" className={`kb-type-chip${typeFilter === item.key ? ' on' : ''}`} onClick={() => setTypeFilter(prev => prev === item.key ? 'all' : item.key)}>
                {item.label}
              </button>
            ))}
          </div>

          <div className="kb-storage">
            <div className="kb-storage-title"><ShieldCheck /><span>{t2('源文件本地保留', 'Original files kept locally')}</span></div>
            <div className="kb-storage-bar"><i style={{ width: `${Math.min(100, Math.max(4, docs.length ? Math.min(100, totalBytes / (1024 * 1024 * 500) * 100) : 0))}%` }} /></div>
            <div className="kb-storage-sub">{t2(`共 ${docs.length} 篇 · 占用 ${formatBytes(totalBytes)}`, `${docs.length} docs · ${formatBytes(totalBytes)}`)}</div>
          </div>
        </div>

        {/* Middle document list */}
        {autoImportOpen ? (
          <div className="kb-list kb-auto-import-wrap" style={{ flex: 1, overflowY: 'auto' }}>
            <KbAutoImportPanel
              zh={zh}
              categories={categories}
              accounts={accounts}
              mailDocs={mailDocs}
              onOpenDoc={id => { setAutoImportOpen(false); setSelectedId(id); setDetailTab('preview') }}
              onOpenMail={id => { void openSourceMail(id) }}
              onDataChanged={() => { void refresh() }}
              onBrowseMailDocs={() => {
                setAutoImportOpen(false)
                resetFilters()
                setMailSourceOnly(true)
                if (mailDocs[0]) setSelectedId(mailDocs[0].id)
                setDetailTab('preview')
                void refresh()
              }}
            />
          </div>
        ) : (
        <div className="kb-list">
          <div className="kb-toolbar">
            <div className="kb-crumb">
              <span>{crumbTitle}</span>
              <span className="sep">·</span>
              <small>{t2(`${filtered.length} 篇`, `${filtered.length} docs`)}</small>
            </div>
            <div className="kb-toolbar-right">
              <button
                type="button"
                className={`kb-btn sm${checkedIds.length ? ' primary' : ''}`}
                title={t2('进入/退出多选模式', 'Toggle multi-select')}
                onClick={() => setCheckedIds(prev => prev.length ? [] : filtered.map(d => d.id))}
              >
                {checkedIds.length ? t2('全选/取消', 'Clear') : t2('多选', 'Select')}
              </button>
              <select className="kb-select" value={sortMode} onChange={e => setSortMode(e.target.value as SortMode)}>
                <option value="updated">{t2('最近更新', 'Recently updated')}</option>
                <option value="name">{t2('名称排序', 'By name')}</option>
                <option value="size">{t2('文件大小', 'By size')}</option>
              </select>
              <div className="kb-seg">
                <button type="button" className={viewMode === 'list' ? 'on' : ''} title={t2('列表视图', 'List view')} onClick={() => setViewMode('list')}><List /></button>
                <button type="button" className={viewMode === 'grid' ? 'on' : ''} title={t2('卡片视图', 'Grid view')} onClick={() => setViewMode('grid')}><LayoutGrid /></button>
              </div>
            </div>
          </div>

          {checkedIds.length > 0 && (
            <div className="kb-batch">
              <span className="kb-batch-check">
                <button type="button" className="kb-checkbox checked" onClick={() => setCheckedIds([])} title={t2('清空选择', 'Clear selection')}><Check /></button>
                <b>{t2(`已选 ${checkedIds.length} 项`, `${checkedIds.length} selected`)}</b>
              </span>
              <select className="kb-batch-select" value="" onChange={e => {
                const value = e.target.value
                if (!value) return
                void (async () => {
                  try {
                    await window.onemail.kbUpdateDocs(checkedIds, { category: value === '__uncat__' ? '' : value })
                    await refresh()
                  } catch (err) { toast('error', String(err)) }
                })()
              }}>
                <option value="">{t2('移入分类…', 'Move to…')}</option>
                <option value="__uncat__">{t2('未分类', 'Uncategorized')}</option>
                {categories.map(cat => <option key={cat.id} value={cat.name}>{cat.name}</option>)}
              </select>
              <input
                className="kb-batch-input"
                placeholder={t2('加标签后回车', 'Add tag + Enter')}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    const val = e.currentTarget.value.trim()
                    if (val) { void batchAddTags(checkedIds, [val]); e.currentTarget.value = '' }
                  }
                }}
              />
              <button type="button" className="kb-bb-btn" onClick={() => void exportDocs(checkedIds)}><Download />{t2('导出', 'Export')}</button>
              <button type="button" className="kb-bb-btn" onClick={async () => {
                try { await window.onemail.kbUpdateDocs(checkedIds, { starred: true }); await refresh() }
                catch (err) { toast('error', String(err)) }
              }}><Star />{t2('收藏', 'Star')}</button>
              <button type="button" className="kb-bb-btn" style={{ color: '#fca5a5' }} onClick={() => void deleteDocs(checkedIds)}><Trash2 />{t2('删除', 'Delete')}</button>
              <button type="button" className="kb-bb-btn" onClick={() => setCheckedIds([])}>{t2('取消', 'Cancel')}</button>
            </div>
          )}

          {loading ? (
            <div className="kb-empty"><Loader2 className="kb-spin" size={24} /></div>
          ) : filtered.length === 0 ? (
            <div className="kb-empty">
              <div className="kb-empty-icon">{docs.length === 0 ? <Folder /> : <Search />}</div>
              {docs.length === 0 ? (
                <>
                  <h3>{t2('还没有文档，从导入资料开始整理', 'Your library is empty')}</h3>
                  <p>{t2('支持 PDF、Word、Excel、PPT、Markdown 等常见格式，源文件保留在本机知识库中。', 'Import PDF, Word, Excel, PowerPoint or Markdown files. Originals stay in your local library.')}</p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="kb-btn primary" onClick={() => void directImport(currentCategoryName)}><Upload />{t2('导入文档', 'Import files')}</button>
                    <button type="button" className="kb-btn" onClick={() => setNoteModalOpen(true)}><PenLine />{t2('新建笔记', 'New note')}</button>
                  </div>
                </>
              ) : (
                <>
                  <h3>{t2('没有匹配的文档', 'No matching documents')}</h3>
                  <p>{t2('试试调整搜索关键词，或清除当前的分类与标签筛选。', 'Try another keyword or clear current filters.')}</p>
                  <button type="button" className="kb-btn" onClick={resetFilters}>{t2('清除筛选条件', 'Clear filters')}</button>
                </>
              )}
            </div>
          ) : viewMode === 'list' ? (
            <div className="kb-scroll-list">
              <div className="kb-doc-thead">
                <span />
                <div>{t2('名称', 'Name')}</div>
                <div>{t2('所属分类', 'Category')}</div>
                <div>{t2('大小', 'Size')}</div>
                <div>{t2('导入时间', 'Imported')}</div>
                <div />
              </div>
              {filtered.map((doc, index) => {
                const isChecked = checkedIds.includes(doc.id)
                const isSelected = selectedId === doc.id
                return (
                  <div
                    key={doc.id}
                    className={`kb-doc-row${isSelected ? ' selected' : ''}`}
                    style={isChecked && !isSelected ? { background: 'color-mix(in srgb, var(--kb-tone) 5%, var(--kb-bg))' } : undefined}
                    onClick={e => handleRowClick(doc, index, e)}
                    onDoubleClick={() => setReaderDocId(doc.id)}
                    data-doc-id={doc.id}
                  >
                    <button
                      type="button"
                      className={`kb-checkbox${isChecked ? ' checked' : ''}`}
                      title={t2('选择此项（可多选批量操作）', 'Select for batch actions')}
                      onClick={e => { e.stopPropagation(); toggleCheck(doc.id) }}
                    >
                      {(isChecked || isSelected) && <Check />}
                    </button>
                    <div className="kb-doc-name">
                      <FileBadge ext={doc.ext} />
                      <div className="kb-name-text">
                        <div className="kb-name-main" title={doc.name}>{doc.name}</div>
                        <div className="kb-name-tags">
                          {doc.tags.slice(0, 2).map(tag => <span key={tag} className="kb-mini-tag">{tag}</span>)}
                          {doc.sourceMail && !doc.tags.length && <span className="kb-mini-tag kb-mail-source-tag" title={`来自邮件：${doc.sourceMail.subject}`}>{t2('邮件附件', 'Mail')}</span>}
                          <span className="kb-mini-tag muted">{doc.wordCount ? `${doc.wordCount.toLocaleString()} 字` : doc.ext.toUpperCase()}</span>
                        </div>
                      </div>
                    </div>
                    <div className="kb-doc-cat" title={doc.category}>{doc.category || t2('未分类', 'Uncategorized')}</div>
                    <div className="kb-doc-size">{formatBytes(doc.size)}</div>
                    <div className="kb-doc-date">{formatDate(doc.createdAt, zh)}</div>
                    <div className="kb-row-ops">
                      <button type="button" className="kb-icon-btn" title={t2('更多操作', 'More actions')} onClick={e => { e.stopPropagation(); setMenuForId(prev => prev === doc.id ? undefined : doc.id) }}><MoreHorizontal size={15} /></button>
                      {menuForId === doc.id && (
                        <div className="kb-pop-menu" onClick={e => e.stopPropagation()}>
                          <button type="button" onClick={() => { setMenuForId(undefined); void openFile(doc.id) }}><ExternalLink />{t2('用系统程序打开', 'Open with app')}</button>
                          <button type="button" onClick={() => { setMenuForId(undefined); void exportDocs([doc.id]) }}><Download />{t2('导出原文件', 'Export original')}</button>
                          {doc.sourceMail && <button type="button" onClick={() => { setMenuForId(undefined); void openSourceMail(doc.sourceMail!.messageId) }}><Mail />{t2('打开来源邮件', 'Open source email')}</button>}
                          <button type="button" onClick={() => { setMenuForId(undefined); void renameDoc(doc) }}><Edit3 />{t2('重命名', 'Rename')}</button>
                          <div className="kb-pop-sep" />
                          <button type="button" className="danger" onClick={() => { setMenuForId(undefined); void deleteDocs([doc.id]) }}><Trash2 />{t2('从文档库移除', 'Remove from library')}</button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="kb-scroll-list">
              <div className="kb-grid">
                {filtered.map((doc, index) => {
                  const isChecked = checkedIds.includes(doc.id)
                  const isSelected = selectedId === doc.id
                  return (
                    <div
                      key={doc.id}
                      className={`kb-card${isSelected ? ' selected' : ''}${isChecked ? ' checked' : ''}`}
                      onClick={e => handleRowClick(doc, index, e)}
                      onDoubleClick={() => setReaderDocId(doc.id)}
                      data-doc-id={doc.id}
                    >
                      <div className="kb-card-thumb">
                        <span className={`card-check kb-checkbox kb-card-check${isChecked ? ' checked' : ''}`} onClick={e => { e.stopPropagation(); toggleCheck(doc.id) }}>
                          {(isChecked || isSelected) && <Check />}
                        </span>
                        <button type="button" className={`kb-card-star${doc.starred ? ' on' : ''}`} onClick={e => { e.stopPropagation(); void patchDoc(doc.id, { starred: !doc.starred }) }}>
                          <Star />
                        </button>
                        <FileBadge ext={doc.ext} />
                      </div>
                      <div className="kb-card-body">
                        <div className="kb-card-title" title={doc.name}>{doc.name}</div>
                        <div className="kb-card-meta">
                          <span>{doc.category || t2('未分类', 'Uncategorized')}</span>
                          <span>{formatBytes(doc.size)}</span>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <div className="kb-list-footer">
            <span>{t2(`显示 ${filtered.length} / ${docs.length} 篇文档`, `Showing ${filtered.length} of ${docs.length} documents`)}</span>
            <span>{t2('支持拖拽文件导入 · 双击全屏阅读', 'Drag files to import · Double-click to read')}</span>
          </div>
        </div>
        )}

        {/* Right details & preview */}
        {!autoImportOpen && (
        <div className="kb-detail">
          {checkedIds.length > 1 ? (
            <div style={{ padding: 14, overflowY: 'auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <b style={{ fontSize: 13 }}>{t2('批量整理', 'Batch organize')}</b>
                <button type="button" className="kb-icon-btn" onClick={() => setCheckedIds([])}><X size={14} /></button>
              </div>
              <div className="kb-batch-panel-card">
                <div className="kb-info-label"><span>{t2('移动到分类目录', 'Move to category')}</span></div>
                <div className="kb-tags">
                  <button type="button" className="kb-tag" style={{ border: 0, cursor: 'pointer' }} onClick={async () => {
                    await window.onemail.kbUpdateDocs(checkedIds, { category: '' }); await refresh()
                  }}>{t2('未分类', 'Uncategorized')}</button>
                  {categories.map(cat => (
                    <button key={cat.id} type="button" className="kb-tag" style={{ border: 0, cursor: 'pointer' }} onClick={async () => {
                      await window.onemail.kbUpdateDocs(checkedIds, { category: cat.name }); await refresh()
                    }}>{cat.name}</button>
                  ))}
                </div>
              </div>
              <div className="kb-batch-panel-card">
                <div className="kb-info-label"><span>{t2('批量添加标签', 'Add tags to all')}</span></div>
                <TagEditor tags={[]} placeholder={t2('+ 输入标签', '+ Add tag')} onChange={next => {
                  const latest = next[next.length - 1]
                  if (latest) void batchAddTags(checkedIds, [latest])
                }} />
              </div>
              <div className="kb-batch-panel-card">
                <div className="kb-info-label"><span>{t2('已选文件', 'Selected files')}</span></div>
                {docs.filter(d => checkedIds.includes(d.id)).slice(0, 12).map(doc => (
                  <div key={doc.id} className="kb-batch-file"><FileBadge ext={doc.ext} small /><span>{doc.name}</span></div>
                ))}
                <div style={{ display: 'flex', gap: 7, marginTop: 10 }}>
                  <button type="button" className="kb-btn sm" onClick={() => void exportDocs(checkedIds)}><Download />{t2('批量导出', 'Export')}</button>
                  <button type="button" className="kb-btn sm danger" onClick={() => void deleteDocs(checkedIds)}><Trash2 />{t2('删除', 'Delete')}</button>
                </div>
              </div>
              <p style={{ fontSize: 11, color: 'var(--kb-faint)', lineHeight: 1.65, margin: '8px 2px' }}>
                {t2('提示：删除文档仅移除知识库中的文件副本与索引，不会删除你电脑上的原始文件。', 'Removing documents only deletes copies inside Library, never your original files.')}
              </p>
            </div>
          ) : selectedDoc ? (
            <>
              <div className="kb-detail-head">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div className="kb-detail-eyebrow" style={{ flex: 1, minWidth: 0 }}>
                    <FileBadge ext={selectedDoc.ext} small />
                    <span className="kb-detail-eyebrow-text">{selectedDoc.category || t2('未分类', 'Uncategorized')}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 0 }}>
                    <StarButton starred={selectedDoc.starred} onClick={() => void patchDoc(selectedDoc.id, { starred: !selectedDoc.starred })} />
                    <button type="button" className="kb-icon-btn" title={t2('重命名', 'Rename')} onClick={() => void renameDoc(selectedDoc)}><Edit3 /></button>
                  </div>
                </div>
                <div className="kb-detail-title" title={selectedDoc.name}>{selectedDoc.name}</div>
                <div className="kb-detail-actions">
                  <button type="button" className="kb-btn sm" onClick={() => setReaderDocId(selectedDoc.id)}><Maximize2 />{t2('全屏阅读', 'Full screen')}</button>
                  <button type="button" className="kb-btn sm" onClick={() => void exportDocs([selectedDoc.id])}><Download />{t2('导出', 'Export')}</button>
                  <button type="button" className="kb-btn sm" onClick={() => void openFile(selectedDoc.id)}><ExternalLink />{t2('系统打开', 'Open')}</button>
                  {selectedDoc.sourceMail && <button type="button" className="kb-btn sm" onClick={() => void openSourceMail(selectedDoc.sourceMail!.messageId)}><Mail />{t2('原邮件', 'Source mail')}</button>}
                </div>
              </div>
              <div className="kb-tabs">
                <button type="button" className={`kb-tab${detailTab === 'preview' ? ' active' : ''}`} onClick={() => setDetailTab('preview')}>{t2('内容预览', 'Preview')}</button>
                <button type="button" className={`kb-tab${detailTab === 'info' ? ' active' : ''}`} onClick={() => setDetailTab('info')}>{t2('备注与信息', 'Notes & info')}</button>
              </div>
              {detailTab === 'preview' ? (
                <div className="kb-preview-wrap">
                  <DocPreviewRenderer doc={selectedDoc} zoom={previewZoom} mode={previewMode} setMode={setPreviewMode} />
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 2px 0', fontSize: 11, color: 'var(--kb-faint)', flex: 'none' }}>
                    <span>{formatBytes(selectedDoc.size)} · {formatDate(selectedDoc.updatedAt, zh)}</span>
                    <span className="kb-zoom-controls">
                      <button type="button" className="kb-zoom-btn" title="缩小预览" onClick={() => setPreviewZoom(z => Math.max(0.6, Number((z - 0.1).toFixed(2))))}>−</button>
                      <button type="button" className="kb-zoom-value" title="重置缩放" onClick={() => setPreviewZoom(1)}>{Math.round(previewZoom * 100)}%</button>
                      <button type="button" className="kb-zoom-btn" title="放大预览" onClick={() => setPreviewZoom(z => Math.min(2, Number((z + 0.1).toFixed(2))))}>＋</button>
                    </span>
                  </div>
                </div>
              ) : (
                <DocInfoPanel doc={selectedDoc} categories={categories} onPatch={patchDoc} onRename={() => void renameDoc(selectedDoc)} />
              )}
            </>
          ) : (
            <div className="kb-empty">
              <div className="kb-empty-icon"><FileText /></div>
              <h3>{t2('未选择文档', 'No document selected')}</h3>
              <p>{t2('点击中间列表中的任意文档，在此查看内容预览与详细信息。', 'Select a document in the list to preview its content and details.')}</p>
            </div>
          )}
        </div>
        )}

        {dropActive && (
          <div className="kb-drop-overlay">
            <div className="kb-drop-box">
              <Upload />
              <h4>{dropTargetCat ? t2(`松开鼠标，导入到「${dropTargetCat}」`, `Drop to import into "${dropTargetCat}"`) : t2('松开鼠标，导入到知识库', 'Drop files to import into Library')}</h4>
              <p>{t2('支持 PDF、Word、Excel、PPT、Markdown、TXT、CSV、JSON、HTML · 原格式保存在本机', 'PDF, Word, Excel, PowerPoint, Markdown, TXT, CSV, JSON, HTML · Original format kept locally')}</p>
            </div>
          </div>
        )}
      </div>

      {dropFiles && (
        <ImportDropModal
          files={dropFiles}
          categories={categories}
          initialCategory={dropCategory}
          onClose={() => setDropFiles(null)}
          onDone={applyImportResult}
        />
      )}
      {noteModalOpen && (
        <NewNoteModal
          categories={categories}
          initialCategory={currentCategoryName}
          onClose={() => setNoteModalOpen(false)}
          onCreated={async doc => {
            await refresh()
            setScopeFilter('all')
            setCategoryFilter(null)
            setTagFilter(null)
            setTypeFilter('all')
            setQuery('')
            setSelectedId(doc.id)
            toast('success', t2('笔记已创建', 'Note created'))
          }}
        />
      )}
      {readerDoc && (
        <FullscreenReader
          doc={readerDoc}
          categories={categories}
          onClose={() => setReaderDocId(undefined)}
          onPatch={patchDoc}
          onExport={id => void exportDocs([id])}
          onOpenFile={id => void openFile(id)}
          onRename={() => void renameDoc(readerDoc)}
        />
      )}
    </div>
  )
}
