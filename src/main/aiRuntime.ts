import { AsyncLocalStorage } from 'node:async_hooks'
import { setTimeout as delay } from 'node:timers/promises'
import { createHash } from 'node:crypto'
import type { AgentContext, MailRange, MessageSummary } from '../shared/types'
import { getSettings } from './store'
import { activeAccountIds, agentSource, getMessageSummary } from './db'
import { listAIUsage } from './aiUsage'
import { emit } from './events'
import { LOGIN_ORIGIN, nativeLoginFetch } from './aiLogin'
import { mainT } from './i18n'

interface Job {
  accounts: string[]
  signal: AbortSignal
  backgroundTask?: boolean
  readsMail: boolean
  sessionId?: string
  messages?: string[]
  sourceIds: Map<string, number>
}

const jobs = new AsyncLocalStorage<Job>()
const controllers = new Map<string, AbortController>()
const waiters = new Set<() => void>()
const cache = new Map<string, { until: number; result: unknown }>()
let running = 0

export function localUrl(raw: string) {
  try {
    const url = new URL(raw)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  } catch {
    return false
  }
}

export function mustStayLocal(accounts = jobs.getStore()?.accounts ?? []) {
  const ai = getSettings().ai
  return ai.localOnly || accounts.some(id => ai.localAccountIds.includes(id))
}

export function validateEndpoint(raw: string) {
  const url = new URL(raw)
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error(mainT('err.invalidUrl'))
  }
  if (mustStayLocal() && !localUrl(raw)) throw new Error(mainT('err.localOnlyChannel'))
}

function checkPolicy(job: Job) {
  job.signal.throwIfAborted()
  const ai = getSettings().ai
  if (job.readsMail && !ai.allowMailContent) throw new Error(mainT('err.allowMail'))
  const visible = activeAccountIds()
  if (job.accounts.some(id => !visible.includes(id))) throw new Error(mainT('err.scopeChanged'))
  if (ai.dailyTokenBudget > 0) {
    const start = new Date().setHours(0, 0, 0, 0)
    const used = listAIUsage(5000).events.reduce((sum, item) => item.at >= start ? sum + item.totalTokens : sum, 0)
    if (used >= ai.dailyTokenBudget) throw new Error(mainT('err.tokenBudget'))
  }
}

export function cancelAI(id: string) {
  controllers.get(id)?.abort(new Error(mainT('err.stopped')))
}

export function resetAI() {
  cache.clear()
  for (const job of controllers.values()) job.abort(new Error(mainT('err.aiSettingsChanged')))
}

export function currentJob() {
  return jobs.getStore()
}

export function registerMailSources(mails: MessageSummary[]) {
  const job = currentJob()
  if (!job?.sessionId || job.signal.aborted) return
  const sources = []
  for (const mail of mails) {
    if (job.sourceIds.has(mail.id)) continue
    const number = job.sourceIds.size + 1
    job.sourceIds.set(mail.id, number)
    sources.push(agentSource(mail, number))
  }
  if (sources.length) emit({ type: 'agent', payload: { type: 'sources', sessionId: job.sessionId, sources } })
  return job.sourceIds
}

export function bindJob<Args extends unknown[], T>(handler: (...args: Args) => T) {
  const job = jobs.getStore()
  return (...args: Args) => job ? jobs.run(job,handler,...args) : handler(...args)
}

async function acquire(job: Job) {
  const cap = () => getSettings().ai.dailyTokenBudget > 0 ? 1 : Math.max(1, Math.min(6, getSettings().ai.concurrency || 2))
  while (running >= cap()) {
    await new Promise<void>(resolve => {
      const wake = () => {
        waiters.delete(wake)
        job.signal.removeEventListener('abort', wake)
        resolve()
      }
      waiters.add(wake)
      job.signal.addEventListener('abort', wake, { once: true })
    })
    job.signal.throwIfAborted()
  }
  running++
}

export async function aiJob<T>(
  options: { id?: string; backgroundTask?: boolean; range?: MailRange & AgentContext; readsMail?: boolean; sessionId?: string; signal?: AbortSignal },
  work: (signal: AbortSignal) => Promise<T>
) {
  const control = new AbortController()
  const id = options.id || crypto.randomUUID()
  cancelAI(id)
  controllers.set(id, control)
  const signal = options.signal ? AbortSignal.any([control.signal, options.signal]) : control.signal
  const accounts = activeAccountIds(options.range)
  const requested = options.range
  const ids = [...(requested?.messageIds ?? []), ...(requested?.messageId ? [requested.messageId] : [])]
  const job: Job = { backgroundTask: options.backgroundTask, sourceIds: new Map(), accounts, signal, readsMail: options.readsMail ?? true, sessionId: options.sessionId, messages: ids }
  try {
    if (requested?.accountId && !accounts.length) throw new Error(mainT('err.accountScopeUnavailable'))
    for (const messageId of ids) {
      const message = getMessageSummary(messageId)
      if (!message || !accounts.includes(message.accountId)) throw new Error(mainT('err.mailOutOfSelected'))
    }
    if (ids.length && !options.sessionId) {
      job.accounts = [...new Set(ids.map(messageId => getMessageSummary(messageId)!.accountId))]
    }
    await acquire(job)
    try {
      checkPolicy(job)
      return await jobs.run(job, async () => {
        const result = await work(signal)
        signal.throwIfAborted()
        return result
      })
    } finally {
      running--
      if (options.sessionId) control.abort()
      for (const wake of waiters) wake()
    }
  } finally {
    if (controllers.get(id) === control) controllers.delete(id)
  }
}

export async function cachedAI<T>(key: unknown, force: boolean, run: () => Promise<T>): Promise<T> {
  const digest = createHash('sha256').update(JSON.stringify([jobs.getStore()?.accounts, key])).digest('hex')
  const item = cache.get(digest)
  if (!force && item && item.until > Date.now()) return item.result as T
  const result = await run()
  jobs.getStore()?.signal.throwIfAborted()
  if (cache.size >= 180) cache.delete(cache.keys().next().value!)
  cache.set(digest, { until: Date.now() + 30 * 60_000, result })
  return result
}

// Only retry transport failures before a response is consumed. Mail actions are never retried here.
export async function aiFetch(url: string, init: RequestInit): Promise<Response> {
  const job = jobs.getStore()
  const signal = job?.signal ?? init.signal ?? new AbortController().signal
  for (let attempt = 0; ; attempt++) {
    if (job) checkPolicy(job)
    validateEndpoint(url)
    try {
      if (url.startsWith(LOGIN_ORIGIN + '/')) {
        return await nativeLoginFetch(url, { ...init, signal: AbortSignal.any([signal, AbortSignal.timeout(240_000)]) })
      }
      const response = await fetch(url, {
        ...init, redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(240_000)])
      })
      if (attempt || ![429, 502, 503, 504].includes(response.status)) return response
      await response.body?.cancel()
    } catch (error) {
      if (attempt || signal.aborted || !(error instanceof TypeError)) throw error
    }
    await delay(650, undefined, { signal })
  }
}
