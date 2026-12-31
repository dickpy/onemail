import { ModelPopup, ModelChannels } from './AgentModelMenu'
import { DeskPanel, useDesk, forgetDesk, importFiles, outputs } from './AgentDesk'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BookOpen, PanelsTopLeft, AtSign, FilePenLine, ArrowUpRight, Paperclip,
  ArrowLeft, PanelLeftClose, PanelLeftOpen, MailPlus, SquarePen, Sun, Sunrise,
  Pencil,
  PanelLeft,
  PanelRight,
  Pin,
  PinOff,
  Trash2,
  ArrowDown,
  ArrowUp,
  Clock3, Workflow,
  Search,
  Sparkles,
  Check,
  ChevronDown, FolderInput, Folder,
  Gauge,
  History,
  Eye,
  Loader2,
  Mail,
  Plus,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Square,
  X
} from 'lucide-react'
import type {
  Account,
  AgentEffort,
  AgentEngine,
  AgentEvent,
  AgentModelOption,
  AgentModelCatalog,
  AgentProcessEntry,
  AgentSession,
  AgentSource
} from '../../../shared/types'
import i18n from '../i18n'
import { mailRange, useApp, visibleAccounts } from '../store'
import { cn } from '../utils'
import { AgentAnswer } from './AgentAnswer'
import { confirmAction, promptValue } from './PromptDialog'
import { BrandMark } from './Brand'
import { ModelIcon } from './AIProviderIcon'
import { AgentToday } from './AgentToday'
import { AgentReferences, type Reference } from './AgentReferences'
import { MessageCenter, useChannelInbox } from './MessageCenter'
import { MessagesSquare as ChannelIcon } from 'lucide-react'
import { AgentTasks, useTaskState } from './AgentTasks'
import type { AgentRun } from '../../../shared/agentSchedule'
import postcard from '../assets/assistant-post.png'
import gemini from '../assets/ai/gemini.svg'
import { AgentDraft, parsePreview, workingDraft, type Preview, type WorkingDraft } from './AgentDraft'
import { inferRecipientsForDraft } from '../draftRecipients'
import { AgentMailPane } from './AgentMailPane'
import { LibraryView } from './LibraryView'
import { KbPickerModal, KbRefPreviewModal } from './KbPickerModal'
import { buildTimeline, formatElapsedDuration, historyRowsToFeed, type FeedItem, type TimelineItem } from './agentTimeline'
import { ProviderLogo } from './ProviderLogo'
import openaiLogo from '../assets/ai/openai.svg'
import claudeLogo from '../assets/ai/claude.svg'
type AgentPermissionMode = 'readonly' | 'approval' | 'full'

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

const SESSION_KEY = 'onemail-agent-session'
const ENGINE_KEY = 'onemail-agent-engine'
const MODEL_KEY = 'onemail-agent-model'
const MODEL_CHANNEL_KEY = 'onemail-agent-model-channel'
const EFFORT_KEY = 'onemail-agent-effort'
function effortKey(engine: string, channel: string, model: string) {
  return channel ? `${EFFORT_KEY}.${engine}.${channel}.${model}` : `${EFFORT_KEY}.${engine}`
}
const LIBRARY_COUNT_KEY = 'onemail.library.count'
const PANEL_SIZE_KEY = 'onemail.assistant-panel-size'
const MIN_PANEL_WIDTH = 360
const MIN_PANEL_HEIGHT = 420
const DEFAULT_PANEL_WIDTH = 564
const DEFAULT_PANEL_HEIGHT = 792
const PERMISSION_MODES: AgentPermissionMode[] = ['readonly', 'approval', 'full']

const AGENTS: { id: AgentEngine; name: string; descKey: string }[] = [
  { id: 'builtin', name: 'onemail', descKey: 'workspace.agent.agents.builtin.desc' },
  { id: 'codex', name: 'Codex', descKey: 'workspace.agent.agents.codex.desc' },
  { id: 'claude', name: 'Claude', descKey: 'workspace.agent.agents.claude.desc' }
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

function EngineLogo({ id, size = 20 }: { id: AgentEngine; size?: number }) {
  if (id === 'codex') return <img src={openaiLogo} width={size} height={size} alt="" draggable={false} style={{ objectFit: 'contain', display: 'block' }} />
  if (id === 'claude') return <img src={claudeLogo} width={size} height={size} alt="" draggable={false} style={{ objectFit: 'contain', display: 'block' }} />
  return <BrandMark size={size} />
}

function AccountLogos({ accounts, size = 22 }: { accounts: Account[]; size?: number }) {
  if (!accounts.length) return <span className="aw-scope-logo fallback"><Mail size={15}/></span>
  if (accounts.length === 1) {
    return <span className="aw-scope-logo single">
      <ProviderLogo email={accounts[0].email} provider={accounts[0].provider} size={size}/>
    </span>
  }
  return <span className="aw-scope-logo stack" aria-hidden="true">
    {accounts.slice(0, 3).map(account => <ProviderLogo key={account.id} email={account.email}
      provider={account.provider} size={Math.max(16, size - 4)}/>)}
  </span>
}

function effortList(models: AgentModelCatalog['models'] | undefined, catalog: AgentModelCatalog | null, model: string, channel?: string): AgentEffort[] {
  const found = models?.find(item => item.id === model && (!channel || item.channelId === channel))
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

// Working copies stay in this renderer until transferred to Compose or explicitly saved.
// Restore a workspace when switching accounts, but start a fresh home on app launch.
const workspaceSessions = new Map<string, string>()
const workingCopies = new Map<string, WorkingDraft>()

function ProcessBlock({
  item,
  statusLabel
}: {
  item: Extract<TimelineItem, { kind: 'process' }>
  statusLabel: string
}) {
  const { t } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!item.active) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [item.active])
  const title = item.active
    ? item.startedAt !== undefined && item.startedAt > 0
      ? t('workspace.agent.workingFor', { time: formatElapsedDuration(Math.max(0, now - item.startedAt), zh) })
      : statusLabel || t('workspace.agent.status.thinking')
    : item.durationMs !== undefined
      ? t('workspace.agent.durationTaken', { time: formatElapsedDuration(item.durationMs, zh) })
      : t('workspace.agent.reasoning')
  const lastEntryIndex = item.entries.length - 1

  const renderEntry = (entry: AgentProcessEntry, index: number) => {
    if (entry.kind === 'tool' && entry.tool) {
      const tool = entry.tool
      return <div key={index} className={cn('agent-step', tool.ok === true && 'ok', tool.ok === false && 'fail')}>
        <span className="agent-step-icon">
          {tool.ok === undefined ? <Loader2 size={11} className="spin" /> : tool.ok ? <Check size={11} /> : <X size={11} />}
        </span>
        <span className="agent-step-name">{TOOL_LABELS[tool.name] ? t(TOOL_LABELS[tool.name]) : tool.name}</span>
        <span className="agent-step-detail">{tool.result || tool.detail}</span>
      </div>
    }
    if (entry.kind === 'note') {
      return <div key={index} className="agent-trace-note">{entry.text}</div>
    }
    return <div key={index} className="agent-trace-text">
      {entry.text}
      {item.active && index === lastEntryIndex && <span className="agent-stream-caret" aria-hidden="true" />}
    </div>
  }

  return <details className={cn('agent-process', item.active && 'active')}>
    <summary>
      {item.active && <Loader2 size={12} className="spin agent-process-spin" />}
      <span className="agent-process-title">{title}</span>
      <ChevronDown size={12} className="chev" />
    </summary>
    <div className="agent-process-body">
      {item.entries.map(renderEntry)}
    </div>
  </details>
}

export function AgentPanel({ workspaceScope }: { workspaceScope?: string }) {
  const workspace = workspaceScope !== undefined
  const { t } = useTranslation()
  const open = useApp(state => workspace ? state.view === 'assistant' : state.aiOpen)
  const mailRequest = useApp(state => state.assistantMailRequest)
  const consumedMailRequest = useRef(0)
  const setOpen = useApp((state) => state.setAiOpen)
  const selected = useApp((state) => state.selectedMessage)
  const selectedIds = useApp((state) => state.selectedIds)
  const approval = useApp((state) => state.mcpApproval)
  const settings = useApp((state) => state.settings)
  const state = useApp.getState()
  const accountFilter = workspaceScope ?? state.accountFilter
  const allAccounts = visibleAccounts({ accounts: state.accounts, accountFilter: '' })
  const accounts = visibleAccounts({ accounts: state.accounts, accountFilter })
  const range = mailRange({ accountFilter })
  const sessionKey = `${SESSION_KEY}${workspace ? '.workspace' : ''}.${JSON.stringify(accounts.map((item) => item.id))}`
  const scope = accountFilter ? accounts[0]?.email : t('workspace.common.allAccounts')
  const localOnly = settings?.ai.localOnly || accounts.some((account) => settings?.ai.localAccountIds.includes(account.id))
  const toast = useApp((state) => state.toast)
  const openSettings = useApp((state) => state.openSettings)
  const permissionMode: AgentPermissionMode = settings?.mcp.readOnly === false
    ? settings.mcp.requireApproval === false ? 'full' : 'approval'
    : 'readonly'

  const [sessionId, setSessionId] = useState(() => (workspace ? workspaceSessions.get(sessionKey) : readStore(sessionKey)) || newSessionId())
  const [draft, setDraftState] = useState<WorkingDraft | undefined>(() => workspace ? workingCopies.get(sessionId) : undefined)
  const desk = useDesk(sessionKey + sessionId)
  const revision = useRef<(typeof desk.tabs)[number] | undefined>(undefined)
  const editing = desk.active === 'draft'
  const mailPane = desk.active
  const showDraft = () => desk.open({id:'draft',kind:'draft',name:t('workspace.agent.draft')})
  function library() {
    setMenuOpen(null)
    setSearchVisible(false)
    setSessionFilter('')
    setView('library')
    window.dispatchEvent(new CustomEvent('onemail:close-kb-reader'))
  }
  async function upload(preview = false){
    try {
      const files = await importFiles()
      for (const f of files) if (f.error) toast('error',f.name+': '+f.error)
      const valid=files.filter(f=>!f.error)
      if (!valid.length) return
      if (preview) return desk.open(...valid)
      const room = 4 - desk.refs.length
      if (valid.length > room) {
        toast('info', tr('每次最多引用 4 个文件，请减少选择后重试。','Attach up to 4 files. Select fewer files and retry.'))
        return
      }
      desk.patch({ refs: [...desk.refs, ...valid] })
      inputRef.current?.focus()
    } catch(e){toast('error',String(e))}
  }
  const draftRef = useRef(draft)
  const sentDraft = useRef<WorkingDraft | undefined>(undefined)
  const finished = useRef(false)
  function updateDraft(next?: WorkingDraft) {
    draftRef.current = next
    setDraftState(next)
    if (next) workingCopies.set(sessionId, next)
    else workingCopies.delete(sessionId)
  }
  const [engine, setEngine] = useState<AgentEngine>(() => {
    if (localOnly) return 'builtin'
    const stored = readStore(ENGINE_KEY)
    return stored === 'codex' || stored === 'claude' || stored === 'builtin' ? stored : 'builtin'
  })
  const [engineAvailability, setEngineAvailability] = useState<Record<AgentEngine, boolean> | null>(null)
  const refreshEngines = () => {
    void window.onemail.agentEngines().then((list) => {
      const map = Object.fromEntries(list.map(item => [item.engine, item.available])) as Record<AgentEngine, boolean>
      setEngineAvailability(map)
    }).catch(() => undefined)
  }
  useEffect(() => { refreshEngines() }, [])
  useEffect(() => {
    if (!engineAvailability || engine === 'builtin' || engineAvailability[engine] !== false) return
    const name = engine === 'codex' ? 'Codex' : 'Claude'
    setEngine('builtin')
    setModel('')
    setModelChannel('')
    writeStore(ENGINE_KEY, 'builtin')
    toast('info', t('workspace.agent.engineUnavailable', { name }))
  }, [engineAvailability, engine])
  const [catalog, setCatalog] = useState<AgentModelCatalog | null>(null)
  const [model, setModel] = useState('')
  const [effort, setEffort] = useState<AgentEffort>('medium')
  useEffect(() => {
    if (localOnly && engine !== 'builtin') setEngine('builtin')
  }, [localOnly, engine])

  const [menuOpen, setMenuOpen] = useState<'usage' | 'engine' | 'model' | 'effort' | 'permission' | 'mail' | 'scope' | 'plus' | null>(null)
  const [kbPickerOpen, setKbPickerOpen] = useState(false)
  const [kbRefs, setKbRefs] = useState<{ id: string; name: string; text: string; ext: string }[]>([])
  const [previewKbId, setPreviewKbId] = useState<string>()
  const plusTriggerRef = useRef<HTMLButtonElement>(null)
  const [menuAnchor, setMenuAnchor] = useState<{ left: number; width: number } | null>(null)
  const [view, setView] = useState<'chat' | 'history' | 'tasks' | 'messages' | 'library'>('chat')
  const [libraryCount, setLibraryCount] = useState<number | null>(() => {
    const cached = Number(readStore(LIBRARY_COUNT_KEY))
    return Number.isFinite(cached) && cached >= 0 ? cached : null
  })
  const [sidebarCollapsed, setCollapsed] = useState(() => readStore('onemail.ai.sidebar') === 'collapsed')
  // Preview layout is temporary. Keep the user's normal sidebar preference intact.
  const [previewFold, setPreviewFold] = useState<boolean>()
  const collapsed = previewFold ?? sidebarCollapsed
  const [searchVisible, setSearchVisible] = useState(false)
  const [taskSeed,setTaskSeed]=useState('')
  const [taskRun, setTaskRun] = useState<string>()
  const taskData = useTaskState(workspace && open)
  const inbox = useChannelInbox(workspace && open ? taskData.routes : undefined)
  const channelRequest = useApp(state => state.assistantChannelRequest)
  useEffect(() => {
    if (!workspace || !open || !channelRequest) return
    setMenuOpen(null)
    setSearchVisible(false)
    setView('messages')
  }, [workspace, open, channelRequest])
  const [homeSummary, setHomeSummary] = useState('')
  const [clock, setClock] = useState(() => new Date())
  const zh = i18n.language.startsWith('zh')
  const tr = (cn: string, en: string) => zh ? cn : en
  useEffect(() => {
    if (!workspace || !open) return
    setClock(new Date())
    const id = setInterval(() => setClock(new Date()), 60000)
    return () => clearInterval(id)
  }, [workspace,open])
  const [feed, setFeed] = useState<FeedItem[]>([{ id: 'greeting', kind: 'note', text: '' }])
  const welcome = feed.length === 1 && feed[0].kind === 'note'
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [usage, setUsage] = useState<AgentRunUsage | null>(null)
  const [sessions, setSessions] = useState<AgentSession[]>([])
  const historyScroll = useRef(0)
  const [sessionFilter, setSessionFilter] = useState('')
  const [historyEngine, setHistoryEngine] = useState<'all' | AgentEngine>('all')
  const [modelChannel, setModelChannel] = useState('')
  const effortTriggerRef = useRef<HTMLButtonElement>(null)
  const [useSelection, setUseSelection] = useState(!workspace)
  const [showLatest, setShowLatest] = useState(false)
  const followFeed = useRef(true)
  const autoScrollUntil = useRef(0)
  const lastScrollTop = useRef(0)
  const userScrollIntent = useRef(0)
  const touchY = useRef(0)
  const scrollFrame = useRef(0)
  const sources = useRef<AgentSource[]>([])
  const messages = useApp(state => state.messages)
  const [attached, setAttached] = useState<Reference[]>([])
  const pendingAttachments = useRef<Reference[] | null>(null)
  const [mailQuery, setMailQuery] = useState('')
  const sentInSession = useRef(false)
  const [status, setStatus] = useState('')
  const [panelSize, setPanelSize] = useState<{ width: number; height: number } | null>(readPanelSize)
  const [onLeft, setOnLeft] = useState(false)
  const [resizing, setResizing] = useState(false)
  const lastPrompt = useRef('')
  const feedRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const modelTriggerRef = useRef<HTMLButtonElement>(null)
  const permissionTriggerRef = useRef<HTMLButtonElement>(null)
  const engineTriggerRef = useRef<HTMLButtonElement>(null)
  const usageTriggerRef = useRef<HTMLButtonElement>(null)

  const scrollTarget = () => {
    const feed = feedRef.current
    if (!feed) return null
    return feed.closest<HTMLElement>('.agent-full.aw-welcome .aw-main') ?? feed
  }

  const pinToLatest = () => {
    const target = scrollTarget()
    if (!target) return
    autoScrollUntil.current = performance.now() + 180
    cancelAnimationFrame(scrollFrame.current)
    const apply = () => {
      if (!target.isConnected) return
      target.scrollTop = target.scrollHeight
      lastScrollTop.current = target.scrollTop
      setShowLatest(false)
    }
    apply()
    scrollFrame.current = requestAnimationFrame(() => {
      apply()
      scrollFrame.current = requestAnimationFrame(apply)
    })
  }

  useEffect(() => {
    if (workspace) return
    const panel = panelRef.current
    const shell = panel?.closest<HTMLElement>('.app-shell')
    if (!panel || !shell) return
    const observer = new ResizeObserver(() => {
      shell.style.setProperty('--floating-width', panel.offsetWidth + 'px')
    })
    observer.observe(panel)
    return () => {
      observer.disconnect()
      shell.style.removeProperty('--floating-width')
    }
  }, [])
  const runEffortRef = useRef<AgentEffort>(effort)

  useEffect(() => () => cancelAnimationFrame(scrollFrame.current), [])

  useEffect(() => {
    if (!open || workspace) return
    const handlePointerDown = (event: PointerEvent) => {
      const frame = panelRef.current
      if (!frame) return
      const target = event.target as Node | null
      if (target && frame.contains(target)) return
      if (target instanceof Element && target.closest('.app-dialog, .reader-pane, .list-pane, .inbox-nav')) return
      if (!(target instanceof Element)) return
      if (target.closest('.reply-assistant')) return
      if (!target.closest('.workspace, .titlebar')) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown, true)
    return () => document.removeEventListener('pointerdown', handlePointerDown, true)
  }, [open, setOpen])

  useEffect(() => {
    followFeed.current = true
    setShowLatest(false)
    autoScrollUntil.current = 0
    lastScrollTop.current = 0
    userScrollIntent.current = 0
    historyScroll.current = 0
    setSessionFilter('')
    setUseSelection(!workspace)
    finished.current = false
    const copy = workspace ? workingCopies.get(sessionId) : undefined
    setDraftState(copy)
    draftRef.current = copy
    setAttached(pendingAttachments.current ?? [])
    setKbRefs([])
    pendingAttachments.current = null
    setInput('')
    sentInSession.current = false
    if (workspace) workspaceSessions.set(sessionKey, sessionId)
    else writeStore(sessionKey, sessionId)
    sources.current = []
    return () => { void window.onemail.agentCancel(sessionId) }
  }, [sessionId])

  useEffect(() => {
    if (!workspace || !open || !mailRequest || consumedMailRequest.current === mailRequest.nonce) return
    consumedMailRequest.current = mailRequest.nonce
    const mailItem: Reference = { id: mailRequest.id, subject: mailRequest.title || t('mail.common.noSubject') }
    if (mailRequest.newSession) {
      void window.onemail.agentCancel(sessionId)
      const nextId = newSessionId()
      pendingAttachments.current = [mailItem]
      setFeed([{ id: 'greeting', kind: 'note', text: '' }])
      setUsage(null)
      setBusy(false)
      setMenuOpen(null)
      setMenuAnchor(null)
      setStatus('')
      updateDraft(undefined)
      setInput('')
      setSessionId(nextId)
      if (workspace) workspaceSessions.set(sessionKey, nextId)
    } else {
      setAttached(items => items.some(item => item.id === mailRequest.id && !item.attachmentId)
        ? items : [...items, mailItem])
    }
    setView('chat')
    setSearchVisible(false)
    useApp.setState({ assistantMailRequest: null })
    setTimeout(() => inputRef.current?.focus(), 30)
  }, [workspace, open, mailRequest, t])

  const loadSessions = () => {
    void window.onemail.agentSessions(200, range).then(setSessions).catch(() => {})
  }

  useEffect(() => {
    loadSessions()
  }, [sessionId, taskData, open])

  useEffect(() => {
    if (!workspace || !open) return
    let cancelled = false
    void window.onemail.kbList().then(data => {
      if (cancelled) return
      setLibraryCount(data.docs.length)
      writeStore(LIBRARY_COUNT_KEY, String(data.docs.length))
    }).catch(() => {})
    return () => { cancelled = true }
  }, [workspace, open])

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
      const efforts = effortList(result.models, result, nextModel, match?.channelId)
      const storedEffort = readStore(match?.channelId ? effortKey(engine, match.channelId, nextModel) : `${EFFORT_KEY}.${engine}`) as AgentEffort
      const preferred = match?.channelId ? match.defaultEffort : undefined
      const nextEffort = preferred ?? (efforts.includes(storedEffort) ? storedEffort : efforts.includes('medium') ? 'medium' : efforts.at(-1) ?? 'medium')
      setEffort(nextEffort)
    }).catch(() => {
      if (cancelled) return
      setCatalog({ engine, models: [], defaultModel: '', efforts: ['low', 'medium', 'high'], hint: t('workspace.agent.modelsLoadFailed') })
    })
    return () => {
      cancelled = true
    }
  }, [engine, settings?.ai.channels])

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
    if (!open || view === 'tasks' || view === 'library' || (!menuOpen && view === 'chat' && !editing && !searchVisible)) return
    const handler = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || document.querySelector('dialog[open]')) return
      event.preventDefault()
      event.stopPropagation()
      if (menuOpen) setMenuOpen(null)
      else if (searchVisible) { setSearchVisible(false); setSessionFilter('') }
      else if (editing) desk.hide()
      else setView('chat')
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, menuOpen, view, editing, searchVisible])

  useEffect(() => {
    let cancelled = false
    void window.onemail.agentHistory(sessionId, 100, range).then((rows) => {
      if (cancelled || sentInSession.current) return
      if (!rows.length) {
        setFeed([{ id: 'greeting', kind: 'note', text: '' }])
        return
      }
      setFeed(historyRowsToFeed(rows))
    }).catch(() => {
      // history is optional
    })
    return () => {
      cancelled = true
    }
  }, [sessionId])

  useEffect(() => {
    return window.onemail.onEvent((event) => {
      if (event.type === 'window-closed' && workspace) {
        setMenuOpen(null)
        setSearchVisible(false)
        setSessionFilter('')
        setView('chat')
        return
      }
      if (event.type !== 'agent') return
      const payload = event.payload as AgentEvent
      if (payload.sessionId !== sessionId) return
      if (payload.type === 'sources') {
        sources.current = [...sources.current, ...payload.sources]
        return
      }
      if (payload.type === 'text-delta') {
        setStatus('generating')
        const currentSources = sources.current
        const now = Date.now()
        setFeed((prev) => {
          const last = prev[prev.length - 1]
          if (last && last.kind === 'assistant') {
            return [...prev.slice(0, -1), { ...last, text: last.text + payload.text, sources: currentSources, at: now }]
          }
          return [...prev, { id: `a-${now}`, kind: 'assistant', text: payload.text, sources: currentSources, at: now }]
        })
        return
      }
      if (payload.type === 'reasoning-delta') {
        setStatus('thinking')
        const now = Date.now()
        setFeed((prev) => {
          const last = prev[prev.length - 1]
          if (last && last.kind === 'reasoning') {
            return [...prev.slice(0, -1), { ...last, text: last.text + payload.text, at: now }]
          }
          return [...prev, { id: `r-${now}`, kind: 'reasoning', text: payload.text, at: now }]
        })
        return
      }
      if (payload.type === 'tool-call') {
        setStatus(/list_|search_/.test(payload.name) ? 'searching' : payload.name === 'read_mail' ? 'reading' : 'working')
        const now = Date.now()
        setFeed((prev) => [...prev, {
          id: payload.id,
          kind: 'tool',
          name: payload.name,
          detail: payload.summary,
          at: now
        }])
        return
      }
      if (payload.type === 'tool-result') {
        setStatus('analyzing')
        const now = Date.now()
        setFeed((prev) => prev.map((item) => item.kind === 'tool' && item.id === payload.id && item.ok === undefined
          ? { ...item, ok: payload.ok, result: payload.summary, endedAt: now }
          : item))
        return
      }
      if (payload.type === 'done') {
        finished.current = true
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

  useLayoutEffect(() => {
    if (!open || view !== 'chat' || !followFeed.current) return
    pinToLatest()
  }, [feed, busy, view, open, workspace, editing, mailPane])

  useEffect(() => {
    const node = feedRef.current
    if (!node || !open || view !== 'chat') return
    let frame = 0
    const stayPinned = () => {
      if (!followFeed.current) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(pinToLatest)
    }
    const observer = new ResizeObserver(stayPinned)
    const observeChildren = () => {
      observer.disconnect()
      observer.observe(node)
      for (const child of Array.from(node.children)) observer.observe(child)
      const parent = node.closest<HTMLElement>('.aw-main')
      if (parent) observer.observe(parent)
    }
    observeChildren()
    const mutations = new MutationObserver(() => {
      observeChildren()
      stayPinned()
    })
    mutations.observe(node, { childList: true })
    return () => {
      cancelAnimationFrame(frame)
      mutations.disconnect()
      observer.disconnect()
    }
  }, [view, open, sessionId, workspace])

  useLayoutEffect(() => {
    if (view !== 'chat' || !open || followFeed.current) return
    const target = scrollTarget()
    if (!target) return
    target.scrollTop = historyScroll.current
    lastScrollTop.current = target.scrollTop
  }, [view, open])

  useEffect(() => {
    const node = inputRef.current
    if (!node) return
    node.style.height = 'auto'
    node.style.height = `${Math.min(node.scrollHeight, 132)}px`
  }, [input, view, open])

  useEffect(() => {
    if (!open) { setMenuOpen(null); return }
    const timer = setTimeout(() => inputRef.current?.focus(), 80)
    return () => clearTimeout(timer)
  }, [open])

  // A model reply can update the open draft only when it is complete and the user
  // hasn't typed over the revision that was sent to the model.
  useEffect(() => {
    if (!workspace || busy || status !== 'done' || !finished.current) return
    finished.current = false
    const last = feed[feed.length - 1]
    if (last?.kind !== 'assistant' || !accounts.length) return
    const results = outputs(last.text,last.id)
    const previous = revision.current
    const result = results.tabs[0]
    if (previous && results.tabs.length === 1 && result.kind === previous.kind &&
        desk.tabs.some(t=>t.id===previous.id && t.text===previous.text)) {
      const next = {...previous, text:result.text, versions:[...(previous.versions||[]),previous.text||''].slice(-10)}
      desk.open(next)
      desk.patch({refs:desk.refs.map(t=>t.id===next.id?next:t)})
    } else if(results.tabs.length)desk.open(...results.tabs)
    const { preview } = parsePreview(results.prose)
    if (!preview || draftRef.current !== sentDraft.current) return
    const fallbackAccountId = attached.length
      ? (useApp.getState().messages.find(m => m.id === attached[0].id)?.accountId ?? accounts[0].id)
      : accounts[0].id
    const candidateIds = [...new Set([
      ...attached.filter(item => !item.attachmentId).map(item => item.id),
      ...(last.sources ?? []).map(source => source.id)
    ])]
    const base = workingDraft(preview, fallbackAccountId, sentDraft.current)
    void inferRecipientsForDraft({
      subject: base.subject,
      text: base.text,
      explicitTo: preview.to,
      explicitCc: preview.cc,
      candidateIds,
      prompt: lastPrompt.current,
      accounts: allAccounts,
      defaultAccountId: base.accountId
    }).then(recipients => {
      const next: WorkingDraft = {
        ...base,
        accountId: base.accountId || recipients.accountId,
        recipient: recipients.to || base.recipient,
        cc: recipients.cc || base.cc || '',
        reply: base.reply ?? recipients.reply
      }
      updateDraft(next)
      showDraft()
      setSearchVisible(false)
      setSessionFilter('')
    }).catch(() => {
      updateDraft(base)
      showDraft()
      setSearchVisible(false)
      setSessionFilter('')
    })
  }, [busy, feed, status])

  const openDraft = async (preview?: Preview, candidateIdsOverride?: string[], promptHint?: string) => {
    if (!accounts.length) return
    if (preview && draft && (draft.text !== preview.text || draft.subject !== preview.subject) &&
        !await confirmAction(t('workspace.agent.replace'))) return
    const next = workingDraft(preview || { subject: '', text: '' }, draft?.accountId || accounts[0].id, preview ? undefined : draft)
    updateDraft(next)
    const candidateIds = [...new Set(candidateIdsOverride ?? [
      ...attached.filter(item => !item.attachmentId).map(item => item.id),
      ...(mailRequest ? [mailRequest.id] : [])
    ])]
    if (!next.recipient || !next.cc) {
      void inferRecipientsForDraft({
        subject: next.subject,
        text: next.text,
        explicitTo: preview?.to ?? next.recipient,
        explicitCc: preview?.cc ?? next.cc,
        candidateIds,
        prompt: promptHint ?? lastPrompt.current,
        accounts: allAccounts,
        defaultAccountId: next.accountId || accounts[0].id
      }).then(recipients => {
        const current = draftRef.current
        if (!current || current.id !== next.id) return
        updateDraft({
          ...current,
          accountId: current.recipient ? current.accountId : (recipients.accountId || current.accountId),
          recipient: current.recipient || recipients.to,
          cc: current.cc || recipients.cc || '',
          reply: current.reply ?? recipients.reply
        })
      }).catch(() => undefined)
    }
    setView('chat')
    setSessionFilter('')
    setSearchVisible(false)
    showDraft()
  }

  const send = async (text: string) => {
    const prompt = text.trim()
    if (!prompt || busy || catalogLoading || (workspace && !accounts.length)) return
    if (engine !== 'builtin' && engineAvailability?.[engine] === false) {
      toast('info', t('workspace.agent.cliNotInstalled', { name: engine === 'codex' ? 'Codex' : 'Claude' }))
      return
    }
    if(workspace && /^(?:\/watch\s|\/自动化\s|创建自动化[：: ]|新建监控[：: ]|(?:帮我|请)?(?:持续监控|盯着|盯住|监控).+(?:提醒|推送|通知))/.test(prompt)){
      setTaskSeed(prompt.replace(/^(?:\/watch|\/自动化|创建自动化|新建监控)[：: ]\s*/,''))
      setInput('')
      showTasks()
      return
    }
    const messageIds = [...new Set([...attached.filter(mail => !mail.attachmentId).map(mail => mail.id), ...(useSelection ? contextIds : [])])]
    if (messageIds.length > 12) {
      toast('info', t('workspace.agent.contextLimit'))
      return
    }
    const resourceList = [
      ...kbRefs.map(r => ({ name: r.name, text: r.text.slice(0, 20000) })),
      ...desk.refs.filter(r => !kbRefs.some(k => k.id === r.id)).map(r => ({ name: r.name, text: r.text?.slice(0, 20000) || '' }))
    ]
    followFeed.current = true
    userScrollIntent.current = 0
    historyScroll.current = 0
    setShowLatest(false)
    sentInSession.current = true
    finished.current = false
    sentDraft.current = workspace && editing ? draft : undefined
    revision.current = desk.refs.find(t=>t.generated && t.id===desk.active)
    lastPrompt.current = prompt
    sources.current = []
    setStatus('analyzing')
    setInput('')
    runEffortRef.current = effort
    setMenuOpen(null)
    setKbPickerOpen(false)
    setBusy(true)
    setUsage(null)
    setFeed((prev) => [...prev.filter((item) => item.kind !== 'note'), {
      id: `u-${Date.now()}`,
      kind: 'user',
      text: prompt,
      at: Date.now()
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
          workspace,
          files: attached.flatMap(ref => ref.attachmentId ? [{ messageId: ref.id, attachmentId: ref.attachmentId }] : []),
          resources: resourceList.length ? resourceList.slice(0, 8) : undefined,
          editingDraft: sentDraft.current ? { subject: sentDraft.current.subject, text: sentDraft.current.text } : undefined,
          messageIds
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
    setSearchVisible(false)
    setSessionFilter('')
    setHistoryEngine('all')
    setTimeout(() => inputRef.current?.focus(), 30)
  }

  const chooseEngine = (value: AgentEngine) => {
    if (value !== 'builtin' && localOnly) {
      toast('info', t('workspace.agent.localOnlyEngine'))
      return
    }
    if (value !== 'builtin' && engineAvailability?.[value] === false) {
      toast('info', t('workspace.agent.cliNotInstalled', { name: value === 'codex' ? 'Codex' : 'Claude' }))
      return
    }
    if (value === engine) return
    setCatalog(null)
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
    const efforts = effortList(catalog?.models, catalog, item.id, item.channelId)
    const saved = item.channelId ? readStore(effortKey(engine, item.channelId, item.id)) as AgentEffort : effort
    const preferred = item.channelId ? found?.defaultEffort : undefined
    const next = preferred ?? (efforts.includes(saved) ? saved : efforts.includes('medium') ? 'medium' : efforts.at(-1) ?? 'medium')
    setEffort(next)
    if (!item.channelId) writeStore(`${EFFORT_KEY}.${engine}`, next)
    setMenuOpen(null)
  }

  const chooseEffort = (value: AgentEffort, close = true) => {
    setEffort(value)
    writeStore(effortKey(engine, modelChannel, model), value)
    if (close) setMenuOpen(null)
  }

  const choosePermission = async (mode: AgentPermissionMode) => {
    setMenuOpen(null)
    if (busy || mode === permissionMode) return
    const before = useApp.getState().settings
    if (!before) return
    const next = {
      ...before,
      mcp: {
        ...before.mcp,
        readOnly: mode === 'readonly',
        requireApproval: mode !== 'full'
      }
    }
    useApp.getState().setSettings(next)
    try {
      const saved = await window.onemail.saveSettings(next)
      useApp.getState().setSettings(saved)
    } catch (error) {
      useApp.getState().setSettings(before)
      toast('error', error instanceof Error ? error.message : String(error))
    }
  }

  const openSession = (session: AgentSession) => {
    if (session.id !== sessionId) {
      setFeed([])
      setSessionId(session.id)
      chooseEngine(localOnly ? 'builtin' : session.engine)
      setStatus('')
      setUsage(null)
    }
    setView('chat')
    setSearchVisible(false)
    setSessionFilter('')
    setHistoryEngine('all')
    setTimeout(() => inputRef.current?.focus(), 30)
  }

  const manageSession = async (session: AgentSession, action: 'pin' | 'rename' | 'remove') => {
    const change: Parameters<typeof window.onemail.updateAgentSession>[1] = {}
    if (action === 'rename') {
      const title = await promptValue(t('workspace.agent.rename'), session.title)
      if (!title?.trim()) return
      change.title = title
    } else if (action === 'remove') {
      if (!await confirmAction(t('workspace.agent.confirmRemove'), true)) return
      change.remove = true
    } else {
      change.pinned = !session.pinned
    }
    try {
      await window.onemail.updateAgentSession(session.id, change, range)
      if (change.remove) moveTo(session.id, '')
      if(change.remove){forgetDesk(sessionKey+session.id);workingCopies.delete(session.id)}
      if (change.remove && session.id === sessionId) startNew()
      loadSessions()
    } catch (error) {
      toast('error', String(error))
    }
  }

  const clampPanelSize = (value: { width: number; height: number }) => ({
    width: Math.round(Math.min(Math.max(MIN_PANEL_WIDTH, value.width), Math.max(MIN_PANEL_WIDTH, window.innerWidth - 36))),
    height: Math.round(Math.min(Math.max(MIN_PANEL_HEIGHT, value.height), Math.max(MIN_PANEL_HEIGHT, window.innerHeight - 36)))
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
        width: origin.width + (onLeft ? 1 : -1) * (moveEvent.clientX - origin.x),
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
    if (event.key === 'ArrowLeft') next.width += onLeft ? -24 : 24
    else if (event.key === 'ArrowRight') next.width += onLeft ? 24 : -24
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

  const agent = AGENTS.find((item) => item.id === engine) ?? AGENTS[0]
  const effortOptions = effortList(catalog?.models, catalog, model, modelChannel)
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
  const meter = (value: AgentEffort) => <span aria-hidden className="effort-meter">
    {effortOptions.map((level,i) => <i key={level} style={{height: 4 + 9*(i+1)/effortOptions.length, opacity:i <= effortOptions.indexOf(value) ? 1 : .22}}/>)}
  </span>
  const effortShort = (value: AgentEffort) =>
    value === 'low' || value === 'medium' || value === 'high' ? t(`workspace.agent.effortShort.${value}`) : effortLabel(value)
  const permissionLabel = (mode: AgentPermissionMode) => t(`workspace.agent.permission.${mode}.label`)
  const permissionDescription = (mode: AgentPermissionMode) => t(`workspace.agent.permission.${mode}.desc`)
  const permissionIcon = (mode: AgentPermissionMode, size = 13) => {
    if (mode === 'readonly') return <Eye size={size} />
    if (mode === 'full') return <ShieldAlert size={size} />
    return <ShieldCheck size={size} />
  }
  const activeUsage = usage && !busy ? usage : null
  const waiting = approval?.sessionId === sessionId
  const statusLabel = waiting
    ? t('workspace.agent.status.waiting')
    : busy
      ? t(`workspace.agent.status.${status || 'working'}`)
      : ''
  const contextIds = workspace ? [] : selectedIds.length ? selectedIds : selected ? [selected.id] : []
  const headerStatus = statusLabel || (useSelection && contextIds.length ? t('workspace.agent.contextReady') : '')
  const shortModelName = (label: string) => label.includes('/') ? label.split('/').pop() || label : label
  const modelChannelName = activeModelOption?.channel || ''
  const modelControlTitle = [modelChannelName, shortModelName(modelLabel)].filter(Boolean).join(' · ')
  const modelSelected = (item: AgentModelOption) => item.id === model && (item.channelId ?? '') === (modelChannel || activeModelOption?.channelId || '')
  const [moving, setMoving] = useState('')
  const [foldedGroups, setFoldedGroups] = useState<string[]>([])
  const readFolders = (): Record<string, string> => {
    try {
      const data = JSON.parse(readStore('agent.folders.v1') || '{}')
      return data && typeof data === 'object' && Object.values(data).every(v => typeof v === 'string') ? data : {}
    } catch { return {} }
  }
  const [folders, setFolders] = useState(readFolders)
  useEffect(() => {
    const refresh = () => setFolders(readFolders())
    window.addEventListener('agent-folders-changed', refresh)
    return () => window.removeEventListener('agent-folders-changed', refresh)
  }, [])
  const moveTo = (id: string, name: string) => {
    const next = readFolders()
    if (name) next[id] = name
    else delete next[id]
    writeStore('agent.folders.v1', JSON.stringify(next))
    window.dispatchEvent(new Event('agent-folders-changed'))
    setFolders(next)
    setMoving('')
    setFoldedGroups([])
  }
  const folderNames = [...new Set(sessions.map(item => folders[item.id]).filter(Boolean))].sort()
  const sessionText = sessionFilter.trim().toLowerCase()
  const runningIds = new Set(taskData.runs.filter(run => run.status === 'running').map(run => run.id))
  const matchingSessions = sessions.filter(item => !runningIds.has(item.id) &&
    ((item.title || t('workspace.agent.unnamedSession')) + ' ' + (folders[item.id] || '')).toLowerCase().includes(sessionText) &&
    ((workspace && !searchVisible) || historyEngine === 'all' || item.engine === historyEngine)
  )
  const dayStart = (value: number) => { const date = new Date(value); date.setHours(0, 0, 0, 0); return date.getTime() }
  const todayStart = dayStart(Date.now())
  const daysAgo = (days: number) => {
    const date = new Date(todayStart)
    return date.setDate(date.getDate() - days)
  }
  const sessionGroup = (session: AgentSession) => {
    if (session.pinned) return 'pinned'
    if (folders[session.id]) return 'folder:' + folders[session.id]
    if (session.updatedAt >= todayStart) return 'today'
    if (session.updatedAt >= daysAgo(1)) return 'yesterday'
    return session.updatedAt >= daysAgo(6) ? 'week' : 'earlier'
  }
  const sessionGroups = ['pinned', ...folderNames.map(name => 'folder:' + name), 'today', 'yesterday', 'week', 'earlier'].map(key => ({
    key, items: matchingSessions.filter(session => sessionGroup(session) === key)
  })).filter(group => group.items.length)
  const sessionTime = (value: number, key: string) => {
    const date = new Date(value)
    const locale = i18n.language
    return key !== 'today' && key !== 'yesterday'
      ? date.toLocaleDateString(locale, { month: '2-digit', day: '2-digit' })
      : date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  }
  const contextLabel = workspace ? '' : selectedIds.length
    ? t('workspace.agent.contextCount', { count: selectedIds.length })
    : selected ? selected.subject || t('mail.common.noSubject') : ''
  const recentMail = workspace || menuOpen !== 'mail' ? [] : messages.filter(mail => !mail.localDraftId && !attached.some(item => item.id === mail.id) &&
    (mail.subject + ' ' + mail.from.name + ' ' + mail.from.email).toLowerCase().includes(mailQuery.trim().toLowerCase()))
  const toggleMenu = (next: typeof menuOpen) => {
    setMailQuery('')
    setMenuOpen(menuOpen === next ? null : next)
  }
  const openAnchoredMenu = (
    next: 'usage' | 'engine' | 'model' | 'effort' | 'permission' | 'plus',
    trigger: HTMLButtonElement | null,
    width: number,
    align: 'left' | 'right' = 'left'
  ) => {
    setMailQuery('')
    if (menuOpen === next) {
      setMenuOpen(null)
      return
    }
    const dock = dockRef.current?.getBoundingClientRect()
    const rect = trigger?.getBoundingClientRect()
    if (!dock || !rect) {
      setMenuAnchor(null)
      setMenuOpen(next)
      return
    }
    const gap = 8
    const available = Math.max(160, dock.width - gap * 2)
    if (align === 'right') {
      const actualWidth = Math.min(width, available)
      const left = Math.max(gap, Math.min(rect.right - dock.left - actualWidth, dock.width - actualWidth - gap))
      setMenuAnchor({ left, width: actualWidth })
    } else {
      const minimum = Math.min(width, 220, available)
      const left = Math.max(gap, Math.min(rect.left - dock.left, dock.width - minimum - gap))
      const actualWidth = Math.min(width, Math.max(minimum, dock.width - left - gap))
      setMenuAnchor({ left, width: actualWidth })
    }
    setMenuOpen(next)
  }
  const anchoredMenuStyle = menuAnchor
    ? { left: menuAnchor.left, right: 'auto' as const, width: menuAnchor.width }
    : undefined

  if (!open) return null

  const splitDraft = workspace && view === 'chat' && editing && draft
  const split = workspace && view === 'chat' && !!desk.active
  const fold = (value: boolean) => {
    if (split && (panelRef.current?.clientWidth ?? 0) <= 1080) {
      desk.hide()
    }
    if (previewFold !== undefined) setPreviewFold(value)
    else {
      setCollapsed(value)
      writeStore('onemail.ai.sidebar', value ? 'collapsed' : 'expanded')
    }
    setSearchVisible(false)
    setSessionFilter('')
  }
  const showTasks = (id?: string) => {
    setTaskRun(id)
    setView('tasks')
    setMenuOpen(null)
  }
  const resume = (run: AgentRun) => {
    if (busy) return
    if (run.accountId !== accountFilter) {
      const ids = allAccounts.filter(a => !run.accountId || a.id === run.accountId).map(a => a.id)
      writeStore(SESSION_KEY + '.workspace.' + JSON.stringify(ids), run.id)
      useApp.setState({assistantScope:run.accountId})
      return
    }
    openSession({id:run.id, title:run.name, engine:'builtin', createdAt:run.started, updatedAt:run.started})
  }
  const latestRun = taskData.runs.find(run => !run.hit && run.accountId === accountFilter && ['draft','done'].includes(run.status))
  const greeting = clock.getHours()<6 ? tr('夜深了','Good evening') : clock.getHours()<12 ? tr('早上好','Good morning')
    : clock.getHours()<18 ? tr('下午好','Good afternoon') : tr('晚上好','Good evening')
  const person = accounts[0]?.fullName?.trim()
  const toggleText = collapsed ? tr('展开会话栏','Expand sidebar') : tr('收起会话栏','Collapse sidebar')
  const taskLabel = tr('自动化','Automation')
  const writeLabel = t(draft ? 'workspace.agent.editMail' : 'workspace.agent.write')
  const searchLabel = t('workspace.agent.searchSessions')
  const heading = sessions.find(item => item.id === sessionId)?.title || t('workspace.agent.workspace')
  const history = (workspace || view === 'history') && (
        <div className={cn('agent-history-page', workspace && collapsed && 'aw-folded')}>
          {workspace ? <>
            <div className="aw-side-head">
              {!collapsed && <b>{t('workspace.agent.workspace')}</b>}
              <button className="agent-icon aw-fold" aria-expanded={!collapsed} title={toggleText} aria-label={toggleText}
                onClick={() => fold(!collapsed)}>{collapsed ? <PanelLeftOpen size={18}/> : <PanelLeftClose size={18}/>}</button>
            </div>
            <button className="aw-nav aw-new" title={t('workspace.agent.newSession')} disabled={busy}
              aria-pressed={view==='chat' && !split && welcome} onClick={startNew}>
              <SquarePen size={17}/><span>{t('workspace.agent.newSession')}</span>
            </button>
            <button className="aw-nav aw-write" title={writeLabel} aria-pressed={!!splitDraft} onClick={()=>void openDraft()}>
              <MailPlus size={18}/><span>{writeLabel}</span>
            </button>
            <button className="aw-nav aw-library-link" title={zh?'文档与知识库':'Library'} aria-pressed={view==='library'} onClick={library}>
                <BookOpen size={18}/><span>{zh?'文档与知识库':'Library'}</span>
                {libraryCount !== null && libraryCount > 0 && <small>{libraryCount}</small>}
              </button>
              <button className="aw-nav" title={zh?'消息':'Messages'} aria-pressed={view==='messages'}
                onClick={()=>{setMenuOpen(null);setSearchVisible(false);setView('messages')}}>
                <ChannelIcon size={17}/><span>{zh?'消息':'Messages'}</span>
                {!!inbox.unread && <small>{inbox.unread}</small>}
              </button>
              <button className="aw-nav aw-task-link" title={taskLabel} aria-pressed={view==='tasks'}
              onClick={()=>{setTaskSeed('');showTasks()}}>
              <Workflow size={17}/><span>{taskLabel}</span>
              {taskData.tasks.some(item=>item.enabled) && <small>{taskData.tasks.filter(item=>item.enabled).length}</small>}
            </button>
            {(!searchVisible || collapsed) && <button className="aw-nav aw-search" title={searchLabel}
              onClick={()=>{fold(false);if(view==='library'||view==='messages')setView('chat');setHistoryEngine('all');setSearchVisible(true)}}>
              <Search size={17}/><span>{searchLabel}</span>
            </button>}
          </> : <div className="agent-history-top">
            <button type="button" className="agent-page-back" aria-label={t('workspace.agent.backToChat')} onClick={() => setView('chat')}><ArrowLeft size={15} /></button>
            <b>{t('workspace.agent.history')}</b>
            <small>{t('workspace.agent.sessionCount', { count: sessions.length })}</small>
          </div>}
          {(!workspace || (searchVisible && !collapsed)) && <label className="agent-history-search">
            <Search size={14} />
            <input autoFocus={workspace} value={sessionFilter} onChange={event => setSessionFilter(event.target.value)} placeholder={t('workspace.agent.searchSessions')} />
            {workspace && <button aria-label={t('workspace.common.close')} onClick={()=>{setSearchVisible(false);setSessionFilter('')}}><X size={14}/></button>}
          </label>}
          {(!workspace || (searchVisible && !collapsed)) && <div className="agent-history-chips">
            <button type="button" className={cn('agent-history-chip', historyEngine === 'all' && 'on')} onClick={() => setHistoryEngine('all')}>{t('workspace.agent.allEngines')}</button>
            {AGENTS.map((item) => (
              <button type="button" key={item.id} className={cn('agent-history-chip', historyEngine === item.id && 'on')} onClick={() => setHistoryEngine(item.id)}>
                <EngineLogo id={item.id} size={14} />{item.name}
              </button>
            ))}
          </div>}
          <div className="agent-history-list">
            {sessionGroups.map((group) => (
              <div key={group.key}>
                <button className="agent-history-group session-section"
                  aria-expanded={!!sessionText || !foldedGroups.includes(group.key)}
                  onClick={() => setFoldedGroups(old => old.includes(group.key) ? old.filter(k => k !== group.key) : [...old, group.key])}>
                  {group.key === 'pinned' ? <Pin size={13}/> : group.key.startsWith('folder:') ? <Folder size={14}/> : null}
                  <span>{group.key.startsWith('folder:') ? group.key.slice(7) : t(`workspace.agent.historyGroup.${group.key}`)}</span>
                  <small>{group.items.length}</small><ChevronDown size={13}/>
                </button>
                {(sessionText || !foldedGroups.includes(group.key)) && group.items.map((session) => (
                  <div key={session.id}>
                  <div className={cn('agent-history-row', session.id === sessionId && view !== 'tasks' && view !== 'messages' && view !== 'library' && 'cur')}>
                    <button className="agent-session-open" disabled={busy && session.id !== sessionId} onClick={() => openSession(session)}>
                    {!workspace && <span className="agent-history-logo"><EngineLogo id={session.engine} size={20} /></span>}
                    <span className="agent-history-copy">
                      <b>{session.title || t('workspace.agent.unnamedSession')}</b>
                      <small>{AGENTS.find((item) => item.id === session.engine)?.name ?? 'onemail'}</small>
                    </span>
                    {session.id === sessionId ? <span className="agent-history-current">{t('workspace.agent.currentSession')}</span> : null}
                    <time>{sessionTime(session.updatedAt, group.key)}</time>
                    </button>
                    <div className="agent-session-actions">
                      <button title={zh ? '移动到分组' : 'Move to group'} aria-expanded={moving === session.id}
                        onClick={() => setMoving(moving === session.id ? '' : session.id)}><FolderInput size={14}/></button>
                      <button title={t(session.pinned ? 'workspace.agent.unpin' : 'workspace.agent.pin')} onClick={() => manageSession(session, 'pin')}>
                        {session.pinned ? <PinOff size={14}/> : <Pin size={14}/>}
                      </button>
                      <button title={t('workspace.agent.rename')} onClick={() => manageSession(session, 'rename')}><Pencil size={14}/></button>
                      <button title={t('workspace.agent.remove')} disabled={busy && session.id === sessionId} onClick={() => manageSession(session, 'remove')}><Trash2 size={14}/></button>
                    </div>
                  </div>
                  {moving === session.id && <div className="session-move" onKeyDown={e => { if (e.key === 'Escape') setMoving('') }}>
                    {folderNames.map(name => <button key={name} aria-pressed={folders[session.id] === name} onClick={() => moveTo(session.id, name)}>{name}</button>)}
                    <button onClick={async () => {
                      const name = await promptValue(zh ? '新建分组' : 'New group', '')
                      if (name?.trim()) moveTo(session.id, name.trim())
                    }}>{zh ? '＋ 新建分组' : '+ New group'}</button>
                    {folders[session.id] && <button onClick={() => moveTo(session.id, '')}>{zh ? '移出分组' : 'Remove from group'}</button>}
                    {session.pinned && <small>{zh ? '取消置顶后显示在所属分组' : 'Unpin to show in group'}</small>}
                  </div>}
                  </div>
                ))}
              </div>
            ))}
            {!sessionGroups.length ? (
              <div className="agent-history-empty">
                <BrandMark size={24} />
                <p>{t(sessions.length ? 'workspace.agent.noMatches' : 'workspace.agent.noHistory')}</p>
              </div>
            ) : null}
          </div>
          {workspace ? <button className="aw-nav aw-pref" title={tr('助手设置','Assistant settings')} onClick={() => openSettings('ai')}>
            <Settings2 size={16}/><span>{tr('助手设置','Assistant settings')}</span>
          </button> : <div className="agent-history-foot"><Clock3 size={12} />{t('workspace.agent.historyLocalHint')}</div>}
        </div>
  )
  const head = (
      <div className="agent-head">
        {!workspace && <span className="agent-logo agent-float-logo"><BrandMark size={24} /></span>}
        <div className="agent-title">
          <b title={workspace ? heading : undefined}>{workspace ? heading : t('workspace.agent.title')}</b>
          {headerStatus ? (
            <span className={cn('agent-status', busy && 'working')}>
              <i />
              {headerStatus}
            </span>
          ) : null}
        </div>
        {!workspace && <><button type="button" className="agent-newchat" title={t('workspace.agent.newSession')} onClick={startNew}>
          <Plus size={13} /><span>{t('workspace.agent.newSession')}</span>
        </button>
        <button type="button" className={cn('agent-icon', view === 'history' && 'active')} aria-pressed={view === 'history'}
          title={t('workspace.agent.history')}
          onClick={() => {
            if (view === 'history') setView('chat')
            else {
              setSessionFilter('')
              historyScroll.current = feedRef.current?.scrollTop ?? 0
              setHistoryEngine('all')
              setMenuOpen(null)
              loadSessions()
              setView('history')
            }
          }}>
          <History size={15} />
        </button></>}
        {!workspace && <button className="agent-icon" title={t(onLeft ? 'workspace.agent.moveRight' : 'workspace.agent.moveLeft')} onClick={() => setOnLeft(!onLeft)}>
          {onLeft ? <PanelRight size={15}/> : <PanelLeft size={15}/>}
        </button>}
        {!workspace && <button className="agent-icon" title={t('workspace.common.close')} onClick={() => setOpen(false)}><X size={15} /></button>}
      </div>

  )
  const chat = <>
      <div className="agent-feed" ref={feedRef}
        onScroll={event => {
          const node = event.currentTarget
          const top = node.scrollTop
          const now = performance.now()
          const userInitiated = now - userScrollIntent.current < 650
          if (!userInitiated && now < autoScrollUntil.current) {
            lastScrollTop.current = top
            return
          }
          const distance = node.scrollHeight - node.clientHeight - top
          const movedUp = top < lastScrollTop.current - 2
          if (distance <= 24) {
            const resume = !followFeed.current
            followFeed.current = true
            setShowLatest(false)
            if (resume && distance > 1) requestAnimationFrame(pinToLatest)
          } else if (movedUp || userInitiated) {
            followFeed.current = false
            setShowLatest(true)
          }
          lastScrollTop.current = top
        }}
        onWheel={event => {
          if (event.deltaY >= 0) return
          const node = event.currentTarget
          userScrollIntent.current = performance.now()
          if (node.scrollHeight - node.clientHeight > 24) {
            followFeed.current = false
            setShowLatest(true)
          }
        }}
        onTouchStart={event => {
          touchY.current = event.touches[0]?.clientY ?? 0
        }}
        onTouchMove={event => {
          const node = event.currentTarget
          if ((event.touches[0]?.clientY ?? 0) > touchY.current + 4 &&
              node.scrollHeight - node.clientHeight > 24) {
            userScrollIntent.current = performance.now()
            followFeed.current = false
            setShowLatest(true)
          }
        }}
        onPointerDown={event => {
          const node = event.currentTarget
          const bounds = node.getBoundingClientRect()
          if (event.target === node && event.clientX >= bounds.right - 20) {
            userScrollIntent.current = performance.now()
            if (node.scrollHeight - node.clientHeight > 24) {
              followFeed.current = false
              setShowLatest(true)
            }
          }
        }}
        onKeyDown={event => {
          if (['ArrowUp', 'PageUp', 'Home'].includes(event.key)) {
            userScrollIntent.current = performance.now()
            const node = event.currentTarget
            if (node.scrollHeight - node.clientHeight > 24) {
              followFeed.current = false
              setShowLatest(true)
            }
          }
        }}>
        {welcome ? (
          <div className="agent-blank">
            {workspace && !split ? <div className="aw-greeting">
              <div><small><Sun size={16}/>{clock.toLocaleDateString(i18n.language,{month:'long',day:'numeric',weekday:'long'})}</small>
                <h1>{greeting}{person && <>{zh?'，':', '}<span>{person}</span></>}</h1>
                <p>{homeSummary || tr('今天想从哪封信开始？','Which email should we start with?')}</p>
              </div>
              <img src={postcard} alt="" draggable={false}/>
            </div> : workspace ? <div className="aw-split-intro">
              <img src={postcard} alt="" draggable={false}/>
              <h2>{editing ? tr('一起完善这封邮件','Let’s refine this email') : tr('从这里开始对话','Start a conversation')}</h2>
              <small>{editing ? tr('告诉我想调整的内容或语气','Describe the changes or tone you want') :
                desk.refs.length ? tr('可以围绕已添加的文件提问','Ask a question about your files') :
                tr('输入 @ 引用邮件，或用 ＋ 添加文件','Type @ for email or use + to attach files')}</small>
            </div> : <><Sparkles size={26} strokeWidth={1.5}/><p>{t('workspace.agent.blank')}</p></>}
          </div>
        ) : (
          <>
            {(() => {
              const timeline = buildTimeline(feed, busy, usage?.durationMs)
              const lastTimeline = timeline[timeline.length - 1]
              return <>
                {timeline.map((item, index) => {
                  if (item.kind === 'user') {
                    return <div key={item.id} className="agent-msg user">{item.text}
                      <button title={t('workspace.agent.edit')} onClick={() => { setInput(item.text); inputRef.current?.focus() }}><Pencil size={12}/></button>
                    </div>
                  }
                  if (item.kind === 'assistant') {
                    const question = timeline.slice(0, index).reverse().find(entry => entry.kind === 'user')
                    const complete = !busy || index < timeline.length - 1
                    const results = outputs(item.text,item.id)
                    const parsed = parsePreview(workspace && complete ? results.prose : item.text)
                    const preview = parsed.preview
                    const text = !workspace && preview ? [parsed.prose, preview.subject, preview.text].filter(Boolean).join('\n\n')
                      : parsed.partial ? (complete ? item.text : t('workspace.agent.drafting')) : parsed.prose
                    const answer = <AgentAnswer key={item.id} text={text} sources={item.sources} complete={complete}
                      onOpenSource={workspace ? (source, quote) => {
                        desk.open({id:'mail:'+source.id,kind:'mail',name:source.subject||source.sender,source,quote})
                      } : undefined}
                      onOpenHtml={(html, name) => {
                        const existing = desk.tabs.find(tab => tab.kind === 'html' && tab.text === html) ||
                          desk.tabs.find(tab => tab.kind === 'html' && tab.name === name)
                        desk.open(existing || { id: `html:${item.id}:${name}`, kind: 'html', name, text: html, generated: true })
                      }}
                      retry={question?.kind === 'user' ? () => void send(question.text) : undefined} />
                    if (!workspace) return answer
                    return <div key={item.id} className="aw-answer">
                      <img src={gemini} alt=""/>
                      <div>{answer}
                        {complete && results.tabs.filter(tab => tab.kind !== 'html').map(tab=><button key={tab.id} className="aw-draft-card" onClick={()=>desk.open(desk.tabs.find(x=>x.id===tab.id)||tab)}>
                          <PanelsTopLeft size={18}/><span><b>{tab.name}</b></span><ArrowUpRight size={16}/>
                        </button>)}
                        {complete && preview && <button className="aw-draft-card" onClick={() => void openDraft(preview, [
                          ...attached.filter(item => !item.attachmentId).map(entry => entry.id),
                          ...(item.sources ?? []).map(source => source.id)
                        ], question?.kind === 'user' ? question.text : undefined)}>
                          <FilePenLine size={20}/><span><b>{preview.subject || t('workspace.agent.draft')}</b><small>{preview.text}</small></span><ArrowUpRight size={16}/>
                        </button>}
                        {complete && !preview && !results.tabs.length && <button className="aw-link aw-convert" onClick={() => void openDraft({subject: '', text: item.text}, [
                          ...attached.filter(entry => !entry.attachmentId).map(entry => entry.id),
                          ...(item.sources ?? []).map(source => source.id)
                        ], question?.kind === 'user' ? question.text : undefined)}>
                          <FilePenLine size={14}/>{t('workspace.agent.manual')}</button>}
                      </div>
                    </div>
                  }
                  if (item.kind === 'process') {
                    return <ProcessBlock key={item.id} item={item}
                      statusLabel={t(`workspace.agent.status.${status || 'thinking'}`)} />
                  }
                  if (item.kind === 'error') {
                    return (
                      <div key={item.id} className="agent-error">
                        <span>{item.text}</span>
                        <button disabled={busy} onClick={() => void send(lastPrompt.current)}>{t('workspace.agent.retry')}</button>
                      </div>
                    )
                  }
                  return null
                })}
                {busy && (!lastTimeline || lastTimeline.kind === 'user' || (lastTimeline.kind === 'process' && lastTimeline.entries.length === 0))
                  ? <div className="agent-typing"><span /><span /><span /></div>
                  : null}
              </>
            })()}
          </>
        )}
      </div>

      <div className="agent-dock" ref={dockRef}>
        {showLatest && <button className="agent-latest" title={t('workspace.agent.latest')} onClick={() => {
          followFeed.current = true
          userScrollIntent.current = 0
          setShowLatest(false)
          pinToLatest()
        }}><ArrowDown size={15}/>{t('workspace.agent.latest')}</button>}
        {workspace && <div className="aw-scope">
          <div className="aw-scope-picker">
            <button type="button" className="aw-scope-trigger" aria-haspopup="listbox" aria-expanded={menuOpen === 'scope'}
              aria-label={t('workspace.agent.scope')} disabled={busy} onClick={() => toggleMenu('scope')}>
              <AccountLogos accounts={accountFilter ? accounts : allAccounts} size={21}/>
              <span>{scope}</span><ChevronDown size={12}/>
            </button>
            {menuOpen === 'scope' && <div className="aw-scope-pop" role="listbox" aria-label={t('workspace.agent.scope')}>
              <button type="button" role="option" aria-selected={!accountFilter} className="aw-scope-option"
                onClick={() => { useApp.setState({assistantScope: ''}); setMenuOpen(null) }}>
                <AccountLogos accounts={allAccounts} size={22}/>
                <span>{t('workspace.common.allAccounts')}</span>
                {!accountFilter && <Check size={15}/>}
              </button>
              {allAccounts.map(a => <button type="button" role="option" aria-selected={accountFilter === a.id}
                className="aw-scope-option" key={a.id}
                onClick={() => { useApp.setState({assistantScope: a.id}); setMenuOpen(null) }}>
                <AccountLogos accounts={[a]} size={22}/>
                <span>{a.email}</span>
                {accountFilter === a.id && <Check size={15}/>}
              </button>)}
            </div>}
          </div>
          {selected && accounts.some(a => a.id === selected.accountId) && !attached.some(a => a.id === selected.id && !a.attachmentId) &&
            <button className="aw-link aw-current" title={selected.subject} disabled={attached.filter(a => !a.attachmentId).length >= 12}
              onClick={() => { setAttached(items => [...items, { id: selected.id, subject: selected.subject || t('mail.common.noSubject') }]); inputRef.current?.focus() }}>
              <Plus size={13}/>{t('workspace.common.currentMail')}
            </button>}
          <span className="aw-space"/>

        </div>}
        <div className="agent-composer">
          <div className="agent-attachments">
            {kbRefs.map(ref => <div key={'kb-' + ref.id} className="agent-context-chip aw-file-chip aw-kb-chip">
              <button type="button" title={ref.name + ' · ' + tr('知识库文件 · 点击预览原格式', 'Library file · Click to preview')}
                onClick={() => setPreviewKbId(ref.id)}>
                <BookOpen size={13}/><span>{ref.name}</span>
                {ref.text.length > 20000 && <small>20k…</small>}
              </button>
              <button type="button" aria-label={tr('移除文件', 'Remove file')} onClick={() => setKbRefs(items => items.filter(item => item.id !== ref.id))}><X size={13}/></button>
            </div>)}
            {workspace && desk.refs.map(tab => <div key={tab.id} className="agent-context-chip aw-file-chip">
              <button type="button" title={tab.name + ' · ' + tr('点击预览','Preview')} onClick={()=>desk.open(desk.tabs.find(t=>t.id===tab.id) || tab)}>
                <Paperclip size={14}/><span>{tab.name}</span>
                {!tab.text?.trim() ? tr('仅预览','Preview only') : tab.text.length > 20000 ? '20k…' : null}
              </button>
              <button type="button" aria-label={tr('移除文件','Remove file')} onClick={()=>desk.cite(tab)}><X size={13}/></button>
            </div>)}
            {attached.map(mail => <button key={JSON.stringify([mail.id, mail.attachmentId])} type="button" className="agent-context-chip"
            onClick={() => setAttached(items => items.filter(item => item !== mail))}>
            {mail.attachmentId ? <Paperclip size={13}/> : <Mail size={13}/>}<span>{mail.subject}</span><X size={13}/>
          </button>)}
          {contextLabel && !attached.some(mail => mail.id === selected?.id) ? (
            <button type="button" className="agent-context-chip" aria-pressed={useSelection}
              title={useSelection ? t('workspace.agent.detach') : contextLabel}
              onClick={() => { setUseSelection(value => !value); inputRef.current?.focus() }}>
              <Mail size={14}/><span>{useSelection ? contextLabel : t('workspace.agent.attach')}</span>
              {useSelection ? <X size={14}/> : <Plus size={14}/>}
            </button>
          ) : null}
          </div>
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            placeholder={t(splitDraft ? 'workspace.agent.draftHint' : 'workspace.agent.placeholder')}
            onChange={event => {
              const value = event.target.value
              setInput(value)
              if (/(^|\s)@$/.test(value)) {
                setMailQuery('')
                setMenuOpen('mail')
              }
            }}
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
            {workspace ? (
              <button ref={plusTriggerRef} type="button" className="agent-icon desk-upload"
                aria-expanded={menuOpen === 'plus'} aria-haspopup="menu"
                title={tr('添加文件或引用知识库', 'Add file or reference library')}
                onClick={() => openAnchoredMenu('plus', plusTriggerRef.current, 232)}><Plus size={17}/></button>
            ) : null}
            {workspace&&!split&&(desk.tabs.length>0||desk.closed.length>0)&&<button type="button" className="agent-icon" title={zh?'恢复工作区':'Show workspace'} onClick={()=>desk.open(desk.tabs[0]||desk.closed[0])}><PanelsTopLeft size={16}/></button>}
            <button className="agent-icon" aria-expanded={menuOpen === 'mail'} title={t('workspace.agent.reference')}
              onClick={() => toggleMenu('mail')}>{workspace ? <AtSign size={17}/> : <Plus size={16}/>}</button>
            <button ref={permissionTriggerRef} type="button" disabled={busy}
              className={cn('agent-choice agent-permission-trigger', permissionMode, menuOpen === 'permission' && 'open')}
              aria-label={`${t('workspace.agent.permissionTitle')} · ${permissionLabel(permissionMode)}`}
              aria-haspopup="dialog" aria-expanded={menuOpen === 'permission'}
              title={`${permissionLabel(permissionMode)} · ${permissionDescription(permissionMode)}`}
              onClick={() => openAnchoredMenu('permission', permissionTriggerRef.current, 316)}>
              {permissionIcon(permissionMode, 12)}
              <span>{permissionLabel(permissionMode)}</span><ChevronDown size={10}/>
            </button>
            <button ref={engineTriggerRef} type="button" className="agent-choice agent-engine-trigger" aria-expanded={menuOpen === 'engine'}
              title={t('workspace.agent.engineLabel')} onClick={() => { refreshEngines(); openAnchoredMenu('engine', engineTriggerRef.current, 300) }}>
              <EngineLogo id={engine} size={15}/><span>{agent.name}</span><ChevronDown size={11}/>
            </button>
            {activeUsage ? (
              <button ref={usageTriggerRef} type="button" className={cn('agent-usage-trigger', menuOpen === 'usage' && 'open')}
                title={`${t('workspace.agent.usageHint')} · ${activeUsage.estimated ? '≈' : ''}${compactTokens(activeUsage.totalTokens)} tokens · ${formatDuration(activeUsage.durationMs)}`}
                aria-label={t('workspace.agent.usage.title')} aria-haspopup="dialog" aria-expanded={menuOpen === 'usage'}
                onClick={() => openAnchoredMenu('usage', usageTriggerRef.current, 340)}>
                <Gauge size={14} />
              </button>
            ) : null}
            <span className="agent-bar-spacer" />
            <button ref={modelTriggerRef} type="button" className="agent-choice agent-model-pill agent-model-control"
              aria-label={t('workspace.agent.modelMenu')} aria-haspopup="dialog" aria-expanded={menuOpen==='model'}
              title={modelControlTitle} onClick={()=>toggleMenu('model')}>
              {!catalogLoading && <ModelIcon model={model || modelLabel} preset={activeModelOption?.provider || engine} size={17}/>}
              <span className="agent-model-control-label">
                {!workspace && modelChannelName ? <span className="agent-model-channel">{modelChannelName}<i>·</i></span> : null}
                <span className="agent-model-name">{catalogLoading ? '…' : shortModelName(modelLabel)}</span>
              </span>
              <ChevronDown size={11}/>
            </button>
            {effortOptions.length > 1 && <button type="button" className="agent-choice mp-effort-trigger" ref={effortTriggerRef}
              aria-haspopup="dialog" aria-expanded={menuOpen==='effort'} title={currentEffortLabel+' · '+effortHint(effort)}
              onClick={()=>toggleMenu('effort')}>{meter(effort)}{effortShort(effort)}<ChevronDown size={11}/></button>}
            {busy
              ? <button type="button" className="agent-send stop" title={t('workspace.agent.stop')} onClick={stop}><Square size={12} /></button>
              : <button type="button" disabled={!input.trim() || catalogLoading || (workspace && !accounts.length)} className={cn('agent-send', (!input.trim() || catalogLoading || (workspace && !accounts.length)) && 'idle')} title={t('workspace.agent.send')} onClick={() => void send(input)}><ArrowUp size={17} strokeWidth={2.4} /></button>}
          </div>
        </div>

        {menuOpen === 'plus' && <div className="agent-pop agent-choices agent-plus-menu" style={anchoredMenuStyle} role="menu" aria-label={tr('添加参考文件', 'Add reference file')}>
          <button type="button" className="agent-option" role="menuitem" onClick={() => { setMenuOpen(null); setKbPickerOpen(true) }}>
            <BookOpen size={16}/><span><b>{tr('从知识库选择文件', 'Choose from Library')}</b><small>{tr('选择已存入文档库的文件作为参考', 'Pick documents saved in your library')}</small></span>
          </button>
          <button type="button" className="agent-option" role="menuitem" onClick={() => { setMenuOpen(null); void upload() }}>
            <Paperclip size={16}/><span><b>{tr('上传本地电脑文件', 'Upload from this computer')}</b><small>{tr('选择电脑上的 PDF、Word、Excel 等文件', 'Choose PDF, Word, Excel and other local files')}</small></span>
          </button>
        </div>}
        {menuOpen === 'engine' && <div className="agent-pop agent-choices engine" style={anchoredMenuStyle} role="dialog" aria-label={t('workspace.agent.engineLabel')}>
          {AGENTS.map(item => {
            const missing = item.id !== 'builtin' && engineAvailability?.[item.id] === false
            const blocked = (item.id !== 'builtin' && !!localOnly) || missing
            const title = item.id !== 'builtin' && localOnly
              ? t('workspace.agent.localOnlyEngine')
              : missing ? t(item.id === 'codex' ? 'workspace.agent.codexInstall' : 'workspace.agent.claudeInstall') : t(item.descKey)
            return <button key={item.id} className="agent-option" aria-pressed={item.id === engine}
              disabled={blocked} title={title}
              onClick={() => { chooseEngine(item.id); setMenuOpen(null) }}>
              <EngineLogo id={item.id} size={17}/>
              <span>
                <b>{item.name}{missing ? <i className="agent-engine-missing">{t('workspace.agent.notInstalled')}</i> : null}</b>
                <small>{missing ? t('workspace.agent.cliMissingShort') : t(item.descKey)}</small>
              </span>
              {item.id === engine && <Check size={15}/>}
            </button>
          })}
        </div>}
        {menuOpen === 'permission' && <div className="agent-pop agent-choices permission" style={anchoredMenuStyle} role="dialog" aria-label={t('workspace.agent.permissionTitle')}>
          <div className="permission-menu-heading">{t('workspace.agent.permissionTitle')}</div>
          <div className="permission-menu-list" role="radiogroup" aria-label={t('workspace.agent.permissionTitle')}>
            {PERMISSION_MODES.map((mode) => (
              <button type="button" key={mode} role="radio" aria-checked={permissionMode === mode}
                className={cn('permission-option', mode, mode === 'full' && 'warning', permissionMode === mode && 'selected')}
                onClick={() => void choosePermission(mode)}>
                <span className="permission-option-icon">{permissionIcon(mode, 15)}</span>
                <span className="permission-option-copy">
                  <b>{permissionLabel(mode)}</b>
                  <small>{permissionDescription(mode)}</small>
                </span>
                {permissionMode === mode && <Check size={14} />}
              </button>
            ))}
          </div>
          <p className="permission-menu-note">{t('workspace.agent.permissionNote')}</p>
        </div>}
        {menuOpen === 'model' && <ModelPopup anchor={modelTriggerRef} label={t('workspace.agent.modelMenu')}>
          <ModelChannels models={catalog?.models ?? []} agent={agent.name} selected={modelSelected} choose={chooseModel}
            loading={catalogLoading} hint={catalog?.hint} settings={()=>{setMenuOpen(null);openSettings('ai')}}/>
        </ModelPopup>}
        {menuOpen === 'effort' && <ModelPopup anchor={effortTriggerRef} label={t('workspace.agent.effortHead')} effort>
          <div className="mp-card mp-effort">
            <button onClick={()=>setMenuOpen('model')} title={modelControlTitle}>
              <ModelIcon model={model || modelLabel} preset={activeModelOption?.provider || engine} size={18}/>
              <span className="mp-name">{modelControlTitle}</span><ChevronDown size={13}/>
            </button>
            <div className="mp-heading">{t('workspace.agent.effortHead')}</div>
            <div className="mp-levels">{effortOptions.map(value => <button type="button" key={value} aria-pressed={value===effort}
              onClick={()=>chooseEffort(value)}>{meter(value)}<span>{effortLabel(value)}<small>{effortHint(value)}</small></span>
              {value===effort && <span aria-hidden>✓</span>}</button>)}</div>
          </div>
        </ModelPopup>}
        {workspace && menuOpen === 'mail' && <AgentReferences range={range} attached={attached}
          kbIds={kbRefs.map(r => r.id)}
          choose={(item, email, kb) => {
            if (kb) {
              setKbRefs(prev => prev.some(r => r.id === kb.id) ? prev : [...prev, kb])
              setInput(value => value.replace(/@$/, '').trimEnd() + ' ')
            } else {
              if (!email) setAttached(items => [...items, item])
              setInput(value => value.replace(/@$/, '') + (email ? item.subject + ' <' + email + '> ' : ''))
            }
            setMenuOpen(null)
            inputRef.current?.focus()
          }} />}
        {!workspace && menuOpen === 'mail' && <div className="agent-pop agent-choices" role="dialog" aria-label={t('workspace.agent.reference')}>
          <label className="agent-picker-search"><Search size={14}/>
            <input autoFocus value={mailQuery} onChange={event => setMailQuery(event.target.value)} placeholder={t('workspace.agent.reference')}/>
          </label>
          <div className="agent-choice-scroll">
            {recentMail.slice(0, 50).map(mail => <button className="agent-option" key={mail.id} disabled={attached.length >= 12}
              onClick={() => {
                setAttached(items => [...items, { id: mail.id, subject: mail.subject || t('mail.common.noSubject') }])
                setInput(value => value.replace(/@$/, ''))
                setMenuOpen(null)
                inputRef.current?.focus()
              }}>
              <Mail size={15}/><span><b>{mail.subject || t('mail.common.noSubject')}</b><small>{mail.from.name || mail.from.email}</small></span>
            </button>)}
            {!recentMail.length && <div className="agent-pop-loading">{t('workspace.agent.noMailMatches')}</div>}
          </div>
        </div>}
        {menuOpen === 'usage' && activeUsage ? (
          <div className="agent-pop agent-usage-pop" style={anchoredMenuStyle} role="dialog" aria-label={t('workspace.agent.usage.title')}>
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
              <div><dt>{t('workspace.agent.usage.model')}</dt><dd title={activeUsage.model || modelLabel}><ModelIcon model={activeUsage.model || modelLabel} size={16}/> {activeUsage.model || modelLabel}</dd></div>
              <div><dt>{t('workspace.agent.usage.effort')}</dt><dd>{effortLabel(activeUsage.effort)}</dd></div>
            </dl>
            {activeUsage.estimated ? <p className="agent-pop-hint">{t('workspace.agent.usage.estimated')}</p> : null}
          </div>
        ) : null}
      </div>
  </>
  if (workspace) return (
    <section ref={panelRef} className={cn('agent-panel agent-full', split && 'aw-split', welcome && view !== 'library' && 'aw-welcome')}>
      {kbPickerOpen && <KbPickerModal
        selectedIds={kbRefs.map(r => r.id)}
        currentCount={kbRefs.length}
        maxTotal={6}
        onConfirm={picked => {
          setKbRefs(prev => {
            const next = [...prev]
            for (const item of picked) {
              if (!next.some(r => r.id === item.id) && next.length < 6) next.push({ id: item.id, name: item.name, text: item.text, ext: item.ext })
            }
            return next
          })
        }}
        onClose={() => { setKbPickerOpen(false); inputRef.current?.focus() }}
      />}
      {previewKbId && (() => {
        const doc = kbRefs.find(r => r.id === previewKbId)
        return doc ? <KbRefPreviewModal id={doc.id} name={doc.name} onClose={() => setPreviewKbId(undefined)} /> : null
      })()}
      {history}
      {view === 'library' ? <LibraryView onCountChange={count => {
        setLibraryCount(count)
        writeStore(LIBRARY_COUNT_KEY, String(count))
      }} /> :
        view === 'messages' ? <MessageCenter inbox={inbox} /> :
        view === 'tasks' ? <AgentTasks seed={taskSeed} data={taskData} accounts={allAccounts} scope={accountFilter}
        initialRun={taskRun} busy={busy} continueChat={resume} close={()=>setView('chat')}/> :
        <div className="aw-main">
          {(!welcome || split) && head}
          {chat}
          {!split && <AgentToday key={sessionId} host={panelRef} accountFilter={accountFilter}
            welcome={welcome} clock={clock} setPreviewFold={setPreviewFold} summary={setHomeSummary} attached={attached}
            attach={ref => {
              setAttached(items => items.some(item => item.id === ref.id && !item.attachmentId) ? items : [...items, ref])
              inputRef.current?.focus()
            }}
            insert={text => {
              setInput(value => [value, text].filter(Boolean).join('\n'))
              inputRef.current?.focus()
            }}/>}
          {welcome && !split && latestRun && <button className="aw-latest-run" onClick={()=>showTasks(latestRun.id)}>
            <Sunrise size={18}/><b>{latestRun.name}</b>
            <time>{new Date(latestRun.started).toLocaleString(i18n.language,{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</time>
            <span className="aw-space"/>{tr('查看结果','View result')}<ArrowUpRight size={15}/>
          </button>}
        </div>}
      {split && <DeskPanel key={sessionId} desk={desk} upload={()=>upload(true)} library={library}
        draft={draft && <AgentDraft draft={draft} accounts={accounts}
          originalId={attached.filter(a => !a.attachmentId).length === 1 ? attached.find(a => !a.attachmentId)?.id : undefined}
          sourceIds={[...new Set([
            ...attached.filter(a => !a.attachmentId).map(a => a.id),
            ...(draft.reply?.sourceId ? [draft.reply.sourceId] : []),
            ...feed.filter(item => item.kind === 'assistant').slice(-1).flatMap(item => (item.sources ?? []).map(source => source.id))
          ])]}
          onChange={updateDraft} onClose={() => desk.close('draft')}
          onHandoff={() => { updateDraft(); desk.close('draft',true) }} />}
        mail={tab=><AgentMailPane key={tab.source!.id+tab.quote} source={tab.source!} quote={tab.quote} onClose={()=>desk.close(tab.id)}/>} />}
    </section>
  )
  return (
    <aside ref={panelRef} className={cn('agent-panel agent-floating', onLeft && 'on-left', resizing && 'resizing')}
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

      {head}
      {history || chat}
    </aside>
  )
}
