import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, Check, FileText, Loader2, Search, X } from 'lucide-react'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { KbDocPreview, KbDocument } from '../../../shared/types'
import { MarkdownContent, isMarkdownName, htmlPreviewDocument } from './ui/MarkdownContent'

export interface KbRefFile {
  id: string
  name: string
  text: string
  ext: string
  size: number
  category?: string
}

type EnrichedDoc = KbDocument & { text?: string; excerpt?: string }

function formatSize(bytes: number): string {
  if (!bytes) return '0 KB'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function PdfPreview({ base64 }: { base64: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const docRef = useRef<import('pdfjs-dist').PDFDocumentProxy | undefined>(undefined)
  const [page, setPage] = useState(1)
  const [count, setCount] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    let task: import('pdfjs-dist').PDFDocumentLoadingTask | undefined
    setPage(1)
    setCount(0)
    setError('')
    void (async () => {
      try {
        const binary = atob(base64)
        const bytes = new Uint8Array(binary.length)
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
        task = pdfjs.getDocument({ data: bytes, useSystemFonts: true })
        const doc = await task.promise
        if (cancelled) return
        docRef.current = doc
        setCount(doc.numPages)
      } catch (e) {
        if (!cancelled) setError(String(e))
      }
    })()
    return () => { cancelled = true; void task?.destroy() }
  }, [base64])

  useEffect(() => {
    if (!count || !docRef.current) return
    let alive = true
    void (async () => {
      try {
        const p = await docRef.current!.getPage(page)
        const canvas = canvasRef.current
        if (!canvas || !alive) return
        const base = p.getViewport({ scale: 1 })
        const vp = p.getViewport({ scale: Math.min(1.4, Math.max(0.5, 420 / base.width)) })
        canvas.width = vp.width
        canvas.height = vp.height
        await p.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport: vp }).promise
      } catch { /* page cancelled */ }
    })()
    return () => { alive = false }
  }, [page, count])

  return <div className="kbp-pdf">
    <div className="kbp-pdf-bar">
      <button type="button" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>‹</button>
      <span>{count ? `${page} / ${count}` : '…'}</span>
      <button type="button" disabled={page >= count} onClick={() => setPage(p => p + 1)}>›</button>
    </div>
    {error ? <div className="kbp-empty">{error}</div> : <canvas ref={canvasRef} />}
  </div>
}

export function KbDocMiniPreview({ doc }: { doc: EnrichedDoc | undefined }) {
  const [preview, setPreview] = useState<KbDocPreview>()
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    let alive = true
    setPreview(undefined)
    if (!doc) return
    setLoading(true)
    void window.onemail.kbPreview(doc.id)
      .then(p => { if (alive) setPreview(p) })
      .catch(() => {})
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [doc?.id])

  if (!doc) return <div className="kbp-empty">选择左侧文件可预览原格式内容</div>
  if (loading) return <div className="kbp-empty"><Loader2 size={18} className="kb-spin" /> 正在加载预览…</div>
  if (!preview) return <div className="kbp-empty">暂无预览</div>
  if (preview.kind === 'pdf') return <PdfPreview base64={preview.content} />
  if (preview.kind === 'document' || preview.kind === 'html') {
    return <iframe className="kbp-frame" sandbox="" srcDoc={preview.kind === 'html' ? htmlPreviewDocument(preview.content) : preview.content} title={doc.name} />
  }
  if (preview.kind === 'text' && (isMarkdownName(doc.name) || doc.ext === 'md' || doc.ext === 'markdown')) {
    return <div className="kbp-md"><MarkdownContent text={preview.content} /></div>
  }
  if (preview.kind === 'csv') {
    const lines = preview.content.split(/\r?\n/).filter(l => l.trim()).slice(0, 200)
    return <div className="kbp-csv-wrap"><table><tbody>
      {lines.map((line, i) => <tr key={i}>{line.split(/[,;]/).slice(0, 12).map((cell, j) => i === 0 ? <th key={j}>{cell.replace(/^"|"$/g, '')}</th> : <td key={j}>{cell.replace(/^"|"$/g, '')}</td>)}</tr>)}
    </tbody></table></div>
  }
  return <pre className="kbp-pre">{preview.content}</pre>
}

export function KbPickerModal({
  selectedIds,
  maxTotal,
  currentCount,
  onConfirm,
  onClose
}: {
  selectedIds: string[]
  maxTotal: number
  currentCount: number
  onConfirm: (files: KbRefFile[]) => void
  onClose: () => void
}) {
  const [docs, setDocs] = useState<EnrichedDoc[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [category, setCategory] = useState('all')
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<string[]>(selectedIds)
  const [activeId, setActiveId] = useState<string>()
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    void window.onemail.kbList().then(data => {
      if (!alive) return
      setDocs(data.docs)
      setCategories(data.categories.map(c => c.name))
      if (data.docs[0]) setActiveId(data.docs[0].id)
    }).finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return docs.filter(d => {
      if (category === '__none__' && d.category) return false
      if (category !== 'all' && category !== '__none__' && d.category !== category) return false
      if (!q) return true
      return (d.name + ' ' + (d.category || '') + ' ' + (d.tags || []).join(' ') + ' ' + (d.text || '')).toLowerCase().includes(q)
    })
  }, [docs, category, query])

  const activeDoc = useMemo(() => docs.find(d => d.id === activeId) || filtered[0], [docs, activeId, filtered])
  const isLocked = (id: string) => selectedIds.includes(id)
  const extraCount = chosen.filter(id => !selectedIds.includes(id)).length
  const totalAfter = currentCount + extraCount

  const toggle = (id: string) => {
    if (isLocked(id)) return
    setActiveId(id)
    setChosen(prev => {
      if (prev.includes(id)) return prev.filter(x => x !== id)
      if (currentCount + prev.filter(x => !selectedIds.includes(x)).length >= maxTotal) return prev
      return [...prev, id]
    })
  }

  return createPortal(
    <div className="kbp-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="kbp-modal" role="dialog" aria-modal="true" aria-label="选择知识库文件">
        <div className="kbp-head">
          <div className="kbp-title"><BookOpen size={18} /><b>从知识库选择文件</b><span>可同时选择多篇文档作为对话参考</span></div>
          <button type="button" className="kbp-icon-btn" title="关闭" onClick={onClose}><X size={17} /></button>
        </div>
        <div className="kbp-body">
          <div className="kbp-left">
            <div className="kbp-filters">
              <label className="kbp-search"><Search size={14} />
                <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索知识库文件名或正文内容…" />
              </label>
              <div className="kbp-cats">
                <button type="button" className={category === 'all' ? 'on' : ''} onClick={() => setCategory('all')}>全部</button>
                {categories.map(c => <button type="button" key={c} className={category === c ? 'on' : ''} onClick={() => setCategory(c)}>{c}</button>)}
                <button type="button" className={category === '__none__' ? 'on' : ''} onClick={() => setCategory('__none__')}>未分类</button>
              </div>
            </div>
            <div className="kbp-list">
              {loading ? <div className="kbp-empty"><Loader2 size={18} className="kb-spin" /></div> :
                filtered.map(doc => {
                  const locked = isLocked(doc.id)
                  const checked = chosen.includes(doc.id)
                  return <div key={doc.id} className={`kbp-item${activeDoc?.id === doc.id ? ' active' : ''}${checked ? ' checked' : ''}`}
                    onClick={() => { setActiveId(doc.id); toggle(doc.id) }}>
                    <span className={`kbp-check${checked ? ' on' : ''}`}>{checked && <Check size={12} />}</span>
                    <span className="kbp-badge">{doc.ext.toUpperCase()}</span>
                    <div className="kbp-item-text">
                      <b>{doc.name}</b>
                      <small>{[doc.category || '未分类', formatSize(doc.size), locked ? '已引用' : ''].filter(Boolean).join(' · ')}</small>
                    </div>
                  </div>
                })}
              {!loading && !filtered.length && <div className="kbp-empty"><FileText size={24} /><span>知识库中没有匹配的文件</span></div>}
            </div>
          </div>
          <div className="kbp-right">
            <div className="kbp-preview-head">
              {activeDoc ? <>
                <b title={activeDoc.name}>{activeDoc.name}</b>
                <small>{activeDoc.category || '未分类'} · {formatSize(activeDoc.size)}{activeDoc.wordCount ? ` · 约 ${activeDoc.wordCount} 字` : ''}</small>
              </> : <span>预览</span>}
            </div>
            <div className="kbp-preview-body"><KbDocMiniPreview doc={activeDoc} /></div>
          </div>
        </div>
        <div className="kbp-foot">
          <span className="kbp-count-hint">
            {totalAfter >= maxTotal ? `引用文件已达上限（${maxTotal} 个），部分未勾选文件不可再选` : `本次将引用 ${totalAfter} 个文件（最多 ${maxTotal} 个），每个文件取前 2 万字正文`}
          </span>
          <div className="kbp-foot-btns">
            <button type="button" className="kbp-btn" onClick={onClose}>取消</button>
            <button type="button" className="kbp-btn primary" disabled={!chosen.some(id => !selectedIds.includes(id))}
              onClick={() => {
                const picked = docs.filter(d => chosen.includes(d.id) && !selectedIds.includes(d.id)).map(d => ({
                  id: d.id,
                  name: d.name,
                  text: d.text || d.excerpt || '',
                  ext: d.ext,
                  size: d.size,
                  category: d.category
                }))
                onConfirm(picked)
                onClose()
              }}>添加所选 ({chosen.filter(id => !selectedIds.includes(id)).length})</button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}

export function KbRefPreviewModal({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  const doc = { id, name, ext: name.split('.').pop() || 'txt', size: 0, tags: [], category: '', sha256: '', note: '', starred: false, wordCount: 0, createdAt: 0, updatedAt: 0 } as KbDocument
  return createPortal(
    <div className="kbp-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="kbp-modal kbp-preview-modal" role="dialog" aria-modal="true" aria-label={name}>
        <div className="kbp-head">
          <div className="kbp-title"><BookOpen size={17} /><b>{name}</b><span>知识库原格式预览</span></div>
          <button type="button" className="kbp-icon-btn" title="关闭预览" onClick={onClose}><X size={17} /></button>
        </div>
        <div className="kbp-preview-only"><KbDocMiniPreview doc={doc} /></div>
      </div>
    </div>,
    document.body
  )
}
