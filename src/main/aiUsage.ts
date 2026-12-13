import crypto from 'node:crypto'
import type { AIRequest, AIUsageEvent, AIUsageSnapshot } from '../shared/types'
import { readJson, writeJson } from './store'

const MAX_EVENTS = 5000

export function recordAIUsage(input: {
  at: number
  kind: AIRequest['kind']
  model: string
  provider: string
  promptTokens: number
  completionTokens: number
  totalTokens: number
  estimated: boolean
  durationMs: number
}): void {
  const events = readJson<AIUsageEvent[]>('ai-usage', [])
  events.push({ id: crypto.randomUUID(), ...input })
  writeJson('ai-usage', events.slice(-MAX_EVENTS))
}

export function listAIUsage(limit = 3000): AIUsageSnapshot {
  const all = readJson<AIUsageEvent[]>('ai-usage', [])
  return {
    events: all.slice(-Math.max(1, limit)),
    totalEvents: all.length
  }
}
