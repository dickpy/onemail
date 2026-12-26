import { app, protocol } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'
import { activeAccountIds, getMessage, listMessages, searchMessages } from './db'
import { listAIUsage } from './aiUsage'
import type { InstalledPlugin, MarketPlugin, MarketState, ThemePackage, ThemeStickerSpec, ThemeVariantSpec } from '../shared/types'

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
  kind?: 'provider' | 'theme'
  theme?: string
  preview?: string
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
const themeAssetsRoot = () => path.join(app.getPath('userData'), 'theme-assets')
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
    if (fs.existsSync(path.join(target, 'plugin.json'))) {
      const installed = readManifestFrom(target)
      if (installed && installed.version === manifest.version) continue
    }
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
      permissions: manifest.permissions ?? [],
      kind: manifest.kind,
      preview: manifest.preview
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
    .filter(entry => !['theme-glass','theme-sakura'].includes(entry.name))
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
      tone: manifest.tone ?? repoPlugin?.tone,
      kind: manifest.kind ?? repoPlugin?.kind,
      preview: manifest.preview ?? repoPlugin?.preview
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

function pluginDir(id: string): string | null {
  if (!ID_PATTERN.test(id)) return null
  for (const root of [pluginsRoot(), bundledPluginsRoot()]) {
    const dir = path.join(root, id)
    if (fs.existsSync(path.join(dir, 'plugin.json'))) return dir
  }
  return null
}

function themeAssetUrl(id: string, relative: string): string | undefined {
  const clean = relative.trim().replace(/^\.?\//, '')
  if (!clean || clean.includes('..') || /^[a-z]+:/i.test(clean)) return undefined
  return `${PLUGIN_SCHEME}://${id}/${clean.split('/').map(encodeURIComponent).join('/')}`
}

function sanitizeTokenValue(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  if (!text || text.length > 400) return undefined
  if (/[;{}<>]|expression\(|javascript:|url\s*\(/i.test(text)) return undefined
  return text
}

function clampNumber(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return Math.min(max, Math.max(min, value))
}

function normalizeThemeVariant(id: string, variant: unknown): ThemeVariantSpec | undefined {
  if (!variant || typeof variant !== 'object' || Array.isArray(variant)) return undefined
  const source = variant as Record<string, unknown>
  const out: ThemeVariantSpec = {}
  if (source.tokens && typeof source.tokens === 'object') {
    const tokens: Record<string, string> = {}
    for (const [key, value] of Object.entries(source.tokens as Record<string, unknown>)) {
      if (!/^--[a-z0-9-]+$/i.test(key)) continue
      const clean = sanitizeTokenValue(value)
      if (clean) tokens[key] = clean
    }
    if (Object.keys(tokens).length) out.tokens = tokens
  }
  if (source.backdrop && typeof source.backdrop === 'object' && !Array.isArray(source.backdrop)) {
    const b = source.backdrop as Record<string, unknown>
    const image = typeof b.image === 'string' ? themeAssetUrl(id, b.image) : undefined
    const gradient = typeof b.gradient === 'string' && !/url\s*\(|expression\(/i.test(b.gradient) ? b.gradient : undefined
    const fit: 'cover' | 'contain' | 'auto' | undefined = b.fit === 'contain' || b.fit === 'auto' || b.fit === 'cover' ? b.fit : undefined
    const backdrop = {
      ...(image ? { image } : {}),
      ...(gradient ? { gradient } : {}),
      ...(fit ? { fit } : {}),
      ...(typeof b.position === 'string' && b.position.length <= 80 ? { position: b.position } : {}),
      ...(clampNumber(b.blur, 0, 60) !== undefined ? { blur: clampNumber(b.blur, 0, 60) } : {}),
      ...(clampNumber(b.dim, 0, 1) !== undefined ? { dim: clampNumber(b.dim, 0, 1) } : {}),
      ...(typeof b.overlay === 'string' && b.overlay.length <= 300 && !/url\s*\(|expression\(/i.test(b.overlay) ? { overlay: b.overlay } : {})
    }
    if (Object.keys(backdrop).length) out.backdrop = backdrop
  }
  if (source.surfaces && typeof source.surfaces === 'object' && !Array.isArray(source.surfaces)) {
    const s = source.surfaces as Record<string, unknown>
    const surfaces = {
      ...(clampNumber(s.cardOpacity, 0.1, 1) !== undefined ? { cardOpacity: clampNumber(s.cardOpacity, 0.1, 1) } : {}),
      ...(clampNumber(s.blur, 0, 60) !== undefined ? { blur: clampNumber(s.blur, 0, 60) } : {}),
      ...(clampNumber(s.radius, 0, 40) !== undefined ? { radius: clampNumber(s.radius, 0, 40) } : {}),
      ...(typeof s.borderColor === 'string' && sanitizeTokenValue(s.borderColor) ? { borderColor: sanitizeTokenValue(s.borderColor) } : {})
    }
    if (Object.keys(surfaces).length) out.surfaces = surfaces
  }
  if (Array.isArray(source.stickers)) {
    const stickers: ThemeStickerSpec[] = []
    for (const item of source.stickers.slice(0, 12)) {
      if (!item || typeof item !== 'object') continue
      const sticker = item as Record<string, unknown>
      const src = typeof sticker.src === 'string' ? themeAssetUrl(id, sticker.src) : undefined
      if (!src) continue
      const anchor = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'].includes(String(sticker.anchor))
        ? sticker.anchor as ThemeStickerSpec['anchor'] : undefined
      stickers.push({
        src,
        ...(anchor ? { anchor } : {}),
        ...(clampNumber(sticker.width, 24, 1200) !== undefined ? { width: clampNumber(sticker.width, 24, 1200) } : {}),
        ...(clampNumber(sticker.opacity, 0, 1) !== undefined ? { opacity: clampNumber(sticker.opacity, 0, 1) } : {}),
        ...(clampNumber(sticker.rotate, -180, 180) !== undefined ? { rotate: clampNumber(sticker.rotate, -180, 180) } : {}),
        ...(clampNumber(sticker.offsetX, -2000, 2000) !== undefined ? { offsetX: clampNumber(sticker.offsetX, -2000, 2000) } : {}),
        ...(clampNumber(sticker.offsetY, -2000, 2000) !== undefined ? { offsetY: clampNumber(sticker.offsetY, -2000, 2000) } : {}),
        ...(sticker.hover === true ? { hover: true } : {})
      })
    }
    if (stickers.length) out.stickers = stickers
  }
  if (source.ambient && typeof source.ambient === 'object' && !Array.isArray(source.ambient)) {
    const a = source.ambient as Record<string, unknown>
    const effect = ['petals', 'snow', 'stars', 'orbs', 'none'].includes(String(a.effect)) ? a.effect as NonNullable<ThemeVariantSpec['ambient']>['effect'] : undefined
    if (effect) {
      out.ambient = {
        effect,
        ...(clampNumber(a.count, 0, 80) !== undefined ? { count: Math.round(clampNumber(a.count, 0, 80) ?? 0) } : {}),
        ...(typeof a.color === 'string' && sanitizeTokenValue(a.color) ? { color: sanitizeTokenValue(a.color) } : {}),
        ...(clampNumber(a.speed, 0.2, 4) !== undefined ? { speed: clampNumber(a.speed, 0.2, 4) } : {}),
        ...(clampNumber(a.opacity, 0, 1) !== undefined ? { opacity: clampNumber(a.opacity, 0, 1) } : {})
      }
    }
  }
  if (typeof source.css === 'string' && source.css.trim()) {
    const css = source.css.trim()
    if (css.length <= 20000 && !/@import|url\s*\(|expression\s*\(|javascript:|<|>/i.test(css)) out.css = css
  }
  return out
}

export function getThemePackage(id: string): ThemePackage | null {
  const dir = pluginDir(id)
  if (!dir) return null
  const manifest = readManifestFrom(dir)
  if (!manifest) return null
  const themeFile = path.normalize(path.join(dir, manifest.theme ?? 'theme.json'))
  if (!themeFile.startsWith(dir + path.sep) || !fs.existsSync(themeFile)) return null
  try {
    const raw = JSON.parse(fs.readFileSync(themeFile, 'utf8')) as Record<string, unknown>
    const variants = raw.variants
    if (!variants || typeof variants !== 'object' || Array.isArray(variants)) return null
    const source = variants as Record<string, unknown>
    const packageName = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : manifest.name
    return {
      schema: typeof raw.schema === 'number' ? raw.schema : 1,
      id,
      name: packageName,
      nameEn: typeof raw.nameEn === 'string' ? raw.nameEn : manifest.nameEn,
      author: typeof raw.author === 'string' ? raw.author : manifest.author,
      preview: manifest.preview ? themeAssetUrl(id, manifest.preview) : (typeof raw.preview === 'string' ? themeAssetUrl(id, raw.preview) : undefined),
      variants: {
        light: normalizeThemeVariant(id, source.light),
        dark: normalizeThemeVariant(id, source.dark)
      }
    }
  } catch {
    return null
  }
}

export function setThemeBackground(data: number[], ext: string): string {
  const cleanExt = /^(png|jpe?g|webp|gif|avif)$/i.test(ext) ? ext.toLowerCase().replace('jpeg', 'jpg') : ''
  if (!cleanExt) throw new Error('不支持的图片格式')
  const buffer = Buffer.from(data)
  if (!buffer.length) throw new Error('图片为空')
  if (buffer.length > 16 * 1024 * 1024) throw new Error('图片过大（上限 16MB）')
  ensureDir(themeAssetsRoot())
  clearThemeBackground()
  const name = `background-${Date.now()}.${cleanExt}`
  fs.writeFileSync(path.join(themeAssetsRoot(), name), buffer)
  return name
}

export function clearThemeBackground(): void {
  try {
    for (const name of fs.readdirSync(themeAssetsRoot())) {
      if (name.startsWith('background.')) fs.rmSync(path.join(themeAssetsRoot(), name), { force: true })
    }
  } catch {
    // ignore missing folder
  }
}

export function handlePluginProtocol(): void {
  protocol.handle(PLUGIN_SCHEME, async request => {
    try {
      const url = new URL(request.url)
      const id = url.hostname
      if (url.pathname === '/__onemail/sdk.js') {
        return new Response(SDK_SOURCE, {
          headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }
        })
      }
      const root = id === 'local'
        ? themeAssetsRoot()
        : id === 'market'
          ? repoPluginsRoot()
          : ID_PATTERN.test(id) ? path.join(pluginsRoot(), id) : ''
      if (!root) return new Response('Not found', { status: 404 })
      const relative = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)
      if (id === 'market' && /^\/theme-[a-z0-9-]+\/assets\/wallpaper\.png$/.test(relative)) {
        const bundled = path.join(bundledPluginsRoot(), relative)
        if (fs.existsSync(bundled)) return new Response(fs.readFileSync(bundled), { headers: { 'content-type': 'image/png' } })
      }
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
