import { app, safeStorage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { desktopStyles, type Account, type Label, type Rule, type Settings } from '../shared/types'
import { mainT } from './i18n'

import { mergeMagpie, isMagpieImport } from '../shared/magpie'
import { legacyMicrosoftId } from '../shared/imapProviders'

declare const __ONEMAIL_PUBLIC_CLIENTS__: Record<string, string>
const bundled = typeof __ONEMAIL_PUBLIC_CLIENTS__ === 'undefined' ? {} : __ONEMAIL_PUBLIC_CLIENTS__
const publicId = (provider: string) => process.env['ONEMAIL_' + provider.toUpperCase() + '_CLIENT_ID']?.trim() || bundled[provider] || ''
export const DEFAULT_MICROSOFT_CLIENT_ID = publicId('microsoft') || legacyMicrosoftId

const dataDir = () => {
  const dir = path.join(app.getPath('userData'), 'data')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

const filePath = (name: string) => path.join(dataDir(), `${name}.json`)

export function readJson<T>(name: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(filePath(name), 'utf8')) as T
  } catch {
    return fallback
  }
}

export function writeJson<T>(name: string, value: T): void {
  const file = filePath(name)
  const temp = `${file}.tmp`
  fs.writeFileSync(temp, JSON.stringify(value, null, 2), 'utf8')
  fs.renameSync(temp, file)
}

export function readSecret(name: string): string | undefined {
  try {
    const raw = fs.readFileSync(path.join(dataDir(), `${name}.secret`), 'utf8')
    if (raw.startsWith('enc:')) {
      const data = Buffer.from(raw.slice(4), 'base64')
      if (safeStorage.isEncryptionAvailable()) {
        return safeStorage.decryptString(data)
      }
      return data.toString('utf8')
    }
    return raw
  } catch {
    return undefined
  }
}

export function writeSecret(name: string, value: string | undefined): void {
  const file = path.join(dataDir(), `${name}.secret`)
  if (!value) {
    try {
      fs.unlinkSync(file)
    } catch {
      // ignored
    }
    return
  }
  if (safeStorage.isEncryptionAvailable()) {
    fs.writeFileSync(file, `enc:${safeStorage.encryptString(value).toString('base64')}`, 'utf8')
  } else {
    fs.writeFileSync(file, value, 'utf8')
  }
}

export const defaultSettings: Settings = {
  appearance: {
    theme: 'system',
    accent: '#0f81fe',
    density: 'standard',
    fontSize: 14,
    messageList: 'comfortable',
    showAvatars: false,
    accountColorInList: false,
    readingPane: 'right',
    sidebarWidth: 210,
    listWidth: 320,
    fontScale: 100,
    corners: 10,
    reducedMotion: false
  },
  reading: {
    markReadOnOpen: true,
    markReadDelay: 800,
    loadRemoteImages: 'always',
    blockTrackers: true,
    conversationView: true,
    swipeAction: 'archive',
    textSize: 15,
    translationTarget: 'zh-CN'
  },
  notifications: {
    enabled: true,
    onlyVip: false,
    sound: true,
    soundName: 'new-mail-a',
    perAccount: {},
    quietHours: { enabled: false, start: '22:00', end: '08:00' },
    showPreview: true,
    badge: true,
    floatingPanel: true,
    floatingPosition: 'top-right'
  },
  ai: {
    channels: [],
    activeChannelId: '',
    model: '',
    summaryModel: '',
    draftModel: '',
    allowMailContent: true,
    localOnly: false,
    localAccountIds: [],
    writing: {},
    classificationModel: '',
    analysisModel: '',
    dailyTokenBudget: 0,
    concurrency: 2,
    autoInsights: false,
    temperature: 0.4,
    dailyBrief: { enabled: true, time: '08:30' },
    smartCategory: { enabled: false }
  },
  smartInbox: {
    enabled: true,
    categories: ['primary', 'updates', 'social', 'promotions', 'newsletters', 'receipts', 'forums'],
    vipOnlyNotifications: false
  },
  sync: {
    intervalSeconds: 120,
    idle: true,
    syncOnLaunch: true,
    syncWindowDays: 60,
    downloadAttachments: false,
    syncLabels: true,
    syncSignatures: true,
    lan: {
      enabled: false,
      port: 8766,
      peerUrl: '',
      code: ''
    }
  },
  mcp: {
    enabled: false,
    port: 8765,
    requireApproval: true,
    readOnly: true,
    allowedTools: ['list_accounts', 'list_mail', 'search_mail', 'read_mail', 'draft_reply']
  },
  signatures: {},
  signatureProfiles: {},
  defaultSignatures: {},
  agentFolders: {},
  autoReplies: {},
  shortcuts: {
    compose: 'Ctrl+N',
    search: 'Ctrl+K',
    sync: 'F5',
    reply: 'Ctrl+R',
    replyAll: 'Ctrl+Shift+R',
    forward: 'Ctrl+Shift+F',
    archive: 'Ctrl+Shift+A',
    delete: 'Delete',
    spam: 'Ctrl+Shift+J',
    unread: 'Ctrl+Shift+U',
    star: 'Ctrl+Shift+L',
    pin: 'Ctrl+Shift+P',
    settings: 'Ctrl+,'
  },
  privacy: {
    blockTrackers: true,
    stripTrackingPixels: true,
    proxyLinks: false,
    trackingBaseUrl: '',
    sendReadReceipts: false
  },
  general: {
    launchAtLogin: false,
    minimizeToTray: true,
    closeToTray: true,
    language: 'zh-CN',
    checkUpdates: true,
    autoUpdate: true,
    updateSource: 'auto',
    appLock: false,
    sendUndoSeconds: 10
  },
  sounds: {
    newMail: true,
    sent: false,
    error: true,
    volume: 0.55
  },
  oauth: {
    microsoftClientId: DEFAULT_MICROSOFT_CLIENT_ID,
    googleClientId: publicId('google'),
    mailClients: Object.fromEntries(['fastmail','yahoo','aol','zoho'].map(p => [p, publicId(p)])),
    redirectPort: 53682,
    tenant: 'common'
  },
  folderVisibility: {},
  folderPins: [],
  folderOrder: [],
  folderSync: {},
  translationPreferences: {}
}

let settingsCache: Settings | null = null

function providerLabel(provider?: string): string {
  return {
    openai: 'OpenAI',
    anthropic: 'Anthropic',
    groq: 'Groq',
    openrouter: 'OpenRouter',
    local: mainT('provider.localModel'),
    apple: 'Apple Intelligence'
  }[provider ?? ''] ?? mainT('provider.aiChannel')
}

function normalizeSettings(input: Partial<Settings>): Settings {
  const settings = mergeSettings(defaultSettings, input)
  if (Array.isArray(settings.ai.channels) && settings.ai.channels.filter(isMagpieImport).length > 1) {
    try {
      const raw = readSecret('ai-channel-keys')
      if (!raw && fs.existsSync(path.join(dataDir(), 'ai-channel-keys.secret'))) return settings
      const keys = JSON.parse(raw || '{}')
      settings.ai = mergeMagpie(settings.ai, keys)
    } catch {
      // Leave channels untouched if their credentials cannot be checked.
    }
  }
  if (['theme-glass','theme-sakura'].includes(settings.appearance.themePluginId ?? '')) settings.appearance.themePluginId = ''
  const style = settings.appearance.desktopStyle
  if (style && !desktopStyles.includes(style)) settings.appearance.desktopStyle = 'mist'
  return settings
}

export function getSettings(): Settings {
  if (!settingsCache) {
    const loaded = readJson<Partial<Settings>>('settings', {})
    settingsCache = normalizeSettings(loaded)
    if (!settingsCache.oauth.googleClientId?.trim()) settingsCache.oauth.googleClientId = publicId('google')
    if (settingsCache.appearance.listWidth === 390) settingsCache.appearance.listWidth = 320
    if (settingsCache.appearance.sidebarWidth === 268) settingsCache.appearance.sidebarWidth = 252
    if (settingsCache.appearance.accent.toLowerCase() === '#4b6bfb') settingsCache.appearance.accent = '#0f81fe'
    const migrations = readJson<{
      oauthBrandReset?: boolean
      avatarsDefaultOff?: boolean
      agentReadOnlyDefault?: boolean
      allowMailContentDefaultOn?: boolean
      remoteImagesDefaultOn?: boolean
    }>('migrations', {})
    let migrated = (loaded.ai?.channels?.length ?? 0) > (settingsCache.ai.channels?.length ?? 0)
    if (!migrations.oauthBrandReset) {
      settingsCache.oauth.microsoftClientId = DEFAULT_MICROSOFT_CLIENT_ID
      settingsCache.oauth.googleClientId = publicId('google')
      settingsCache.oauth.tenant = settingsCache.oauth.tenant || 'common'
      migrations.oauthBrandReset = true
      migrated = true
    }
    if (!migrations.avatarsDefaultOff) {
      settingsCache.appearance.showAvatars = false
      migrations.avatarsDefaultOff = true
      migrated = true
    }
    if (!migrations.agentReadOnlyDefault) {
      settingsCache.mcp.readOnly = true
      settingsCache.mcp.requireApproval = true
      migrations.agentReadOnlyDefault = true
      migrated = true
    }
    if (!migrations.allowMailContentDefaultOn) {
      settingsCache.ai.allowMailContent = true
      migrations.allowMailContentDefaultOn = true
      migrated = true
    }
    if (!migrations.remoteImagesDefaultOn) {
      // Remote images were blocked behind a click by default; show them right away.
      if (settingsCache.reading.loadRemoteImages === 'ask') settingsCache.reading.loadRemoteImages = 'always'
      migrations.remoteImagesDefaultOn = true
      migrated = true
    }
    if (migrated) {
      writeJson('settings', settingsCache)
      writeJson('migrations', migrations)
    }
    const ai = settingsCache.ai
    if ((!Array.isArray(ai.channels) || ai.channels.length === 0) && (ai.baseUrl || ai.model)) {
      const models = [...new Set([ai.model, ai.summaryModel, ai.draftModel].filter(Boolean))]
      const channel = {
        id: 'default',
        name: providerLabel(ai.provider),
        baseUrl: ai.baseUrl || 'https://api.openai.com/v1',
        apiKey: '',
        models
      }
      ai.channels = [channel]
      ai.activeChannelId = channel.id
      ai.model = ai.model || models[0] || ''
      ai.summaryModel = ai.summaryModel || ai.model
      ai.draftModel = ai.draftModel || ai.model
      const legacyKey = readSecret('ai-key')
      if (legacyKey) writeSecret('ai-channel-keys', JSON.stringify({ [channel.id]: legacyKey }))
    }
    if (!ai.modelRefs && ai.channels.length) {
      const fallbackChannel = ai.channels.find(item => item.id === ai.activeChannelId) ?? ai.channels[0]
      const owner = (model: string) => ai.channels.find(item => item.models.includes(model)) ?? fallbackChannel
      const pick = (model: string | undefined) => {
        if (!model) return undefined
        const channel = owner(model)
        return channel ? { channelId: channel.id, model } : undefined
      }
      const fallbackModel = ai.model || fallbackChannel.models[0] || ''
      const def = pick(fallbackModel)
      if (def) {
        ai.modelRefs = {
          default: def,
          ...(ai.summaryModel ? { summary: pick(ai.summaryModel) } : {}),
          ...(ai.draftModel ? { draft: pick(ai.draftModel) } : {}),
          ...(ai.classificationModel ? { classification: pick(ai.classificationModel) } : {}),
          ...(ai.analysisModel ? { analysis: pick(ai.analysisModel) } : {})
        }
        writeJson('settings', settingsCache)
      }
    }
  }
  return settingsCache
}

export function saveSettings(settings: Settings): Settings {
  settingsCache = normalizeSettings(settings)
  writeJson('settings', settingsCache)
  return settingsCache
}

function mergeSettings<T>(base: T, patch: Partial<T>): T {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) {
    return (patch === undefined ? base : patch) as T
  }
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) }
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (value === undefined) continue
    const existing = out[key]
    if (existing && typeof existing === 'object' && !Array.isArray(existing) && value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = mergeSettings(existing, value as Record<string, unknown>)
    } else {
      out[key] = value
    }
  }
  return out as T
}

export function loadAccounts(): Account[] {
  const accounts = readJson<Account[]>('accounts', [])
  const seen = new Set<string>()
  const cleaned: Account[] = []
  for (const account of [...accounts].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))) {
    let email = account.email?.trim() ?? ''
    if (!email) continue
    account.email = email
    if (account.id === 'demo-account' || /@onemail\.local$/i.test(email)) {
      account.imap.username = email
      account.smtp.username = email
    }
    account.imap.host = account.imap.host?.trim() ?? ''
    account.smtp.host = account.smtp.host?.trim() ?? ''
    account.imap.username = account.imap.username?.trim() || email
    account.smtp.username = account.smtp.username?.trim() || email
    const key = `${email.toLowerCase()}|${account.cloudUrl || account.imap.host.toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    cleaned.push(account)
  }
  if (JSON.stringify(cleaned) !== JSON.stringify(accounts)) {
    writeJson('accounts', cleaned)
  }
  return cleaned
}

export function saveAccounts(accounts: Account[]): void {
  writeJson('accounts', accounts)
}

export function loadLabels(): Label[] {
  return readJson<Label[]>('labels', [])
}

export function saveLabels(labels: Label[]): void {
  writeJson('labels', labels)
}

export function loadRules(): Rule[] {
  return readJson<Rule[]>('rules', [])
}

export function saveRules(rules: Rule[]): void {
  writeJson('rules', rules)
}
