import { useState, useRef, useEffect, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BookOpen,
  FileText,
  Mail,
  SquarePen,
  Sheet,
  Code2,
  Plus,
  Columns2,
  Maximize2,
  Minimize2,
  Pin,
  X,
  RotateCcw,
  PanelRightClose,
  Paperclip,
  Trash2,
} from 'lucide-react'
import type { AgentSource } from '../../../shared/types'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import './agent-desk.css'

export type DeskTab = {
  id: string
  name: string
  kind: string
  text?: string
  html?: string
  source?: AgentSource
  quote?: string
  pinned?: boolean
  pdf?: Uint8Array
  versions?: string[]
  generated?: boolean
}
type State = { tabs: DeskTab[]; active: string; second: string; full: boolean; closed: DeskTab[]; refs: DeskTab[] }
const sessions = new Map<string, State>()
export function forgetDesk(key: string) {
  sessions.delete(key)
}
const empty = (): State => ({ tabs: [], active: '', second: '', full: false, closed: [], refs: [] })
export function useDesk(key: string) {
  const [, refresh] = useState(0)
  const state = sessions.get(key) || empty()
  function patch(values: Partial<State>) {
    sessions.set(key, { ...(sessions.get(key) || state), ...values })
    refresh((x) => x + 1)
  }
  function open(...items: DeskTab[]) {
    const old = sessions.get(key) || state
    const tabs = [...old.tabs]
    for (const tab of items) {
      const i = tabs.findIndex((x) => x.id === tab.id)
      if (i < 0) tabs.push(tab)
      else tabs[i] = { ...tab, pinned: tabs[i].pinned }
    }
    const active = items.at(-1)?.id || old.active
    patch({
      tabs,
      active,
      second: active === old.second ? old.active : old.second,
      closed: old.closed.filter((x) => !items.some((t) => t.id === x.id)),
    })
  }
  function close(id: string, discard = false) {
    const tab = state.tabs.find((x) => x.id === id)
    if (!tab) return
    const tabs = state.tabs.filter((x) => x !== tab)
    const active = state.active === id ? state.second || tabs.at(-1)?.id || '' : state.active
    patch({
      tabs,
      active,
      second: state.second === id || state.second === active ? '' : state.second,
      full: !!active && state.full,
      closed: discard ? state.closed : [tab, ...state.closed].slice(0, 8),
    })
  }
  function cite(tab: DeskTab) {
    const exists = state.refs.some((x) => x.id === tab.id)
    patch({ refs: exists ? state.refs.filter((x) => x.id !== tab.id) : [...state.refs, tab].slice(0, 4) })
  }
  return { ...state, open, close, patch, cite, hide: () => patch({ active: '', second: '', full: false }) }
}
type Desk = ReturnType<typeof useDesk>
const fence =
  /^\x60{3}(html|csv|markdown|md|json|text|xml|python|javascript|typescript|css|sql)[ \t]*\r?\n([\s\S]*?)^\x60{3}[ \t]*\r?$/gm
export function outputs(text: string, key: string) {
  const tabs: DeskTab[] = []
  const prose = text.replace(fence, (_, kind: string, body: string) => {
    const name =
      body.match(/<(?:title|h1)>([^<]{1,60})<\//i)?.[1] ||
      body.match(/^# (.{1,60})$/m)?.[1] ||
      'Output ' + (tabs.length + 1)
    tabs.push({ id: key + ':' + tabs.length, name: name + '.' + kind, kind, text: body.trim(), generated: true })
    return ''
  })
  return { tabs, prose: prose.trim() }
}
export async function importFiles() {
  const files = await window.onemail.importWorkspaceFiles()
  return files.map((f) => {
    const doc = document.createElement('template')
    doc.innerHTML = f.html || ''
    doc.content.querySelectorAll('style,script').forEach((x) => x.remove())
    doc.content.querySelectorAll('td,p,tr,h2').forEach((x) => x.append(' '))
    return {
      ...f,
      id: crypto.randomUUID(),
      kind: f.name.split('.').pop()!.toLowerCase(),
      text: f.text || doc.content.textContent || '',
    }
  })
}
function safePage(raw: string) {
  const template = document.createElement('template')
  template.innerHTML = raw
  template.content
    .querySelectorAll('script,meta,base,link,iframe,object,embed,form,template,svg a')
    .forEach((x) => x.remove())
  template.content.querySelectorAll('*').forEach((x) => {
    for (const attr of Array.from(x.attributes))
      if (/^(on|href|xlink:href|src|action|target)/i.test(attr.name)) x.removeAttribute(attr.name)
  })
  return (
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none';style-src 'unsafe-inline';base-uri 'none';form-action 'none'\"><style>body{font:14px/1.65 system-ui;margin:22px;overflow-wrap:anywhere}</style>" +
    template.innerHTML
  )
}
function csv(text: string) {
  const rows: string[][] = []
  let row: string[] = [],
    cell = '',
    quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = !quoted
    } else if (!quoted && (ch === ',' || ch === '\n')) {
      row.push(cell.replace(/\r$/, ''))
      cell = ''
      if (ch === '\n') {
        rows.push(row)
        row = []
      }
    } else cell += ch
  }
  row.push(cell)
  rows.push(row)
  return rows
}
function PdfPage({ data }: { data: Uint8Array }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [page, setPage] = useState(1)
  const [count, setCount] = useState(0)
  const [error, setError] = useState('')
  const [doc, setDoc] = useState<import('pdfjs-dist').PDFDocumentProxy>()
  useEffect(() => {
    let disposed = false
    let task: import('pdfjs-dist').PDFDocumentLoadingTask | undefined
    void import('pdfjs-dist')
      .then(async (pdf) => {
        if (disposed) return
        pdf.GlobalWorkerOptions.workerSrc = workerUrl
        task = pdf.getDocument({ data: new Uint8Array(data), useSystemFonts: true })
        const loaded = await task.promise
        if (!disposed) {
          setDoc(loaded)
          setCount(loaded.numPages)
        }
      })
      .catch((e) => {
        if (!disposed) setError(String(e))
      })
    return () => {
      disposed = true
      void task?.destroy()
    }
  }, [data])
  useEffect(() => {
    if (!doc) return
    let stopped = false
    let render: import('pdfjs-dist').RenderTask | undefined
    void doc
      .getPage(page)
      .then(async (p) => {
        const node = canvas.current
        if (stopped || !node) return
        const viewport = p.getViewport({ scale: 1600 / Math.max(...p.view.map(Math.abs), 1) })
        node.width = viewport.width
        node.height = viewport.height
        render = p.render({ canvas: node, viewport })
        await render.promise
      })
      .catch((e) => {
        if (!stopped) setError(String(e))
      })
    return () => {
      stopped = true
      render?.cancel()
    }
  }, [doc, page])
  return (
    <>
      <div className="desk-tools">
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
          ←
        </button>
        {page} / {count}
        <button disabled={page >= count} onClick={() => setPage(page + 1)}>
          →
        </button>
      </div>
      <div className="desk-scroll">
        {error}
        <canvas ref={canvas} style={{ width: '100%' }} />
      </div>
    </>
  )
}

function Resource({ tab, desk }: { tab: DeskTab; desk: Desk }) {
  const [source, setSource] = useState(false)
  const { i18n } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  const text = tab.text || ''
  const html = tab.html || (tab.kind === 'html' ? text : '')
  const rows = tab.kind === 'csv' && text.length < 100000 ? csv(text) : null
  const linked = desk.refs.some((x) => x.id === tab.id)
  function edit(value: string) {
    const next = { ...tab, text: value }
    desk.patch({
      tabs: desk.tabs.map((t) => (t === tab ? next : t)),
      refs: desk.refs.map((t) => (t.id === tab.id ? next : t)),
    })
  }
  return (
    <>
      <div className="desk-tools">
        <span title={tab.name}>{tab.name}</span>
        {!!tab.versions?.length && (
          <select
            aria-label={zh ? '版本' : 'Version'}
            value={tab.versions.length}
            onChange={(e) => {
              const history = [...tab.versions!, text]
              const value = history[Number(e.target.value)]
              desk.open({ ...tab, text: value, versions: history.slice(-10) })
              if (linked) desk.patch({ refs: desk.refs.map((t) => (t.id === tab.id ? { ...t, text: value } : t)) })
            }}
          >
            {[...tab.versions, text].map((_, i) => (
              <option key={i} value={i}>
                v{i + 1}
              </option>
            ))}
          </select>
        )}
        {(tab.pdf || html || rows) && (
          <button onClick={() => setSource(!source)}>
            {source ? (zh ? '预览' : 'Preview') : zh ? '文本' : 'Text'}
          </button>
        )}
        <button
          disabled={!text || (!linked && desk.refs.length >= 4)}
          title={zh ? '随提问发送至模型，最多 2 万字符' : 'Share up to 20k characters with the model'}
          onClick={() => desk.cite(tab)}
        >
          {linked ? (zh ? '取消引用' : 'Detach') : zh ? '引用' : 'Attach'}
        </button>
        <button
          onClick={() => {
            const a = document.createElement('a')
            a.href = URL.createObjectURL(
              new Blob([tab.pdf ? new Uint8Array(tab.pdf) : html ? safePage(html) : text], {
                type: tab.pdf ? 'application/pdf' : 'text/plain',
              }),
            )
            a.download = tab.name + (tab.html && tab.kind !== 'html' ? '.html' : '')
            a.click()
            setTimeout(() => URL.revokeObjectURL(a.href), 5000)
          }}
        >
          {zh ? '导出' : 'Export'}
        </button>
      </div>
      {!source && tab.pdf ? (
        <PdfPage data={tab.pdf} />
      ) : !source && html ? (
        <iframe title={tab.name} sandbox="" srcDoc={safePage(html)} />
      ) : !source && rows ? (
        <div className="desk-scroll">
          <table>
            <tbody>
              {rows.slice(0, 500).map((r, i) => (
                <tr key={i}>
                  {r.slice(0, 60).map((v, j) => (
                    <td key={j}>
                      <input
                        aria-label={i + 1 + ':' + (j + 1)}
                        value={v}
                        onChange={(e) => {
                          rows[i][j] = e.target.value
                          edit(
                            rows
                              .map((line) => line.map((x) => '"' + x.replaceAll('"', '""') + '"').join(','))
                              .join('\n'),
                          )
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 500 || rows.some((r) => r.length > 60) ? '… 500 × 60' : ''}
        </div>
      ) : (
        <textarea
          aria-label={tab.name}
          value={text}
          readOnly={tab.id.startsWith('kb:') || !!tab.html || tab.kind === 'pdf'}
          onChange={(e) => edit(e.target.value)}
        />
      )}
    </>
  )
}
const icons: Record<string, typeof FileText> = {
  mail: Mail,
  draft: SquarePen,
  csv: Sheet,
  xlsx: Sheet,
  html: Code2,
  library: BookOpen,
}
export function DeskPanel({
  desk,
  draft,
  mail,
  upload,
  library,
  storageKey,
}: {
  desk: Desk
  draft: ReactNode
  mail: (tab: DeskTab) => ReactNode
  upload: () => void
  library: () => void
  storageKey: string
}) {
  const { i18n } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  const [menu, setMenu] = useState(false)
  const drag = useRef('')
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    bar.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [desk.active])
  const active = desk.tabs.find((x) => x.id === desk.active)!
  const other = desk.tabs.find((x) => x.id === desk.second)
  const action = (name: string, icon: ReactNode, click: () => void) => (
    <button title={name} aria-label={name} onClick={click}>
      {icon}
    </button>
  )
  return (
    <div className={'desk' + (desk.full ? ' expanded' : '')}>
      <div className="desk-top">
        <div
          className="desk-tabs"
          ref={bar}
          onWheel={(e) => {
            if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY
          }}
        >
          {desk.tabs.map((tab) => {
            const Icon = tab.pinned ? Pin : icons[tab.kind] || FileText
            return (
              <div
                key={tab.id}
                draggable
                onDragStart={() => (drag.current = tab.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  const list = [...desk.tabs],
                    from = list.findIndex((x) => x.id === drag.current)
                  if (from < 0 || !!list[from].pinned !== !!tab.pinned) return
                  list.splice(list.indexOf(tab), 0, ...list.splice(from, 1))
                  desk.patch({ tabs: list })
                }}
                className={'desk-tab' + (tab === active ? ' current' : '')}
              >
                <button role="tab" aria-selected={tab === active} title={tab.name} onClick={() => desk.open(tab)}>
                  <Icon size={15} />
                  <span>{tab.name}</span>
                </button>
                {!tab.pinned && action(zh ? '关闭标签' : 'Close tab', <X size={13} />, () => desk.close(tab.id))}
              </div>
            )
          })}
        </div>
        {action(zh ? '打开内容' : 'Open', <Plus size={16} />, () => setMenu(!menu))}
        {desk.tabs.length > 1 &&
          action(zh ? '分屏对照' : 'Compare', <Columns2 size={15} />, () =>
            desk.patch({ second: other ? '' : desk.tabs.find((t) => t !== active)!.id, full: !other }),
          )}
        {action(zh ? '切换大小' : 'Resize', desk.full ? <Minimize2 size={15} /> : <Maximize2 size={15} />, () =>
          desk.patch({ full: !desk.full, second: '' }),
        )}
        {action(zh ? '收起工作区' : 'Hide workspace', <PanelRightClose size={16} />, desk.hide)}
      </div>
      {menu && (
        <div className="desk-menu" onClick={() => setMenu(false)}>
          <button onClick={upload}>
            <Paperclip size={15} />
            {zh ? '打开本地文件' : 'Open files'}
          </button>
          <button onClick={library}>
            <BookOpen size={15} />
            {zh ? '文档与知识库' : 'Library'}
          </button>
          <button
            onClick={() =>
              desk.open({ id: crypto.randomUUID(), kind: 'csv', name: 'Sheet.csv', text: 'A,B,C\n,,\n,,' })
            }
          >
            <Sheet size={15} />
            {zh ? '新建表格' : 'New sheet'}
          </button>
          <button
            onClick={() =>
              desk.patch({
                tabs: desk.tabs
                  .map((x) => (x === active ? { ...x, pinned: !x.pinned } : x))
                  .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned)),
              })
            }
          >
            <Pin size={15} />
            {active.pinned ? (zh ? '取消固定' : 'Unpin') : zh ? '固定当前标签' : 'Pin tab'}
          </button>
          {desk.closed[0] && (
            <button onClick={() => desk.open(desk.closed[0])}>
              <RotateCcw size={15} />
              {zh ? '恢复' : 'Restore'} · {desk.closed[0].name}
            </button>
          )}
        </div>
      )}
      <div className="desk-body">
        {[active, other].map(
          (t) =>
            t && (
              <div className="desk-pane" key={t.id}>
                {t.kind === 'draft' ? (
                  draft
                ) : t.source ? (
                  mail(t)
                ) : t.kind === 'library' ? (
                  <Library storageKey={storageKey} desk={desk} zh={zh} upload={upload} />
                ) : (
                  <Resource tab={t} desk={desk} />
                )}
              </div>
            ),
        )}
      </div>
    </div>
  )
}
function Library({
  storageKey,
  desk,
  zh,
  upload,
}: {
  storageKey: string
  desk: Desk
  zh: boolean
  upload: () => void
}) {
  const [query, setQuery] = useState('')
  const [docs, setDocs] = useState<DeskTab[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || '[]')
    } catch {
      return []
    }
  })
  const [error, setError] = useState(false)
  function save(next: DeskTab[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      setDocs(next)
      setError(false)
    } catch {
      setError(true)
    }
  }
  return (
    <div className="desk-scroll desk-library">
      <h3>{zh ? '文档与知识库' : 'Library'}</h3>
      <input
        placeholder={zh ? '搜索名称或正文' : 'Search text or title'}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <button onClick={upload}>
        <Paperclip size={15} />
        {zh ? '打开文件' : 'Open files'}
      </button>
      <p>
        {zh
          ? '当前会话 · 仅保存文本至此设备，引用后随问题发送'
          : 'Session · Save text locally. Attached text is shared with the model.'}
      </p>
      {desk.tabs
        .filter((t) => t.text && !t.id.startsWith('kb:'))
        .map((t) => (
          <div key={t.id}>
            <button onClick={() => desk.open(t)}>{t.name}</button>
            <button
              onClick={() =>
                save([
                  ...docs.filter((x) => x.id !== 'kb:' + t.id),
                  { name: t.name, text: t.text, kind: 'text', id: 'kb:' + t.id },
                ])
              }
            >
              {zh ? '存入知识库' : 'Save text'}
            </button>
          </div>
        ))}
      {error && <p role="alert">{zh ? '本地空间不足，保存失败' : 'Local storage full'}</p>}
      <h4>{zh ? '本地知识库' : 'Local knowledge'}</h4>
      {docs
        .filter((t) => (t.name + t.text).toLowerCase().includes(query.toLowerCase()))
        .map((t) => (
          <div key={t.id}>
            <button onClick={() => desk.open(t)}>{t.name}</button>
            <button
              onClick={() => desk.cite(t)}
              disabled={desk.refs.length >= 4 && !desk.refs.some((x) => x.id === t.id)}
            >
              {desk.refs.some((x) => x.id === t.id) ? '✓' : zh ? '引用' : 'Attach'}
            </button>
            <button aria-label={zh ? '移除' : 'Remove'} onClick={() => save(docs.filter((x) => x !== t))}>
              <Trash2 size={14} />
            </button>
          </div>
        ))}
    </div>
  )
}
