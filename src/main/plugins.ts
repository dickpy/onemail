import { app, protocol } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'
import { activeAccountIds, getMessage, listMessages, searchMessages } from './db'
import { listAIUsage } from './aiUsage'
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
  category?: MarketPlugin['category']
  verified?: boolean
  featured?: boolean
  rating?: number
  installs?: string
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
  var themeTokens = {};
  var themeListeners = [];
  function applyTheme(tokens) {
    themeTokens = Object.assign({}, tokens || {});
    var root = document.documentElement;
    Object.keys(themeTokens).forEach(function (key) {
      if (key.indexOf('--') === 0) root.style.setProperty(key, themeTokens[key]);
    });
    if (themeTokens['color-scheme']) root.style.colorScheme = themeTokens['color-scheme'];
    themeListeners.slice().forEach(function (listener) {
      try { listener(Object.assign({}, themeTokens)); } catch (error) {}
    });
  }
  window.addEventListener('message', function (event) {
    var msg = event.data;
    if (!msg) return;
    if (msg.__onemail === 'theme') { applyTheme(msg.tokens); return; }
    if (msg.__onemail !== 'response') return;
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
    ai: {
      usage: function (limit) { return request('ai.usage', { limit: limit || 5000 }); }
    },
    theme: {
      get: function () {
        if (Object.keys(themeTokens).length) return Promise.resolve(Object.assign({}, themeTokens));
        return new Promise(function (resolve) {
          var done = false;
          var listener = function (tokens) {
            if (done) return;
            done = true;
            applyTheme(tokens);
            resolve(Object.assign({}, tokens));
          };
          themeListeners.push(listener);
          request('theme.get', {}).then(function (tokens) {
            if (done) return;
            done = true;
            var index = themeListeners.indexOf(listener);
            if (index >= 0) themeListeners.splice(index, 1);
            applyTheme(tokens);
            resolve(Object.assign({}, tokens));
          }).catch(function () {
            if (done) return;
            done = true;
            resolve(Object.assign({}, themeTokens));
          });
          window.setTimeout(function () {
            if (done) return;
            done = true;
            var index = themeListeners.indexOf(listener);
            if (index >= 0) themeListeners.splice(index, 1);
            resolve(Object.assign({}, themeTokens));
          }, 1200);
        });
      },
      onChange: function (listener) {
        if (typeof listener !== 'function') return function () {};
        themeListeners.push(listener);
        if (Object.keys(themeTokens).length) window.setTimeout(function () { listener(Object.assign({}, themeTokens)); }, 0);
        return function () {
          var index = themeListeners.indexOf(listener);
          if (index >= 0) themeListeners.splice(index, 1);
        };
      }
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
const bundledPluginsRoot = () => app.isPackaged
  ? path.join(process.resourcesPath, 'plugins')
  : path.join(app.getAppPath(), 'resources', 'plugins')
const repoPluginsRoot = () => path.join(repoRoot(), 'plugins')
const repoMarketFile = () => path.join(repoRoot(), 'market.json')
const repoMetaFile = () => path.join(repoRoot(), 'meta.json')
const installedFile = () => path.join(pluginsRoot(), 'installed.json')
const builtinDisabledFile = () => path.join(pluginsRoot(), 'builtin-disabled.json')
const dataFile = (id: string) => path.join(pluginDataRoot(), `${id}.json`)

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true })
}

function copyDir(source: string, target: string): void {
  ensureDir(target)
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name)
    const to = path.join(target, entry.name)
    if (entry.isDirectory()) copyDir(from, to)
    else fs.copyFileSync(from, to)
  }
}

function bundledPluginDirs(): string[] {
  try {
    return fs.readdirSync(bundledPluginsRoot(), { withFileTypes: true })
      .filter(entry => entry.isDirectory() && ID_PATTERN.test(entry.name))
      .map(entry => entry.name)
  } catch {
    return []
  }
}

function bundledManifest(id: string): PluginManifest | null {
  if (!ID_PATTERN.test(id)) return null
  return readManifestFrom(path.join(bundledPluginsRoot(), id))
}

function isBundledDefault(id: string): boolean {
  return Boolean(bundledManifest(id))
}

function ensureBundledPlugins(): void {
  const disabled = readDisabledBuiltins()
  const times = readInstalledTimes()
  let timesChanged = false
  ensureDir(pluginsRoot())
  for (const id of bundledPluginDirs()) {
    if (disabled.has(id)) continue
    const manifest = bundledManifest(id)
    if (!manifest || manifest.id !== id) continue
    const target = path.join(pluginsRoot(), id)
    if (fs.existsSync(path.join(target, 'plugin.json'))) continue
    fs.rmSync(target, { recursive: true, force: true })
    copyDir(path.join(bundledPluginsRoot(), id), target)
    if (times[id] === undefined) {
      times[id] = Date.now()
      timesChanged = true
    }
  }
  if (timesChanged) writeInstalledTimes(times)
}

function bundledCatalog(): MarketPlugin[] {
  const result: MarketPlugin[] = []
  for (const id of bundledPluginDirs()) {
    const manifest = bundledManifest(id)
    if (!manifest || manifest.id !== id) continue
    result.push({
      id: manifest.id,
      name: manifest.name,
      nameEn: manifest.nameEn,
      desc: manifest.desc,
      descEn: manifest.descEn,
      author: manifest.author ?? 'onemail 官方',
      authorEn: manifest.authorEn ?? 'onemail',
      version: manifest.version,
      category: manifest.category ?? 'data',
      icon: manifest.icon,
      tone: manifest.tone,
      verified: manifest.verified ?? true,
      featured: manifest.featured,
      rating: manifest.rating,
      installs: manifest.installs,
      permissions: manifest.permissions ?? []
    })
  }
  return result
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
  const bundled = bundledCatalog()
  const { syncedAt } = readRepoMeta()
  const merged = new Map<string, MarketPlugin>()
  for (const plugin of bundled) merged.set(plugin.id, plugin)
  for (const plugin of repo) merged.set(plugin.id, { ...plugin, builtin: false })
  for (const plugin of BUILTIN_PLUGINS) {
    if (!merged.has(plugin.id)) merged.set(plugin.id, plugin)
  }
  return {
    syncedAt,
    source: MARKET_REPO,
    plugins: [...MODEL_PROVIDER_PLUGINS, ...merged.values()]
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
  ensureBundledPlugins()
  const times = readInstalledTimes()
  const disabledBuiltins = readDisabledBuiltins()
  const catalog = readRepoCatalog()
  const bundled = bundledCatalog()
  const ids = fs.readdirSync(pluginsRoot(), { withFileTypes: true })
    .filter(entry => entry.isDirectory() && ID_PATTERN.test(entry.name))
    .map(entry => entry.name)
  const installedIds = new Set(ids)
  const plugins: InstalledPlugin[] = BUILTIN_PLUGINS
    .filter(plugin => !disabledBuiltins.has(plugin.id) && !installedIds.has(plugin.id))
    .map(plugin => {
      const marketPlugin = catalog.find(item => item.id === plugin.id) ?? bundled.find(item => item.id === plugin.id)
      return {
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
        builtin: true,
        updateAvailable: Boolean(marketPlugin && marketPlugin.version !== plugin.version),
        updateVersion: marketPlugin && marketPlugin.version !== plugin.version ? marketPlugin.version : undefined
      }
    })
  for (const plugin of MODEL_PROVIDER_PLUGINS) {
    const installedAt = times[plugin.id]
    if (installedAt === undefined) continue
    plugins.push({ ...plugin, permissions: plugin.permissions ?? [], installedAt })
  }
  for (const id of ids) {
    const manifest = readManifest(id)
    if (!manifest) continue
    const repoPlugin = catalog.find(plugin => plugin.id === id) ?? bundled.find(plugin => plugin.id === id)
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
  const repoSource = path.join(repoPluginsRoot(), id)
  const bundledSource = path.join(bundledPluginsRoot(), id)
  const source = [repoSource, bundledSource].find(dir => fs.existsSync(path.join(dir, 'plugin.json')))
  if (!source) {
    if (BUILTIN_PLUGINS.some(plugin => plugin.id === id)) {
      const disabled = readDisabledBuiltins()
      if (disabled.delete(id)) writeDisabledBuiltins(disabled)
      return listPlugins()
    }
    throw new Error('插件尚未同步到本地，请先同步插件市场')
  }
  const disabled = readDisabledBuiltins()
  if (disabled.delete(id)) writeDisabledBuiltins(disabled)
  ensureDir(pluginsRoot())
  const target = path.join(pluginsRoot(), id)
  fs.rmSync(target, { recursive: true, force: true })
  copyDir(source, target)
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
  if (BUILTIN_PLUGINS.some(plugin => plugin.id === id) || isBundledDefault(id)) {
    const disabled = readDisabledBuiltins()
    disabled.add(id)
    writeDisabledBuiltins(disabled)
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
  copyDir(source, target)
  const disabled = readDisabledBuiltins()
  if (disabled.delete(id)) writeDisabledBuiltins(disabled)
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
    case 'ai.usage': {
      requirePermission(manifest, 'ai.usage')
      const limit = Math.min(5000, Math.max(1, Number(args.limit) || 5000))
      return listAIUsage(limit)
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
