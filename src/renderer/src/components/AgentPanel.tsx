import { useEffect, useLayoutEffect, useRef, useState } from 'react'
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

const SESSION_KEY = 'onemail-agent-session'
const ENGINE_KEY = 'onemail-agent-engine'
const MODEL_KEY = 'onemail-agent-model'
const EFFORT_KEY = 'onemail-agent-effort'
const WIDTH_KEY = 'onemail-agent-width'
const MIN_AGENT_WIDTH = 300
const MAX_AGENT_WIDTH = 620

const GREETING = '选一封邮件提问，或告诉我想查找、整理哪些邮件。'

const AGENTS: { id: AgentEngine; name: string; desc: string; Icon: typeof Mail }[] = [
  { id: 'builtin', name: 'onemail', desc: '内置邮件 Agent · 跟随 AI 渠道', Icon: Mail },
  { id: 'codex', name: 'Codex', desc: '本机 Codex CLI · 可调用邮件工具', Icon: Terminal },
  { id: 'claude', name: 'Claude', desc: '本机 Claude Code CLI', Icon: Aperture }
]

const EFFORT_META: Record<string, { label: string; desc: string }> = {
  none: { label: '关闭', desc: '不投入额外思考' },
  minimal: { label: '极简', desc: '最短路径回答' },
  low: { label: '低', desc: '快速回答，少调工具' },
  medium: { label: '中', desc: '速度与深度平衡' },
  high: { label: '高', desc: '仔细核对每封邮件' },
  xhigh: { label: '极高', desc: '更长的推理链路' },
  max: { label: '最大', desc: '尽可能深入' },
  ultra: { label: 'Ultra', desc: '最高推理档位' },
  persistent: { label: '持续', desc: '持续深入，直到完成' }
}

const TOOL_LABELS: Record<string, string> = {
  list_mail: '搜索邮件',
  search_mail: '搜索邮件',
  read_mail: '阅读邮件',
  get_mail: '阅读邮件',
  list_calendar: '查看日程',
  archive_mail: '归档邮件',
  move_mail: '移动邮件',
  draft_mail: '起草邮件',
  list_accounts: '查看账户'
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
  const scope = state.workspaces.find((item) => item.id === state.activeWorkspaceId)?.name || (state.accountFilter ? accounts[0]?.email : '所有账户')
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
  const [feed, setFeed] = useState<FeedItem[]>([{ id: 'greeting', kind: 'note', text: GREETING }])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [usage, setUsage] = useState<string | null>(null)
  const [mcpRunning, setMcpRunning] = useState(false)
  const [sessions, setSessions] = useState<AgentSession[]>([])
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
      setCatalog({ engine, models: [], defaultModel: '', efforts: ['low', 'medium', 'high'], hint: '读取模型失败' })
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
        setFeed([{ id: 'greeting', kind: 'note', text: GREETING }])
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
        setStatus(/list_|search_/.test(payload.name) ? '正在搜索' : payload.name === 'read_mail' ? '正在阅读' : '正在处理')
        setFeed((prev) => [...prev, {
          id: payload.id,
          kind: 'tool',
          name: payload.name,
          detail: payload.summary
        }])
        return
      }
      if (payload.type === 'tool-result') {
        setStatus('正在分析')
        setFeed((prev) => prev.map((item) => item.kind === 'tool' && item.id === payload.id
          ? { ...item, ok: payload.ok, result: payload.summary }
          : item))
        return
      }
      if (payload.type === 'done') {
        setStatus('已完成')
        setBusy(false)
        setUsage(`${payload.estimated ? '≈' : ''}${payload.totalTokens} tokens · ${(payload.durationMs / 1000).toFixed(1)}s`)
        loadSessions()
        return
      }
      if (payload.type === 'error') {
        setStatus('执行失败')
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
    setStatus('正在分析')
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
      setStatus('执行失败')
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
    setStatus('已停止')
  }

  const startNew = () => {
    void window.onemail.agentCancel(sessionId)
    setSessionId(newSessionId())
    setFeed([{ id: 'greeting', kind: 'note', text: GREETING }])
    setUsage(null)
    setBusy(false)
    setHistoryOpen(false)
    setMenu(null)
    setStatus('')
    setTimeout(() => inputRef.current?.focus(), 30)
  }

  const quick = (kind: 'summary' | 'invoice' | 'reply') => {
    if (kind === 'summary' && !selected) {
      toast('info', '先在列表里选一封邮件')
      return
    }
    if (kind === 'reply' && !selected) {
      toast('info', '先选一封要回复的邮件')
      return
    }
    const prompt = kind === 'summary'
      ? '总结当前这封邮件，给出关键点、截止时间和需要我做的事。'
      : kind === 'invoice'
        ? '找出最近 14 天的发票邮件，列出金额、开票方和日期。'
        : '根据当前邮件起草回复。先给我 3 个不同策略的候选，不要发送。'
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
  const modelLabel = catalog?.models.find((item) => item.id === model)?.label || model || (engine === 'builtin' ? '未配置模型' : '默认模型')
  const effortLabel = EFFORT_META[effort]?.label ?? effort
  const statusLabel = approval?.sessionId === sessionId ? '等待确认' : status || '就绪'

  if (!open) return null

  return (
    <aside ref={panelRef} className={cn('agent-panel', resizing && 'resizing')}>
      <div
        className="column-resizer agent-resizer"
        role="separator"
        aria-label="调整邮件助手宽度"
        aria-orientation="vertical"
        aria-valuemin={MIN_AGENT_WIDTH}
        aria-valuemax={maxAgentWidth()}
        aria-valuenow={agentWidth}
        tabIndex={0}
        title="拖动调整邮件助手宽度，双击恢复默认"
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
          <b>邮件助手</b>
          <span className={cn('agent-status', busy && 'working')}>
            <i />
            {statusLabel}
          </span>
        </div>
        <button className="agent-icon" title="历史会话" onClick={() => setHistoryOpen((value) => !value)}>
          <History size={15} />
        </button>
        <button className="agent-icon" title="新会话" onClick={startNew}><Plus size={15} /></button>
        <button className="agent-icon" title="关闭" onClick={() => setOpen(false)}><X size={15} /></button>
        {historyOpen ? (
          <div className="agent-sessions" ref={historyRef}>
            <div className="agent-sessions-head">
              <span>历史会话</span>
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
                <span className="as-title">{session.title || '未命名会话'}</span>
                <span className="as-meta">
                  {AGENTS.find((item) => item.id === session.engine)?.name ?? 'onemail'}
                  {' · '}
                  {new Date(session.updatedAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </span>
              </button>
            ))}
            {!sessions.length ? <div className="as-empty">还没有历史会话</div> : null}
          </div>
        ) : null}
      </div>

      <div className="agent-scope">
        <span>{scope}</span>
        <i />
        <span>{accounts.length} 个账户</span>
        {selectedIds.length ? <><i /><span>已选 {selectedIds.length} 封</span></> : selected ? <><i /><span className="scope-strong">{selected.subject.slice(0, 22) || '当前邮件'}</span></> : null}
        {engine !== 'builtin' ? (
          <>
            <i />
            <button
              className={cn('agent-mcp', mcpRunning && 'on')}
              title={mcpRunning ? 'Codex 可以通过 MCP 操作邮件' : '点击启用 MCP 服务器'}
              onClick={() => { if (!mcpRunning) openSettings('mcp') }}
            >
              {mcpRunning ? 'MCP 已连接' : 'MCP 未启用'}
            </button>
          </>
        ) : null}
      </div>

      <div className="agent-feed" ref={feedRef}>
        {welcome ? (
          <div className="agent-welcome">
            <span className="agent-welcome-logo"><BrandMark size={46} /></span>
            <h2>今天先处理什么？</h2>
            <p>选一封邮件提问，或让我查找、整理和起草。</p>
            <div className="agent-starters">
              <button onClick={() => void send('结合今天的日历、待处理和待回复邮件，列出今天未完成的事，标明对应邮件。')}>
                <ListChecks size={15} />
                <span><b>今天要处理的事</b><small>结合日历和待回复邮件</small></span>
                <ArrowUpRight size={13} />
              </button>
              <button onClick={() => quick('invoice')}>
                <Receipt size={15} />
                <span><b>找出最近的发票</b><small>金额、开票方和日期</small></span>
                <ArrowUpRight size={13} />
              </button>
              <button onClick={() => void send('找出最近七天的推广邮件，列出待归档项，并提交一次批量归档供我逐封确认。')}>
                <Archive size={15} />
                <span><b>清理推广邮件</b><small>先列清单，再逐封确认</small></span>
                <ArrowUpRight size={13} />
              </button>
              {selected ? (
                <button onClick={() => quick('summary')}>
                  <Mail size={15} />
                  <span><b>总结这封邮件</b><small>{selected.subject.slice(0, 18) || '当前邮件'}</small></span>
                  <ArrowUpRight size={13} />
                </button>
              ) : (
                <button onClick={() => void send('按时间整理我最近一个月的往来，注明共识、未解决事项和原邮件。')}>
                  <PenLine size={15} />
                  <span><b>回顾最近往来</b><small>共识与未解决事项</small></span>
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
                  <button disabled={busy} onClick={() => void send(lastPrompt.current)}>重试</button>
                </div>
              }
              return (
                <div key={item.id} className={cn('agent-tool', item.ok === true && 'ok', item.ok === false && 'fail')}>
                  <span className="agent-tool-icon">
                    {item.ok === undefined ? <Loader2 size={11} className="spin" /> : item.ok ? <Check size={11} /> : <X size={11} />}
                  </span>
                  <span className="agent-tool-name" title={item.name}>
                    <Wrench size={10} />
                    {TOOL_LABELS[item.name] ?? item.name}
                  </span>
                  <span className="agent-tool-detail">{item.result || item.detail || '运行中…'}</span>
                </div>
              )
            })}
            {!!sources.length && <details className="agent-sources" open>
              <summary>参考邮件 · {sources.length} 封</summary>
              {sources.map((item) => <button key={item.id} onClick={() => void state.openMessage(item.id)}>{item.subject}</button>)}
            </details>}
            {busy ? <div className="agent-typing"><span /><span /><span /></div> : null}
          </>
        )}
      </div>

      <div className="agent-dock" ref={dockRef}>
        {!welcome && !busy ? (
          <div className="agent-suggest">
            <button onClick={() => quick('summary')}>总结这封</button>
            <button onClick={() => quick('invoice')}>找发票</button>
            <button onClick={() => quick('reply')}>起草回复</button>
          </div>
        ) : null}
        <div className="agent-composer agent-input">
          {(selectedIds.length > 0 || selected) ? (
            <div className="agent-context-chip">
              <Mail size={11} />
              <span>{selectedIds.length ? `已带入 ${selectedIds.length} 封邮件` : (selected?.subject.slice(0, 26) || '当前邮件')}</span>
            </div>
          ) : null}
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            placeholder="给邮件助手发消息…"
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void send(input)
              }
            }}
          />
          <div className="agent-composer-bar">
            <button className="agent-round" title="更多" onClick={() => setMenu(menu === 'more' ? null : 'more')}>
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
            <button className="agent-pill effort" title="思考强度" onClick={() => setMenu(menu === 'efforts' ? null : 'efforts')}>
              <span>{effortLabel}</span>
              <ChevronDown size={11} />
            </button>
            <span className="agent-bar-spacer" />
            {busy
              ? <button className="agent-send stop" title="停止" onClick={stop}><Square size={13} /></button>
              : <button className={cn('agent-send', !input.trim() && 'idle')} title="发送" onClick={() => void send(input)}><ArrowUp size={16} /></button>}
          </div>
        </div>

        {menu === 'more' ? (
          <div className="agent-pop pop-left pop-more">
            <button onClick={startNew}><Plus size={14} /><span>新会话</span></button>
            <button onClick={() => { setHistoryOpen(true); setMenu(null) }}><History size={14} /><span>历史会话</span></button>
            <button onClick={() => { openSettings('ai'); setMenu(null) }}><Settings2 size={14} /><span>AI 与模型设置</span></button>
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
                    <small>{item.id !== 'builtin' && localOnly ? '当前账户仅允许本机模型' : item.desc}</small>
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
              <span>{agent.name} 模型</span>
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
                  去设置里读取模型
                  <ArrowUpRight size={12} />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {menu === 'efforts' ? (
          <div className="agent-pop pop-right pop-efforts">
            <div className="agent-pop-head"><span>思考强度</span></div>
            {effortOptions.map((value) => (
              <button
                key={value}
                className={cn('agent-option compact', effort === value && 'active')}
                onClick={() => chooseEffort(value)}
              >
                <span className="agent-option-body">
                  <b>{EFFORT_META[value]?.label ?? value}</b>
                  <small>{EFFORT_META[value]?.desc ?? ''}</small>
                </span>
                {effort === value ? <Check size={13} /> : null}
              </button>
            ))}
          </div>
        ) : null}

        <div className="agent-foot">
          <span>{usage ?? (localOnly ? '仅使用本机模型' : '发送、删除等操作会先征求确认')}</span>
          <span className="spacer" />
          <span>{busy ? '运行中' : '就绪'}</span>
        </div>
      </div>
    </aside>
  )
}
