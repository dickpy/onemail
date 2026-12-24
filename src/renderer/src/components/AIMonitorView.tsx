import { ModelIcon } from './AIProviderIcon'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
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
import i18n from '../i18n'
import { cn } from '../utils'

type UsageKind = AIUsageEvent['kind']
type MonitorTab = 'overview' | 'details'

const DAY = 24 * 60 * 60 * 1000
const KIND_ORDER: UsageKind[] = ['ask', 'reply', 'draft', 'summary', 'translate', 'rewrite']
const KIND_META: Record<UsageKind, { labelKey: string; color: string }> = {
  ask: { labelKey: 'workspace.aiMonitor.kinds.ask', color: '#4b6bfb' },
  reply: { labelKey: 'workspace.aiMonitor.kinds.reply', color: '#0f81fe' },
  draft: { labelKey: 'workspace.aiMonitor.kinds.draft', color: '#8b5cf6' },
  summary: { labelKey: 'workspace.aiMonitor.kinds.summary', color: '#10b981' },
  translate: { labelKey: 'workspace.aiMonitor.kinds.translate', color: '#f59e0b' },
  rewrite: { labelKey: 'workspace.aiMonitor.kinds.rewrite', color: '#ef4444' }
}

function startOfDay(value: number): number {
  const date = new Date(value)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

function shortDate(value: number): string {
  return new Date(value).toLocaleDateString(i18n.language === 'en' ? 'en-US' : 'zh-CN', { month: 'numeric', day: 'numeric' })
}

function dateTime(value: number): string {
  return new Date(value).toLocaleString(i18n.language === 'en' ? 'en-US' : 'zh-CN', {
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
  const { t } = useTranslation()
  const number = new Intl.NumberFormat(i18n.language === 'en' ? 'en-US' : 'zh-CN')
  const WEEKDAYS = i18n.language === 'en'
    ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    : ['一', '二', '三', '四', '五', '六', '日']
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
            <h1><Sparkles size={20} /> {t('workspace.aiMonitor.title')}</h1>
            <p>{t('workspace.aiMonitor.subtitle')}</p>
          </div>
          <button className="btn" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} className={cn(loading && 'spin')} /> {t('workspace.aiMonitor.refresh')}
          </button>
        </header>

        <div className="ai-monitor-tabs">
          <button className={cn(tab === 'overview' && 'active')} onClick={() => setTab('overview')}>
            <Activity size={15} /> {t('workspace.aiMonitor.overview')}
          </button>
          <button className={cn(tab === 'details' && 'active')} onClick={() => setTab('details')}>
            <Table2 size={15} /> {t('workspace.aiMonitor.details')}
          </button>
          <span className="ai-monitor-count">{t('workspace.aiMonitor.recordCount', { count: number.format(totalEvents) })}</span>
        </div>

        {tab === 'overview' ? (
          <>
            <div className="ai-stat-grid">
              <div className="ai-stat-card">
                <span className="ai-stat-icon"><Coins size={17} /></span>
                <small>{t('workspace.aiMonitor.stats.tokens28')}</small>
                <b>{number.format(totalTokens)}</b>
                <em>{recent.some((event) => event.estimated) ? t('workspace.aiMonitor.stats.estimated') : t('workspace.aiMonitor.stats.returned')}</em>
              </div>
              <div className="ai-stat-card">
                <span className="ai-stat-icon"><Activity size={17} /></span>
                <small>{t('workspace.aiMonitor.stats.calls')}</small>
                <b>{number.format(recent.length)}</b>
                <em>{t('workspace.aiMonitor.stats.callsHint')}</em>
              </div>
              <div className="ai-stat-card">
                <span className="ai-stat-icon"><Gauge size={17} /></span>
                <small>{t('workspace.aiMonitor.stats.avg')}</small>
                <b>{number.format(avgTokens)}</b>
                <em>{t('workspace.aiMonitor.stats.perCall')}</em>
              </div>
              <div className="ai-stat-card">
                <span className="ai-stat-icon"><CalendarDays size={17} /></span>
                <small>{t('workspace.aiMonitor.stats.activeDays')}</small>
                <b>{number.format(activeDays)}</b>
                <em>{t('workspace.aiMonitor.stats.activeDaysHint')}</em>
              </div>
            </div>

            <div className="ai-monitor-grid">
              <div className="ai-monitor-card ai-trend-card">
                <div className="ai-card-head">
                  <div>
                    <h3><TrendingUp size={16} /> {t('workspace.aiMonitor.trend.title')}</h3>
                    <span>{t('workspace.aiMonitor.trend.hint')}</span>
                  </div>
                  <b>{number.format(trend.reduce((sum, item) => sum + item.tokens, 0))} Token</b>
                </div>
                <svg className="ai-trend-chart" viewBox={`0 0 ${trendGeometry.width} ${trendGeometry.height}`} aria-label={t('workspace.aiMonitor.trend.aria')}>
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
                        <title>{t('workspace.aiMonitor.trend.point', { date: shortDate(point.day), tokens: number.format(point.tokens), count: point.calls })}</title>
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
                    <h3><Activity size={16} /> {t('workspace.aiMonitor.kind.title')}</h3>
                    <span>{t('workspace.aiMonitor.kind.hint')}</span>
                  </div>
                </div>
                <div className="ai-kind-list">
                  {kindStats.map((item) => (
                    <div className="ai-kind-row" key={item.kind}>
                      <span className="ai-kind-dot" style={{ background: item.color }} />
                      <span className="ai-kind-name">{t(item.labelKey)}</span>
                      <div className="ai-kind-track">
                        <span style={{ width: `${item.tokens ? Math.max(4, (item.tokens / maxKindTokens) * 100) : 0}%`, background: item.color }} />
                      </div>
                      <span className="ai-kind-value">{number.format(item.tokens)}</span>
                      <small>{t('workspace.aiMonitor.callsCount', { count: item.calls })}</small>
                    </div>
                  ))}
                </div>
              </div>

              <div className="ai-monitor-card ai-heat-card">
                <div className="ai-card-head">
                  <div>
                    <h3><Flame size={16} /> {t('workspace.aiMonitor.heat.title')}</h3>
                    <span>{t('workspace.aiMonitor.heat.hint')}</span>
                  </div>
                  <span className="ai-heat-legend">{t('workspace.aiMonitor.heat.less')} <i /><i /><i /><i /><i /> {t('workspace.aiMonitor.heat.more')}</span>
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
                            title={t('workspace.aiMonitor.heat.cell', {
                              day: i18n.language === 'en' ? WEEKDAYS[weekday] : `周${WEEKDAYS[weekday]}`,
                              hour: String(hour).padStart(2, '0'),
                              tokens: number.format(cell.tokens),
                              count: cell.calls
                            })}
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
                <h3><Table2 size={16} /> {t('workspace.aiMonitor.detail.title')}</h3>
                <span>{t('workspace.aiMonitor.detail.hint')}</span>
              </div>
              <select className="input ai-detail-filter" value={kindFilter} onChange={(event) => setKindFilter(event.target.value as 'all' | UsageKind)}>
                <option value="all">{t('workspace.aiMonitor.detail.allKinds')}</option>
                {KIND_ORDER.map((kind) => <option key={kind} value={kind}>{t(KIND_META[kind].labelKey)}</option>)}
              </select>
            </div>
            <div className="ai-detail-table">
              <div className="ai-detail-row ai-detail-header">
                <span>{t('workspace.aiMonitor.detail.time')}</span>
                <span>{t('workspace.aiMonitor.detail.kind')}</span>
                <span>{t('workspace.aiMonitor.detail.model')}</span>
                <span>{t('workspace.aiMonitor.detail.input')}</span>
                <span>{t('workspace.aiMonitor.detail.output')}</span>
                <span>{t('workspace.aiMonitor.detail.total')}</span>
                <span>{t('workspace.aiMonitor.detail.duration')}</span>
              </div>
              {detailEvents.map((event) => (
                <div className="ai-detail-row" key={event.id}>
                  <span>{dateTime(event.at)}</span>
                  <span className="ai-detail-kind">
                    <i style={{ background: KIND_META[event.kind].color }} />
                    {t(KIND_META[event.kind].labelKey)}
                  </span>
                  <span className="ai-detail-model">
                    <b><ModelIcon model={event.model} size={17}/> {event.model}</b>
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
                  <b>{t('workspace.aiMonitor.detail.emptyTitle')}</b>
                  <span>{t('workspace.aiMonitor.detail.emptyText')}</span>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {tab === 'overview' && recent.length === 0 ? (
          <div className="ai-monitor-empty ai-monitor-empty-overview">
            <Activity size={24} />
            <b>{t('workspace.aiMonitor.detail.emptyTitle')}</b>
            <span>{t('workspace.aiMonitor.emptyOverviewText')}</span>
          </div>
        ) : null}
      </div>
    </section>
  )
}
