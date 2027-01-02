import { page, merge, NextPage } from './sync'
import { useEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react'
import {
  Sunrise,
  Pin,
  Check,
  Clock3,
  ChevronDown,
  ChevronRight,
  FilePenLine,
  Folder,
  Inbox,
  Layers,
  Mail,
  MailOpen,
  Menu,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  SquarePen,
  Star,
  Trash2,
  TriangleAlert,
  UsersRound,
  X,
} from 'lucide-react'
import { MailBody } from './MailBody'
import { examples, DEMO, native, type Letter, when, sizeLabel } from './data'
import { Brand } from './Brands'
import { Avatar, BodySkeleton, FileIcon } from './Mail'

export type MailView = '收件箱' | '重要联系人' | '已置顶'
export type Location =
  | '所有邮箱'
  | '收件箱'
  | '未读邮件'
  | '星标邮件'
  | '重要联系人'
  | '已置顶'
  | '稍后处理'
  | '本机草稿'
  | '文件中心'
  | '添加邮箱'
  | '邮箱管理'
  | '收件箱偏好'
  | '今日简报'
export type Remote = { path: string; label: string; kind: string }

export function AppBar({
  title,
  account,
  unread,
  open,
  children,
}: {
  title: string
  account: string
  unread?: number
  open: () => void
  children?: ReactNode
}) {
  return (
    <header className="appbar">
      <button
        className="account-name"
        aria-label={'切换邮箱，' + account}
        aria-haspopup="dialog"
        onClick={open}
      >
        <Menu />
        <span>
          <b>
            {title}
            {!!unread && <em>{unread > 999 ? '999+' : unread}</em>}
          </b>
          <small>
            <span>{account}</span>
            <ChevronDown />
          </small>
        </span>
      </button>
      <i />
      {children}
    </header>
  )
}

const iconFor = (kind: string) =>
  kind === 'sent'
    ? Send
    : kind === 'trash'
      ? Trash2
      : kind === 'junk'
        ? TriangleAlert
        : kind === 'drafts'
          ? FilePenLine
          : Folder

export function MailDrawer({
  accounts,
  aliases,
  email,
  select,
  close,
  counts,
  active,
  navigate,
  folder,
  remote,
  update,
}: {
  accounts: string[]
  aliases: Record<string, string>
  email: string
  select: (a: string) => void
  close: () => void
  counts: Partial<Record<Location, number>>
  active: string
  navigate: (l: Location) => void
  folder: (f: Remote) => void
  remote?: Remote[]
  update: (r: Remote[]) => void
}) {
  const panel = useRef<HTMLElement>(null)
  const drag = useRef<{ x: number; y: number; axis?: boolean } | undefined>(undefined)
  const [error, fail] = useState('')
  const [loading, wait] = useState(false)
  const [expanded, expand] = useState(false)
  const [allAccounts, revealAll] = useState(false)
  const folderButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (expanded) folderButton.current?.scrollIntoView({ block: 'start' })
  }, [expanded, remote])
  async function fetchFolders() {
    fail('')
    wait(true)
    try {
      update(await native<Remote[]>('folders', { email }))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    panel.current?.focus({ preventScroll: true })
  }, [])
  function move(e: PointerEvent) {
    const p = drag.current
    if (!p) return
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y
    if (!p.axis) {
      if (Math.hypot(dx, dy) < 10) return
      if (dx >= 0 || -dx < Math.abs(dy) * 1.5) {
        drag.current = undefined
        return
      }
      p.axis = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    panel.current!.style.transition = 'none'
    panel.current!.style.transform = 'translateX(' + Math.min(0, dx) + 'px)'
  }
  function end(e: PointerEvent) {
    const p = drag.current
    drag.current = undefined
    if (!p?.axis) return
    panel.current!.style.transition = ''
    panel.current!.style.transform = ''
    if (e.type !== 'pointercancel' && e.clientX - p.x < -60) close()
  }
  function link(title: Location, icon: ReactNode) {
    return (
      <button
        className="drawer-link"
        key={title}
        aria-label={title}
        aria-current={active === title ? 'page' : undefined}
        onClick={() => navigate(title)}
      >
        {icon}
        <span>{title}</span>
        {counts[title] !== undefined && <small>{counts[title]}</small>}
      </button>
    )
  }
  const ordered = [email, ...[...accounts, ...(examples ? [DEMO] : [])].filter((a) => a !== email)]
  return (
    <div
      className="drawer-mask"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <aside
        tabIndex={-1}
        ref={panel}
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label="切换邮箱"
        onPointerDown={(e) => {
          if (e.isPrimary && e.button === 0) drag.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <div className="drawer-top">
          <h2>邮箱</h2>
          <i />
          <button aria-label="添加邮箱" onClick={() => navigate('添加邮箱')}>
            <Plus />
          </button>
          <button aria-label="关闭抽屉" onClick={close}>
            <X />
          </button>
        </div>
        <div className="scroll drawer-scroll">
          {accounts.length > 0 && link('所有邮箱', <Layers />)}
          {(allAccounts ? ordered : ordered.slice(0, 3)).map((a) => (
            <button className="drawer-account" key={a} aria-pressed={a === email} onClick={() => select(a)}>
              <Brand email={a} />
              <span>
                <b>{aliases[a] || (examples && a === DEMO ? '体验账号' : a.split('@')[0])}</b>
                <small>{examples && a === DEMO ? '仅演示 · 不会实际发信' : a}</small>
              </span>
              {a === email && <Check />}
            </button>
          ))}
          {ordered.length > 3 && (
            <button
              className="drawer-expand"
              aria-expanded={allAccounts}
              onClick={() => revealAll(!allAccounts)}
            >
              {allAccounts ? '收起账号' : '展开其余 ' + (ordered.length - 3) + ' 个账号'}
              <ChevronDown />
            </button>
          )}
          <div className="drawer-separator" />
          {link('收件箱', <Inbox />)}
          {link('未读邮件', <Mail />)}
          {link('星标邮件', <Star />)}
          {link('已置顶', <Pin />)}
          {link('重要联系人', <UsersRound />)}
          {link('稍后处理', <Clock3 />)}
          {link('本机草稿', <SquarePen />)}
          {link('文件中心', <Paperclip />)}
          {link('今日简报', <Sunrise />)}
          {(!examples || email !== DEMO) && (
            <>
              <div className="drawer-separator" />
              <button
                className="drawer-link"
                ref={folderButton}
                aria-expanded={expanded}
                onClick={() => {
                  if (!expanded && !remote && !loading) void fetchFolders()
                  expand(!expanded)
                }}
              >
                <Folder />
                <span>服务器文件夹</span>
                {expanded ? <ChevronDown /> : <ChevronRight />}
              </button>
              {expanded && (
                <div className="drawer-folders">
                  {!loading && !error && (
                    <button className="drawer-link" onClick={fetchFolders}>
                      <RefreshCw />
                      刷新目录
                    </button>
                  )}
                  {loading ? (
                    <p>正在读取文件夹…</p>
                  ) : error ? (
                    <button className="drawer-link" onClick={fetchFolders}>
                      <RefreshCw />
                      重试 · {error}
                    </button>
                  ) : remote?.length ? (
                    remote.map((f) => {
                      const Icon = iconFor(f.kind)
                      return (
                        <button className="drawer-link" key={f.path} onClick={() => folder(f)}>
                          <Icon />
                          <span>
                            {f.label}
                            {remote.some((other) => other !== f && other.label === f.label) && (
                              <small> · {f.path}</small>
                            )}
                          </span>
                          <ChevronRight />
                        </button>
                      )
                    })
                  ) : (
                    <p>没有其他可用文件夹</p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
        <div className="drawer-foot">
          <button onClick={() => navigate('邮箱管理')}>
            <Settings2 />
            邮箱管理
          </button>
          <button onClick={() => navigate('收件箱偏好')}>
            收件箱偏好
            <ChevronRight />
          </button>
        </div>
      </aside>
    </div>
  )
}

export type FolderSession = { cursor?: string; list?: Letter[]; limit: number; query: string; offset: number }
export function RemoteList({
  email,
  folder,
  session,
  open,
}: {
  email: string
  folder: Remote
  session: FolderSession
  open: (m: Letter) => void
}) {
  const [list, set] = useState(session.list)
  const [error, fail] = useState('')
  const [loading, wait] = useState(false)
  const [query, find] = useState(session.query)
  const area = useRef<HTMLDivElement>(null)
  async function load(n: number) {
    wait(true)
    fail('')
    try {
      const older = n > session.limit
      const result = await page('folderList', {
        email,
        folder: folder.path,
        cursor: older ? session.cursor : '',
      })
      const rows = older ? merge(list || [], result.list) : result.list
      session.cursor = result.cursor
      session.list = rows
      session.limit = n
      set(rows)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    if (!list) void load(30)
    else if (area.current) area.current.scrollTop = session.offset
  }, [])
  const filtered = list?.filter((m) =>
    [m.name, m.email, m.subject].some((s) => s.toLowerCase().includes(query.trim().toLowerCase())),
  )
  return (
    <div className="unified">
      <div className="hub-search">
        <input
          placeholder="搜索此文件夹"
          value={query}
          onChange={(e) => {
            session.query = e.target.value
            find(e.target.value)
          }}
        />
        <button aria-label="刷新文件夹" disabled={loading} onClick={() => load(session.limit)}>
          <RefreshCw className={loading ? 'spin' : ''} />
        </button>
      </div>
      <div className="scroll" ref={area}>
        <p>只读浏览 · {email}</p>
        {error && (
          <button className="warning" onClick={() => load(session.limit)}>
            {error} · 重试
          </button>
        )}
        {filtered?.map((m) => (
          <button
            className={'brief-email hub-item ' + (m.unread ? 'new-mail' : '')}
            key={m.id}
            onClick={() => {
              session.offset = area.current?.scrollTop || 0
              open(m)
            }}
          >
            <Avatar m={m} />
            <span>
              <small>
                {m.name}
                <time>{when(m.date)}</time>
              </small>
              <b>{m.subject}</b>
              <em>{m.email}</em>
            </span>
            {m.files.length ? <Paperclip /> : <ChevronRight />}
          </button>
        ))}
        {loading ? (
          <p>正在读取…</p>
        ) : !error && !filtered?.length ? (
          <div className="empty">
            <MailOpen />
            {query ? '无匹配邮件' : '文件夹为空'}
          </div>
        ) : null}
        {session.cursor && (
          <NextPage
            key={session.cursor}
            load={() => void load(session.limit + 30)}
            paused={loading || !!error}
          />
        )}
      </div>
    </div>
  )
}
export function RemoteLetter({ email, folder, item }: { email: string; folder: Remote; item: Letter }) {
  const [m, set] = useState(item)
  const [issue, fail] = useState('')
  const [loading, wait] = useState(false)
  const request = { email, folder: folder.path, id: item.id }
  async function load() {
    wait(true)
    fail('')
    try {
      const detail = await native<Pick<Letter, 'body' | 'files'>>('folderRead', request)
      set({ ...item, ...detail, body: detail.body || '暂无纯文本正文' })
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    void load()
  }, [])
  return (
    <div className="remote-letter">
      <small>
        {folder.label} · {email}
      </small>
      <h2>{item.subject}</h2>
      <div className="brief-email">
        <Avatar m={m} />
        <span>
          <b>{m.name}</b>
          <small>{m.email}</small>
        </span>
        <time>{when(m.date)}</time>
      </div>
      {issue && (m.body !== undefined || loading) && (
        <button className="warning" onClick={load}>
          {issue} · 重试
        </button>
      )}
      {m.body !== undefined ? (
        <MailBody m={m} />
      ) : (
        <BodySkeleton error={!loading ? issue || undefined : undefined} retry={() => void load()} />
      )}
      {m.files.map((f) => (
        <button
          className="row fileline"
          key={f.path}
          disabled={loading}
          onClick={async () => {
            wait(true)
            fail('')
            try {
              await native('folderDownload', { ...request, path: f.path, name: f.name })
            } catch (e) {
              fail((e as Error).message)
            } finally {
              wait(false)
            }
          }}
        >
          <FileIcon name={f.name} />
          <span>
            {f.name}
            <small>{sizeLabel(f.size)} · 保存到手机</small>
          </span>
          <ChevronRight />
        </button>
      ))}
    </div>
  )
}
