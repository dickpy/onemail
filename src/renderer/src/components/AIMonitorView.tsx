import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  CalendarDays,
  Coins,
  Flame,
  Gauge,
  RefreshCw,
  Sparkles,
  Table2,
  TrendingUp
} from 'lucide-react'
import type { AIUsageEvent } from '../../../shared/types'
import { cn } from '../utils'

type UsageKind = AIUsageEvent['kind']
type MonitorTab = 'overview' | 'details'

const DAY = 24 * 60 * 60 * 1000
const KIND_ORDER: UsageKind[] = ['ask', 'reply', 'draft', 'summary', 'translate', 'rewrite']
const KIND_META: Record<UsageKind, { label: string; color: string }> = {
  ask: { label: 'AI 对话', color: '#4b6bfb' },
  reply: { label: '回复', color: '#0f81fe' },
  draft: { label: '起草', color: '#8b5cf6' },
  summary: { label: '摘要', color: '#10b981' },
  translate: { label: '翻译', color: '#f59e0b' },
  rewrite: { label: '改写', color: '#ef4444' }
}
const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']
const number = new Intl.NumberFormat('zh-CN')

function startOfDay(value: number): number {
  const date = new Date(value)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

function shortDate(value: number): string {
  const date = new Date(value)
  return `${date.getMonth() + 1}/${date.getDate()}`
}

function dateTime(value: number): string {
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function duration(value: number): string {
  return value < 1000 ? `${Math.round(value)} ms` : `${(value / 1000).toFixed(1)} s`
}

export function AIMonitorView() {
  const [events, setEvents] = useState<AIUsageEvent[]>([])
  const [totalEvents, setTotalEvents] = useState(0)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<MonitorTab>('overview')
  const [kindFilter, setKindFilter] = useState<'all' | UsageKind>('all')

  const load = async () => {
    setLoading(true)
    try {
      const snapshot = await window.onemail.aiUsage(5000)
      setEvents(snapshot.events)
      setTotalEvents(snapshot.totalEvents)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), 20000)
    return () => window.clearInterval(timer)
  }, [])

  const now = Date.now()
  const windowStart = startOfDay(now - 27 * DAY)
  const recent = useMemo(
    () => events.filter((event) => event.at >= windowStart).sort((a, b) => a.at - b.at),
    [events, windowStart]
  )

  const totalTokens = recent.reduce((sum, event) => sum + event.totalTokens, 0)
  const avgTokens = recent.length ? Math.round(totalTokens / recent.length) : 0
  const activeDays = new Set(recent.map((event) => startOfDay(event.at))).size

  const trend = useMemo(() => Array.from({ length: 14 }, (_, index) => {
    const start = startOfDay(now - (13 - index) * DAY)
    const end = start + DAY
    const dayEvents = recent.filter((event) => event.at >= start && event.at < end)
    return {
      day: start,
      tokens: dayEvents.reduce((sum, event) => sum + event.totalTokens, 0),
      calls: dayEvents.length
    }
  }), [recent, now])
  const maxTrend = Math.max(1, ...trend.map((item) => item.tokens))

  const trendGeometry = useMemo(() => {
    const width = 760
    const height = 230
    const left = 34
    const right = 16
    const top = 18
    const bottom = 28
    const usableWidth = width - left - right
    const usableHeight = height - top - bottom
    const points = trend.map((item, index) => {
      const x = left + (trend.length > 1 ? index / (trend.length - 1) : 0.5) * usableWidth
      const y = top + usableHeight - (item.tokens / maxTrend) * usableHeight
      return { ...item, x, y }
    })
    const line = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')
    const area = `${line} L${points[points.length - 1]?.x ?? left + usableWidth},${top + usableHeight} L${points[0]?.x ?? left},${top + usableHeight} Z`
    return { width, height, left, right, top, bottom, usableHeight, points, line, area }
  }, [trend, maxTrend])

  const heat = useMemo(() => {
    const cells = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ tokens: 0, calls: 0 })))
    for (const event of recent) {
      const date = new Date(event.at)
      const weekday = (date.getDay() + 6) % 7
      const hour = date.getHours()
      cells[weekday][hour].tokens += event.totalTokens
      cells[weekday][hour].calls += 1
    }
    const max = Math.max(1, ...cells.flat().map((cell) => cell.tokens))
    return { cells, max }
  }, [recent])

  const kindStats = useMemo(() => KIND_ORDER.map((kind) => {
    const items = recent.filter((event) => event.kind === kind)
    return {
      kind,
      ...KIND_META[kind],
      calls: items.length,
      tokens: items.reduce((sum, event) => sum + event.totalTokens, 0)
    }
  }), [recent])
  const maxKindTokens = Math.max(1, ...kindStats.map((item) => item.tokens))

  const detailEvents = useMemo(() => {
    const list = (kindFilter === 'all' ? events : events.filter((event) => event.kind === kindFilter))
      .slice()
      .sort((a, b) => b.at - a.at)
    return list
  }, [events, kindFilter])

  return (
    <section className="ai-monitor">
      <div className="ai-monitor-scroll">
        <header className="ai-monitor-head">
          <div>
            <h1><Sparkles size={20} /> AI 监控</h1>
            <p>查看摘要、翻译、回复和对话等 AI 调用的 Token 消耗与使用时段。</p>
          </div>
          <button className="btn" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} className={cn(loading && 'spin')} /> 刷新
          </button>
        </header>

        <div className="ai-monitor-tabs">
          <button className={cn(tab === 'overview' && 'active')} onClick={() => setTab('overview')}>
            <Activity size={15} /> 总览
          </button>
          <button className={cn(tab === 'details' && 'active')} onClick={() => setTab('details')}>
            <Table2 size={15} /> 消耗明细
          </button>
          <span className="ai-monitor-count">{number.format(totalEvents)} 条记录</span>
        </div>

        {tab === 'overview' ? (
          <>
            <div className="ai-stat-grid">
              <div className="ai-stat-card">
                <span className="ai-stat-icon"><Coins size={17} /></span>
                <small>近 28 天 Token</small>
                <b>{number.format(totalTokens)}</b>
                <em>{recent.some((event) => event.estimated) ? '包含估算值' : '按渠道返回统计'}</em>
              </div>
              <div className="ai-stat-card">
                <span className="ai-stat-icon"><Activity size={17} /></span>
                <small>调用次数</small>
                <b>{number.format(recent.length)}</b>
                <em>成功返回的 AI 请求</em>
              </div>
              <div className="ai-stat-card">
                <span className="ai-stat-icon"><Gauge size={17} /></span>
                <small>平均每次</small>
                <b>{number.format(avgTokens)}</b>
                <em>Token / 次</em>
              </div>
              <div className="ai-stat-card">
                <span className="ai-stat-icon"><CalendarDays size={17} /></span>
                <small>活跃天数</small>
                <b>{number.format(activeDays)}</b>
                <em>近 28 天内有调用</em>
              </div>
            </div>

            <div className="ai-monitor-grid">
              <div className="ai-monitor-card ai-trend-card">
                <div className="ai-card-head">
                  <div>
                    <h3><TrendingUp size={16} /> 消耗趋势</h3>
                    <span>最近 14 天的 Token 消耗</span>
                  </div>
                  <b>{number.format(trend.reduce((sum, item) => sum + item.tokens, 0))} Token</b>
                </div>
                <svg className="ai-trend-chart" viewBox={`0 0 ${trendGeometry.width} ${trendGeometry.height}`} aria-label="AI Token 消耗趋势">
                  <defs>
                    <linearGradient id="ai-monitor-trend-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
                      <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  {[0, 0.5, 1].map((ratio) => (
                    <line
                      key={ratio}
                      x1={trendGeometry.left}
                      x2={trendGeometry.width - trendGeometry.right}
                      y1={trendGeometry.top + trendGeometry.usableHeight * ratio}
                      y2={trendGeometry.top + trendGeometry.usableHeight * ratio}
                      className="ai-trend-grid"
                    />
                  ))}
                  <path d={trendGeometry.area} fill="url(#ai-monitor-trend-fill)" />
                  <path d={trendGeometry.line} className="ai-trend-line" />
                  {trendGeometry.points.map((point, index) => (
                    <g key={point.day}>
                      <circle cx={point.x} cy={point.y} r={point.tokens ? 3 : 2} className="ai-trend-dot">
                        <title>{`${shortDate(point.day)} · ${number.format(point.tokens)} tokens · ${point.calls} 次`}</title>
                      </circle>
                      {index % 3 === 0 || index === trend.length - 1 ? (
                        <text x={point.x} y={trendGeometry.height - 8} textAnchor="middle" className="ai-trend-label">
                          {shortDate(point.day)}
                        </text>
                      ) : null}
                    </g>
                  ))}
                  <text x={trendGeometry.left - 8} y={trendGeometry.top + 4} textAnchor="end" className="ai-trend-axis">
                    {number.format(maxTrend)}
                  </text>
                  <text x={trendGeometry.left - 8} y={trendGeometry.top + trendGeometry.usableHeight + 4} textAnchor="end" className="ai-trend-axis">
                    0
                  </text>
                </svg>
              </div>

              <div className="ai-monitor-card">
                <div className="ai-card-head">
                  <div>
                    <h3><Activity size={16} /> 类型消耗</h3>
                    <span>按对话、翻译、摘要等类型拆分</span>
                  </div>
                </div>
                <div className="ai-kind-list">
                  {kindStats.map((item) => (
                    <div className="ai-kind-row" key={item.kind}>
                      <span className="ai-kind-dot" style={{ background: item.color }} />
                      <span className="ai-kind-name">{item.label}</span>
                      <div className="ai-kind-track">
                        <span style={{ width: `${item.tokens ? Math.max(4, (item.tokens / maxKindTokens) * 100) : 0}%`, background: item.color }} />
                      </div>
                      <span className="ai-kind-value">{number.format(item.tokens)}</span>
                      <small>{item.calls} 次</small>
                    </div>
                  ))}
                </div>
              </div>

              <div className="ai-monitor-card ai-heat-card">
                <div className="ai-card-head">
                  <div>
                    <h3><Flame size={16} /> 使用热力图</h3>
                    <span>近 28 天，按星期与小时统计 Token 消耗</span>
                  </div>
                  <span className="ai-heat-legend">少 <i /><i /><i /><i /><i /> 多</span>
                </div>
                <div className="ai-heat-grid">
                  <span />
                  {Array.from({ length: 24 }, (_, hour) => (
                    <span className="ai-heat-hour" key={hour}>{hour % 3 === 0 ? hour : ''}</span>
                  ))}
                  {heat.cells.map((hours, weekday) => (
                    <div className="ai-heat-row" key={WEEKDAYS[weekday]}>
                      <span className="ai-heat-day">{WEEKDAYS[weekday]}</span>
                      {hours.map((cell, hour) => {
                        const ratio = cell.tokens / heat.max
                        return (
                          <span
                            key={hour}
                            className={cn('ai-heat-cell', cell.tokens > 0 && 'filled')}
                            style={cell.tokens > 0 ? { backgroundColor: `rgba(15, 129, 254, ${0.16 + ratio * 0.84})` } : undefined}
                            title={`周${WEEKDAYS[weekday]} ${String(hour).padStart(2, '0')}:00 · ${number.format(cell.tokens)} tokens · ${cell.calls} 次`}
                          />
                        )
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="ai-monitor-card ai-detail-card">
            <div className="ai-card-head">
              <div>
                <h3><Table2 size={16} /> 消耗明细</h3>
                <span>每次 AI 调用的类型、渠道、Token 和耗时</span>
              </div>
              <select className="input ai-detail-filter" value={kindFilter} onChange={(event) => setKindFilter(event.target.value as 'all' | UsageKind)}>
                <option value="all">全部类型</option>
                {KIND_ORDER.map((kind) => <option key={kind} value={kind}>{KIND_META[kind].label}</option>)}
              </select>
            </div>
            <div className="ai-detail-table">
              <div className="ai-detail-row ai-detail-header">
                <span>时间</span>
                <span>类型</span>
                <span>模型 / 渠道</span>
                <span>输入</span>
                <span>输出</span>
                <span>合计</span>
                <span>耗时</span>
              </div>
              {detailEvents.map((event) => (
                <div className="ai-detail-row" key={event.id}>
                  <span>{dateTime(event.at)}</span>
                  <span className="ai-detail-kind">
                    <i style={{ background: KIND_META[event.kind].color }} />
                    {KIND_META[event.kind].label}
                  </span>
                  <span className="ai-detail-model">
                    <b>{event.model}</b>
                    <small>{event.provider}</small>
                  </span>
                  <span>{event.estimated ? '≈' : ''}{number.format(event.promptTokens)}</span>
                  <span>{event.estimated ? '≈' : ''}{number.format(event.completionTokens)}</span>
                  <span className="ai-detail-total">{event.estimated ? '≈' : ''}{number.format(event.totalTokens)}</span>
                  <span>{duration(event.durationMs)}</span>
                </div>
              ))}
              {detailEvents.length === 0 ? (
                <div className="ai-monitor-empty">
                  <Activity size={24} />
                  <b>还没有 AI 消耗记录</b>
                  <span>使用摘要、翻译、回复或 AI 对话后，这里会自动出现明细。</span>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {tab === 'overview' && recent.length === 0 ? (
          <div className="ai-monitor-empty ai-monitor-empty-overview">
            <Activity size={24} />
            <b>还没有 AI 消耗记录</b>
            <span>使用摘要、翻译、回复或 AI 对话后，趋势和热力图会自动更新。</span>
          </div>
        ) : null}
      </div>
    </section>
  )
}
