import { app, protocol } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'
import { activeAccountIds, getMessage, listMessages, searchMessages } from './db'
import type { InstalledPlugin, MarketPlugin, MarketState } from '../shared/types'

interface PluginManifest {
  id: string
  name: string
  nameEn?: string
  desc: string
  descEn?: string
  author?: string
  authorEn?: string
  version: string
  entry?: string
  permissions?: string[]
  icon?: string
  tone?: string
}

interface RepoMarket {
  schema?: number
  plugins?: MarketPlugin[]
}

const PLUGIN_SCHEME = 'onemail-plugin'
const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/
const MARKET_REPO = 'https://github.com/dickpy/onemail-plugins'
const MARKET_ZIP = 'https://codeload.github.com/dickpy/onemail-plugins/zip/refs/heads/main'
const SYNC_INTERVAL = 10 * 60 * 1000

const BUILTIN_PLUGINS: MarketPlugin[] = [
  {
    id: 'notes', name: '备忘录', nameEn: 'Notes',
    desc: '随手记录想法与待办，支持 Markdown', descEn: 'Quick notes and to-dos with Markdown',
    author: 'onemail 官方', authorEn: 'onemail', version: '1.0.0',
    category: 'office', icon: 'notes', tone: 'amber', verified: true, permissions: [], builtin: true
  },
  {
    id: 'ai-monitor', name: 'AI 监控', nameEn: 'AI Monitor',
    desc: '查看 AI 调用次数、用量与费用', descEn: 'Track AI calls, usage and cost',
    author: 'onemail 官方', authorEn: 'onemail', version: '1.0.0',
    category: 'data', icon: 'activity', tone: 'purple', verified: true, permissions: [], builtin: true
  }
]

const providerPlugin = (provider: string, name: string, nameEn: string, desc: string, descEn: string, tone: string): MarketPlugin => ({
  id: `provider-${provider}`, name, nameEn, desc, descEn,
  author: 'onemail 官方', authorEn: 'onemail', version: '1.0.0',
  category: 'model', icon: provider, tone, verified: true, permissions: [], builtin: true, kind: 'provider'
})

const MODEL_PROVIDER_PLUGINS: MarketPlugin[] = [
  providerPlugin('copilot', 'GitHub Copilot', 'GitHub Copilot', '用 GitHub Copilot 账号登录，在 onemail 里直接调用 Copilot 模型', 'Sign in with GitHub Copilot to use its models directly in onemail', 'slate'),
  providerPlugin('workbuddy', 'WorkBuddy', 'WorkBuddy', '使用 WorkBuddy 账号登录，复用订阅额度调用模型', 'Sign in with WorkBuddy to use your subscription models', 'green'),
  providerPlugin('workbuddy-ai', 'WorkBuddy AI', 'WorkBuddy AI', '使用 WorkBuddy 国际版账号登录，接入订阅模型', 'Sign in with WorkBuddy global to use subscription models', 'green'),
  providerPlugin('qoder', 'Qoder', 'Qoder', '使用 Qoder 账号登录，直接调用 Qoder 模型', 'Sign in with Qoder to use Qoder models', 'blue'),
  providerPlugin('qoder-cn', 'Qoder CN', 'Qoder CN', '使用 Qoder 中国区账号登录，接入 Qoder 模型', 'Sign in with Qoder China to use Qoder models', 'blue'),
  providerPlugin('qoder-team', 'Qoder Teams', 'Qoder Teams', '使用 Qoder 团队账号登录，接入团队模型额度', 'Sign in with Qoder Teams to use team model quota', 'blue'),
  providerPlugin('qwenwork', 'QwenWork', 'QwenWork', '使用 QwenWork 账号登录，接入通义办公模型', 'Sign in with QwenWork to use its office models', 'teal'),
  providerPlugin('qwenwork-enterprise', 'QwenWork 企业版', 'QwenWork Enterprise', '使用企业账号登录，接入企业专属模型渠道', 'Sign in with an enterprise account for dedicated models', 'teal'),
  providerPlugin('qwenwork-intl', 'QwenWork Intl', 'QwenWork Intl', '使用 QwenWork 国际版账号登录，接入海外模型', 'Sign in with QwenWork global to use overseas models', 'teal'),
  providerPlugin('opencode-zen', 'OpenCode Zen', 'OpenCode Zen', '使用 OpenCode Zen 免费渠道，快速接入编码模型', 'Use the free OpenCode Zen channel for coding models', 'amber')
]

const SDK_SOURCE = `(function () {
  var seq = 0;
  var pending = {};
  window.addEventListener('message', function (event) {
    var msg = event.data;
    if (!msg || msg.__onemail !== 'response') return;
    var entry = pending[msg.id];
    if (!entry) return;
    delete pending[msg.id];
    if (msg.error) entry.reject(new Error(msg.error));
    else entry.resolve(msg.result);
  });
  function request(method, args) {
    return new Promise(function (resolve, reject) {
      var id = ++seq;
      pending[id] = { resolve: resolve, reject: reject };
      window.parent.postMessage({ __onemail: 'request', id: id, method: method, args: args || {} }, '*');
    });
  }
  window.onemail = {
    mail: {
      search: function (text, options) {
        return request('mail.search', Object.assign({}, options || {}, { text: text || '' }));
      },
      list: function (options) { return request('mail.list', options || {}); },
      read: function (id) { return request('mail.read', { id: id }); }
    },
    storage: {
      get: function (key) { return request('storage.get', { key: key }); },
      set: function (key, value) { return request('storage.set', { key: key, value: value }); },
      remove: function (key) { return request('storage.remove', { key: key }); }
    },
    ui: {
      notify: function (text) { return request('ui.notify', { text: text }); },
      openMail: function (id) { return request('ui.openMail', { id: id }); }
    },
    request: request
  };
})();
`

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff'
}

const HTML_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval' onemail-plugin:",
  "style-src 'unsafe-inline' onemail-plugin:",
  "img-src data: blob: onemail-plugin:",
  "font-src onemail-plugin: data:",
  "media-src onemail-plugin: data: blob:",
  "connect-src 'none'"
].join('; ')

const pluginsRoot = () => path.join(app.getPath('userData'), 'plugins')
const pluginDataRoot = () => path.join(app.getPath('userData'), 'plugin-data')
const repoRoot = () => path.join(app.getPath('userData'), 'plugin-repo')
const repoPluginsRoot = () => path.join(repoRoot(), 'plugins')
const repoMarketFile = () => path.join(repoRoot(), 'market.json')
const repoMetaFile = () => path.join(repoRoot(), 'meta.json')
const installedFile = () => path.join(pluginsRoot(), 'installed.json')
const builtinDisabledFile = () => path.join(pluginsRoot(), 'builtin-disabled.json')
const dataFile = (id: string) => path.join(pluginDataRoot(), `${id}.json`)

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true })
}

function readInstalledTimes(): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(installedFile(), 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed as Record<string, number> : {}
  } catch {
    return {}
  }
}

function writeInstalledTimes(times: Record<string, number>): void {
  ensureDir(pluginsRoot())
  fs.writeFileSync(installedFile(), JSON.stringify(times, null, 2), 'utf8')
}

function readDisabledBuiltins(): Set<string> {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(builtinDisabledFile(), 'utf8'))
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [])
  } catch {
    return new Set()
  }
}

function writeDisabledBuiltins(ids: Set<string>): void {
  ensureDir(pluginsRoot())
  fs.writeFileSync(builtinDisabledFile(), JSON.stringify([...ids], null, 2), 'utf8')
}

function readManifestFrom(dir: string): PluginManifest | null {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8')) as PluginManifest
    return manifest && typeof manifest.id === 'string' && typeof manifest.version === 'string' ? manifest : null
  } catch {
    return null
  }
}

const readManifest = (id: string) => readManifestFrom(path.join(pluginsRoot(), id))

function readRepoCatalog(): MarketPlugin[] {
  try {
    const parsed = JSON.parse(fs.readFileSync(repoMarketFile(), 'utf8')) as RepoMarket
    if (!Array.isArray(parsed.plugins)) return []
    return parsed.plugins.filter(plugin =>
      plugin && typeof plugin.id === 'string' && ID_PATTERN.test(plugin.id) &&
      typeof plugin.name === 'string' && typeof plugin.version === 'string')
  } catch {
    return []
  }
}

function readRepoMeta(): { syncedAt: number | null } {
  try {
    const parsed = JSON.parse(fs.readFileSync(repoMetaFile(), 'utf8')) as { syncedAt?: number }
    return { syncedAt: typeof parsed.syncedAt === 'number' ? parsed.syncedAt : null }
  } catch {
    return { syncedAt: null }
  }
}

export function getMarketState(): MarketState {
  const repo = readRepoCatalog()
  const { syncedAt } = readRepoMeta()
  return {
    syncedAt,
    source: MARKET_REPO,
    plugins: [...BUILTIN_PLUGINS, ...MODEL_PROVIDER_PLUGINS, ...repo.map(plugin => ({ ...plugin, builtin: false }))]
  }
}

export async function syncMarket(force = false): Promise<MarketState> {
  const { syncedAt } = readRepoMeta()
  if (!force && syncedAt && Date.now() - syncedAt < SYNC_INTERVAL) return getMarketState()
  try {
    const response = await fetch(MARKET_ZIP, { signal: AbortSignal.timeout(20_000) })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const zip = await JSZip.loadAsync(await response.arrayBuffer())
    const nextRoot = `${repoRoot()}-next-${Date.now()}`
    ensureDir(path.join(nextRoot, 'plugins'))
    let catalog: RepoMarket | null = null
    let pluginFiles = 0
    for (const entry of Object.values(zip.files)) {
      if (entry.dir) continue
      const parts = entry.name.split('/')
      if (parts.length === 2 && parts[1] === 'market.json') {
        catalog = JSON.parse(await entry.async('string')) as RepoMarket
        continue
      }
      if (parts.length >= 4 && parts[1] === 'plugins' && ID_PATTERN.test(parts[2])) {
        const relative = parts.slice(3).join('/')
        const target = path.join(nextRoot, 'plugins', parts[2], relative)
        if (!target.startsWith(path.join(nextRoot, 'plugins', parts[2]) + path.sep)) continue
        ensureDir(path.dirname(target))
        fs.writeFileSync(target, Buffer.from(await entry.async('nodebuffer')))
        pluginFiles += 1
      }
    }
    if (!catalog || !Array.isArray(catalog.plugins)) throw new Error('market.json 缺失或格式不正确')
    if (!pluginFiles) throw new Error('仓库里没有找到插件文件')
    fs.writeFileSync(path.join(nextRoot, 'market.json'), JSON.stringify(catalog, null, 2), 'utf8')
    fs.writeFileSync(path.join(nextRoot, 'meta.json'), JSON.stringify({ syncedAt: Date.now(), source: MARKET_REPO }, null, 2), 'utf8')
    fs.rmSync(repoRoot(), { recursive: true, force: true })
    fs.renameSync(nextRoot, repoRoot())
    return getMarketState()
  } catch (error) {
    return { ...getMarketState(), error: error instanceof Error ? error.message : String(error) }
  }
}

export function listPlugins(): InstalledPlugin[] {
  ensureDir(pluginsRoot())
  const times = readInstalledTimes()
  const disabledBuiltins = readDisabledBuiltins()
  const catalog = readRepoCatalog()
  const plugins: InstalledPlugin[] = BUILTIN_PLUGINS.filter(plugin => !disabledBuiltins.has(plugin.id)).map(plugin => ({
    id: plugin.id,
    name: plugin.name,
    nameEn: plugin.nameEn,
    desc: plugin.desc,
    descEn: plugin.descEn,
    author: plugin.author,
    authorEn: plugin.authorEn,
    version: plugin.version,
    permissions: plugin.permissions ?? [],
    installedAt: 0,
    icon: plugin.icon,
    tone: plugin.tone,
    builtin: true
  }))
  for (const plugin of MODEL_PROVIDER_PLUGINS) {
    const installedAt = times[plugin.id]
    if (installedAt === undefined) continue
    plugins.push({ ...plugin, permissions: plugin.permissions ?? [], installedAt })
  }
  const ids = fs.readdirSync(pluginsRoot(), { withFileTypes: true })
    .filter(entry => entry.isDirectory() && ID_PATTERN.test(entry.name))
    .map(entry => entry.name)
  for (const id of ids) {
    if (BUILTIN_PLUGINS.some(plugin => plugin.id === id)) continue
    const manifest = readManifest(id)
    if (!manifest) continue
    const repoPlugin = catalog.find(plugin => plugin.id === id)
    const updateAvailable = Boolean(repoPlugin && repoPlugin.version !== manifest.version)
    plugins.push({
      id,
      name: manifest.name,
      nameEn: manifest.nameEn,
      desc: manifest.desc,
      descEn: manifest.descEn,
      author: manifest.author,
      authorEn: manifest.authorEn,
      version: manifest.version,
      permissions: manifest.permissions ?? [],
      installedAt: times[id] ?? Date.now(),
      updateAvailable,
      updateVersion: updateAvailable ? repoPlugin?.version : undefined,
      icon: manifest.icon ?? repoPlugin?.icon,
      tone: manifest.tone ?? repoPlugin?.tone
    })
  }
  return plugins.sort((a, b) => a.installedAt - b.installedAt)
}

export function installPlugin(id: string): InstalledPlugin[] {
  if (!ID_PATTERN.test(id)) throw new Error('Invalid plugin id')
  if (MODEL_PROVIDER_PLUGINS.some(plugin => plugin.id === id)) {
    const times = readInstalledTimes()
    times[id] = Date.now()
    writeInstalledTimes(times)
    return listPlugins()
  }
  if (BUILTIN_PLUGINS.some(plugin => plugin.id === id)) {
    const disabled = readDisabledBuiltins()
    if (disabled.delete(id)) writeDisabledBuiltins(disabled)
    return listPlugins()
  }
  const source = path.join(repoPluginsRoot(), id)
  if (!fs.existsSync(path.join(source, 'plugin.json'))) {
    throw new Error('插件尚未同步到本地，请先同步插件市场')
  }
  ensureDir(pluginsRoot())
  const target = path.join(pluginsRoot(), id)
  fs.rmSync(target, { recursive: true, force: true })
  fs.cpSync(source, target, { recursive: true })
  const times = readInstalledTimes()
  times[id] = Date.now()
  writeInstalledTimes(times)
  return listPlugins()
}

export function uninstallPlugin(id: string): InstalledPlugin[] {
  if (!ID_PATTERN.test(id)) throw new Error('Invalid plugin id')
  if (MODEL_PROVIDER_PLUGINS.some(plugin => plugin.id === id)) {
    const times = readInstalledTimes()
    delete times[id]
    writeInstalledTimes(times)
    return listPlugins()
  }
  if (BUILTIN_PLUGINS.some(plugin => plugin.id === id)) {
    const disabled = readDisabledBuiltins()
    disabled.add(id)
    writeDisabledBuiltins(disabled)
    return listPlugins()
  }
  fs.rmSync(path.join(pluginsRoot(), id), { recursive: true, force: true })
  fs.rmSync(dataFile(id), { force: true })
  const times = readInstalledTimes()
  delete times[id]
  writeInstalledTimes(times)
  return listPlugins()
}

export function updatePlugin(id: string): InstalledPlugin[] {
  if (!ID_PATTERN.test(id)) throw new Error('Invalid plugin id')
  const source = path.join(repoPluginsRoot(), id)
  if (!fs.existsSync(path.join(source, 'plugin.json'))) throw new Error('没有可用的更新')
  const target = path.join(pluginsRoot(), id)
  fs.rmSync(target, { recursive: true, force: true })
  fs.cpSync(source, target, { recursive: true })
  return listPlugins()
}

function readData(id: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(dataFile(id), 'utf8'))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

function writeData(id: string, data: Record<string, unknown>): void {
  ensureDir(pluginDataRoot())
  fs.writeFileSync(dataFile(id), JSON.stringify(data), 'utf8')
}

function requirePermission(manifest: PluginManifest, permission: string): void {
  const permissions = manifest.permissions ?? []
  if (!permissions.includes(permission)) throw new Error(`插件未声明 ${permission} 权限`)
}

function summarize(mail: ReturnType<typeof listMessages>[number]) {
  return {
    id: mail.id,
    subject: mail.subject,
    from: mail.from,
    date: new Date(mail.date).toISOString(),
    snippet: (mail.snippet ?? '').slice(0, 240),
    unread: mail.unread,
    folderPath: mail.folderPath,
    hasAttachments: Boolean(mail.hasAttachments)
  }
}

export async function invokePlugin(id: string, method: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const manifest = readManifest(id)
  if (!manifest) throw new Error('插件未安装')
  const accountIds = activeAccountIds()
  switch (method) {
    case 'plugin.info':
      return { id: manifest.id, name: manifest.name, version: manifest.version, permissions: manifest.permissions ?? [] }
    case 'mail.search': {
      requirePermission(manifest, 'mail.read')
      const limit = Math.min(50, Math.max(1, Number(args.limit) || 30))
      const mails = searchMessages({ accountIds, text: String(args.text ?? ''), limit })
      return mails.map(summarize)
    }
    case 'mail.list': {
      requirePermission(manifest, 'mail.read')
      const limit = Math.min(50, Math.max(1, Number(args.limit) || 30))
      const mails = listMessages({
        accountIds,
        limit,
        folderPath: args.folder ? String(args.folder) : undefined
      })
      return mails.map(summarize)
    }
    case 'mail.read': {
      requirePermission(manifest, 'mail.read')
      const mail = getMessage(String(args.id ?? ''))
      if (!mail || !accountIds.includes(mail.accountId)) throw new Error('邮件不存在或不可访问')
      return {
        ...summarize(mail),
        to: mail.to,
        text: (mail.text ?? '').slice(0, 20000),
        attachments: mail.attachments.map(item => ({ filename: item.filename, size: item.size }))
      }
    }
    case 'storage.get': {
      requirePermission(manifest, 'storage')
      const data = readData(id)
      const key = String(args.key ?? '')
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null
    }
    case 'storage.set': {
      requirePermission(manifest, 'storage')
      const key = String(args.key ?? '')
      if (!key) throw new Error('缺少存储键')
      const data = readData(id)
      data[key] = args.value ?? null
      if (JSON.stringify(data).length > 512 * 1024) throw new Error('插件存储超出上限')
      writeData(id, data)
      return true
    }
    case 'storage.remove': {
      requirePermission(manifest, 'storage')
      const data = readData(id)
      delete data[String(args.key ?? '')]
      writeData(id, data)
      return true
    }
    default:
      throw new Error(`不支持的调用：${method}`)
  }
}

export function registerPluginScheme(): void {
  protocol.registerSchemesAsPrivileged([{
    scheme: PLUGIN_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
  }])
}

export function handlePluginProtocol(): void {
  protocol.handle(PLUGIN_SCHEME, async request => {
    try {
      const url = new URL(request.url)
      const id = url.hostname
      if (!ID_PATTERN.test(id)) return new Response('Not found', { status: 404 })
      if (url.pathname === '/__onemail/sdk.js') {
        return new Response(SDK_SOURCE, {
          headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }
        })
      }
      const root = path.join(pluginsRoot(), id)
      const relative = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)
      const file = path.normalize(path.join(root, relative))
      if (file !== root && !file.startsWith(root + path.sep)) return new Response('Forbidden', { status: 403 })
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response('Not found', { status: 404 })
      const ext = path.extname(file).toLowerCase()
      const headers: Record<string, string> = {
        'content-type': MIME[ext] ?? 'application/octet-stream',
        'cache-control': 'no-store'
      }
      if (ext === '.html') {
        let html = fs.readFileSync(file, 'utf8')
        const inject = '<script src="/__onemail/sdk.js"></script>'
        html = /<head[^>]*>/i.test(html)
          ? html.replace(/<head[^>]*>/i, match => match + inject)
          : inject + html
        headers['content-security-policy'] = HTML_CSP
        return new Response(html, { headers })
      }
      return new Response(fs.readFileSync(file), { headers })
    } catch (error) {
      return new Response(error instanceof Error ? error.message : String(error), { status: 500 })
    }
  })
}
