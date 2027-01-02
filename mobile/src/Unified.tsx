import { page, merge, NextPage, windowDays } from './sync'
import { useEffect, useRef, useState } from 'react'
import { Brand } from './Brands'
import { ChevronRight, RefreshCw, Search, Star, WifiOff, X } from 'lucide-react'
import { when, matches, type Letter } from './data'
import { Avatar } from './Mail'

type Result = { cursor?: string; list: Letter[]; error?: string; busy?: boolean }
export type Session = {
  sources: Record<string, Result>
  query: string
  filter: number
  account: string
  top: number
}
export function freshSession(): Session {
  return { sources: {}, query: '', filter: 0, account: '', top: 0 }
}
export type Transfer = { email: string; list: Letter[]; id: string; cursor?: string }
export function Unified({
  accounts,
  aliases,
  session,
  open,
}: {
  accounts: string[]
  aliases: Record<string, string>
  session: Session
  open: (to: Transfer) => void
}) {
  const [snap, setSnap] = useState({ ...session.sources })
  const [query, find] = useState(session.query)
  const [filter, set] = useState(session.filter)
  const [account, select] = useState(session.account)
  const scroll = useRef<HTMLDivElement>(null)
  const alive = useRef(false)
  function save(email: string, result: Result) {
    if (!alive.current) return
    session.sources[email] = result
    setSnap({ ...session.sources })
  }
  async function load(emails: string[], older = false) {
    for (const a of emails)
      save(a, { ...session.sources[a], list: session.sources[a]?.list || [], busy: true })
    await Promise.all(
      emails.map(async (a) => {
        if (!alive.current) return
        try {
          const prev = session.sources[a]
          const result = await page('overview', { email: a, cursor: older ? prev.cursor : '' })
          save(a, { list: older ? merge(prev.list, result.list) : result.list, cursor: result.cursor })
        } catch (e) {
          save(a, { list: session.sources[a]?.list || [], error: (e as Error).message })
        }
      }),
    )
  }
  useEffect(() => {
    alive.current = true
    if (scroll.current) scroll.current.scrollTop = session.top
    void load(accounts.filter((a) => !session.sources[a] || session.sources[a].busy))
    return () => {
      alive.current = false
    }
  }, [])
  const sources = account ? [account] : accounts
  const rows = sources
    .flatMap((a) => (snap[a]?.list || []).map((m) => ({ a, m })))
    .filter(
      ({ m }) =>
        (!filter || (filter === 1 ? m.unread : m.star)) &&
        (matches(m, query) || m.files.some((f) => f.name.toLowerCase().includes(query.toLowerCase().trim()))),
    )
    .sort((a, b) => b.m.date - a.m.date)
  const busy = accounts.some((a) => snap[a]?.busy)
  return (
    <div className="unified">
      <div className="hub-search">
        <Search />
        <input
          placeholder="搜索所有邮箱"
          value={query}
          onChange={(e) => {
            session.query = e.target.value
            find(e.target.value)
            scroll.current?.scrollTo(0, 0)
          }}
        />
        {query && (
          <button
            aria-label="清除查询"
            onClick={() => {
              session.query = ''
              find('')
            }}
          >
            <X />
          </button>
        )}
      </div>
      <div className="hub-controls">
        <select
          value={account}
          aria-label="选择收件账号"
          onChange={(e) => {
            session.account = e.target.value
            select(e.target.value)
            scroll.current?.scrollTo(0, 0)
          }}
        >
          <option value="">全部账号 · {accounts.length}</option>
          {accounts.map((a) => (
            <option key={a} value={a}>
              {aliases[a] ? aliases[a] + ' · ' : ''}
              {a}
            </option>
          ))}
        </select>
        {['全部', '未读', '星标'].map((v, i) => (
          <button
            key={v}
            aria-pressed={i === filter}
            onClick={() => {
              session.filter = i
              set(i)
              scroll.current?.scrollTo(0, 0)
            }}
          >
            {v}
          </button>
        ))}
        <button disabled={busy} aria-label="刷新所有邮箱" onClick={() => load(accounts)}>
          <RefreshCw className={busy ? 'spin' : ''} />
        </button>
      </div>
      <div className="scroll" ref={scroll}>
        {sources.map(
          (a) =>
            snap[a]?.error && (
              <button className="hub-issue" key={a} disabled={busy} onClick={() => load([a])}>
                <WifiOff />
                <span>
                  {a}
                  <small>
                    {snap[a].error}
                    {snap[a].list.length ? ' · 显示上次结果' : ''}
                  </small>
                </span>
                重试
              </button>
            ),
        )}
        <p>
          {busy
            ? '正在读取 ' +
              accounts.filter((a) => !snap[a]?.busy).length +
              ' / ' +
              accounts.length +
              ' 个邮箱'
            : rows.length + ' 封 · ' + (windowDays() ? '近 ' + windowDays() + ' 天' : '全部历史')}
        </p>
        {rows.map(({ a, m }) => (
          <button
            key={a + '/' + m.id}
            className={'brief-email hub-item ' + (m.unread ? 'new-mail' : '')}
            onClick={() => {
              session.top = scroll.current?.scrollTop || 0
              open({ email: a, id: m.id, list: snap[a].list, cursor: snap[a].cursor })
            }}
          >
            <Avatar m={m} />
            <span>
              <small>
                {m.name}
                <time>{when(m.date)}</time>
              </small>
              <b>{m.subject}</b>
              <em>
                <Brand email={a} />
                {aliases[a] || a}
              </em>
            </span>
            {m.star ? <Star className="gold" /> : <ChevronRight />}
          </button>
        ))}
        {sources.some((a) => snap[a]?.cursor) && (
          <NextPage
            paused={busy}
            load={() =>
              void load(
                sources.filter((a) => snap[a]?.cursor),
                true,
              )
            }
          />
        )}
        {!rows.length && !busy && <div className="empty">没有匹配的邮件</div>}
      </div>
    </div>
  )
}
