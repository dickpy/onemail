import type {
  AgentProcessEntry,
  AgentProcessTrace,
  AgentSource,
  AgentToolStep
} from '../../../shared/types'

export type FeedItem =
  | { id: string; kind: 'user'; text: string; at?: number }
  | { id: string; kind: 'assistant'; text: string; sources?: AgentSource[]; at?: number }
  | { id: string; kind: 'reasoning'; text: string; at?: number }
  | ({ id: string; kind: 'tool'; at?: number; endedAt?: number } & AgentToolStep)
  | { id: string; kind: 'error'; text: string }
  | { id: string; kind: 'note'; text: string }
  | { id: string; kind: 'process'; trace: AgentProcessTrace }

export type TimelineItem =
  | { id: string; kind: 'user'; text: string }
  | { id: string; kind: 'assistant'; text: string; sources?: AgentSource[] }
  | { id: string; kind: 'error'; text: string }
  | {
      id: string
      kind: 'process'
      entries: AgentProcessEntry[]
      durationMs?: number
      active: boolean
      startedAt?: number
    }

function parseTrace(content: string): AgentProcessTrace | undefined {
  try {
    const parsed = JSON.parse(content) as AgentProcessTrace
    if (parsed && Array.isArray(parsed.entries)) return parsed
  } catch {
    return undefined
  }
  return undefined
}

export function historyRowsToFeed(rows: { id: string; role: string; content: string; sources?: AgentSource[]; createdAt?: number }[]): FeedItem[] {
  const items: FeedItem[] = []
  for (const row of rows) {
    if (row.role === 'process') {
      const trace = parseTrace(row.content)
      if (trace) items.push({ id: row.id, kind: 'process', trace })
      continue
    }
    if (row.role === 'user' || row.role === 'assistant') {
      items.push({ id: row.id, kind: row.role, text: row.content, sources: row.sources, at: row.createdAt })
    }
  }
  return items
}

function pushReasoning(entries: AgentProcessEntry[], text: string): void {
  if (!text) return
  const last = entries[entries.length - 1]
  if (last?.kind === 'reasoning') last.text = `${last.text ?? ''}${text}`
  else entries.push({ kind: 'reasoning', text })
}

export function buildTimeline(feed: FeedItem[], busy: boolean, lastRunDurationMs?: number): TimelineItem[] {
  const segments: FeedItem[][] = []
  let current: FeedItem[] = []
  for (const item of feed) {
    if (item.kind === 'note') continue
    if (item.kind === 'user') {
      if (current.length) segments.push(current)
      current = [item]
    } else {
      current.push(item)
    }
  }
  if (current.length) segments.push(current)

  const result: TimelineItem[] = []
  segments.forEach((segment, segmentIndex) => {
    const isLastSegment = segmentIndex === segments.length - 1
    const userItem = segment[0]?.kind === 'user' ? segment[0] : undefined
    const body = userItem ? segment.slice(1) : segment
    if (userItem) result.push({ id: userItem.id, kind: 'user', text: userItem.text })
    const traceIndices = new Set<number>()
    let lastTraceIndex = -1
    body.forEach((item, index) => {
      if (item.kind === 'reasoning' || item.kind === 'tool') {
        traceIndices.add(index)
        lastTraceIndex = index
      }
    })
    body.forEach((item, index) => {
      if (item.kind === 'assistant' && index < lastTraceIndex) {
        traceIndices.add(index)
      }
    })

    let traceEntries: AgentProcessEntry[] = []
    let traceId = ''
    let lastTraceAt: number | undefined
    const flushTrace = (nextAt?: number, closeActive = false) => {
      if (!traceEntries.length) return
      const active = busy && isLastSegment && !closeActive
      const startAt = userItem?.at
      let durationMs: number | undefined
      if (!active) {
        durationMs = isLastSegment && lastRunDurationMs !== undefined
          ? lastRunDurationMs
          : lastTraceAt !== undefined && startAt !== undefined
            ? Math.max(0, Math.max(lastTraceAt, nextAt ?? 0) - (startAt ?? lastTraceAt))
            : undefined
      }
      result.push({
        id: traceId || `trace-${segmentIndex}`,
        kind: 'process',
        entries: traceEntries,
        durationMs,
        active,
        startedAt: userItem?.at
      })
      traceEntries = []
      traceId = ''
      lastTraceAt = undefined
    }

    body.forEach((item, index) => {
      if (item.kind === 'process') {
        flushTrace(item.trace.startedAt, true)
        result.push({ id: item.id, kind: 'process', entries: item.trace.entries, durationMs: item.trace.durationMs, active: false })
        return
      }
      if (traceIndices.has(index)) {
        if (!traceId) {
          traceId = `${item.id}-trace`
        }
        if (item.kind === 'reasoning') pushReasoning(traceEntries, item.text)
        else if (item.kind === 'tool') {
          traceEntries.push({
            kind: 'tool',
            tool: { id: item.id, name: item.name, detail: item.detail, result: item.result, ok: item.ok }
          })
        } else if (item.kind === 'assistant' && item.text.trim()) {
          traceEntries.push({ kind: 'note', text: item.text })
        }
        lastTraceAt = item.kind === 'tool' ? item.endedAt ?? item.at : item.kind === 'assistant' || item.kind === 'reasoning' ? item.at : undefined
        return
      }
      if (item.kind === 'user' || item.kind === 'assistant' || item.kind === 'error') {
        flushTrace(item.kind === 'assistant' ? item.at : undefined, true)
        if (item.kind === 'user') result.push({ id: item.id, kind: 'user', text: item.text })
        else if (item.kind === 'assistant') result.push({ id: item.id, kind: 'assistant', text: item.text, sources: item.sources })
        else result.push({ id: item.id, kind: 'error', text: item.text })
      }
    })
    flushTrace()
  })
  return result
}

export function formatElapsedDuration(durationMs: number, zh: boolean): string {
  const totalSeconds = Math.max(1, Math.round(durationMs / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (zh) {
    if (hours > 0) {
      const rest = [minutes ? `${minutes} 分钟` : '', seconds ? `${seconds} 秒` : ''].filter(Boolean).join(' ')
      return `${hours} 小时${rest ? ` ${rest}` : ''}`
    }
    if (minutes > 0) return seconds > 0 ? `${minutes} 分钟 ${seconds} 秒` : `${minutes} 分钟`
    return `${seconds} 秒`
  }
  if (hours > 0) return [hours ? `${hours}h` : '', minutes ? `${minutes}m` : '', seconds ? `${seconds}s` : ''].filter(Boolean).join(' ')
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}
