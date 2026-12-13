import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Aperture,
  ArrowUp,
  ArrowUpRight,
  Archive,
  Check,
  ChevronDown,
  GripVertical,
  History,
  ListChecks,
  Loader2,
  Mail,
  PenLine,
  Plus,
  Receipt,
  Settings2,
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

type Menu = 'agents' | 'models' | 'efforts' | 'more' | null
type AgentStatus = '' | 'searching' | 'reading' | 'working' | 'analyzing' | 'done' | 'failed' | 'stopped'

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
  const sessionKey = `${SESSION_KEY}.${JSON.stringify([state.activeWorkspaceId, accounts.map((item) => item.id)])}`
  const scope = state.workspaces.find((item) => item.id === state.activeWorkspaceId)?.name || (state.accountFilter ? accounts[0]?.email : t('workspace.common.allAccounts'))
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
  const [menu, setMenu] = useState<Menu>(null)
  const [feed, setFeed] = useState<FeedItem[]>([{ id: 'greeting', kind: 'note', text: '' }])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [usage, setUsage] = useState<string | null>(null)
  const [mcpRunning, setMcpRunning] = useState(false)
  const [sessions, setSessions] = useState<AgentSession[]>([])
  const [historyOpen, setHistoryOpen] = useState(false)
  const [sources, setSources] = useState<{ id: string; subject: string }[]>([])
  const [status, setStatus] = useState<AgentStatus>('')
  const [agentWidth, setAgentWidth] = useState(storedAgentWidth)
  const [resizing, setResizing] = useState(false)
  const lastPrompt = useRef('')
  const feedRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const historyRef = useRef<HTMLDivElement>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const agentWidthRef = useRef(agentWidth)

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
    writeStore(sessionKey, sessionId)
    setSources([])
    return () => { void window.onemail.agentCancel(sessionId) }
  }, [sessionId])

  useEffect(() => {
    void window.onemail.mcpStatus().then((value) => setMcpRunning(value.running)).catch(() => {})
  }, [])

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
      setCatalog({ engine, models: [], defaultModel: '', efforts: ['low', 'medium', 'high'], hint: i18n.t('workspace.agent.modelsLoadFailed') })
    })
    return () => {
      cancelled = true
    }
  }, [engine])

  useEffect(() => {
    if (!historyOpen && !menu) return
    const handler = (event: MouseEvent) => {
      const target = event.target as Node
      if (historyOpen && historyRef.current && !historyRef.current.contains(target)) setHistoryOpen(false)
      if (menu && dockRef.current && !dockRef.current.contains(target)) setMenu(null)
    }
    setTimeout(() => document.addEventListener('mousedown', handler), 0)
    return () => document.removeEventListener('mousedown', handler)
  }, [historyOpen, menu])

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
        setUsage(`${payload.estimated ? '≈' : ''}${payload.totalTokens} tokens · ${(payload.durationMs / 1000).toFixed(1)}s`)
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
    if (node) node.scrollTop = node.scrollHeight
  }, [feed, busy])

  const send = async (text: string) => {
    const prompt = text.trim()
    if (!prompt || busy) return
    lastPrompt.current = prompt
    setSources([])
    setStatus('analyzing')
    setInput('')
    setMenu(null)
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
          messageIds: selectedIds.length ? selectedIds : selected ? [selected.id] : []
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
    setMenu(null)
    setStatus('')
    setTimeout(() => inputRef.current?.focus(), 30)
  }

  const quick = (kind: 'summary' | 'invoice' | 'reply') => {
    if (kind === 'summary' && !selected) {
      toast('info', t('workspace.agent.toasts.selectMail'))
      return
    }
    if (kind === 'reply' && !selected) {
      toast('info', t('workspace.agent.toasts.selectReply'))
      return
    }
    const prompt = kind === 'summary'
      ? t('workspace.agent.quickPrompts.summary')
      : kind === 'invoice'
        ? t('workspace.agent.quickPrompts.invoice')
        : t('workspace.agent.quickPrompts.reply')
    void send(prompt)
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
    setMenu(null)
  }

  const chooseEffort = (value: AgentEffort) => {
    setEffort(value)
    writeStore(`${EFFORT_KEY}.${engine}`, value)
    setMenu(null)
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
  const modelLabel = catalog?.models.find((item) => item.id === model)?.label || model || (engine === 'builtin' ? t('workspace.agent.model.unconfigured') : t('workspace.agent.model.default'))
  const effortLabel = EFFORT_META[effort] ? t(EFFORT_META[effort].labelKey) : effort
  const statusLabel = approval?.sessionId === sessionId
    ? t('workspace.agent.status.waiting')
    : status ? t(`workspace.agent.status.${status}`) : t('workspace.agent.status.ready')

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
        <GripVertical size={12} />
      </div>
      <div className="agent-head">
        <span className="agent-logo"><BrandMark size={22} /></span>
        <div className="agent-title">
          <b>{t('workspace.agent.title')}</b>
          <span className={cn('agent-status', busy && 'working')}>
            <i />
            {statusLabel}
          </span>
        </div>
        <button className="agent-icon" title={t('workspace.agent.history')} onClick={() => setHistoryOpen((value) => !value)}>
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
            {sessions.map((session) => (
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
            {!sessions.length ? <div className="as-empty">{t('workspace.agent.noHistory')}</div> : null}
          </div>
        ) : null}
      </div>

      <div className="agent-scope">
        <span>{scope}</span>
        <i />
        <span>{t('workspace.agent.accounts', { count: accounts.length })}</span>
        {selectedIds.length ? <><i /><span>{t('workspace.agent.selectedCount', { count: selectedIds.length })}</span></> : selected ? <><i /><span className="scope-strong">{selected.subject.slice(0, 22) || t('workspace.common.currentMail')}</span></> : null}
        {engine !== 'builtin' ? (
          <>
            <i />
            <button
              className={cn('agent-mcp', mcpRunning && 'on')}
              title={mcpRunning ? t('workspace.agent.mcpConnectedHint') : t('workspace.agent.mcpDisabledHint')}
              onClick={() => { if (!mcpRunning) openSettings('mcp') }}
            >
              {mcpRunning ? t('workspace.agent.mcpConnected') : t('workspace.agent.mcpDisabled')}
            </button>
          </>
        ) : null}
      </div>

      <div className="agent-feed" ref={feedRef}>
        {welcome ? (
          <div className="agent-welcome">
            <span className="agent-welcome-logo"><BrandMark size={46} /></span>
            <h2>{t('workspace.agent.welcomeTitle')}</h2>
            <p>{t('workspace.agent.welcomeText')}</p>
            <div className="agent-starters">
              <button onClick={() => void send(t('workspace.agent.quickPrompts.today'))}>
                <ListChecks size={15} />
                <span><b>{t('workspace.agent.starters.today.title')}</b><small>{t('workspace.agent.starters.today.hint')}</small></span>
                <ArrowUpRight size={13} />
              </button>
              <button onClick={() => quick('invoice')}>
                <Receipt size={15} />
                <span><b>{t('workspace.agent.starters.invoice.title')}</b><small>{t('workspace.agent.starters.invoice.hint')}</small></span>
                <ArrowUpRight size={13} />
              </button>
              <button onClick={() => void send(t('workspace.agent.quickPrompts.promotions'))}>
                <Archive size={15} />
                <span><b>{t('workspace.agent.starters.promotions.title')}</b><small>{t('workspace.agent.starters.promotions.hint')}</small></span>
                <ArrowUpRight size={13} />
              </button>
              {selected ? (
                <button onClick={() => quick('summary')}>
                  <Mail size={15} />
                  <span><b>{t('workspace.agent.starters.summary.title')}</b><small>{selected.subject.slice(0, 18) || t('workspace.common.currentMail')}</small></span>
                  <ArrowUpRight size={13} />
                </button>
              ) : (
                <button onClick={() => void send(t('workspace.agent.quickPrompts.review'))}>
                  <PenLine size={15} />
                  <span><b>{t('workspace.agent.starters.review.title')}</b><small>{t('workspace.agent.starters.review.hint')}</small></span>
                  <ArrowUpRight size={13} />
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {feed.map((item) => {
              if (item.kind === 'user') {
                return <div key={item.id} className="agent-msg user">{item.text}</div>
              }
              if (item.kind === 'assistant') {
                return <div key={item.id} className="agent-msg assistant">{item.text}</div>
              }
              if (item.kind === 'note') {
                return null
              }
              if (item.kind === 'error') {
                return <div key={item.id} className="agent-error">{item.text}
                  <button disabled={busy} onClick={() => void send(lastPrompt.current)}>{t('workspace.agent.retry')}</button>
                </div>
              }
              return (
                <div key={item.id} className={cn('agent-tool', item.ok === true && 'ok', item.ok === false && 'fail')}>
                  <span className="agent-tool-icon">
                    {item.ok === undefined ? <Loader2 size={11} className="spin" /> : item.ok ? <Check size={11} /> : <X size={11} />}
                  </span>
                  <span className="agent-tool-name" title={item.name}>
                    <Wrench size={10} />
                    {TOOL_LABELS[item.name] ? t(TOOL_LABELS[item.name]) : item.name}
                  </span>
                  <span className="agent-tool-detail">{item.result || item.detail || t('workspace.agent.toolRunning')}</span>
                </div>
              )
            })}
            {!!sources.length && <details className="agent-sources" open>
              <summary>{t('workspace.agent.sources', { count: sources.length })}</summary>
              {sources.map((item) => <button key={item.id} onClick={() => void state.openMessage(item.id)}>{item.subject}</button>)}
            </details>}
            {busy ? <div className="agent-typing"><span /><span /><span /></div> : null}
          </>
        )}
      </div>

      <div className="agent-dock" ref={dockRef}>
        {!welcome && !busy ? (
          <div className="agent-suggest">
            <button onClick={() => quick('summary')}>{t('workspace.agent.suggestions.summary')}</button>
            <button onClick={() => quick('invoice')}>{t('workspace.agent.suggestions.invoice')}</button>
            <button onClick={() => quick('reply')}>{t('workspace.agent.suggestions.reply')}</button>
          </div>
        ) : null}
        <div className="agent-composer agent-input">
          {(selectedIds.length > 0 || selected) ? (
            <div className="agent-context-chip">
              <Mail size={11} />
              <span>{selectedIds.length ? t('workspace.agent.contextCount', { count: selectedIds.length }) : (selected?.subject.slice(0, 26) || t('workspace.common.currentMail'))}</span>
            </div>
          ) : null}
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            placeholder={t('workspace.agent.inputPlaceholder')}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void send(input)
              }
            }}
          />
          <div className="agent-composer-bar">
            <button className="agent-round" title={t('workspace.agent.more')} onClick={() => setMenu(menu === 'more' ? null : 'more')}>
              <Plus size={15} />
            </button>
            <button className="agent-pill" onClick={() => setMenu(menu === 'agents' ? null : 'agents')}>
              <AgentIcon size={12} />
              <span>{agent.name}</span>
              <ChevronDown size={11} />
            </button>
            <button className="agent-pill model" title={modelLabel} onClick={() => setMenu(menu === 'models' ? null : 'models')}>
              <span className="agent-pill-text">{modelLabel}</span>
              <ChevronDown size={11} />
            </button>
            <button className="agent-pill effort" title={t('workspace.agent.effortTitle')} onClick={() => setMenu(menu === 'efforts' ? null : 'efforts')}>
              <span>{effortLabel}</span>
              <ChevronDown size={11} />
            </button>
            <span className="agent-bar-spacer" />
            {busy
              ? <button className="agent-send stop" title={t('workspace.agent.stop')} onClick={stop}><Square size={13} /></button>
              : <button className={cn('agent-send', !input.trim() && 'idle')} title={t('workspace.agent.send')} onClick={() => void send(input)}><ArrowUp size={16} /></button>}
          </div>
        </div>

        {menu === 'more' ? (
          <div className="agent-pop pop-left pop-more">
            <button onClick={startNew}><Plus size={14} /><span>{t('workspace.agent.menu.newSession')}</span></button>
            <button onClick={() => { setHistoryOpen(true); setMenu(null) }}><History size={14} /><span>{t('workspace.agent.menu.history')}</span></button>
            <button onClick={() => { openSettings('ai'); setMenu(null) }}><Settings2 size={14} /><span>{t('workspace.agent.menu.aiSettings')}</span></button>
          </div>
        ) : null}

        {menu === 'agents' ? (
          <div className="agent-pop pop-left pop-agents">
            {AGENTS.map((item) => {
              const ItemIcon = item.Icon
              return (
                <button
                  key={item.id}
                  className={cn('agent-option', engine === item.id && 'active')}
                  disabled={item.id !== 'builtin' && !!localOnly}
                  onClick={() => { setEngine(item.id); setMenu(null) }}
                >
                  <span className="agent-option-icon"><ItemIcon size={14} /></span>
                  <span className="agent-option-body">
                    <b>{item.name}</b>
                    <small>{item.id !== 'builtin' && localOnly ? t('workspace.agent.localOnlyEngine') : t(item.descKey)}</small>
                  </span>
                  {engine === item.id ? <Check size={13} /> : null}
                </button>
              )
            })}
          </div>
        ) : null}

        {menu === 'models' ? (
          <div className="agent-pop pop-right pop-models">
            <div className="agent-pop-head">
              <span>{t('workspace.agent.modelsTitle', { name: agent.name })}</span>
              {catalog?.hint ? <small>{catalog.hint}</small> : null}
            </div>
            <div className="agent-pop-scroll">
              {catalog?.models.map((item) => (
                <button
                  key={item.id}
                  className={cn('agent-option compact', model === item.id && 'active')}
                  onClick={() => chooseModel(item.id)}
                >
                  <span className="agent-option-body">
                    <b>{item.label}</b>
                    {item.label !== item.id ? <small>{item.id}</small> : null}
                  </span>
                  {model === item.id ? <Check size={13} /> : null}
                </button>
              ))}
              {!catalog?.models.length ? (
                <button className="agent-empty-action" onClick={() => { openSettings('ai'); setMenu(null) }}>
                  {t('workspace.agent.modelsEmpty')}
                  <ArrowUpRight size={12} />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {menu === 'efforts' ? (
          <div className="agent-pop pop-right pop-efforts">
            <div className="agent-pop-head"><span>{t('workspace.agent.effortHead')}</span></div>
            {effortOptions.map((value) => (
              <button
                key={value}
                className={cn('agent-option compact', effort === value && 'active')}
                onClick={() => chooseEffort(value)}
              >
                <span className="agent-option-body">
                  <b>{EFFORT_META[value] ? t(EFFORT_META[value].labelKey) : value}</b>
                  <small>{EFFORT_META[value] ? t(EFFORT_META[value].descKey) : ''}</small>
                </span>
                {effort === value ? <Check size={13} /> : null}
              </button>
            ))}
          </div>
        ) : null}

        <div className="agent-foot">
          <span>{usage ?? (localOnly ? t('workspace.agent.footer.localOnly') : t('workspace.agent.footer.confirm'))}</span>
          <span className="spacer" />
          <span>{busy ? t('workspace.agent.state.running') : t('workspace.agent.state.ready')}</span>
        </div>
      </div>
    </aside>
  )
}
