import { NextPage } from './sync'
import { useEffect, useState } from 'react'
import {
  ArrowDownWideNarrow,
  Bookmark,
  Check,
  Circle,
  FileText,
  FolderSearch,
  Image,
  Layers,
  Search,
  Send,
  Sheet,
  UsersRound,
  X,
  FileType2,
} from 'lucide-react'
import { type Letter, type FileItem, when, sizeLabel } from './data'

const kinds = [
  { title: '文档', icon: FileText, color: '#4788ec', pattern: /\.(docx?|txt|md|rtf|odt|wps)$/i },
  { title: '表格', icon: Sheet, color: '#24aa85', pattern: /\.(xlsx?|csv|numbers|et|ods)$/i },
  { title: 'PDF', icon: FileType2, color: '#f16857', pattern: /\.pdf$/i },
  { title: '图片', icon: Image, color: '#9371df', pattern: /\.(png|jpe?g|webp|heic|gif|bmp|svg|avif)$/i },
  { title: '其他', icon: Layers, color: '#ed9c32', pattern: /.*/ },
]
export const fileKey = (m: Letter, f: FileItem) => m.id + '|' + f.path
export type Entry = { m: Letter; f: FileItem }
export function useFileView() {
  return {
    category: useState(''),
    section: useState(0),
    query: useState(''),
    sender: useState(''),
    big: useState(false),
    panel: useState<'people' | 'review' | ''>(''),
  }
}
type Props = {
  view: ReturnType<typeof useFileView>
  warning: React.ReactNode

  mails: Letter[]
  attach: (m: Letter, f: FileItem) => void
  recent: string[]
  favorites: string[]
  favorite: (key: string) => void
  select: boolean
  done: () => void
  send: (entries: Entry[]) => void
  paging?: boolean
  more?: () => void
  busy: boolean
}
export function FileCenter({
  view,
  warning,
  mails,
  attach,
  recent,
  favorites,
  favorite,
  select,
  done,
  send,
  more,
  paging,
  busy,
}: Props) {
  const {
    category: [kind, category],
    section: [tab, show],
    query: [query, find],
    sender: [sender, person],
    big: [big, bySize],
    panel: [panel, setPanel],
  } = view
  const people = panel === 'people'
  const choose = (open: boolean) => setPanel(open ? 'people' : '')
  function reset() {
    category('')
    person('')
    find('')
    choose(false)
  }

  const [ids, pick] = useState<string[]>([])
  useEffect(() => {
    if (!select) pick([])
  }, [select])
  const all = mails.flatMap((m) =>
    m.files.map((f) => ({ m, f, id: fileKey(m, f), type: kinds.find((k) => k.pattern.test(f.name))! })),
  )
  const indexed = new Map(all.map((x) => [x.id, x]))
  const chosen = ids.flatMap((id) => indexed.get(id) || [])
  const review = panel === 'review' && select

  const total = chosen.reduce((n, { f }) => n + Math.max(0, f.size), 0)
  const index = tab === 1 ? recent : favorites
  const contacts = [...new Map(all.map((x) => [x.m.email, x.m])).values()]
  const match = all.filter(
    ({ m, f, id }) =>
      (!tab || index.includes(id)) &&
      (!sender || sender === m.email) &&
      [m.subject, m.name, m.email, f.name].some((v) => v.toLowerCase().includes(query.trim().toLowerCase())),
  )
  const rows = match
    .filter((x) => !kind || x.type.title === kind)
    .sort((a, b) =>
      big ? b.f.size - a.f.size : tab ? index.indexOf(a.id) - index.indexOf(b.id) : b.m.date - a.m.date,
    )
  function toggle(id: string) {
    const next = chosen.map((x) => x.id)
    if (review && next.length === 1) setPanel('')
    pick(next.includes(id) ? next.filter((k) => k !== id) : [...next, id])
  }
  const filtered = !!(kind || sender || query)
  return (
    <div className="files-center">
      {warning}
      <div className="file-search">
        <Search />
        <input value={query} onChange={(e) => find(e.target.value)} placeholder="搜索文件、发件人或主题" />
        {query && (
          <button aria-label="清空文件搜索" onClick={() => find('')}>
            <X />
          </button>
        )}
        <button
          aria-label="筛选发件人"
          aria-expanded={people}
          aria-pressed={!!sender}
          onClick={() => choose(!people)}
        >
          <UsersRound />
        </button>
      </div>
      {people && (
        <div className="file-people">
          <button
            onClick={() => {
              person('')
              choose(false)
            }}
          >
            全部发件人{!sender && <Check />}
          </button>
          {contacts.map((m) => (
            <button
              key={m.email}
              onClick={() => {
                person(m.email)
                choose(false)
              }}
            >
              <span>
                {m.name}
                <small>{m.email}</small>
              </span>
              {m.email === sender && <Check />}
            </button>
          ))}
        </div>
      )}
      {sender && (
        <button className="file-person" onClick={() => person('')}>
          {contacts.find((m) => m.email === sender)?.name || sender}
          <X />
        </button>
      )}
      <div className="file-types">
        {kinds.map(({ title, icon: Icon, color }) => (
          <button
            key={title}
            aria-label={title}
            aria-pressed={kind === title}
            onClick={() => category(kind === title ? '' : title)}
          >
            <span style={{ color }}>
              <Icon />
            </span>
            {title}
            <small>{match.filter((x) => x.type.title === title).length}</small>
          </button>
        ))}
      </div>
      <div className="file-tabs">
        {['全部附件', '最近查看', '收藏'].map((title, i) => (
          <button
            key={title}
            aria-pressed={tab === i}
            onClick={() => {
              show(i)
              bySize(false)
            }}
          >
            {title}
          </button>
        ))}
        <i />
        <button aria-label="切换文件排序" aria-pressed={big} onClick={() => bySize(!big)}>
          <ArrowDownWideNarrow />
          {big ? '大小' : '时间'}
        </button>
      </div>
      {select && (
        <div className="file-selection">
          {review && (
            <div className="picked-review">
              <strong>待发送的附件</strong>
              {chosen.map(({ id, m, f }) => (
                <div className="picked-item" key={id}>
                  <span>
                    {f.name}
                    <small>
                      {m.name} · {sizeLabel(f.size)}
                    </small>
                  </span>
                  <button aria-label={'移除 ' + f.name} onClick={() => toggle(id)}>
                    <X />
                  </button>
                </div>
              ))}
            </div>
          )}
          <button
            className="picked-count"
            disabled={!chosen.length}
            aria-expanded={review}
            onClick={() => setPanel(review ? '' : 'review')}
          >
            {review ? '收起清单' : '已选 ' + chosen.length + ' / 6'}
            <small>{sizeLabel(total)} · 上限 8 MB</small>
          </button>
          <button
            className="share-files"
            disabled={!chosen.length || total > 8388608}
            onClick={() => send(chosen)}
          >
            <Send />
            {total > 8388608 ? '超过 8 MB' : '发邮件'}
          </button>
          <button onClick={done}>取消</button>
        </div>
      )}
      {filtered && rows.length > 0 && (
        <div className="file-matches">
          <span>符合条件的附件 · {rows.length}</span>
          <button onClick={reset}>清除筛选</button>
        </div>
      )}
      {rows.map(({ m, f, id, type }) => {
        const saved = favorites.includes(id)
        return (
          <div className="fileline library-file" key={id}>
            <button
              aria-pressed={select ? ids.includes(id) : undefined}
              disabled={select && !ids.includes(id) && chosen.length >= 6}
              onClick={() => (select ? toggle(id) : attach(m, f))}
            >
              {select && (ids.includes(id) ? <Check className="picked" /> : <Circle />)}
              <span className="file-page" style={{ color: type.color }}>
                {f.name.includes('.') ? f.name.split('.').pop()?.slice(0, 4).toUpperCase() : 'FILE'}
              </span>
              <span className="file-info">
                <b>{f.name}</b>
                <small>
                  <span>{m.name}</span> · {when(m.date)} · {sizeLabel(f.size)}
                </small>
              </span>
            </button>
            {!select && (
              <button
                aria-label={(saved ? '取消收藏 ' : '收藏 ') + f.name}
                aria-pressed={saved}
                onClick={() => favorite(id)}
              >
                <Bookmark />
              </button>
            )}
          </div>
        )
      })}
      {!rows.length && (
        <div className="empty">
          <FolderSearch />
          {busy
            ? '正在同步附件…'
            : filtered
              ? '没有符合条件的附件'
              : tab === 1
                ? '打开过的附件会出现在这里'
                : tab === 2
                  ? '轻点文件右侧的书签即可收藏'
                  : '收件箱暂无附件'}
          {filtered && <button onClick={reset}>清除筛选</button>}
        </div>
      )}
      {more && !tab && <NextPage load={more} paused={!!paging || busy} label="加载更早附件" />}
      <p className="file-note">当前邮箱 · 已同步的收件箱附件</p>
    </div>
  )
}
