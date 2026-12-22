import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Aperture,
  ArrowDown,
  ArrowUp,
  Search,
  Sparkles,
  Check,
  ChevronDown,
  Gauge,
  History,
  Loader2,
  Mail,
  Plus,
  Settings2,
  SlidersHorizontal,
  Square,
  Terminal,
  Wrench,
  X
} from 'lucide-react'
import type {
  AgentEffort,
  AgentEngine,
  AgentEvent,
  AgentModelCatalog,
  AgentSession
} from '../../../shared/types'
import i18n from '../i18n'
import { mailRange, useApp, visibleAccounts } from '../store'
import { cn } from '../utils'
import { BrandMark } from './Brand'

type FeedItem =
  | { id: string; kind: 'user'; text: string }
  | { id: string; kind: 'assistant'; text: string }
  | { id: string; kind: 'tool'; name: string; detail: string; result?: string; ok?: boolean }
  | { id: string; kind: 'error'; text: string }
  | { id: string; kind: 'note'; text: string }

type ToolItem = Extract<FeedItem, { kind: 'tool' }>

interface AgentRunUsage {
  model: string
  provider: string
  promptTokens: number
  completionTokens: number
  totalTokens: number
  estimated: boolean
  durationMs: number
  effort: AgentEffort
}

function renderInline(text: string) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={index}>{part.slice(1, -1)}</code>
    }
    return <span key={index}>{part}</span>
  })
}

function AgentText({ text }: { text: string }) {
  const blocks: React.ReactNode[] = []
  let items: string[] = []
  let ordered = false
  const flush = () => {
    if (!items.length) return
    const List = ordered ? 'ol' : 'ul'
    blocks.push(
      <List key={`list-${blocks.length}`}>
        {items.map((item, index) => <li key={index}>{renderInline(item)}</li>)}
      </List>
    )
    items = []
  }
  text.split(/\r?\n/).forEach((line, index) => {
    const trimmed = line.trim()
    const bullet = /^[-*·]\s+(.*)$/.exec(trimmed)
    const numbered = /^\d+[.)]\s+(.*)$/.exec(trimmed)
    const heading = /^#{1,6}\s+(.*)$/.exec(trimmed)
    if (bullet) {
      if (ordered) flush()
      ordered = false
      items.push(bullet[1])
      return
    }
    if (numbered) {
      if (!ordered) flush()
      ordered = true
      items.push(numbered[1])
      return
    }
    flush()
    if (/^---+$/.test(trimmed)) return
    if (heading) {
      blocks.push(<p key={index} className="agent-heading">{renderInline(heading[1])}</p>)
      return
    }
    if (trimmed) blocks.push(<p key={index}>{renderInline(trimmed)}</p>)
  })
  flush()
  return <div className="agent-msg assistant">{blocks}</div>
}

const SESSION_KEY = 'onemail-agent-session'
const ENGINE_KEY = 'onemail-agent-engine'
const MODEL_KEY = 'onemail-agent-model'
const EFFORT_KEY = 'onemail-agent-effort'
const WIDTH_KEY = 'onemail-agent-width'
const MIN_AGENT_WIDTH = 300
const MAX_AGENT_WIDTH = 620

const AGENTS: { id: AgentEngine; name: string; descKey: string; Icon: typeof Mail }[] = [
  { id: 'builtin', name: 'onemail', descKey: 'workspace.agent.agents.builtin.desc', Icon: Mail },
  { id: 'codex', name: 'Codex', descKey: 'workspace.agent.agents.codex.desc', Icon: Terminal },
  { id: 'claude', name: 'Claude', descKey: 'workspace.agent.agents.claude.desc', Icon: Aperture }
]

const EFFORT_META: Record<string, { labelKey: string; descKey: string }> = {
  none: { labelKey: 'workspace.agent.efforts.none.label', descKey: 'workspace.agent.efforts.none.desc' },
  minimal: { labelKey: 'workspace.agent.efforts.minimal.label', descKey: 'workspace.agent.efforts.minimal.desc' },
  low: { labelKey: 'workspace.agent.efforts.low.label', descKey: 'workspace.agent.efforts.low.desc' },
  medium: { labelKey: 'workspace.agent.efforts.medium.label', descKey: 'workspace.agent.efforts.medium.desc' },
  high: { labelKey: 'workspace.agent.efforts.high.label', descKey: 'workspace.agent.efforts.high.desc' },
  xhigh: { labelKey: 'workspace.agent.efforts.xhigh.label', descKey: 'workspace.agent.efforts.xhigh.desc' },
  max: { labelKey: 'workspace.agent.efforts.max.label', descKey: 'workspace.agent.efforts.max.desc' },
  ultra: { labelKey: 'workspace.agent.efforts.ultra.label', descKey: 'workspace.agent.efforts.ultra.desc' },
  persistent: { labelKey: 'workspace.agent.efforts.persistent.label', descKey: 'workspace.agent.efforts.persistent.desc' }
}

const TOOL_LABELS: Record<string, string> = {
  list_mail: 'workspace.agent.tools.list_mail',
  search_mail: 'workspace.agent.tools.search_mail',
  read_mail: 'workspace.agent.tools.read_mail',
  get_mail: 'workspace.agent.tools.get_mail',
  list_calendar: 'workspace.agent.tools.list_calendar',
  archive_mail: 'workspace.agent.tools.archive_mail',
  move_mail: 'workspace.agent.tools.move_mail',
  draft_mail: 'workspace.agent.tools.draft_mail',
  list_accounts: 'workspace.agent.tools.list_accounts'
}

function newSessionId(): string {
  return crypto.randomUUID()
}

function readStore(key: string): string {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

function writeStore(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // storage is optional
  }
}

function maxAgentWidth(): number {
  return Math.max(MIN_AGENT_WIDTH, Math.min(MAX_AGENT_WIDTH, window.innerWidth - 760))
}

function defaultAgentWidth(): number {
  return clampAgentWidth(Math.round(window.innerWidth * 0.27))
}

function clampAgentWidth(value: number): number {
  return Math.min(maxAgentWidth(), Math.max(MIN_AGENT_WIDTH, Math.round(value)))
}

function storedAgentWidth(): number {
  const stored = Number.parseFloat(readStore(WIDTH_KEY))
  return Number.isFinite(stored) ? clampAgentWidth(stored) : defaultAgentWidth()
}

function effortList(models: AgentModelCatalog['models'] | undefined, catalog: AgentModelCatalog | null, model: string): AgentEffort[] {
  const found = models?.find((item) => item.id === model)
  if (found?.efforts?.length) return found.efforts
  if (catalog?.efforts?.length) return catalog.efforts
  return ['low', 'medium', 'high']
}

function compactTokens(value: number): string {
  if (value < 1000) return String(value)
  const thousands = value / 1000
  return `${thousands >= 100 ? Math.round(thousands) : thousands.toFixed(1)}k`
}

function formatDuration(durationMs: number): string {
  if (durationMs < 60000) return `${(durationMs / 1000).toFixed(1)}s`
  return `${Math.floor(durationMs / 60000)}m ${Math.round((durationMs % 60000) / 1000)}s`
}

export function AgentPanel() {
  const { t } = useTranslation()
  const open = useApp((state) => state.aiOpen)
  const setOpen = useApp((state) => state.setAiOpen)
  const selected = useApp((state) => state.selectedMessage)
  const selectedIds = useApp((state) => state.selectedIds)
  const approval = useApp((state) => state.mcpApproval)
  const settings = useApp((state) => state.settings)
  const state = useApp.getState()
  const accounts = visibleAccounts(state)
  const range = mailRange(state)
  const sessionKey = `${SESSION_KEY}.${JSON.stringify(accounts.map((item) => item.id))}`
  const scope = state.accountFilter ? accounts[0]?.email : t('workspace.common.allAccounts')
  const localOnly = settings?.ai.localOnly || accounts.some((account) => settings?.ai.localAccountIds.includes(account.id))
  const toast = useApp((state) => state.toast)
  const openSettings = useApp((state) => state.openSettings)

  const [sessionId, setSessionId] = useState(() => readStore(sessionKey) || newSessionId())
  const [engine, setEngine] = useState<AgentEngine>(() => {
    const stored = readStore(ENGINE_KEY)
    return stored === 'codex' || stored === 'claude' || stored === 'builtin' ? stored : 'builtin'
  })
  const [catalog, setCatalog] = useState<AgentModelCatalog | null>(null)
  const [model, setModel] = useState('')
  const [effort, setEffort] = useState<AgentEffort>('medium')
  const [menuOpen, setMenuOpen] = useState<'model' | 'effort' | 'usage' | null>(null)
  const [feed, setFeed] = useState<FeedItem[]>([{ id: 'greeting', kind: 'note', text: '' }])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [usage, setUsage] = useState<AgentRunUsage | null>(null)
  const [sessions, setSessions] = useState<AgentSession[]>([])
  const [sessionFilter, setSessionFilter] = useState('')
  const [useSelection, setUseSelection] = useState(true)
  const [showLatest, setShowLatest] = useState(false)
  const followFeed = useRef(true)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [sources, setSources] = useState<{ id: string; subject: string }[]>([])
  const [status, setStatus] = useState('')
  const [agentWidth, setAgentWidth] = useState(storedAgentWidth)
  const [resizing, setResizing] = useState(false)
  const lastPrompt = useRef('')
  const feedRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const historyRef = useRef<HTMLDivElement>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const agentWidthRef = useRef(agentWidth)
  const runEffortRef = useRef<AgentEffort>(effort)

  useLayoutEffect(() => {
    agentWidthRef.current = agentWidth
    panelRef.current?.parentElement?.style.setProperty('--assistant-size', `${agentWidth}px`)
  }, [agentWidth])

  useEffect(() => {
    const keepInBounds = () => setAgentWidth((value) => clampAgentWidth(value))
    window.addEventListener('resize', keepInBounds)
    return () => window.removeEventListener('resize', keepInBounds)
  }, [])

  useEffect(() => {
    followFeed.current = true
    setShowLatest(false)
    setSessionFilter('')
    setUseSelection(true)
    writeStore(sessionKey, sessionId)
    setSources([])
    return () => { void window.onemail.agentCancel(sessionId) }
  }, [sessionId])

  const loadSessions = () => {
    void window.onemail.agentSessions(20, range).then(setSessions).catch(() => {})
  }

  useEffect(() => {
    loadSessions()
  }, [sessionId])

  useEffect(() => {
    writeStore(ENGINE_KEY, engine)
    let cancelled = false
    setCatalog(null)
    void window.onemail.agentModels(engine).then((result) => {
      if (cancelled) return
      setCatalog(result)
      const storedModel = readStore(`${MODEL_KEY}.${engine}`)
      const nextModel = result.models.some((item) => item.id === storedModel) ? storedModel : result.defaultModel
      setModel(nextModel)
      const efforts = effortList(result.models, result, nextModel)
      const storedEffort = readStore(`${EFFORT_KEY}.${engine}`) as AgentEffort
      const preferred = result.models.find((item) => item.id === nextModel)?.defaultEffort
      const nextEffort = efforts.includes(storedEffort)
        ? storedEffort
        : preferred && efforts.includes(preferred)
          ? preferred
          : efforts.includes('medium')
            ? 'medium'
            : (efforts[efforts.length - 1] ?? 'medium')
      setEffort(nextEffort)
    }).catch(() => {
      if (cancelled) return
      setCatalog({ engine, models: [], defaultModel: '', efforts: ['low', 'medium', 'high'], hint: t('workspace.agent.modelsLoadFailed') })
    })
    return () => {
      cancelled = true
    }
  }, [engine])

  useEffect(() => {
    if (!historyOpen && !menuOpen) return
    const handler = (event: MouseEvent) => {
      const target = event.target as Node
      if (historyOpen && historyRef.current && !historyRef.current.contains(target)) setHistoryOpen(false)
      if (menuOpen && dockRef.current && !dockRef.current.contains(target)) setMenuOpen(null)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [historyOpen, menuOpen])

  useEffect(() => {
    if (!menuOpen && !historyOpen) return
    const handler = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      event.preventDefault()
      event.stopPropagation()
      if (menuOpen) setMenuOpen(null)
      else setHistoryOpen(false)
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [menuOpen, historyOpen])

  useEffect(() => {
    let cancelled = false
    void window.onemail.agentHistory(sessionId, 100, range).then((rows) => {
      if (cancelled) return
      if (!rows.length) {
        setFeed([{ id: 'greeting', kind: 'note', text: '' }])
        return
      }
      setFeed(rows.map((row) => ({
        id: row.id,
        kind: row.role,
        text: row.content
      })) as FeedItem[])
    }).catch(() => {
      // history is optional
    })
    return () => {
      cancelled = true
    }
  }, [sessionId])

  useEffect(() => {
    return window.onemail.onEvent((event) => {
      if (event.type !== 'agent') return
      const payload = event.payload as AgentEvent
      if (payload.sessionId !== sessionId) return
      if (payload.type === 'sources') {
        setSources((prev) => [...new Map([...prev, ...payload.sources].map((item) => [item.id, item])).values()])
        return
      }
      if (payload.type === 'text-delta') {
        setFeed((prev) => {
          const last = prev[prev.length - 1]
          if (last && last.kind === 'assistant') {
            return [...prev.slice(0, -1), { ...last, text: last.text + payload.text }]
          }
          return [...prev, { id: `a-${Date.now()}`, kind: 'assistant', text: payload.text }]
        })
        return
      }
      if (payload.type === 'tool-call') {
        setStatus(/list_|search_/.test(payload.name) ? 'searching' : payload.name === 'read_mail' ? 'reading' : 'working')
        setFeed((prev) => [...prev, {
          id: payload.id,
          kind: 'tool',
          name: payload.name,
          detail: payload.summary
        }])
        return
      }
      if (payload.type === 'tool-result') {
        setStatus('analyzing')
        setFeed((prev) => prev.map((item) => item.kind === 'tool' && item.id === payload.id
          ? { ...item, ok: payload.ok, result: payload.summary }
          : item))
        return
      }
      if (payload.type === 'done') {
        setStatus('done')
        setBusy(false)
        setUsage({
          model: payload.model,
          provider: payload.provider,
          promptTokens: payload.promptTokens,
          completionTokens: payload.completionTokens,
          totalTokens: payload.totalTokens,
          estimated: payload.estimated,
          durationMs: payload.durationMs,
          effort: runEffortRef.current
        })
        loadSessions()
        return
      }
      if (payload.type === 'error') {
        setStatus('failed')
        setBusy(false)
        setFeed((prev) => [...prev, { id: `e-${Date.now()}`, kind: 'error', text: payload.message }])
        loadSessions()
      }
    })
  }, [sessionId])

  useEffect(() => {
    const node = feedRef.current
    if (node && followFeed.current) node.scrollTop = node.scrollHeight
  }, [feed, busy])

  useEffect(() => {
    const node = inputRef.current
    if (!node) return
    node.style.height = 'auto'
    node.style.height = `${Math.min(node.scrollHeight, 132)}px`
  }, [input])

  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => inputRef.current?.focus(), 80)
    return () => clearTimeout(timer)
  }, [open])

  const send = async (text: string) => {
    const prompt = text.trim()
    if (!prompt || busy) return
    followFeed.current = true
    setShowLatest(false)
    lastPrompt.current = prompt
    setSources([])
    setStatus('analyzing')
    setInput('')
    runEffortRef.current = effort
    setMenuOpen(null)
    setBusy(true)
    setUsage(null)
    setFeed((prev) => [...prev.filter((item) => item.kind !== 'note'), {
      id: `u-${Date.now()}`,
      kind: 'user',
      text: prompt
    }])
    try {
      await window.onemail.agentStart({
        sessionId,
        engine,
        model: model || undefined,
        effort,
        prompt,
        context: {
          ...range,
          scopeLabel: scope,
          messageIds: useSelection ? contextIds : []
        }
      })
    } catch (error) {
      setStatus('failed')
      setBusy(false)
      setFeed((prev) => [...prev, {
        id: `e-${Date.now()}`,
        kind: 'error',
        text: error instanceof Error ? error.message : String(error)
      }])
    }
  }

  const stop = () => {
    void window.onemail.agentCancel(sessionId)
    setBusy(false)
    setStatus('stopped')
  }

  const startNew = () => {
    void window.onemail.agentCancel(sessionId)
    setSessionId(newSessionId())
    setFeed([{ id: 'greeting', kind: 'note', text: '' }])
    setUsage(null)
    setBusy(false)
    setHistoryOpen(false)
    setMenuOpen(null)
    setStatus('')
    setTimeout(() => inputRef.current?.focus(), 30)
  }

  const chooseEngine = (value: AgentEngine) => {
    if (value !== 'builtin' && localOnly) {
      toast('info', t('workspace.agent.localOnlyEngine'))
      return
    }
    if (value === engine) return
    setEngine(value)
    setModel('')
  }

  const chooseModel = (id: string) => {
    setModel(id)
    writeStore(`${MODEL_KEY}.${engine}`, id)
    const found = catalog?.models.find((item) => item.id === id)
    const efforts = effortList(catalog?.models, catalog, id)
    const preferred = found?.defaultEffort
    const next = efforts.includes(effort)
      ? effort
      : preferred && efforts.includes(preferred)
        ? preferred
        : efforts.includes('medium')
          ? 'medium'
          : efforts[efforts.length - 1] ?? 'medium'
    setEffort(next)
    writeStore(`${EFFORT_KEY}.${engine}`, next)
    setMenuOpen(null)
  }

  const chooseEffort = (value: AgentEffort) => {
    setEffort(value)
    writeStore(`${EFFORT_KEY}.${engine}`, value)
    setMenuOpen(null)
  }

  const saveAgentWidth = (value: number) => {
    writeStore(WIDTH_KEY, String(value))
  }

  const startAgentResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = agentWidthRef.current
    let latest = startWidth
    setResizing(true)
    document.body.classList.add('resizing-columns')
    const move = (moveEvent: PointerEvent) => {
      latest = clampAgentWidth(startWidth + startX - moveEvent.clientX)
      setAgentWidth(latest)
    }
    const finish = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      document.body.classList.remove('resizing-columns')
      setResizing(false)
      saveAgentWidth(latest)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish, { once: true })
    window.addEventListener('pointercancel', finish, { once: true })
  }

  const nudgeAgentWidth = (delta: number) => {
    const next = clampAgentWidth(agentWidthRef.current + delta)
    setAgentWidth(next)
    saveAgentWidth(next)
  }

  const resetAgentWidth = () => {
    const next = defaultAgentWidth()
    setAgentWidth(next)
    saveAgentWidth(next)
  }

  const welcome = feed.length === 1 && feed[0].kind === 'note'
  const agent = AGENTS.find((item) => item.id === engine) ?? AGENTS[0]
  const AgentIcon = agent.Icon
  const effortOptions = effortList(catalog?.models, catalog, model)
  const catalogLoading = !catalog || catalog.engine !== engine
  const modelLabel = catalog?.models.find((item) => item.id === model)?.label
    || model
    || (catalog ? t('workspace.agent.model.default') : t('workspace.agent.model.unconfigured'))
  const effortLabel = (value: AgentEffort) =>
    EFFORT_META[value] ? t(EFFORT_META[value].labelKey) : value
  const effortHint = (value: AgentEffort) =>
    EFFORT_META[value] ? t(EFFORT_META[value].descKey) : ''
  const currentEffortLabel = effortLabel(effort)
  const activeUsage = usage && !busy ? usage : null
  const waiting = approval?.sessionId === sessionId
  const statusLabel = waiting
    ? t('workspace.agent.status.waiting')
    : busy
      ? t(`workspace.agent.status.${status || 'working'}`)
      : ''
  const contextIds = selectedIds.length ? selectedIds : selected ? [selected.id] : []
  const matchingSessions = sessions.filter(item => (item.title || t('workspace.agent.unnamedSession'))
    .toLocaleLowerCase().includes(sessionFilter.trim().toLocaleLowerCase()))
  const contextLabel = selectedIds.length
    ? t('workspace.agent.contextCount', { count: selectedIds.length })
    : selected ? selected.subject || t('mail.common.noSubject') : ''
  const tools = feed.filter((item): item is ToolItem => item.kind === 'tool')
  const firstTool = feed.findIndex((item) => item.kind === 'tool')

  if (!open) return null

  return (
    <aside ref={panelRef} className={cn('agent-panel', resizing && 'resizing')}>
      <div
        className="column-resizer agent-resizer"
        role="separator"
        aria-label={t('workspace.agent.resize')}
        aria-orientation="vertical"
        aria-valuemin={MIN_AGENT_WIDTH}
        aria-valuemax={maxAgentWidth()}
        aria-valuenow={agentWidth}
        tabIndex={0}
        title={t('workspace.agent.resizeHint')}
        onPointerDown={startAgentResize}
        onDoubleClick={resetAgentWidth}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') {
            event.preventDefault()
            nudgeAgentWidth(24)
          } else if (event.key === 'ArrowRight') {
            event.preventDefault()
            nudgeAgentWidth(-24)
          } else if (event.key === 'Home') {
            event.preventDefault()
            nudgeAgentWidth(MIN_AGENT_WIDTH - agentWidthRef.current)
          } else if (event.key === 'End') {
            event.preventDefault()
            nudgeAgentWidth(maxAgentWidth() - agentWidthRef.current)
          }
        }}
      >
        <Wrench size={11} />
      </div>

      <div className="agent-head">
        <span className="agent-logo"><BrandMark size={20} /></span>
        <div className="agent-title">
          <b>{t('workspace.agent.title')}</b>
          {statusLabel ? (
            <span className={cn('agent-status', busy && 'working')}>
              <i />
              {statusLabel}
            </span>
          ) : null}
        </div>
        <button className="agent-icon" title={t('workspace.agent.history')} onClick={() => { setSessionFilter(''); setHistoryOpen(value => !value) }}>
          <History size={15} />
        </button>
        <button className="agent-icon" title={t('workspace.agent.newSession')} onClick={startNew}><Plus size={15} /></button>
        <button className="agent-icon" title={t('workspace.common.close')} onClick={() => setOpen(false)}><X size={15} /></button>
        {historyOpen ? (
          <div className="agent-sessions" ref={historyRef}>
            <div className="agent-sessions-head">
              <span>{t('workspace.agent.history')}</span>
              <span>{sessions.length}</span>
            </div>
            <label className="agent-session-search">
              <Search size={15}/><input autoFocus value={sessionFilter} placeholder={t('workspace.agent.searchSessions')}
                onChange={event => setSessionFilter(event.target.value)}/>
            </label>
            {matchingSessions.map((session) => (
              <button
                key={session.id}
                className={cn('agent-session', session.id === sessionId && 'active')}
                disabled={busy}
                onClick={() => {
                  setSessionId(session.id)
                  setEngine(session.engine)
                  setStatus('')
                  setHistoryOpen(false)
                  setUsage(null)
                }}
              >
                <span className="as-title">{session.title || t('workspace.agent.unnamedSession')}</span>
                <span className="as-meta">
                  {AGENTS.find((item) => item.id === session.engine)?.name ?? 'onemail'}
                  {' · '}
                  {new Date(session.updatedAt).toLocaleString(i18n.language === 'en' ? 'en-US' : 'zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </span>
              </button>
            ))}
            {!matchingSessions.length && <div className="as-empty">{t(sessions.length ? 'workspace.agent.noMatches' : 'workspace.agent.noHistory')}</div>}
          </div>
        ) : null}
      </div>

      <div className="agent-feed" ref={feedRef} onScroll={event => {
        const node = event.currentTarget
        followFeed.current = node.scrollHeight - node.clientHeight - node.scrollTop < 52
        setShowLatest(!followFeed.current)
      }}>
        {welcome ? (
          <div className="agent-blank">
            <Sparkles size={26} strokeWidth={1.5}/>
            <p>{t('workspace.agent.blank')}</p>
          </div>
        ) : (
          <>
            {feed.map((item, index) => {
              if (item.kind === 'note') return null
              if (item.kind === 'user') {
                return <div key={item.id} className="agent-msg user">{item.text}</div>
              }
              if (item.kind === 'assistant') {
                return <AgentText key={item.id} text={item.text} />
              }
              if (item.kind === 'error') {
                return (
                  <div key={item.id} className="agent-error">
                    <span>{item.text}</span>
                    <button disabled={busy} onClick={() => void send(lastPrompt.current)}>{t('workspace.agent.retry')}</button>
                  </div>
                )
              }
              if (index !== firstTool) return null
              return (
                <details key="steps" className="agent-steps">
                  <summary>
                    <Wrench size={12} />
                    <span>{t('workspace.agent.steps', { count: tools.length })}</span>
                    <ChevronDown size={12} className="chev" />
                  </summary>
                  {tools.map((tool) => (
                    <div key={tool.id} className={cn('agent-step', tool.ok === true && 'ok', tool.ok === false && 'fail')}>
                      <span className="agent-step-icon">
                        {tool.ok === undefined ? <Loader2 size={11} className="spin" /> : tool.ok ? <Check size={11} /> : <X size={11} />}
                      </span>
                      <span className="agent-step-name">
                        {TOOL_LABELS[tool.name] ? t(TOOL_LABELS[tool.name]) : tool.name}
                      </span>
                      <span className="agent-step-detail">{tool.result || tool.detail}</span>
                    </div>
                  ))}
                </details>
              )
            })}
            {sources.length ? (
              <details className="agent-sources">
                <summary>
                  <Mail size={12} />
                  <span>{t('workspace.agent.sourcesLabel')} · {sources.length}</span>
                  <ChevronDown size={12} className="chev" />
                </summary>
                <div className="agent-source-list">
                  {sources.map((item, index) => (
                    <button key={item.id} title={item.subject} onClick={() => void state.openMessage(item.id)}>
                      <b>{index + 1}</b>
                      <span>{item.subject}</span>
                    </button>
                  ))}
                </div>
              </details>
            ) : null}
            {busy ? <div className="agent-typing"><span /><span /><span /></div> : null}
          </>
        )}
      </div>

      <div className="agent-dock" ref={dockRef}>
        {showLatest && <button className="agent-latest" title={t('workspace.agent.latest')} onClick={() => {
          followFeed.current = true
          setShowLatest(false)
          const node = feedRef.current
          if (node) node.scrollTop = node.scrollHeight
        }}><ArrowDown size={15}/>{t('workspace.agent.latest')}</button>}
        <div className="agent-composer">
          {contextLabel ? (
            <button type="button" className="agent-context-chip" aria-pressed={useSelection}
              title={useSelection ? t('workspace.agent.detach') : contextLabel}
              onClick={() => { setUseSelection(value => !value); inputRef.current?.focus() }}>
              <Mail size={14}/><span>{useSelection ? contextLabel : t('workspace.agent.attach')}</span>
              {useSelection ? <X size={14}/> : <Plus size={14}/>}
            </button>
          ) : null}
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            placeholder={t('workspace.agent.placeholder')}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && menuOpen) {
                event.preventDefault()
                setMenuOpen(null)
                return
              }
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void send(input)
              }
            }}
          />
          <div className="agent-composer-bar">
            <button type="button" className={cn('agent-model', menuOpen === 'model' && 'open')}
              title={`${t('workspace.agent.modelMenu')}: ${modelLabel}`} aria-haspopup="dialog" aria-expanded={menuOpen === 'model'}
              onClick={() => setMenuOpen((value) => value === 'model' ? null : 'model')}>
              <AgentIcon size={12} />
              <span>{modelLabel}</span>
              <ChevronDown size={11} />
            </button>
            {effortOptions.length > 1 ? (
              <button type="button" className={cn('agent-effort', menuOpen === 'effort' && 'open')}
                title={`${t('workspace.agent.effortHead')}: ${currentEffortLabel} · ${effortHint(effort)}`}
                aria-label={`${t('workspace.agent.effortHead')}: ${currentEffortLabel}`}
                aria-haspopup="dialog" aria-expanded={menuOpen === 'effort'}
                onClick={() => setMenuOpen((value) => value === 'effort' ? null : 'effort')}>
                <SlidersHorizontal size={12} />
                <span>{currentEffortLabel}</span>
                <ChevronDown size={11} />
              </button>
            ) : null}
            <span className="agent-bar-spacer" />
            {activeUsage ? (
              <button type="button" className={cn('agent-usage-trigger', menuOpen === 'usage' && 'open')}
                title={`${t('workspace.agent.usageHint')} · ${activeUsage.estimated ? '≈' : ''}${compactTokens(activeUsage.totalTokens)} tokens · ${formatDuration(activeUsage.durationMs)}`}
                aria-label={t('workspace.agent.usage.title')} aria-haspopup="dialog" aria-expanded={menuOpen === 'usage'}
                onClick={() => setMenuOpen((value) => value === 'usage' ? null : 'usage')}>
                <Gauge size={14} />
              </button>
            ) : null}
            {busy
              ? <button type="button" className="agent-send stop" title={t('workspace.agent.stop')} onClick={stop}><Square size={12} /></button>
              : <button type="button" className={cn('agent-send', !input.trim() && 'idle')} title={t('workspace.agent.send')} onClick={() => void send(input)}><ArrowUp size={15} /></button>}
          </div>
        </div>

        {menuOpen === 'model' ? (
          <div className="agent-pop" role="dialog" aria-label={t('workspace.agent.modelMenu')}>
            <div className="agent-pop-head">
              <span>{t('workspace.agent.modelMenu')}</span>
              <button type="button" className="agent-pop-close" aria-label={t('workspace.common.close')} onClick={() => setMenuOpen(null)}><X size={13}/></button>
            </div>
            <div className="agent-pop-label">{t('workspace.agent.engineLabel')}</div>
            <div className="agent-engine-options">
              {AGENTS.map((item) => {
                const EngineIcon = item.Icon
                const unavailable = item.id !== 'builtin' && !!localOnly
                return (
                <button
                  key={item.id}
                  type="button"
                  className={cn('agent-engine-option', engine === item.id && 'on')}
                  title={item.id !== 'builtin' && localOnly ? t('workspace.agent.localOnlyEngine') : t(item.descKey)}
                  aria-pressed={engine === item.id}
                  disabled={unavailable}
                  onClick={() => chooseEngine(item.id)}
                >
                  <EngineIcon size={14} />
                  <span>{item.name}</span>
                </button>
                )
              })}
            </div>
            <p className="agent-pop-hint">{t(agent.descKey)}</p>
            <div className="agent-pop-label">
              {t('workspace.agent.modelsTitle', { name: agent.name })}
            </div>
            {catalogLoading ? (
              <div className="agent-pop-loading"><Loader2 size={14} className="spin" /><span>{t('workspace.agent.modelsLoading')}</span></div>
            ) : catalog?.models.length ? (
              <div className="agent-pop-scroll" role="listbox" aria-label={t('workspace.agent.modelsTitle', { name: agent.name })}>
                {catalog.models.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={model === item.id}
                    className={cn('agent-row', model === item.id && 'active')}
                    onClick={() => chooseModel(item.id)}
                  >
                    <span className="agent-row-body">
                      <b>{item.label}</b>
                      {item.hint || item.label !== item.id ? <small>{item.hint || item.id}</small> : null}
                    </span>
                    {model === item.id ? <Check size={13} /> : null}
                  </button>
                ))}
              </div>
            ) : (
              <button type="button" className="agent-empty-action" onClick={() => { openSettings('ai'); setMenuOpen(null) }}>
                {catalog?.hint || t('workspace.agent.modelsEmpty')}
              </button>
            )}
            <button type="button" className="agent-pop-link" onClick={() => { openSettings('ai'); setMenuOpen(null) }}>
              <Settings2 size={13} />
              {t('workspace.agent.settings')}
            </button>
          </div>
        ) : null}

        {menuOpen === 'effort' ? (
          <div className="agent-pop agent-effort-pop" role="dialog" aria-label={t('workspace.agent.effortHead')}>
            <div className="agent-pop-head">
              <span>{t('workspace.agent.effortHead')}</span>
              <button type="button" className="agent-pop-close" aria-label={t('workspace.common.close')} onClick={() => setMenuOpen(null)}><X size={13}/></button>
            </div>
            <div className="agent-pop-scroll agent-effort-list" role="listbox" aria-label={t('workspace.agent.effortHead')}>
              {effortOptions.map((value) => (
                <button key={value} type="button" role="option" aria-selected={effort === value}
                  className={cn('agent-effort-option', effort === value && 'active')}
                  onClick={() => chooseEffort(value)}>
                  <span className="agent-effort-option-copy">
                    <b>{effortLabel(value)}</b>
                    <small>{effortHint(value)}</small>
                  </span>
                  {effort === value ? <Check size={14} /> : null}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {menuOpen === 'usage' && activeUsage ? (
          <div className="agent-pop agent-usage-pop" role="dialog" aria-label={t('workspace.agent.usage.title')}>
            <div className="agent-pop-head">
              <span>{t('workspace.agent.usage.title')}</span>
              <button type="button" className="agent-pop-close" aria-label={t('workspace.common.close')} onClick={() => setMenuOpen(null)}><X size={13}/></button>
            </div>
            <div className="agent-usage-summary">
              <div className="agent-usage-total">
                <span>{t('workspace.agent.usage.total')}</span>
                <b>{activeUsage.estimated ? '≈' : ''}{activeUsage.totalTokens.toLocaleString()}</b>
                <small>tokens</small>
              </div>
              <div className="agent-usage-bar" aria-hidden="true">
                <i style={{ width: `${activeUsage.totalTokens ? activeUsage.promptTokens / activeUsage.totalTokens * 100 : 0}%` }} />
                <i style={{ width: `${activeUsage.totalTokens ? activeUsage.completionTokens / activeUsage.totalTokens * 100 : 0}%` }} />
              </div>
              <div className="agent-usage-split">
                <div><span>{t('workspace.agent.usage.input')}</span><b>{activeUsage.promptTokens.toLocaleString()}</b></div>
                <div><span>{t('workspace.agent.usage.output')}</span><b>{activeUsage.completionTokens.toLocaleString()}</b></div>
                <div><span>{t('workspace.agent.usage.duration')}</span><b>{formatDuration(activeUsage.durationMs)}</b></div>
              </div>
            </div>
            <dl className="agent-usage-details">
              <div><dt>{t('workspace.agent.usage.provider')}</dt><dd>{activeUsage.provider || agent.name}</dd></div>
              <div><dt>{t('workspace.agent.usage.model')}</dt><dd title={activeUsage.model || modelLabel}>{activeUsage.model || modelLabel}</dd></div>
              <div><dt>{t('workspace.agent.usage.effort')}</dt><dd>{effortLabel(activeUsage.effort)}</dd></div>
            </dl>
            {activeUsage.estimated ? <p className="agent-pop-hint">{t('workspace.agent.usage.estimated')}</p> : null}
          </div>
        ) : null}
      </div>
    </aside>
  )
}
