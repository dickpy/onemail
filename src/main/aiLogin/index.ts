import { app, safeStorage, shell } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { isNativeLogin, nativeLoginSites, type LoginProvider } from '../../shared/aiProviders'

type StoredAuth = Record<string, unknown>

interface SignInDescriptor {
  url?: string
  instructions?: string
  method?: string
  callback?: (code?: string, options?: { signal?: AbortSignal }) => Promise<Record<string, unknown> | undefined>
}

interface VendorPlugin {
  config?: (config: Record<string, unknown>) => unknown | Promise<unknown>
  provider?: {
    id?: string
    models?: (provider: Record<string, unknown>, context: { auth: StoredAuth }) => Promise<Record<string, unknown>>
  }
  auth: {
    provider: string
    loader?: (getAuth: () => Promise<StoredAuth | undefined>) => Promise<{ baseURL?: string; apiKey?: string; fetch?: (input: string | Request | URL, init?: RequestInit) => Promise<Response> }> | { baseURL?: string; apiKey?: string; fetch?: (input: string | Request | URL, init?: RequestInit) => Promise<Response> }
    methods?: Array<{ type: string; label?: string; authorize?: (inputs?: Record<string, string>) => SignInDescriptor | Promise<SignInDescriptor> }>
  }
}

const PLUGIN_MODULES: Record<string, { module: 'workbuddy' | 'qoder'; exportName: string }> = {
  workbuddy: { module: 'workbuddy', exportName: 'WorkBuddyAuthPlugin' },
  'workbuddy-ai': { module: 'workbuddy', exportName: 'WorkBuddyAIAuthPlugin' },
  qoder: { module: 'qoder', exportName: 'QoderAuthPlugin' },
  'qoder-cn': { module: 'qoder', exportName: 'QoderCNAuthPlugin' },
  'qoder-team': { module: 'qoder', exportName: 'QoderTeamAuthPlugin' },
  qwenwork: { module: 'qoder', exportName: 'QwenWorkAuthPlugin' },
  'qwenwork-enterprise': { module: 'qoder', exportName: 'QwenWorkEnterpriseAuthPlugin' },
  'qwenwork-intl': { module: 'qoder', exportName: 'QwenWorkIntlAuthPlugin' }
}

export const LOGIN_ORIGIN = 'https://login.onemail'

export function nativeLoginBaseUrl(provider: string) {
  return `${LOGIN_ORIGIN}/${provider}/v1`
}

function storeFile() {
  return path.join(app.getPath('userData'), 'ai-logins.json')
}

function loadStore(): Record<string, StoredAuth> {
  try {
    const raw = readFileSync(storeFile(), 'utf8').trim()
    if (!raw) return {}
    const text = raw.startsWith('{')
      ? raw
      : safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(raw, 'base64')) : ''
    if (!text) return {}
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' ? parsed as Record<string, StoredAuth> : {}
  } catch {
    return {}
  }
}

function saveStore(data: Record<string, StoredAuth>) {
  const text = JSON.stringify(data)
  const output = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text).toString('base64') : text
  mkdirSync(path.dirname(storeFile()), { recursive: true })
  writeFileSync(storeFile(), output, { mode: 0o600 })
}

const queues = new Map<string, Promise<unknown>>()

async function withLock<T>(id: string, task: (stored: StoredAuth | undefined) => T | Promise<T>): Promise<T> {
  const previous = queues.get(id) ?? Promise.resolve()
  const run = previous.catch(() => undefined).then(() => task(loadStore()[id]))
  queues.set(id, run)
  try {
    return await run
  } finally {
    if (queues.get(id) === run) queues.delete(id)
  }
}

const client = {
  auth: {
    lock: async (options: { path: { id: string } }, handler: (stored: StoredAuth | undefined) => unknown) => {
      await withLock(options.path.id, async stored => { await handler(stored) })
    },
    set: async ({ path: target, body }: { path: { id: string }; body: StoredAuth }) => {
      const store = loadStore()
      store[target.id] = body
      saveStore(store)
    },
    get: async ({ path: target }: { path: { id: string } }) => loadStore()[target.id]
  },
  app: {
    log: async () => undefined
  }
}

const plugins = new Map<string, Promise<VendorPlugin | null>>()

function loadPlugin(provider: string): Promise<VendorPlugin | null> {
  const entry = PLUGIN_MODULES[provider]
  if (!entry) return Promise.resolve(null)
  let pending = plugins.get(provider)
  if (!pending) {
    pending = (async () => {
      const module = entry.module === 'workbuddy'
        ? await import('./vendor/workbuddy.mjs')
        : await import('./vendor/qoder.mjs')
      const factory = module[entry.exportName]
      if (typeof factory !== 'function') return null
      return await factory({ client }) as VendorPlugin
    })().catch(() => null)
    plugins.set(provider, pending)
  }
  return pending
}

export function nativeLoginSite(provider: string) {
  return nativeLoginSites[provider] ?? ''
}

const pending = new Set<string>()

export async function signInNative(provider: string, inputs?: Record<string, string>): Promise<{ ok: boolean; message?: string }> {
  if (!isNativeLogin(provider)) return { ok: false, message: 'unsupported' }
  if (pending.has(provider)) return { ok: false, message: 'sign-in already in progress' }
  pending.add(provider)
  try {
    const plugin = await loadPlugin(provider)
    if (!plugin) return { ok: false, message: 'sign-in plugin unavailable' }
    const method = plugin.auth.methods?.find(item => item.type === 'oauth' && item.authorize)
    if (!method?.authorize) return { ok: false, message: 'no sign-in method' }
    const descriptor = await method.authorize(inputs ?? {})
    if (!descriptor?.callback) return { ok: false, message: 'sign-in method unavailable' }
    if (descriptor.url) await shell.openExternal(descriptor.url).catch(() => undefined)
    const result = await descriptor.callback()
    if (!result || result.type === 'failed') {
      return { ok: false, message: typeof result?.error === 'string' ? result.error : 'sign-in failed' }
    }
    const stored: StoredAuth = { ...result, type: result.type === 'api' ? 'api' : 'oauth' }
    delete stored.error
    const store = loadStore()
    store[plugin.auth.provider] = stored
    saveStore(store)
    return { ok: true }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  } finally {
    pending.delete(provider)
  }
}

export async function signOutNative(provider: string) {
  const plugin = await loadPlugin(provider)
  if (!plugin) return
  const store = loadStore()
  delete store[plugin.auth.provider]
  saveStore(store)
}

export async function nativeLoginModels(provider: string): Promise<string[]> {
  const plugin = await loadPlugin(provider)
  if (!plugin) return []
  const auth = loadStore()[plugin.auth.provider]
  if (!auth) return []
  const config: { provider?: Record<string, Record<string, unknown>> } = { provider: {} }
  await plugin.config?.(config)
  const id = plugin.provider?.id ?? plugin.auth.provider
  const providerConfig = config.provider?.[id] ?? { models: {} }
  const models = await plugin.provider?.models?.(providerConfig, { auth })
  return Object.keys(models ?? {})
}

export async function nativeLoginFetch(url: string, init: RequestInit): Promise<Response> {
  const provider = new URL(url).pathname.split('/')[1] ?? ''
  const plugin = await loadPlugin(provider)
  if (!plugin) throw new Error('not a native login channel')
  const auth = loadStore()[plugin.auth.provider]
  if (!auth) throw new Error('not signed in')
  const loader = await plugin.auth.loader?.(async () => auth)
  if (!loader?.fetch) throw new Error('login transport unavailable')
  return loader.fetch(url, init)
}

export type { LoginProvider }
