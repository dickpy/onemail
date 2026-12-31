import type { ModelProfile } from '../shared/types'
import crypto from 'node:crypto'
import type { AIRequest, AIUsageEvent, AIUsageSnapshot } from '../shared/types'
import { readJson, writeJson } from './store'

const MAX_EVENTS = 5000

export function recordAIUsage(input: {
  profile?: ModelProfile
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
  const { profile, ...event } = input
  const costUSD = profile?.inputPrice != null && profile.outputPrice != null
    ? (profile.inputPrice * input.promptTokens + profile.outputPrice * input.completionTokens) / 1e6
    : undefined
  events.push({ id: crypto.randomUUID(), ...event, costUSD })
  writeJson('ai-usage', events.slice(-MAX_EVENTS))
}

export function listAIUsage(limit = 3000): AIUsageSnapshot {
  const all = readJson<AIUsageEvent[]>('ai-usage', [])
  return {
    events: all.slice(-Math.max(1, limit)),
    totalEvents: all.length
  }
}
