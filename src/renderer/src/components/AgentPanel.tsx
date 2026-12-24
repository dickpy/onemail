import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Aperture,
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  Clock3,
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
  AgentModelOption,
  AgentModelCatalog,
  AgentSession
} from '../../../shared/types'
import i18n from '../i18n'
import { mailRange, useApp, visibleAccounts } from '../store'
import { cn } from '../utils'
import { AIProviderIcon } from './AIProviderIcon'
import openaiLogo from '../assets/ai/openai.svg'
import claudeLogo from '../assets/ai/claude.svg'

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
const MODEL_CHANNEL_KEY = 'onemail-agent-model-channel'
const EFFORT_KEY = 'onemail-agent-effort'
const PANEL_SIZE_KEY = 'onemail.assistant-panel-size'
const MIN_PANEL_WIDTH = 360
const MIN_PANEL_HEIGHT = 420
const DEFAULT_PANEL_WIDTH = 438
const DEFAULT_PANEL_HEIGHT = 640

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

function readPanelSize(): { width: number; height: number } | null {
  try {
    const parsed = JSON.parse(readStore(PANEL_SIZE_KEY) || 'null')
    if (parsed && Number.isFinite(parsed.width) && Number.isFinite(parsed.height)) {
      return { width: parsed.width, height: parsed.height }
    }
  } catch {
    // ignore invalid stored size
  }
  return null
}

function MascotAvatar() {
  return <svg viewBox="0 0 92 76" width="27" height="22" aria-hidden="true">
    <g transform="rotate(-4 46 42)">
      <rect x="9" y="18" width="68" height="48" rx="10" fill="#fff6e8" stroke="#2f3038" strokeWidth="2.8"/>
      <path d="M11 24 L43 43 L75 24" fill="none" stroke="#2f3038" strokeWidth="2.6" strokeLinejoin="round"/>
      <circle cx="35" cy="46" r="2.8" fill="#2f3038"/>
      <circle cx="51" cy="46" r="2.8" fill="#2f3038"/>
      <path d="M39 52 Q43 56 47 52" stroke="#2f3038" strokeWidth="2" fill="none" strokeLinecap="round"/>
      <rect x="61" y="28" width="10" height="13" rx="2" fill="#e0483f" transform="rotate(8 66 34)"/>
    </g>
  </svg>
}

function EngineLogo({ id, size = 20 }: { id: AgentEngine; size?: number }) {
  if (id === 'codex') return <img src={openaiLogo} width={size} height={size} alt="" draggable={false} style={{ objectFit: 'contain', display: 'block' }} />
  if (id === 'claude') return <img src={claudeLogo} width={size} height={size} alt="" draggable={false} style={{ objectFit: 'contain', display: 'block' }} />
  return <svg viewBox="0 0 92 76" width={Math.round(size * 1.16)} height={size} aria-hidden="true">
    <g transform="rotate(-4 46 42)">
      <rect x="9" y="18" width="68" height="48" rx="10" fill="#fff6e8" stroke="#2f3038" strokeWidth="2.8"/>
      <path d="M11 24 L43 43 L75 24" fill="none" stroke="#2f3038" strokeWidth="2.6" strokeLinejoin="round"/>
      <circle cx="35" cy="46" r="2.8" fill="#2f3038"/>
      <circle cx="51" cy="46" r="2.8" fill="#2f3038"/>
      <path d="M39 52 Q43 56 47 52" stroke="#2f3038" strokeWidth="2" fill="none" strokeLinecap="round"/>
      <rect x="61" y="28" width="10" height="13" rx="2" fill="#e0483f" transform="rotate(8 66 34)"/>
    </g>
  </svg>
}

function ModelProviderMark({ item, engine }: { item: AgentModelOption; engine: AgentEngine }) {
  if (item.provider && item.provider !== 'custom') return <AIProviderIcon preset={item.provider} size={20} />
  const source = item.label.includes('/') ? item.label.split('/')[0] : item.channel || item.id
  const palette = ['#4f6bff', '#8b5cf6', '#0ea5e9', '#d97706', '#0d9488', '#e11d48', '#7c3aed', '#2563eb']
  let hash = 0
  for (const char of source) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  const color = palette[hash % palette.length]
  const letter = source.replace(/^[^a-z0-9]+/i, '').slice(0, 1).toUpperCase() || '?'
  if (!item.label.includes('/') && !item.channel) return <EngineLogo id={engine} size={18} />
  return <span className="agent-model-initial" style={{ background: `color-mix(in srgb, ${color} 14%, var(--card-bg))`, color }}>{letter}</span>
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
  const [menuOpen, setMenuOpen] = useState<'usage' | null>(null)
  const [view, setView] = useState<'chat' | 'history' | 'picker'>('chat')
  const [feed, setFeed] = useState<FeedItem[]>([{ id: 'greeting', kind: 'note', text: '' }])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [usage, setUsage] = useState<AgentRunUsage | null>(null)
  const [sessions, setSessions] = useState<AgentSession[]>([])
  const [sessionFilter, setSessionFilter] = useState('')
  const [historyEngine, setHistoryEngine] = useState<'all' | AgentEngine>('all')
  const [modelChannel, setModelChannel] = useState('')
  const [modelQuery, setModelQuery] = useState('')
  const [useSelection, setUseSelection] = useState(true)
  const [showLatest, setShowLatest] = useState(false)
  const followFeed = useRef(true)
  const [sources, setSources] = useState<{ id: string; subject: string }[]>([])
  const [status, setStatus] = useState('')
  const [panelSize, setPanelSize] = useState<{ width: number; height: number } | null>(readPanelSize)
  const [resizing, setResizing] = useState(false)
  const lastPrompt = useRef('')
  const feedRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const runEffortRef = useRef<AgentEffort>(effort)

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      const frame = panelRef.current
      if (!frame) return
      const target = event.target as Node | null
      if (target && frame.contains(target)) return
      if (!(target instanceof Element)) return
      if (target.closest('.assistant-peek')) return
      if (!target.closest('.workspace, .titlebar')) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown, true)
    return () => document.removeEventListener('pointerdown', handlePointerDown, true)
  }, [open, setOpen])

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
      const storedChannel = readStore(`${MODEL_CHANNEL_KEY}.${engine}`)
      const match = result.models.find((item) => item.id === storedModel && (!storedChannel || (item.channelId ?? '') === storedChannel))
        ?? result.models.find((item) => item.id === storedModel)
        ?? result.models.find((item) => item.id === result.defaultModel && (!result.defaultChannelId || (item.channelId ?? '') === result.defaultChannelId))
        ?? result.models.find((item) => item.id === result.defaultModel)
        ?? result.models[0]
      const nextModel = match?.id ?? result.defaultModel
      setModel(nextModel)
      setModelChannel(match?.channelId ?? '')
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
    if (!menuOpen) return
    const handler = (event: MouseEvent) => {
      const target = event.target as Node
      if (dockRef.current && !dockRef.current.contains(target)) setMenuOpen(null)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [menuOpen])

  useEffect(() => {
    if (!menuOpen && view === 'chat') return
    const handler = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      event.preventDefault()
      event.stopPropagation()
      if (menuOpen) setMenuOpen(null)
      else setView('chat')
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [menuOpen, view])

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
        channelId: engine === 'builtin' ? modelChannel || undefined : undefined,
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
    setMenuOpen(null)
    setStatus('')
    setView('chat')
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
    setModelChannel('')
  }

  const chooseModel = (item: AgentModelOption) => {
    setModel(item.id)
    setModelChannel(item.channelId ?? '')
    writeStore(`${MODEL_KEY}.${engine}`, item.id)
    writeStore(`${MODEL_CHANNEL_KEY}.${engine}`, item.channelId ?? '')
    const found = catalog?.models.find((entry) => entry.id === item.id && (entry.channelId ?? '') === (item.channelId ?? ''))
    const efforts = effortList(catalog?.models, catalog, item.id)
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

  const openSession = (session: AgentSession) => {
    if (session.id !== sessionId) {
      setSessionId(session.id)
      setEngine(session.engine)
      setStatus('')
      setUsage(null)
    }
    setView('chat')
    setTimeout(() => inputRef.current?.focus(), 30)
  }

  const clampPanelSize = (value: { width: number; height: number }) => ({
    width: Math.round(Math.min(Math.max(MIN_PANEL_WIDTH, value.width), Math.max(MIN_PANEL_WIDTH, window.innerWidth - 24))),
    height: Math.round(Math.min(Math.max(MIN_PANEL_HEIGHT, value.height), Math.max(MIN_PANEL_HEIGHT, window.innerHeight - 24)))
  })

  const startPanelResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    const frame = panelRef.current
    if (!frame) return
    event.preventDefault()
    event.stopPropagation()
    const rect = frame.getBoundingClientRect()
    const origin = { x: event.clientX, y: event.clientY, width: rect.width, height: rect.height }
    let latest = { width: Math.round(rect.width), height: Math.round(rect.height) }
    setResizing(true)
    const move = (moveEvent: PointerEvent) => {
      latest = clampPanelSize({
        width: origin.width + origin.x - moveEvent.clientX,
        height: origin.height + origin.y - moveEvent.clientY
      })
      setPanelSize(latest)
    }
    const finish = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      setResizing(false)
      writeStore(PANEL_SIZE_KEY, JSON.stringify(latest))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish, { once: true })
    window.addEventListener('pointercancel', finish, { once: true })
  }

  const handleGripKeys = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const frame = panelRef.current
    if (!frame) return
    const rect = frame.getBoundingClientRect()
    const next = { width: Math.round(rect.width), height: Math.round(rect.height) }
    if (event.key === 'ArrowLeft') next.width += 24
    else if (event.key === 'ArrowRight') next.width -= 24
    else if (event.key === 'ArrowUp') next.height += 24
    else if (event.key === 'ArrowDown') next.height -= 24
    else if (event.key === 'Home') {
      next.width = DEFAULT_PANEL_WIDTH
      next.height = DEFAULT_PANEL_HEIGHT
    } else return
    event.preventDefault()
    const clamped = clampPanelSize(next)
    setPanelSize(clamped)
    writeStore(PANEL_SIZE_KEY, JSON.stringify(clamped))
  }

  const welcome = feed.length === 1 && feed[0].kind === 'note'
  const agent = AGENTS.find((item) => item.id === engine) ?? AGENTS[0]
  const effortOptions = effortList(catalog?.models, catalog, model)
  const catalogLoading = !catalog || catalog.engine !== engine
  const activeModelOption = catalog?.models.find((item) => item.id === model && (!modelChannel || (item.channelId ?? '') === modelChannel))
    ?? catalog?.models.find((item) => item.id === model)
  const modelLabel = activeModelOption?.label
    || model
    || (catalog ? t('workspace.agent.model.default') : t('workspace.agent.model.unconfigured'))
  const effortLabel = (value: AgentEffort) =>
    EFFORT_META[value] ? t(EFFORT_META[value].labelKey) : value
  const effortHint = (value: AgentEffort) =>
    EFFORT_META[value] ? t(EFFORT_META[value].descKey) : ''
  const currentEffortLabel = effortLabel(effort)
  const effortShort = (value: AgentEffort) =>
    value === 'low' || value === 'medium' || value === 'high' ? t(`workspace.agent.effortShort.${value}`) : effortLabel(value)
  const activeUsage = usage && !busy ? usage : null
  const waiting = approval?.sessionId === sessionId
  const statusLabel = waiting
    ? t('workspace.agent.status.waiting')
    : busy
      ? t(`workspace.agent.status.${status || 'working'}`)
      : ''
  const contextIds = selectedIds.length ? selectedIds : selected ? [selected.id] : []
  const headerStatus = statusLabel || (contextIds.length ? t('workspace.agent.contextReady') : '')
  const query = modelQuery.trim().toLowerCase()
  const visibleModels = (catalog?.models ?? []).filter(item =>
    !query || `${item.label} ${item.id} ${item.channel ?? ''} ${item.hint ?? ''}`.toLowerCase().includes(query)
  )
  const modelTag = (item: AgentModelOption) =>
    /reason|thinking|r1/i.test(item.id) ? t('workspace.agent.tagReasoning')
      : /flash|haiku|mini|turbo|lite|instant|fast/i.test(item.id) ? t('workspace.agent.tagFast')
        : item.id === catalog?.defaultModel ? t('workspace.agent.tagRecommended') : ''
  const shortModelName = (label: string) => label.includes('/') ? label.split('/').pop() || label : label
  const modelSelected = (item: AgentModelOption) => item.id === model && (item.channelId ?? '') === (modelChannel || activeModelOption?.channelId || '')
  const sessionText = sessionFilter.trim().toLowerCase()
  const matchingSessions = sessions.filter(item =>
    (item.title || t('workspace.agent.unnamedSession')).toLowerCase().includes(sessionText) &&
    (historyEngine === 'all' || item.engine === historyEngine)
  )
  const dayStart = (value: number) => { const date = new Date(value); date.setHours(0, 0, 0, 0); return date.getTime() }
  const todayStart = dayStart(Date.now())
  const sessionGroups = (['today', 'yesterday', 'earlier'] as const).map(key => ({
    key,
    items: matchingSessions.filter(session => key === 'today' ? session.updatedAt >= todayStart
      : key === 'yesterday' ? session.updatedAt >= todayStart - 86400000 && session.updatedAt < todayStart
        : session.updatedAt < todayStart - 86400000)
  })).filter(group => group.items.length)
  const sessionTime = (value: number, key: 'today' | 'yesterday' | 'earlier') => {
    const date = new Date(value)
    const locale = i18n.language === 'en' ? 'en-US' : 'zh-CN'
    return key === 'earlier'
      ? date.toLocaleDateString(locale, { month: '2-digit', day: '2-digit' })
      : date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  }
  const contextLabel = selectedIds.length
    ? t('workspace.agent.contextCount', { count: selectedIds.length })
    : selected ? selected.subject || t('mail.common.noSubject') : ''
  const tools = feed.filter((item): item is ToolItem => item.kind === 'tool')
  const firstTool = feed.findIndex((item) => item.kind === 'tool')

  if (!open) return null

  return (
    <aside ref={panelRef} className={cn('agent-panel agent-floating', resizing && 'resizing')}
      style={panelSize ? { width: panelSize.width, height: panelSize.height } : undefined}>
      <div
        className="agent-float-grip"
        role="separator"
        aria-label={t('workspace.agent.resize')}
        aria-valuemin={MIN_PANEL_WIDTH}
        aria-valuenow={panelSize?.width ?? DEFAULT_PANEL_WIDTH}
        tabIndex={0}
        title={t('workspace.agent.resizeHint')}
        onPointerDown={startPanelResize}
        onDoubleClick={() => {
          setPanelSize(null)
          writeStore(PANEL_SIZE_KEY, '')
        }}
        onKeyDown={handleGripKeys}
      />

      <div className="agent-head">
        <span className="agent-logo agent-float-logo"><MascotAvatar /></span>
        <div className="agent-title">
          <b>{t('workspace.agent.title')}</b>
          {headerStatus ? (
            <span className={cn('agent-status', busy && 'working')}>
              <i />
              {headerStatus}
            </span>
          ) : null}
        </div>
        <button type="button" className="agent-newchat" title={t('workspace.agent.newSession')} onClick={startNew}>
          <Plus size={13} /><span>{t('workspace.agent.newSession')}</span>
        </button>
        <button type="button" className={cn('agent-icon', view === 'history' && 'active')} aria-pressed={view === 'history'}
          title={t('workspace.agent.history')}
          onClick={() => {
            if (view === 'history') setView('chat')
            else {
              setSessionFilter('')
              setHistoryEngine('all')
              loadSessions()
              setView('history')
            }
          }}>
          <History size={15} />
        </button>
        <button className="agent-icon" title={t('workspace.common.close')} onClick={() => setOpen(false)}><X size={15} /></button>
      </div>

      {view === 'picker' ? (
        <div className="agent-picker">
          <div className="agent-picker-top">
            <button type="button" className="agent-page-back" aria-label={t('workspace.agent.backToChat')} onClick={() => setView('chat')}><ArrowLeft size={15} /></button>
            <b>{t('workspace.agent.pickerTitle')}</b>
            <small>{t('workspace.agent.pickerHint')}</small>
          </div>
          <label className="agent-picker-search">
            <Search size={14} />
            <input autoFocus value={modelQuery} onChange={event => setModelQuery(event.target.value)} placeholder={t('workspace.agent.searchModels')} />
          </label>
          <div className="agent-picker-split">
            <aside className="agent-engine-rail">
              <div className="agent-rail-cap">{t('workspace.agent.engineLabel')}</div>
              {AGENTS.map((item) => {
                const unavailable = item.id !== 'builtin' && !!localOnly
                return <button type="button" key={item.id} className={cn('agent-engine-item', engine === item.id && 'on')}
                  disabled={unavailable} aria-pressed={engine === item.id}
                  title={unavailable ? t('workspace.agent.localOnlyEngine') : t(item.descKey)}
                  onClick={() => chooseEngine(item.id)}>
                  <span className="agent-engine-row"><EngineLogo id={item.id} size={20} /><b>{item.name}</b></span>
                  <small>{t(`workspace.agent.engineShort.${item.id}`)}</small>
                </button>
              })}
            </aside>
            <section className="agent-model-pane">
              <div className="agent-model-head">{t('workspace.agent.modelMenu')}<small>{t('workspace.agent.modelsAvailable', { count: visibleModels.length })}</small></div>
              {catalogLoading ? (
                <div className="agent-pop-loading"><Loader2 size={14} className="spin" /><span>{t('workspace.agent.modelsLoading')}</span></div>
              ) : visibleModels.length ? (
                <div className="agent-model-cards" role="listbox" aria-label={t('workspace.agent.modelMenu')}>
                  {visibleModels.map((item) => {
                    const selected = modelSelected(item)
                    const tag = modelTag(item)
                    const sub = [item.channel || item.hint, item.label !== item.id && !item.label.includes('/') ? item.id : ''].filter(Boolean).join(' · ')
                    return <button type="button" key={`${item.channelId ?? ''}:${item.id}`} role="option" aria-selected={selected}
                      className={cn('agent-model-card', selected && 'on')} onClick={() => { chooseModel(item); setModelQuery(''); setView('chat') }}>
                      <span className="agent-model-card-logo">
                        <ModelProviderMark item={item} engine={engine} />
                      </span>
                      <span className="agent-model-card-copy">
                        <b title={item.label}>{shortModelName(item.label)}</b>
                        {sub ? <small>{sub}</small> : null}
                      </span>
                      {tag && !selected ? <span className="agent-model-tag">{tag}</span> : null}
                      <span className="agent-model-dot">{selected ? <Check size={11} /> : null}</span>
                    </button>
                  })}
                </div>
              ) : (
                <button type="button" className="agent-model-empty" onClick={() => { openSettings('ai'); setView('chat') }}>
                  {catalog?.hint || (query ? t('workspace.agent.noMatches') : t('workspace.agent.modelsEmpty'))}
                </button>
              )}
              <div className="agent-model-footnote">{t('workspace.agent.pickInstant')}</div>
            </section>
          </div>
          <div className="agent-picker-foot">
            <span className="agent-effort-label">{t('workspace.agent.effortHead')}</span>
            <div className="agent-effort-seg">
              {effortOptions.map((value) => (
                <button type="button" key={value} className={cn(effort === value && 'on')} onClick={() => chooseEffort(value)}>{effortShort(value)}</button>
              ))}
            </div>
            <button type="button" className="agent-settings-link" onClick={() => { openSettings('ai'); setView('chat') }}>
              {t('workspace.agent.channelSettings')} →
            </button>
          </div>
        </div>
      ) : view === 'history' ? (
        <div className="agent-history-page">
          <div className="agent-history-top">
            <button type="button" className="agent-page-back" aria-label={t('workspace.agent.backToChat')} onClick={() => setView('chat')}><ArrowLeft size={15} /></button>
            <b>{t('workspace.agent.history')}</b>
            <small>{t('workspace.agent.sessionCount', { count: sessions.length })}</small>
          </div>
          <label className="agent-history-search">
            <Search size={14} />
            <input value={sessionFilter} onChange={event => setSessionFilter(event.target.value)} placeholder={t('workspace.agent.searchSessions')} />
          </label>
          <div className="agent-history-chips">
            <button type="button" className={cn('agent-history-chip', historyEngine === 'all' && 'on')} onClick={() => setHistoryEngine('all')}>{t('workspace.agent.allEngines')}</button>
            {AGENTS.map((item) => (
              <button type="button" key={item.id} className={cn('agent-history-chip', historyEngine === item.id && 'on')} onClick={() => setHistoryEngine(item.id)}>
                <EngineLogo id={item.id} size={14} />{item.name}
              </button>
            ))}
          </div>
          <div className="agent-history-list">
            {sessionGroups.map((group) => (
              <div key={group.key}>
                <div className="agent-history-group">{t(`workspace.agent.historyGroup.${group.key}`)}</div>
                {group.items.map((session) => (
                  <button type="button" key={session.id} className={cn('agent-history-row', session.id === sessionId && 'cur')} onClick={() => openSession(session)}>
                    <span className="agent-history-logo"><EngineLogo id={session.engine} size={20} /></span>
                    <span className="agent-history-copy">
                      <b>{session.title || t('workspace.agent.unnamedSession')}</b>
                      <small>{AGENTS.find((item) => item.id === session.engine)?.name ?? 'onemail'}</small>
                    </span>
                    {session.id === sessionId ? <span className="agent-history-current">{t('workspace.agent.currentSession')}</span> : null}
                    <time>{sessionTime(session.updatedAt, group.key)}</time>
                  </button>
                ))}
              </div>
            ))}
            {!sessionGroups.length ? (
              <div className="agent-history-empty">
                <MascotAvatar />
                <p>{t(sessions.length ? 'workspace.agent.noMatches' : 'workspace.agent.noHistory')}</p>
              </div>
            ) : null}
          </div>
          <div className="agent-history-foot"><Clock3 size={12} />{t('workspace.agent.historyLocalHint')}</div>
        </div>
      ) : <>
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
            <button type="button" className="agent-model-pill"
              title={`${t('workspace.agent.modelMenu')}: ${agent.name} · ${modelLabel}`}
              onClick={() => { setModelQuery(''); setMenuOpen(null); setView('picker') }}>
              <span className="agent-model-pill-logo"><EngineLogo id={engine} size={15} /></span>
              <b>{agent.name}</b>
              <span className="agent-model-pill-sep">·</span>
              <span className="agent-model-pill-name">{modelLabel}</span>
              <ChevronDown size={11} />
            </button>
            {effortOptions.length > 1 ? (
              <button type="button" className="agent-effort-chip"
                title={`${t('workspace.agent.effortHead')}: ${currentEffortLabel} · ${effortHint(effort)}`}
                aria-label={`${t('workspace.agent.effortHead')}: ${currentEffortLabel}`}
                onClick={() => { setModelQuery(''); setMenuOpen(null); setView('picker') }}>
                <span>{effortShort(effort)}</span>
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
      </>}
    </aside>
  )
}
