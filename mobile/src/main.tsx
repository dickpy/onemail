import { ReaderModel } from './Translate'
import { page, merge, warm, readBody, cached, forgetBodies, NextPage, SyncPreferences, daysKey } from './sync'
import { Tasks, Rules, TaskEditor, RuleEditor } from './Sections'
import { day, testRule, dueLabel } from './data'
import { useState, useRef, useEffect, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Mail,
  CircleCheck,
  Folder,
  Zap,
  UserRound,
  Search,
  LayoutGrid,
  Bookmark,
  Send,
  ChevronRight,
  ArrowLeft,
  Plus,
  RefreshCw,
  Palette,
  Check,
  Star,
  MailOpen,
  Settings2,
  Inbox,
  Download,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { Assistant } from './Assistant'
import {
  blank,
  DEMO,
  examples,
  initialMails,
  local,
  matches,
  native,
  type Channel,
  reply,
  type Letter,
  type Draft,
  type Task,
  type Rule,
  type Settings,
  type FileItem,
  type Theme,
} from './data'
import './style.css'
import './interaction.css'
import { Composer, Reader, FileIcon, hasDraft, useDraft } from './Mail'
import { sizeLabel } from './data'
import { ListChecks, PenLine, Hand, FileSearch, ArrowDown } from 'lucide-react'

import { AttachmentPreview } from './AttachmentPreview'
import { useGestures } from './gestures'
import { usePullRefresh } from './PullRefresh'
import {
  AccountRow,
  GestureEditor,
  ListSkeleton,
  MessageMenu,
  MessageRow,
  RenameAccount,
  type Pair,
  type Command,
} from './Inbox'
import './inbox.css'
import { Briefing, Daily, ReadingPrefs, LaterSheet, defaults, focusData, useClock, type Later } from './Focus'
import { Unified, freshSession, type Session, type Transfer } from './Unified'
import { Layers, BookOpen, Sunrise } from 'lucide-react'
import { useWriting, WritingSettings } from './Writing'
import { Feather } from 'lucide-react'
import './studio.css'
import { useFileView, FileCenter, fileKey, type Entry } from './FileCenter'
import {
  AppBar,
  MailDrawer,
  RemoteList,
  RemoteLetter,
  type Location,
  type Remote,
  type MailView,
  type FolderSession,
} from './Navigation'
import './navigation.css'
import { Updates, useUpdates } from './Updates'
import release from './release.json'
import { CloudDownload } from 'lucide-react'
import { Brand, MailBrands } from './Brands'
import { MailSetup, Models, ModelSetup } from './Connections'
import { FloatingMail, useMailScroll } from './FloatingMail'
const tabs = ['邮件', '待办', '文件', '自动化', '我'] as const
const icons = [Mail, CircleCheck, Folder, Zap, UserRound]
const fileKinds: Record<string, RegExp> = {
  PDF: /\.pdf$/i,
  表格: /\.(csv|xls[xmb]?|ods|numbers)$/i,
  文档: /\.(docx?|txt|rtf|md|odt|pages)$/i,
  演示: /\.(pptx?|key|odp)$/i,
  图片: /\.(png|jpe?g|gif|webp|heic|avif|bmp)$/i,
  压缩包: /\.(zip|rar|7z|tar|gz)$/i,
}
const filters = ['全部', '未读', '星标', '有附件']
const themes: Theme[] = ['云间', '晨杏', '松雾']
type Pane =
  | '文件夹'
  | '服务器邮件'
  | '邮件详情'
  | '写邮件'
  | '邮箱管理'
  | '添加邮箱'
  | '选择邮件'
  | '编辑待办'
  | '编辑规则'
  | '新建待办'
  | '新建规则'
  | '模型渠道'
  | '模型配置'
  | '收发设置'
  | '版本更新'
  | '外观主题'
  | '查看附件'
  | '筛选邮件'
  | '左滑操作'
  | '邮箱备注'
  | '今日简报'
  | '收件箱偏好'
  | '签名与常用回复'
  | '所有邮箱'
function useSaved<T>(key: string, init: T) {
  const [value, set] = useState<T>(() => local(key, init))
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value))
  }, [key, value])
  return [value, set] as const
}
type Criteria = { states: number[]; days: number; oldest: boolean }
const initialCriteria: Criteria = { states: [], days: 0, oldest: false }
function filterLetters(list: Letter[], criteria: Criteria) {
  const since = criteria.days ? Date.now() - criteria.days * 86400000 : 0
  const found = list.filter(
    (m) =>
      (!since || m.date >= since) &&
      criteria.states.every((i) => [true, m.unread, m.star, m.files.length > 0][i]),
  )
  return criteria.oldest ? found.reverse() : found
}
function FilterSheet({
  criteria,
  results,
  close,
  apply,
}: {
  criteria: Criteria
  results: Letter[]
  close: () => void
  apply: (c: Criteria) => void
}) {
  const [draft, set] = useState(criteria)
  const toggle = (i: number) =>
    set({
      ...draft,
      states: draft.states.includes(i) ? draft.states.filter((v) => v !== i) : [...draft.states, i],
    })
  return (
    <div className="scrim" onClick={close}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="筛选邮件"
        className="sheet criteria"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <button onClick={close}>取消</button>
          <h2>筛选邮件</h2>
          <button className="blue" onClick={() => set(initialCriteria)}>
            重置
          </button>
        </div>
        <h3>
          邮件状态 <small>同时满足所选条件</small>
        </h3>
        <div>
          {filters.slice(1).map((f, i) => (
            <button key={f} aria-pressed={draft.states.includes(i + 1)} onClick={() => toggle(i + 1)}>
              {f}
            </button>
          ))}
        </div>
        <h3>收件时间</h3>
        <div>
          {[0, 1, 7, 30].map((d, i) => (
            <button key={d} aria-pressed={draft.days === d} onClick={() => set({ ...draft, days: d })}>
              {['不限', '24 小时', '近 7 天', '近 30 天'][i]}
            </button>
          ))}
        </div>
        <h3>排列方式</h3>
        <div>
          {['最新优先', '最早优先'].map((label, i) => (
            <button
              key={label}
              aria-pressed={draft.oldest === !!i}
              onClick={() => set({ ...draft, oldest: !!i })}
            >
              {label}
            </button>
          ))}
        </div>
        <button className="primary" onClick={() => apply(draft)}>
          查看 {filterLetters(results, draft).length} 封邮件
        </button>
      </section>
    </div>
  )
}
function App() {
  const [config, change] = useState<Settings>({ accounts: [], model: '' })
  const [email, chooseMail] = useSaved('current', examples ? DEMO : '')
  const [connecting, lock] = useState(false)
  const [entry, setEntry] = useState<Transfer>()
  const [epoch, restart] = useState(0)
  const hub = useRef(freshSession())
  const updates = useUpdates()
  const [startTab, start] = useState(0)
  function select(next: string, destination = 0) {
    if (next === email) return
    start(destination)
    setEntry(undefined)
    hub.current = freshSession()
    chooseMail(next)
    say('')
  }
  function transfer(to: Transfer) {
    start(0)
    setEntry(to)
    chooseMail(to.email)
    say('')
    restart((n) => n + 1)
  }
  const [theme, setTheme] = useSaved<Theme>('theme', '云间')
  const [ready, setReady] = useState(!window.Onemail)
  const [toast, say] = useState('')
  const undoRef = useRef<(() => void) | undefined>(undefined)
  const timer = useRef<number>(0)
  function notify(s: string, undo?: () => void) {
    undoRef.current = undo
    say(s)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => say(''), 3200)
  }
  useEffect(() => {
    if (ready) window.Onemail?.ready?.()
  }, [ready])
  async function reload(preferred?: string) {
    if (!window.Onemail) return
    const result = await native<Settings>('settings')
    change(result)
    const key = preferred || email
    select(result.accounts.includes(key) ? key : examples ? DEMO : result.accounts[0] || '')
  }
  useEffect(() => {
    void reload()
      .catch((e) => notify(e.message))
      .finally(() => setReady(true))
  }, [])
  return (
    <main data-theme={theme}>
      {ready && (
        <MailBrands.Provider value={config.providers || {}}>
          {!examples && (!email || !config.accounts.includes(email)) ? (
            <section className="onboard-mail">
              <img src="/xiaoyou.png" alt="" width="78" height="78" />
              <h1>添加第一个邮箱</h1>
              <p>输入邮箱地址，自动匹配收发设置。</p>
              <MailSetup
                {...{ config, notify, busy: connecting, lock, reload }}
                existing=""
                close={() => {}}
              />
            </section>
          ) : (
            <Workspace
              key={email + ':' + epoch}
              hub={hub.current}
              {...{
                updates,
                startTab,
                entry,
                transfer,
                email,
                select,
                theme,
                setTheme,
                config,
                notify,
                reload,
              }}
            />
          )}
        </MailBrands.Provider>
      )}
      {toast && (
        <div role="status" className="toast">
          <span>{toast}</span>
          {undoRef.current && (
            <button
              onClick={() => {
                undoRef.current?.()
                say('')
              }}
            >
              撤销
            </button>
          )}
        </div>
      )}
    </main>
  )
}
type Props = {
  entry?: Transfer
  hub: Session
  transfer: (to: Transfer) => void
  email: string
  updates: ReturnType<typeof useUpdates>
  startTab: number
  select: (key: string, destination?: number) => void
  theme: Theme
  setTheme: (theme: Theme) => void
  config: Settings
  notify: (msg: string, undo?: () => void) => void
  reload: (preferred?: string) => Promise<void>
}
function Workspace({
  updates,
  startTab,
  entry,
  hub,
  transfer,
  email,
  select,
  theme,
  setTheme,
  config,
  notify,
  reload,
}: Props) {
  const demo = examples && email === DEMO
  const [mails, replace] = useState<Letter[]>(() =>
    demo ? local('demo', initialMails()) : entry?.list || [],
  )
  const [tasks, task] = useSaved<Task[]>(
    email + '-tasks',
    demo
      ? ['确认新版首页设计', '准备周五评审材料', '核对四月报价'].map((title, i) => ({
          title,
          id: String(i),
          source: String([0, 2, 4][i]),
          due: day(i),
          priority: i === 0,
          done: false,
        }))
      : [],
  )
  const [rules, rule] = useSaved<Rule[]>(
    email + '-rules',
    demo ? [{ id: '0', word: '报价', action: 'todo', enabled: true }] : [],
  )
  const [processed, record] = useSaved<string[]>(email + '-seen', [])
  const [tab, go] = useState<number>(startTab)
  const [drawer, openDrawer] = useState(false)
  const [mailView, destination] = useState<MailView>('收件箱')
  const [folder, setFolder] = useState<Remote>()
  const [remote, folders] = useState<Remote[]>()
  const [remoteItem, setRemoteItem] = useState<Letter>()
  const folderSession = useRef<FolderSession>({ limit: 30, query: '', offset: 0 })
  const [recent, remember] = useSaved<string[]>(email + '-recentFiles', [])
  const [favorites, starFile] = useSaved<string[]>(email + '-favoriteFiles', [])
  const fileView = useFileView()
  const [taskTab, setTaskTab] = useState(0)
  const editorHost = useRef<HTMLDivElement>(null)
  function leaveEditor() {
    if (editorHost.current?.querySelector('form.editor[data-dirty="true"]')) {
      confirmChange({
        title: '放弃未保存的修改？',
        detail: '选择取消可以继续编辑。',
        action: '放弃修改',
        proceed: close,
      })
    } else close()
  }
  const [selectFiles, chooseFiles] = useState(false)
  function favorite(key: string) {
    const saved = favorites.includes(key)
    const set = (on: boolean) =>
      starFile((old) => (on ? [key, ...old.filter((k) => k !== key)] : old.filter((k) => k !== key)))
    set(!saved)
    notify(saved ? '已取消收藏' : '已收藏到文件中心', () => set(saved))
  }
  function sendFiles(rows: Entry[]) {
    if (rows.reduce((n, { f }) => n + Math.max(f.size, 0), 0) > 8388608)
      return notify('附件合计不能超过 8 MB')
    compose({
      ...blank,
      body: '请查收附件。',
      subject: rows.length === 1 ? rows[0].f.name : '分享 ' + rows.length + ' 个附件',
      attachments: rows.map(({ m, f }) => ({
        name: f.name,
        size: f.size,
        source: { id: m.id, path: f.path },
      })),
    })
  }
  const [search, searching] = useState(false)
  const [inboxCriteria, setInboxCriteria] = useState<Criteria>(initialCriteria)
  const [searchCriteria, setSearchCriteria] = useState<Criteria>(initialCriteria)
  const criteria = search ? searchCriteria : inboxCriteria
  const setCriteria = search ? setSearchCriteria : setInboxCriteria
  const [kind, setKind] = useState('')
  const queryInput = useRef<HTMLInputElement>(null)
  function filterBy(i: number) {
    setCriteria({ ...initialCriteria, states: i ? [i] : [] })
  }
  const [area, areaTo] = useState('邮件')
  const [query, find] = useState('')
  const [pane, show] = useState<Pane>()
  const [decision, confirmChange] = useState<{
    title: string
    detail: string
    action: string
    proceed: () => void
  }>()
  const [id, pick] = useState('')
  const current = mails.find((m) => m.id === id)
  const [file, preview] = useState<FileItem>()
  const { draft, edit, ready: draftReady, status, persist } = useDraft(email, notify)
  const [multi, selectMode] = useState(false)
  const [ids, mark] = useState<string[]>([])
  const [days, saveDays] = useSaved(daysKey, 60)
  const [images, allowImages] = useSaved('external-images', false)
  const [cursor, setCursor] = useState(entry?.cursor || '')
  const [paging, setPaging] = useState(false)
  const [syncingList, setSyncingList] = useState(false)
  const syncing = useRef(false)
  const sequenceId = useRef(0)
  const [networkError, setError] = useState('')
  const [failedPage, failPage] = useState(false)
  const [bodyErrors, setBodyErrors] = useState<Record<string, string>>({})
  const [previewText, showText] = useState<string>()
  const previewRequest = useRef(0)
  const [history, trail] = useState<Pane[]>([])
  const [sequence, order] = useState<string[]>([])
  const index = sequence.indexOf(id)
  const scrollOffsets = useRef<number[]>([])
  const [pair, savePair] = useSaved<Pair>('swipe-actions', ['todo', 'read'])
  const [pins, setPins] = useSaved<string[]>(email + '-pins', [])
  const [aliases, setAliases] = useSaved<Record<string, string>>('mail-aliases', {})
  const [rename, setRename] = useState('')
  const [menu, menuFor] = useState<Letter>()
  const writing = useWriting(email)
  const [savedPrefs, savePrefs] = useSaved('display-prefs', defaults)
  const prefs = { ...defaults, ...savedPrefs }
  const [vip, setVip] = useSaved<string[]>(email + '-vip', [])
  const [later, reschedule] = useSaved<Later>(email + '-later', {})
  const now = useClock()
  const focus = focusData(mails, tasks, vip, pins, later, now)
  const [scheduling, schedule] = useState<Letter>()
  const [briefTab, briefOn] = useState(0)
  function showBrief(
    i = focus.due.some((t) => t.due! < day()) || (!focus.urgent.length && focus.due.length)
      ? 1
      : !focus.urgent.length && focus.waiting.length
        ? 2
        : 0,
  ) {
    briefOn(i)
    show('今日简报')
  }
  function changeTime(m: Letter, t: number) {
    const before = later[m.id]
    function write(time: number) {
      reschedule((prev) => {
        const next = { ...prev }
        if (time) next[m.id] = time
        else delete next[m.id]
        return next
      })
    }
    write(t)
    schedule(undefined)
    notify(t ? '已延后至 ' + dueLabel(t) : before > now ? '已移回收件箱' : '已完成跟进', () => write(before))
  }
  function toggleVip(address: string) {
    if (!address) return notify('发件人地址为空')
    const key = address.toLowerCase()
    const was = vip.includes(key)
    const toggle = (add: boolean) =>
      setVip((prev) => (add ? [...new Set([...prev, key])] : prev.filter((v) => v !== key)))
    toggle(!was)
    notify(was ? '已移除重要联系人' : '已设为重要联系人', () => toggle(was))
  }
  function showHub() {
    Object.assign(hub, freshSession())
    show('所有邮箱')
  }
  function revisitHub() {
    if (hub.sources[email]) hub.sources[email].list = mails
  }
  const [scope, setScope] = useState('不限')
  const [sender, setSender] = useState('')
  const beforeSearch = useRef(0)
  function resetLookup() {
    areaTo('邮件')
    setSearchCriteria(initialCriteria)
    setKind('')
    setScope('不限')
    setSender('')
    find('')
    home.current?.scrollTo(0, 0)
  }
  function clearSearch() {
    if (search)
      requestAnimationFrame(() => {
        home.current?.scrollTo(0, beforeSearch.current)
        browsing.reset(home.current?.scrollTop)
      })
    if (search) resetLookup()
    searching(false)
  }
  const [lastSync, setTime] = useState<number>()

  function switchTab(next: number) {
    if (next !== tab) {
      chooseFiles(false)
      fileView.panel[1]('')
    }
    scrollOffsets.current[tab] = home.current?.scrollTop || 0
    go(next)
    requestAnimationFrame(() => {
      home.current?.scrollTo(0, next === tab ? 0 : scrollOffsets.current[next] || 0)
      browsing.reset(home.current?.scrollTop)
    })
  }
  function finish() {
    selectMode(false)
    mark([])
  }
  function toggle(id: string) {
    mark((list) => (list.includes(id) ? list.filter((v) => v !== id) : [...list, id]))
  }
  function push(p: Pane) {
    if (pane) trail([...history, pane])
    show(p)
  }
  function dismiss() {
    trail([])
    show(undefined)
  }
  const chosen = new Set(ids)
  const picked = multi ? mails.filter((m) => chosen.has(m.id)) : []
  const allStarred = picked.length > 0 && picked.every((m) => m.star)
  async function bulk(field: 'star' | 'unread', value: boolean) {
    const changes = picked.filter((m) => m[field] !== value).map((m) => m.id)
    if (!changes.length) return
    if (!demo) await native('flag', { email, ids: changes, flag: field, value })
    const changed = new Set(changes)
    replace((all) => all.map((m) => (changed.has(m.id) ? { ...m, [field]: value } : m)))
    const action =
      field === 'star' ? (value ? '已加星标' : '已取消星标') : value ? '已标为未读' : '已标为已读'
    notify(changes.length + ' 封邮件' + action)
    finish()
  }
  function batchTodo() {
    const sources = new Set(tasks.map((t) => t.source))
    const add = picked
      .filter((m) => !sources.has(m.id))
      .map((m) => ({
        title: m.subject || '无主题',
        id: 'batch-' + m.id,
        source: m.id,
        done: false,
      }))
    if (add.length) task((prev) => [...add, ...prev])
    const created = new Set(add.map((t) => t.id))
    notify(
      add.length ? '已新增 ' + add.length + ' 件待办' : '所选邮件已在待办中',
      add.length ? () => task((prev) => prev.filter((t) => !created.has(t.id))) : undefined,
    )
    finish()
  }
  const [ai, open] = useState(false)
  const [context, setContext] = useState<Letter>()
  const [busy, wait] = useState(false)
  const [channel, editChannel] = useState<Channel>()
  const [editingEmail, configure] = useState('')
  const [connecting, lock] = useState(false)
  const connections = { config, notify, busy: connecting, lock, reload, close }
  const home = useRef<HTMLDivElement>(null)
  const mailList = tab === 0 && !multi && !search
  const browsing = useMailScroll(mailList && prefs.autoFold)
  const warmTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => clearTimeout(warmTimer.current), [])
  function prefetchVisible() {
    if (demo || tab !== 0 || multi || pane || ai || (search && area !== '邮件')) return
    clearTimeout(warmTimer.current)
    warmTimer.current = window.setTimeout(() => {
      const root = home.current
      if (!root) return
      const box = root.getBoundingClientRect()
      const first = [...root.querySelectorAll<HTMLElement>('[data-letter]')].find((el) => {
        const r = el.getBoundingClientRect()
        return r.bottom > box.top && r.top < box.bottom
      })
      if (!first) return
      const index = selected.findIndex((m) => m.id === first.dataset.letter)
      if (index >= 0) void warm(email, selected.slice(index, index + 8))
    }, 300)
  }
  useEffect(() => {
    prefetchVisible()
  }, [mails.length, tab, pane, ai, search, area])
  function toTop() {
    browsing.reset(home.current?.scrollTop)
    home.current?.scrollTo({
      top: 0,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  function quick(i: number) {
    if (!search && !filter && i) browsing.origin.current = home.current?.scrollTop || 0
    if (search) {
      setSearchCriteria((c) =>
        i
          ? { ...c, states: c.states.includes(i) ? c.states.filter((v) => v !== i) : [...c.states, i] }
          : initialCriteria,
      )
      home.current?.scrollTo(0, 0)
      return
    }
    filterBy(i)
    const scroll = !i && filter ? browsing.origin.current : 0
    browsing.reset(scroll)
    requestAnimationFrame(() => home.current?.scrollTo(0, scroll))
  }
  const pull = usePullRefresh(
    (tab === 0 || tab === 2) &&
      !ai &&
      !pane &&
      !drawer &&
      !multi &&
      !selectFiles &&
      !search &&
      !busy &&
      !syncingList,
    () => sync(),
  )
  const control = useGestures(ai, open, multi, (id) => {
    mark([id])
    selectMode(true)
  })
  useEffect(() => {
    control.reveal('')
  }, [pane, tab, ai, multi, menu, decision, drawer])
  const unread = mails.filter((m) => m.unread && !(later[m.id] > now)).length
  const term = query.trim().toLowerCase()
  const results = mails.filter((m) => {
    if (!search && later[m.id] > now) return false
    if (!search && mailView === '重要联系人' && !vip.includes(m.email.toLowerCase())) return false
    if (!search && mailView === '已置顶' && !pins.includes(m.id)) return false
    if (sender && m.email.toLowerCase() !== sender.toLowerCase()) return false
    if (!term && scope !== '附件名') return true
    const files = m.files.some(
      (f) => (!kind || fileKinds[kind].test(f.name)) && f.name.toLowerCase().includes(term),
    )
    if (scope === '附件名') return files
    if (scope === '发件人') return m.email.toLowerCase().includes(term) || m.name.toLowerCase().includes(term)
    if (scope === '主题') return m.subject.toLowerCase().includes(term)
    return matches(m, query) || files
  })
  const people = new Map<string, string>()
  if (search && scope === '发件人' && !sender) {
    for (const m of results) {
      if (m.email) people.set(m.email.toLowerCase(), m.name)
      if (people.size >= 6) break
    }
  }
  const pinnedIds = new Set(pins)
  const selected = filterLetters(results, criteria).sort(
    (a, b) =>
      Number(!!later[b.id] && later[b.id] <= now) - Number(!!later[a.id] && later[a.id] <= now) ||
      Number(pinnedIds.has(b.id)) - Number(pinnedIds.has(a.id)),
  )
  const bySource = new Map(tasks.filter((t) => t.source).map((t) => [t.source, t]))
  const advanced = criteria.states.length > 1 || !!criteria.days || criteria.oldest
  const filter = advanced ? -1 : criteria.states[0] || 0
  const [editingTask, editTask] = useState<Task>()
  const [editingRule, editRule] = useState<Rule>()
  function toggleTask(t: Task) {
    const change = (done: boolean) => task((prev) => prev.map((x) => (x.id === t.id ? { ...x, done } : x)))
    change(!t.done)
    notify(t.done ? '已恢复待办' : '已完成待办', () => change(t.done))
  }
  function saveTask(t: Task) {
    task((prev) =>
      prev.some((x) => x.id === t.id) ? prev.map((x) => (x.id === t.id ? t : x)) : [t, ...prev],
    )
    close()
  }
  function saveRule(r: Rule) {
    rule((prev) =>
      prev.some((x) => x.id === r.id) ? prev.map((x) => (x.id === r.id ? r : x)) : [r, ...prev],
    )
    close()
  }
  function removeTask(t: Task) {
    task((prev) => prev.filter((x) => x.id !== t.id))
    notify('已删除待办', () =>
      task((prev) =>
        prev.some((x) => x.id === t.id || (t.source && x.source === t.source)) ? prev : [t, ...prev],
      ),
    )
  }
  function removeRule(r: Rule) {
    rule((prev) => prev.filter((x) => x.id !== r.id))
    notify('已删除规则', () => rule((prev) => [r, ...prev]))
  }
  function close() {
    if (pane === '写邮件') {
      if (busy) return
      persist()
    }
    if (history.at(-1) === '所有邮箱') revisitHub()
    show(history[history.length - 1])
    trail(history.slice(0, -1))
  }
  function enter(m?: Letter) {
    dismiss()
    setContext(m)
    open(true)
  }
  const [suggestion, suggest] = useState('')
  function back() {
    if (drawer) openDrawer(false)
    else if (scheduling) schedule(undefined)
    else if (control.revealed) control.reveal('')
    else if (menu) menuFor(undefined)
    else if (decision) confirmChange(undefined)
    else if (pane === '邮件详情' && suggestion) suggest('')
    else if (pane && !connecting) leaveEditor()
    else if (connecting) return true
    else if (ai) open(false)
    else if (multi) finish()
    else if (tab === 2 && fileView.panel[0]) fileView.panel[1]('')
    else if (selectFiles) chooseFiles(false)
    else if (browsing.folded) browsing.reset(home.current?.scrollTop)
    else if (tab === 0 && search) {
      clearSearch()
    } else if (tab) switchTab(0)
    else if (mailView !== '收件箱') navigate('收件箱')
    else return false
    return true
  }
  useEffect(() => {
    if (pane === '写邮件') return
    window.mobileBack = back
    return () => {
      delete window.mobileBack
    }
  })
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && window.mobileBack?.()) e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  async function run(fn: () => Promise<void>) {
    if (busy) return
    wait(true)
    try {
      await fn()
    } catch (e) {
      notify((e as Error).message)
    } finally {
      wait(false)
    }
  }
  function patch(m: Letter, values: Partial<Letter>) {
    replace((list) => list.map((item) => (item.id === m.id ? { ...item, ...values } : item)))
  }
  async function flag(m: Letter, field: 'unread' | 'star', value = !m[field]) {
    patch(m, { [field]: value })
    if (!demo)
      try {
        await native('flag', { email, id: m.id, flag: field, value })
      } catch (e) {
        patch(m, { [field]: m[field] })
        notify((e as Error).message)
      }
  }
  async function apply(list: Letter[], active = rules, force = false) {
    const fresh = list.filter((m) => force || !processed.includes(m.id))
    const hit = (m: Letter, action: Rule['action']) =>
      active.some((r) => r.enabled && (r.action === action || r.action === 'both') && testRule(r, m))
    const stars = fresh.filter((m) => !m.star && hit(m, 'star')).map((m) => m.id)
    if (stars.length) {
      if (!demo) await native('flag', { email, ids: stars, flag: 'star', value: true })
      replace((prev) => prev.map((m) => (stars.includes(m.id) ? { ...m, star: true } : m)))
    }
    const added = fresh.filter((m) => hit(m, 'todo') && !tasks.some((t) => t.source === m.id))
    if (added.length)
      task((prev) => [
        ...added
          .filter((m) => !prev.some((t) => t.source === m.id))
          .map((m) => ({ id: 'auto' + m.id, title: m.subject, source: m.id, done: false })),
        ...prev,
      ])
    record([...new Set([...list.map((m) => m.id), ...processed])].slice(0, 300))
    if (force)
      notify('已检查 ' + list.length + ' 封，新增 ' + added.length + ' 件待办、' + stars.length + ' 个星标')
  }
  async function sync(older = false, range = days, reset = false) {
    if (demo) {
      await apply(mails)
      setTime(Date.now())
      return
    }
    if (syncing.current && !reset) return
    if (older && !cursor) return
    const request = ++sequenceId.current
    syncing.current = true
    setPaging(older)
    setSyncingList(!older)
    setError('')
    try {
      const retain = [
        ...new Set([
          ...Object.keys(later).sort((a, b) => later[a] - later[b]),
          ...pins,
          ...[...favorites, ...recent].map((k) => k.split('|')[0]),
        ]),
      ].slice(0, 100)
      const result = await page('sync', {
        email,
        days: range,
        cursor: older ? cursor : '',
        retain: older ? [] : retain,
      })
      if (request !== sequenceId.current) return
      const list = result.list
      const overlap = !reset && !older && !!result.cursor && mails.some((m) => m.id === result.cursor)
      replace((prev) => {
        if (older) return merge(prev, list)
        const byId = new Map(prev.map((m) => [m.id, m]))
        const fresh = list.map((m) => ({ ...byId.get(m.id), ...m }))
        return overlap ? merge(fresh, prev.slice(prev.findIndex((m) => m.id === result.cursor) + 1)) : fresh
      })
      setCursor(overlap ? cursor : result.cursor)
      void warm(email, list)
      if (!older) {
        setTime(Date.now())
        await apply(list.slice(0, result.count ?? list.length))
      }
    } catch (error) {
      if (request === sequenceId.current) {
        failPage(older)
        setError((error as Error).message || '加载失败')
      }
    } finally {
      if (request === sequenceId.current) {
        syncing.current = false
        setPaging(false)
        setSyncingList(false)
      }
    }
  }
  useEffect(() => {
    if (demo || pane || ai || multi || tab !== 0 || busy || search || (networkError && failedPage)) return
    const refresh = () => {
      if (!document.hidden && (home.current?.scrollTop || 0) < 60 && Date.now() - (lastSync || 0) > 45000)
        void sync()
    }
    const timer = window.setInterval(refresh, 90000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [
    demo,
    pane,
    ai,
    multi,
    tab,
    busy,
    lastSync,
    days,
    cursor,
    mails,
    rules,
    search,
    networkError,
    failedPage,
  ])
  useEffect(() => {
    if (entry && !demo) {
      const target = entry.list.find((m) => m.id === entry.id)
      if (target) {
        trail(['所有邮箱'])
        order(entry.list.map((m) => m.id))
        void read(target)
        return
      }
    }
    if (!demo) void sync()
  }, [])
  useEffect(() => {
    if (demo) localStorage.setItem('demo', JSON.stringify(mails))
  }, [mails])
  async function loadBody(m: Letter): Promise<{ mail?: Letter; error?: string }> {
    if (m.body !== undefined || demo) return { mail: m }
    setBodyErrors((prev) => {
      if (!(m.id in prev)) return prev
      const next = { ...prev }
      delete next[m.id]
      return next
    })
    try {
      const data = cached(email, m) || (await readBody(email, m))
      const values = {
        ...data,
        body: data.body || (data.html ? '' : '没有可显示的纯文本正文'),
        files: data.files || m.files || [],
      }
      patch(m, values)
      return { mail: { ...m, ...values } }
    } catch (e) {
      const message = (e as Error).message || '正文读取失败，请检查网络后重试'
      setBodyErrors((prev) => ({ ...prev, [m.id]: message }))
      return { error: message }
    }
  }
  async function read(m: Letter, forAI: boolean | 'reply' = false) {
    if (!forAI) {
      open(false)
      pick(m.id)
      show('邮件详情')
    }
    const result = await loadBody(m)
    if (!result.mail) {
      if (forAI) notify(result.error || '无法读取邮件正文')
      return
    }
    const loaded = result.mail
    if (forAI === 'reply') compose(reply(loaded))
    else if (forAI) enter(loaded)
    else if (loaded.unread) void flag(loaded, 'unread', false)
  }
  function view(m: Letter) {
    if (pane === '今日简报') trail(['今日简报'])
    if (pane === '查看附件') trail(history.at(-1) === '邮件详情' ? history.slice(0, -1) : [])
    if (pane === '今日简报') order((briefTab === 2 ? focus.waiting : focus.urgent).map((x) => x.id))
    else if (pane !== '邮件详情')
      order((tab === 0 && !ai && selected.some((a) => a.id === m.id) ? selected : mails).map((x) => x.id))
    void read(m)
  }
  function compose(next: Draft) {
    if (!draftReady) return notify('请稍候，正在读取草稿')
    function startReply() {
      edit(next)
      push('写邮件')
    }
    if (next.sourceId && draft.sourceId === next.sourceId && next.to === draft.to && !next.body)
      return push('写邮件')
    if (!hasDraft(draft)) return startReply()
    confirmChange({
      title: '替换当前草稿？',
      detail: '草稿「' + (draft.subject || draft.to || '无主题') + '」和已选附件将被替换。',
      action: next.attachments?.length ? '替换并写邮件' : '替换并编辑回复',
      proceed: startReply,
    })
  }
  function attach(m: Letter, f: FileItem) {
    const key = fileKey(m, f)
    remember((list) => [key, ...list.filter((v) => v !== key)].slice(0, 40))
    pick(m.id)
    previewRequest.current++
    preview(f)
    showText(undefined)
    push('查看附件')
  }
  function mailAction(m: Letter, cmd: Command) {
    menuFor(undefined)
    control.reveal('')
    const existing = bySource.get(m.id)
    switch (cmd) {
      case 'vip':
        toggleVip(m.email)
        return
      case 'later':
        if (later[m.id] && later[m.id] <= now) changeTime(m, 0)
        else schedule(m)
        return
      case 'more':
        menuFor(m)
        return
      case 'select':
        mark([m.id])
        selectMode(true)
        return
      case 'sender':
        if (!search) beforeSearch.current = home.current?.scrollTop || 0
        resetLookup()
        setSender(m.email)
        searching(true)
        home.current?.scrollTo(0, 0)
        return
      case 'ask':
      case 'reply':
        if (busy) return notify('正在处理邮件，请稍后再试')
        void read(m, cmd === 'ask' ? true : 'reply')
        return
      case 'read':
      case 'star': {
        if (busy) return notify('正在同步，请稍后再试')
        const field = cmd === 'read' ? 'unread' : 'star'
        void flag(m, field)
        return
      }
      case 'pin': {
        const was = pinnedIds.has(m.id)
        setPins((prev) => (was ? prev.filter((v) => v !== m.id) : [m.id, ...prev]))
        if (!was) home.current?.scrollTo(0, 0)
        notify(was ? '已取消置顶' : '已在本机置顶', () =>
          setPins((prev) => (was ? [...new Set([...prev, m.id])] : prev.filter((v) => v !== m.id))),
        )
        return
      }
      case 'todo':
        if (existing) {
          editTask(existing)
          show('编辑待办')
        } else addTask(m.subject, m.id)
    }
  }
  function removeAccount(a: string) {
    confirmChange({
      title: '从手机移除邮箱？',
      detail: a + ' 的本机草稿、待办和规则将一并删除。服务器上的邮件会保留。',
      action: '移除邮箱',
      proceed: () =>
        run(async () => {
          await native('remove', { email: a })
          forgetBodies(a)
          for (const suffix of [
            '-tasks',
            '-rules',
            '-seen',
            '-pins',
            '-vip',
            '-later',
            '-recentFiles',
            '-favoriteFiles',
          ])
            localStorage.removeItem(a + suffix)
          delete hub.sources[a]
          const next = { ...aliases }
          delete next[a]
          localStorage.setItem('mail-aliases', JSON.stringify(next))
          setAliases(next)
          await reload()
        }),
    })
  }
  function addTask(title: string, source?: string) {
    const id = String(Date.now())
    task([{ title, source, id, done: false }, ...tasks])
    notify('已加入待办', () => task((prev) => prev.filter((t) => t.id !== id)))
  }
  function row(icon: ReactNode, title: string, fn: () => void, info?: string) {
    return (
      <button className="row" onClick={fn}>
        {icon}
        <span>{title}</span>
        <small>{info}</small>
        <ChevronRight />
      </button>
    )
  }
  function empty(label: string) {
    return (
      <div className="empty">
        <Inbox />
        {label}
      </div>
    )
  }
  function navigate(to: Location) {
    openDrawer(false)
    switch (to) {
      case '所有邮箱':
        return showHub()
      case '稍后处理':
        return showBrief(2)
      case '今日简报':
        return showBrief()
      case '文件中心':
        return switchTab(2)
      case '本机草稿':
        if (!draftReady) return notify('正在读取草稿，请稍后再试')
        return show('写邮件')
      case '添加邮箱':
      case '邮箱管理':
      case '收件箱偏好':
        return show(to)
    }
    browsing.origin.current = 0
    clearSearch()
    destination(to === '重要联系人' || to === '已置顶' ? to : '收件箱')
    setInboxCriteria({ ...initialCriteria, states: to === '未读邮件' ? [1] : to === '星标邮件' ? [2] : [] })
    switchTab(0)
    requestAnimationFrame(() => home.current?.scrollTo(0, 0))
  }
  const account = aliases[email] || (demo ? '体验账号' : email)
  const normal = mailView === '收件箱'
  const heading = tab === 0 ? mailView : tab === 2 ? '文件中心' : tabs[tab]
  const inbox = mails.filter((m) => !(later[m.id] > now))
  const cross = search && tab === 0 && area !== '邮件'
  const hitText = (s: string) => s.toLowerCase().includes(term)
  const linked = !cross
    ? []
    : area === '待办'
      ? tasks
          .filter((t) => hitText(t.title))
          .map((t) =>
            row(
              <ListChecks />,
              t.title,
              () => {
                editTask(t)
                show('编辑待办')
              },
              t.done ? '已完成' : t.due || '未完成',
            ),
          )
      : area === '文件'
        ? mails.flatMap((m) =>
            m.files
              .filter((f) => hitText(f.name) || hitText(m.name) || hitText(m.subject))
              .map((f) => row(<FileSearch />, prefs.hide ? '查看附件' : f.name, () => attach(m, f), m.name)),
          )
        : area === '规则'
          ? rules
              .filter((r) => hitText(r.word))
              .map((r) =>
                row(
                  <SlidersHorizontal />,
                  r.word,
                  () => {
                    editRule(r)
                    show('编辑规则')
                  },
                  r.enabled ? '已开启' : '已暂停',
                ),
              )
          : hasDraft(draft) && [draft.subject, draft.to, draft.body].some(hitText)
            ? [row(<PenLine />, draft.subject || '无主题', () => show('写邮件'), '继续编辑')]
            : []
  const retrySync = networkError && (
    <button
      className="warning sync-retry"
      disabled={busy || paging || syncingList}
      onClick={() => void sync(failedPage)}
    >
      <RefreshCw />
      <span>
        {failedPage ? '更早邮件加载失败' : '同步失败'}
        <small>{networkError}</small>
      </span>
      重试
    </button>
  )
  useEffect(() => {
    if (!networkError || demo || pane || ai || busy || multi || selectFiles || !(tab === 0 || tab === 2))
      return
    const reconnect = () => {
      if (!document.hidden) void sync(failedPage)
    }
    window.addEventListener('online', reconnect)
    return () => window.removeEventListener('online', reconnect)
  })
  const screen = [
    <>
      {multi && (
        <div className="title selection-title">
          <h2>已选 {ids.length} 封</h2>
          <i />
          <button onClick={() => mark(ids.length === selected.length ? [] : selected.map((m) => m.id))}>
            {ids.length === selected.length ? '取消全选' : '全选'}
          </button>
          <button onClick={finish}>完成</button>
        </div>
      )}
      {!multi && !search && normal && prefs.digest && <Daily data={focus} open={() => showBrief()} />}
      {!multi && (
        <div className="filters">
          {filters.map((f, i) => (
            <button
              key={f}
              aria-pressed={search && i ? criteria.states.includes(i) : filter === i}
              disabled={multi}
              onClick={() => quick(i)}
            >
              {f}
            </button>
          ))}
          <i />
          <button
            aria-label="多选"
            onClick={() => {
              mark([])
              selectMode(true)
            }}
          >
            <ListChecks />
          </button>
          <button aria-label="筛选" aria-pressed={advanced} onClick={() => show('筛选邮件')}>
            <SlidersHorizontal />
          </button>
          <button disabled={busy || multi || syncingList} aria-label="刷新" onClick={() => void sync()}>
            <RefreshCw className={syncingList || busy ? 'spin' : ''} />
          </button>
        </div>
      )}
      {advanced && !multi && (!search || !!criteria.days || criteria.oldest) && (
        <button className="active-filter" aria-label="清除筛选" onClick={() => quick(0)}>
          {[
            ...criteria.states.map((i) => filters[i]),
            criteria.days ? '近 ' + criteria.days + ' 天' : '',
            criteria.oldest ? '最早优先' : '',
          ]
            .filter(Boolean)
            .join(' · ')}
          <i /> {selected.length} 封 <X />
        </button>
      )}
      {!failedPage && retrySync}
      {hasDraft(draft) && !multi && !search && (
        <button className="draft-return" onClick={() => show('写邮件')}>
          <PenLine />
          草稿<span>{draft.subject || draft.to || '继续写邮件'}</span>
          <ChevronRight />
        </button>
      )}
      {!multi && !search && normal && !prefs.digest && (
        <button className="focus-link" onClick={() => showBrief()}>
          <Sunrise />
          今日简报
          <i />
          {focus.waiting.length ? focus.waiting.length + ' 封稍后处理' : ''}
          <ChevronRight />
        </button>
      )}
      {selected.map((m) => (
        <MessageRow
          key={m.id}
          compact={prefs.compact}
          hidden={prefs.hide}
          highlight={search && tab === 0 && area === '邮件' ? query : ''}
          vip={vip.includes(m.email.toLowerCase())}
          due={!!later[m.id] && later[m.id] <= now}
          message={m}
          pinned={pinnedIds.has(m.id)}
          exists={bySource.has(m.id)}
          act={(cmd) => mailAction(m, cmd)}
          control={control}
          pair={pair}
          multi={multi}
          checked={chosen.has(m.id)}
          view={() => (multi ? toggle(m.id) : view(m))}
          attach={(f) => attach(m, f)}
        />
      ))}
      {!selected.length &&
        !networkError &&
        (search && !busy && !multi ? (
          <div className="lookup-empty">
            <Search size={24} />
            <strong>{cursor ? '已加载的邮件中暂无匹配' : '没有找到匹配的邮件'}</strong>
            {cursor && paging ? '正在查找更早的邮件…' : '试试减少筛选条件或更换关键词'}
            <button
              onClick={() => {
                resetLookup()
                queryInput.current?.focus()
              }}
            >
              重新搜索
            </button>
          </div>
        ) : !mails.length && syncingList ? (
          <ListSkeleton />
        ) : (
          empty(busy ? '同步中…' : '这里暂时没有邮件')
        ))}
      {failedPage && retrySync}
      {!demo && cursor && !networkError && (
        <NextPage
          key={cursor}
          load={() => void sync(true)}
          paused={busy || multi || paging || syncingList || !!pane || ai || !!networkError}
          label={paging ? '正在加载…' : '加载更早邮件'}
        />
      )}
      {!demo && !cursor && mails.length > 0 && !paging && (
        <p className="sync-range">
          {days ? '已到最近 ' + days + ' 天的末尾' : '已加载全部邮件'}{' '}
          <button className="blue" onClick={() => show('收件箱偏好')}>
            调整范围
          </button>
        </p>
      )}
      {lastSync && <p className="sync-time">更新于 {new Date(lastSync).toTimeString().slice(0, 5)}</p>}
    </>,
    <Tasks
      tab={taskTab}
      set={setTaskTab}
      items={tasks}
      mails={mails}
      toggle={toggleTask}
      view={view}
      remove={removeTask}
      edit={(t) => {
        editTask(t)
        show(t.id ? '编辑待办' : '新建待办')
      }}
    />,
    <FileCenter
      view={fileView}
      warning={retrySync}
      {...{ mails, attach, favorites, favorite, recent, busy }}
      select={selectFiles}
      done={() => chooseFiles(false)}
      send={sendFiles}
      more={
        !demo && cursor && !networkError && !pane && !ai && !drawer && !selectFiles && !syncingList
          ? () => void sync(true)
          : undefined
      }
      paging={paging}
    />,
    <Rules
      items={rules}
      mails={mails}
      save={rule}
      remove={removeRule}
      edit={(r) => {
        editRule(r)
        show(r.id ? '编辑规则' : '新建规则')
      }}
      apply={() => run(() => apply(mails, rules, true))}
    />,
    <>
      <div className="profile">
        <Brand email={email} />
        <div>
          <b>{aliases[email] || (demo ? '体验账号' : email.split('@')[0])}</b>
          <small>{demo ? '演示邮件 · 不会实际发信' : email}</small>
        </div>
      </div>
      <div className="overview">
        <button
          onClick={() => {
            navigate('未读邮件')
          }}
        >
          <b>{unread}</b>未读
        </button>
        <button onClick={() => switchTab(1)}>
          <b>{tasks.filter((t) => !t.done).length}</b>待办事项
        </button>
        <button onClick={() => switchTab(2)}>
          <b>{mails.reduce((n, m) => n + m.files.length, 0)}</b>邮件附件
        </button>
      </div>
      {row(<Mail />, '邮箱管理', () => show('邮箱管理'), config.accounts.length + ' 个账号')}
      {row(<BookOpen />, '收件箱偏好', () => show('收件箱偏好'), prefs.compact ? '紧凑' : '舒适')}
      {row(
        <Feather />,
        '签名与常用回复',
        () => show('签名与常用回复'),
        writing.saved?.signature ? '已设签名' : '',
      )}
      {row(<Hand />, '左滑操作', () => show('左滑操作'), '自定义')}
      {row(<Palette />, '外观主题', () => show('外观主题'), theme)}
      {row(<Settings2 />, '模型渠道', () => show('模型渠道'), config.model || '本地助手')}
      {row(
        <CloudDownload />,
        '版本更新',
        () => show('版本更新'),
        updates.offer?.available ? '有新版本 · ' + updates.offer.version : release.version,
      )}
      <p className="about">
        onemail · {release.version}
        <br />
        点左下角的小邮或向右滑进入助手，左滑返回。
      </p>
    </>,
  ][tab]
  const workspace = (
    <div className={'workspace' + (prefs.compact ? ' compact' : '')} {...control.handlers}>
      <div
        inert={drawer || !!pane || !!decision || !!menu || !!scheduling}
        aria-hidden={drawer || !!pane || !!decision || !!menu || !!scheduling}
        className={'slider ' + (ai ? 'in-ai' : '')}
      >
        <Assistant
          open={ai}
          context={context}
          email={email}
          accounts={demo ? [] : config.accounts}
          days={days}
          jump={(a, list, m) => {
            if (a === email && mails.some((x) => x.id === m.id)) view(m)
            else {
              const rows = merge(list, [m])
              hub.sources[a] = { list: rows }
              transfer({ email: a, list: rows, id: m.id })
            }
          }}
          setContext={setContext}
          model={config.model}
          identity={
            (config.active || '') + '|' + (config.channels?.find((c) => c.id === config.active)?.base || '')
          }
          configure={() => show('模型渠道')}
          {...{ mails, tasks, compose, notify }}
          choose={() => show('选择邮件')}
        />
        <section
          className={
            'screen regular' +
            (mailList ? ' mail-list' : '') +
            (browsing.folded ? ' browsing' : '') +
            (search && tab === 0 && !multi ? ' searching' : '')
          }
          aria-hidden={ai}
          aria-busy={syncingList || paging}
          inert={ai}
        >
          <i className={'sync-progress' + (syncingList ? ' on' : '')} aria-hidden="true" />
          <span className="sr-only" role="status">
            {syncingList ? '正在同步邮件…' : paging ? '正在加载更早邮件…' : ''}
          </span>
          {!multi && (
            <AppBar
              title={heading}
              account={account}
              open={() => openDrawer(true)}
              unread={
                tab === 0 && normal ? unread : tab === 1 ? tasks.filter((t) => !t.done).length : undefined
              }
            >
              {tab === 0 && (
                <>
                  {browsing.folded && (
                    <button aria-label="展开底部导航" onClick={() => browsing.reset(home.current?.scrollTop)}>
                      <LayoutGrid />
                    </button>
                  )}
                  <button
                    aria-label="搜索"
                    onClick={() => {
                      beforeSearch.current = home.current?.scrollTop || 0
                      searching(true)
                      home.current?.scrollTo(0, 0)
                    }}
                  >
                    <Search />
                  </button>
                </>
              )}
              {tab === 1 && (
                <button
                  className="bar-action"
                  onClick={() => {
                    editTask({ title: '', done: false, id: '' })
                    show('新建待办')
                  }}
                >
                  <Plus />
                  新增
                </button>
              )}
              {tab === 2 && (
                <button
                  className="bar-action"
                  onClick={() => {
                    fileView.panel[1]('')
                    chooseFiles(!selectFiles)
                  }}
                >
                  {selectFiles ? '完成' : '多选'}
                </button>
              )}
              {tab === 3 && (
                <button
                  className="bar-action"
                  onClick={() => {
                    editRule({ word: '', enabled: true, id: '', action: 'todo' })
                    show('新建规则')
                  }}
                >
                  <Plus />
                  新增
                </button>
              )}
              {tab === 4 && (
                <button aria-label="管理账号" onClick={() => show('邮箱管理')}>
                  <Settings2 />
                </button>
              )}
            </AppBar>
          )}
          {tab === 0 && search && !multi && (
            <div className="search-panel">
              <div className="search">
                <div className="mail-query">
                  <Search />
                  <input
                    ref={queryInput}
                    type="search"
                    enterKeyHint="search"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
                    }}
                    autoFocus={!sender}
                    placeholder={area === '邮件' ? '搜索发件人、主题' : '搜索' + area}
                    value={query}
                    onChange={(e) => {
                      find(e.target.value)
                      home.current?.scrollTo(0, 0)
                    }}
                  />
                  {query && (
                    <button
                      aria-label="清空搜索"
                      onClick={() => {
                        find('')
                        queryInput.current?.focus()
                        home.current?.scrollTo(0, 0)
                      }}
                    >
                      <X />
                    </button>
                  )}
                </div>
                <button onClick={clearSearch}>取消</button>
              </div>
              <div className="area-tabs">
                {['邮件', '文件', '待办', '草稿', '规则'].map((k) => (
                  <button
                    key={k}
                    aria-label={'搜索' + k}
                    aria-pressed={area === k}
                    onClick={() => {
                      areaTo(k)
                      home.current?.scrollTo(0, 0)
                    }}
                  >
                    {k}
                  </button>
                ))}
              </div>
              {!cross && (
                <>
                  <div className="search-types">
                    {['不限', '发件人', '主题', '附件名'].map((k) => (
                      <button
                        key={k}
                        aria-pressed={scope === k}
                        onClick={() => {
                          setKind('')
                          if (k === '发件人') setSender('')
                          setScope(k)
                          home.current?.scrollTo(0, 0)
                        }}
                      >
                        {k}
                      </button>
                    ))}
                    <i />
                    <small role="status">
                      {selected.length}
                      {cursor ? '+' : ''} 封
                    </small>
                  </div>
                  {sender && (
                    <div className="lookup-row">
                      <button
                        aria-pressed="true"
                        onClick={() => {
                          setSender('')
                          home.current?.scrollTo(0, 0)
                        }}
                      >
                        <span>来自 {sender}</span>
                        <X size={14} />
                      </button>
                    </div>
                  )}
                  {scope === '附件名' && (
                    <div className="lookup-row" aria-label="附件类型">
                      {Object.keys(fileKinds).map((k) => (
                        <button
                          key={k}
                          aria-pressed={kind === k}
                          onClick={() => {
                            setKind(kind === k ? '' : k)
                            home.current?.scrollTo(0, 0)
                          }}
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                  )}
                  {people.size > 0 && (
                    <div className="lookup-row">
                      {Array.from(people, ([address, name]) => (
                        <button
                          key={address}
                          onClick={() => {
                            setSender(address)
                            setScope('不限')
                            find('')
                            home.current?.scrollTo(0, 0)
                          }}
                        >
                          <span>
                            {name || address}
                            <small>{address}</small>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
          {pull.hint}
          <div
            className="scroll content"
            ref={home}
            {...pull.handlers}
            onScroll={(e) => {
              browsing.onScroll(e)
              prefetchVisible()
            }}
          >
            {cross ? (
              <div className="related-list">
                <small>
                  {account} · {linked.length} 项{area === '文件' ? ' · 已加载邮件' : ''}
                </small>
                {linked.map((item, i) => (
                  <div key={i}>{item}</div>
                ))}
                {!linked.length && (
                  <div className="lookup-empty">
                    暂无匹配的{area}
                    <button
                      onClick={() => {
                        areaTo('邮件')
                        home.current?.scrollTo(0, 0)
                      }}
                    >
                      返回邮件搜索
                    </button>
                  </div>
                )}
              </div>
            ) : (
              screen
            )}
          </div>
          {mailList && (
            <FloatingMail
              folded={browsing.folded}
              filter={filter}
              quick={quick}
              advanced={() => show('筛选邮件')}
              top={toTop}
              draft={hasDraft(draft)}
              ready={draftReady}
              hidden={!!control.revealed}
              compose={() => show('写邮件')}
            />
          )}
          {multi ? (
            <div className="bulk">
              <button
                disabled={busy || !picked.some((m) => m.unread)}
                onClick={() => run(() => bulk('unread', false))}
              >
                <MailOpen />
                已读
              </button>
              <button
                disabled={busy || !picked.some((m) => !m.unread)}
                onClick={() => run(() => bulk('unread', true))}
              >
                <Mail />
                未读
              </button>
              <button disabled={!ids.length || busy} onClick={() => run(() => bulk('star', !allStarred))}>
                <Star fill={allStarred ? 'currentColor' : 'none'} />
                {allStarred ? '取消星标' : '星标'}
              </button>
              <button disabled={!ids.length || busy} onClick={batchTodo}>
                <CircleCheck />
                转待办
              </button>
            </div>
          ) : (
            <nav inert={browsing.folded || selectFiles} aria-hidden={browsing.folded || selectFiles}>
              <button className="pet" aria-label="小邮" onClick={() => open(true)}>
                <img src="/xiaoyou.png" alt="" />
                <b>小邮</b>
              </button>
              <div>
                {tabs.map((label, i) => {
                  const Icon = icons[i]
                  return (
                    <button
                      aria-label={label}
                      aria-current={tab === i ? 'page' : undefined}
                      key={label}
                      onClick={() => {
                        switchTab(i)
                      }}
                    >
                      <span>
                        <Icon />
                        {i === 1 && tasks.some((t) => !t.done) && <sup />}
                        {i === 4 && updates.offer?.available && <sup />}
                      </span>
                      {tab !== i && label}
                    </button>
                  )
                })}
              </div>
            </nav>
          )}
        </section>
      </div>
      {drawer && (
        <MailDrawer
          {...{ email, aliases, remote, navigate }}
          update={folders}
          accounts={config.accounts}
          close={() => openDrawer(false)}
          select={(a) => {
            openDrawer(false)
            select(a, tab)
          }}
          folder={(f) => {
            openDrawer(false)
            setFolder(f)
            folderSession.current = { limit: 30, query: '', offset: 0 }
            show('文件夹')
          }}
          active={
            tab === 2
              ? '文件中心'
              : tab !== 0
                ? ''
                : !normal
                  ? mailView
                  : filter === 1
                    ? '未读邮件'
                    : filter === 2
                      ? '星标邮件'
                      : '收件箱'
          }
          counts={{
            收件箱: inbox.length,
            未读邮件: unread,
            星标邮件: inbox.filter((m) => m.star).length,
            重要联系人: inbox.filter((m) => vip.includes(m.email.toLowerCase())).length,
            已置顶: inbox.filter((m) => pins.includes(m.id)).length,
            稍后处理: focus.waiting.length,
            本机草稿: hasDraft(draft) ? 1 : 0,
            文件中心: mails.reduce((n, m) => n + m.files.length, 0),
          }}
        />
      )}
      {scheduling && (
        <LaterSheet
          m={scheduling}
          until={later[scheduling.id]}
          close={() => schedule(undefined)}
          save={(time) => changeTime(scheduling, time)}
        />
      )}
      {menu && (
        <MessageMenu
          message={menu}
          vip={vip.includes(menu.email.toLowerCase())}
          due={!!later[menu.id] && later[menu.id] <= now}
          pinned={pinnedIds.has(menu.id)}
          exists={bySource.has(menu.id)}
          act={(cmd) => mailAction(menu, cmd)}
          close={() => menuFor(undefined)}
        />
      )}
      {pane === '邮件详情' && current && (
        <Reader
          fromSender={() => {
            dismiss()
            open(false)
            switchTab(0)
            destination('收件箱')
            mailAction(current, 'sender')
            requestAnimationFrame(() => home.current?.scrollTo(0, 0))
          }}
          isVip={vip.includes(current.email.toLowerCase())}
          toggleVip={() => toggleVip(current.email)}
          suggestion={suggestion}
          suggest={suggest}
          blocked={!!decision || !!scheduling}
          later={() => schedule(current)}
          identity={demo ? '体验账号' : email}
          due={later[current.id]}
          key={current.id}
          m={current}
          busy={busy}
          close={close}
          prev={index > 0 ? () => view(mails.find((m) => m.id === sequence[index - 1])!) : undefined}
          next={
            index >= 0 && index < sequence.length - 1
              ? () => view(mails.find((m) => m.id === sequence[index + 1])!)
              : undefined
          }
          star={() => void flag(current, 'star')}
          unread={() => {
            void flag(current, 'unread')
            close()
          }}
          task={() => addTask(current.subject, current.id)}
          exists={tasks.some((t) => t.source === current.id)}
          attach={attach}
          compose={compose}
          assistant={() => enter(current)}
          retry={() => void read(current)}
          error={bodyErrors[current.id]}
        />
      )}
      {(pane === '写邮件' || history.includes('写邮件')) && (
        <div style={{ display: pane === '写邮件' ? 'contents' : 'none' }}>
          <Composer
            active={pane === '写邮件'}
            original={draft.sourceId ? mails.find((m) => m.id === draft.sourceId)?.body : undefined}
            writing={writing.saved}
            {...{ email, draft, edit, status, close, busy, notify }}
            send={(data) =>
              run(async () => {
                if (!demo) await native('send', { ...data, email })
                chooseFiles(false)
                notify(demo ? '已模拟发送，未投递真实邮件' : '邮件已提交到 SMTP 服务器')
                edit(blank)
                dismiss()
              })
            }
          />
        </div>
      )}
      {pane === '筛选邮件' && (
        <FilterSheet
          {...{ criteria, results, close }}
          apply={(next) => {
            if (!search && !filter) browsing.origin.current = home.current?.scrollTop || 0
            setCriteria(next)
            close()
            home.current?.scrollTo(0, 0)
          }}
        />
      )}
      {pane && pane !== '筛选邮件' && pane !== '邮件详情' && pane !== '写邮件' && (
        <section className="screen pane" role="dialog" inert={!!decision} aria-label={pane}>
          <header>
            <button aria-label="返回" disabled={connecting} onClick={leaveEditor}>
              <ArrowLeft />
            </button>
            <b>{pane === '文件夹' ? folder?.label : pane === '服务器邮件' ? '邮件详情' : pane}</b>
            <i />
          </header>
          <div
            ref={editorHost}
            className={'scroll content' + (pane === '所有邮箱' || pane === '文件夹' ? ' hub-body' : '')}
            key={pane}
          >
            {pane === '文件夹' && folder && (
              <RemoteList
                email={email}
                folder={folder}
                session={folderSession.current}
                open={(m) => {
                  setRemoteItem(m)
                  push('服务器邮件')
                }}
              />
            )}
            {pane === '服务器邮件' && folder && remoteItem && (
              <RemoteLetter email={email} folder={folder} item={remoteItem} />
            )}
            {pane === '今日简报' && (
              <Briefing
                data={focus}
                later={later}
                view={view}
                initial={briefTab}
                choose={briefOn}
                task={(t) => {
                  editTask(t)
                  briefOn(1)
                  push('编辑待办')
                }}
                done={toggleTask}
                resume={(m) => changeTime(m, 0)}
              />
            )}
            {pane === '所有邮箱' && (
              <Unified accounts={config.accounts} aliases={aliases} session={hub} open={transfer} />
            )}
            {pane === '签名与常用回复' &&
              (writing.saved ? (
                <WritingSettings
                  data={writing.saved}
                  email={email}
                  busy={busy}
                  save={(v) =>
                    run(async () => {
                      await writing.save(v)
                      close()
                      notify('签名与常用回复已保存')
                    })
                  }
                />
              ) : writing.error ? (
                <button className="secondary" onClick={writing.retry}>
                  读取失败，重试
                </button>
              ) : (
                <p>读取中…</p>
              ))}
            {pane === '收件箱偏好' && (
              <>
                <SyncPreferences
                  days={days}
                  images={images}
                  toggle={allowImages}
                  change={(n) => {
                    saveDays(n)
                    Object.assign(hub, freshSession())
                    folderSession.current = { limit: 30, query: '', offset: 0 }
                    void sync(false, n, true)
                  }}
                />
                <ReadingPrefs prefs={prefs} save={savePrefs} vip={vip} remove={toggleVip} />
              </>
            )}
            {pane === '选择邮件' && !mails.length && empty('暂无可选邮件')}
            {pane === '选择邮件' &&
              mails.map((m) => (
                <button disabled={busy} key={m.id} className="row" onClick={() => run(() => read(m, true))}>
                  <Mail />
                  <span>
                    {m.subject}
                    <small>{m.name}</small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            {pane === '查看附件' && file && current && (
              <>
                <div className="filehead">
                  <FileIcon name={file.name} />
                  <h2>{file.name}</h2>
                  <p>
                    {sizeLabel(file.size)} · {current.name}
                  </p>
                </div>
                {file.preview !== undefined || previewText !== undefined ? (
                  <AttachmentPreview name={file.name} text={file.preview ?? previewText ?? ''} />
                ) : (
                  /\.(txt|csv|md|json)$/i.test(file.name) && (
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const token = ++previewRequest.current
                          const text = await native<string>('preview', {
                            email,
                            id: current.id,
                            path: file.path,
                          })
                          if (token === previewRequest.current) showText(text)
                        })
                      }
                    >
                      <FileSearch />
                      {busy ? '正在读取…' : '预览附件'}
                    </button>
                  )
                )}
                {!demo && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await native('download', {
                          email,
                          id: current.id,
                          path: file.path,
                          name: file.name,
                        })
                      })
                    }
                  >
                    <Download />
                    保存到手机
                  </button>
                )}
                {row(<Send />, '作为附件发送', () => sendFiles([{ m: current, f: file }]))}
                {row(<Bookmark />, favorites.includes(fileKey(current, file)) ? '取消收藏' : '收藏附件', () =>
                  favorite(fileKey(current, file)),
                )}
                {row(<Mail />, '查看原邮件', () => view(current))}
              </>
            )}
            {pane === '外观主题' &&
              themes.map((t) => (
                <button
                  className="row theme-item"
                  aria-label={t}
                  key={t}
                  aria-pressed={theme === t}
                  onClick={() => setTheme(t)}
                >
                  <span className="sample" data-look={t} />
                  <span>
                    {t}
                    <small>
                      {t === '云间'
                        ? '天空蓝 · 珊瑚红'
                        : t === '松雾'
                          ? '青瓷绿 · 松针绿'
                          : '杏仁白 · 暖橘色'}
                    </small>
                  </span>
                  {theme === t && <Check />}
                </button>
              ))}
            {pane === '邮箱管理' && (
              <>
                {config.accounts.length > 0 && row(<Layers />, '所有邮箱', showHub, '跨邮箱查找')}
                <h4 className="account-caption">轻点切换邮箱，左滑管理</h4>
                {[...config.accounts, ...(examples ? [DEMO] : [])].map((a) => (
                  <AccountRow
                    configure={() => {
                      configure(a)
                      push('收发设置')
                    }}
                    key={a}
                    email={a}
                    alias={aliases[a]}
                    current={a === email}
                    control={control}
                    select={() => {
                      select(a)
                      go(0)
                      close()
                    }}
                    rename={() => {
                      setRename(a)
                      push('邮箱备注')
                    }}
                    remove={() => removeAccount(a)}
                  />
                ))}
                {row(<Plus />, '添加邮箱', () => push('添加邮箱'))}
                <p>首次同步最近 30 封，向下可加载至 150 封。打开邮件时读取正文，点刷新同步新邮件。</p>
              </>
            )}
            {pane === '左滑操作' && (
              <GestureEditor
                pair={pair}
                save={(p) => {
                  savePair(p)
                  close()
                  notify('左滑操作已更新')
                }}
              />
            )}
            {pane === '邮箱备注' && (
              <RenameAccount
                account={rename}
                alias={aliases[rename] || ''}
                save={(name) => {
                  setAliases({ ...aliases, [rename]: name })
                  close()
                  notify('邮箱备注已保存')
                }}
              />
            )}
            {(pane === '添加邮箱' || pane === '收发设置') && (
              <MailSetup
                {...connections}
                reload={async (a) => {
                  await reload(editingEmail && pane === '收发设置' ? email : a)
                  if (a === email && !busy) void sync()
                }}
                existing={pane === '收发设置' ? editingEmail : ''}
              />
            )}
            {pane === '版本更新' && <Updates state={updates} />}
            {pane === '模型渠道' && (
              <Models
                {...connections}
                edit={(c) => {
                  editChannel(c)
                  push('模型配置')
                }}
              />
            )}
            {pane === '模型配置' && channel && <ModelSetup {...connections} channel={channel} />}
            {(pane === '新建待办' || pane === '编辑待办') && editingTask && (
              <TaskEditor item={editingTask} save={saveTask} />
            )}
            {(pane === '新建规则' || pane === '编辑规则') && editingRule && (
              <RuleEditor item={editingRule} mails={mails} save={saveRule} />
            )}
          </div>
        </section>
      )}
      {decision && (
        <div className="scrim" onClick={() => confirmChange(undefined)}>
          <section
            className="sheet"
            role="alertdialog"
            aria-modal="true"
            aria-label={decision.title}
            onClick={(e) => e.stopPropagation()}
          >
            <h2>{decision.title}</h2>
            <p>{decision.detail}</p>
            <button
              className="primary danger"
              onClick={() => {
                confirmChange(undefined)
                decision.proceed()
              }}
            >
              {decision.action}
            </button>
            <button autoFocus className="cancel" onClick={() => confirmChange(undefined)}>
              取消
            </button>
          </section>
        </div>
      )}
    </div>
  )
  return (
    <ReaderModel.Provider value={{ model: config.model, configure: () => push('模型渠道') }}>
      {workspace}
    </ReaderModel.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
