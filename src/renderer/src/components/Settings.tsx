import { RuleSettings } from './RuleSettings'
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Bell,
  Bot,
  CalendarClock,
  Check,
  ChevronRight,
  Cloud,
  CreditCard,
  Database,
  Eye,
  Folder,
  Info,
  KeyRound,
  Keyboard,
  Languages,
  Monitor,
  Mail,
  Moon,
  Palette,
  Pencil,
  Plug,
  Plus,
  RefreshCw,
  Rocket,
  Server,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Tag,
  Timer,
  Trash2,
  Undo2,
  Users,
  Volume2,
  Wand2,
  X
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import type { Account, AgentActivity, AutoReplySettings, Contact, LanSyncInfo, LicenseStatus, ScheduledSend, Settings as SettingsType, StorageUsage } from '../../../shared/types'
import { useApp } from '../store'
import { Avatar } from './Avatar'
import { BrandMark } from './Brand'
import { ProviderLogo } from './ProviderLogo'
import { cn, formatBytes } from '../utils'
import { ConfirmDialog, PromptDialog } from './PromptDialog'
import i18n, { applyLanguage } from '../i18n'

import { SettingsNav } from './SettingsNav'
import { AIOptions } from './AIOptions'
import { groupForTab } from './settings/nav'
import { EmptyState, Segmented, SettingsCard, SettingsField, SettingsRow, Toggle } from './settings/SettingsUI'
import { IconTile } from './ui/IconTile'

function SwitchRow({
  title,
  description,
  value,
  onChange
}: {
  title: string
  description?: string
  value: boolean
  onChange: (value: boolean) => void
}) {
  return <SettingsRow title={title} description={description} onClick={() => onChange(!value)}
    control={<span onClick={(event) => event.stopPropagation()}><Toggle value={value} onChange={onChange} /></span>} />
}

export function SettingsModal() {
  const { t } = useTranslation()
  const settings = useApp((state) => state.settings)
  const tab = useApp((state) => state.settingsTab)
  const setView = useApp((state) => state.setView)
  const openAccountForm = useApp((state) => state.openAccountForm)
  const toast = useApp((state) => state.toast)
  const accounts = useApp((state) => state.accounts)
  const labels = useApp((state) => state.labels)
  const folders = useApp((state) => state.folders)
  const [local, setLocal] = useState<SettingsType | null>(settings)
  const [modelBusy, setModelBusy] = useState('')
  const [channelErrors, setChannelErrors] = useState<Record<string, string>>({})
  const [channelKeys, setChannelKeys] = useState<Record<string, string>>({})
  const [mcp, setMcp] = useState<{ running: boolean; port: number; url: string }>({ running: false, port: 8765, url: 'http://127.0.0.1:8765/mcp' })
  const [mcpBusy, setMcpBusy] = useState(false)
  const [codexConfiguredPath, setCodexConfiguredPath] = useState('')
  const [contacts, setContacts] = useState<Contact[]>([])
  const [scheduled, setScheduled] = useState<ScheduledSend[]>([])
  const [transfer, setTransfer] = useState<{ code: string; payload: string } | null>(null)
  const [license, setLicense] = useState<LicenseStatus | null>(null)
  const [licenseKey, setLicenseKey] = useState('')
  const [updateInfo, setUpdateInfo] = useState<{ current: string; latest?: string; url?: string; message: string } | null>(null)
  const [lanInfo, setLanInfo] = useState<LanSyncInfo | null>(null)
  const [joinLink, setJoinLink] = useState('')
  const [pinPromptOpen, setPinPromptOpen] = useState(false)
  const [pinValue, setPinValue] = useState('')
  const [pinError, setPinError] = useState('')
  const [removeTarget, setRemoveTarget] = useState<Account | null>(null)
  const [storage, setStorage] = useState<StorageUsage | null>(null)
  const [agentActivity, setAgentActivity] = useState<AgentActivity[]>([])
  const [autoReplyDraft, setAutoReplyDraft] = useState<{ accountId: string; config: AutoReplySettings } | null>(null)

  const refreshMcp = async () => {
    try {
      setMcp(await window.onemail.mcpStatus())
    } catch {
      // ignore transient status errors
    }
  }

  useEffect(() => {
    if (settings) setLocal(settings)
  }, [settings])

  useEffect(() => {
    if (tab === 'general') void window.onemail.storageUsage().then(setStorage).catch(() => setStorage(null))
  }, [tab])

  useEffect(() => {
    if (!local) return
    document.documentElement.dataset.theme = local.appearance.theme === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : local.appearance.theme
  }, [local?.appearance.theme])

  useEffect(() => {
    if (tab !== 'mcp') return
    void window.onemail.listAgentActivity().then(setAgentActivity).catch(() => setAgentActivity([]))
    void refreshMcp()
    const timer = window.setInterval(() => void refreshMcp(), 4000)
    return () => window.clearInterval(timer)
  }, [tab])

  useEffect(() => {
    void window.onemail.listContacts().then(setContacts)
    void window.onemail.listScheduled().then(setScheduled)
    void window.onemail.licenseStatus().then(setLicense)
    void window.onemail.lanSyncInfo().then(setLanInfo)
  }, [])

  if (!local) return null

  const apply = (patch: Partial<SettingsType>) => {
    const next = { ...local, ...patch }
    setLocal(next)
    void window.onemail.saveSettings(next)
  }

  const applyNested = <K extends keyof SettingsType>(key: K, patch: Partial<SettingsType[K]>) => {
    const next = { ...local, [key]: { ...(local[key] as object), ...patch } } as SettingsType
    setLocal(next)
    void window.onemail.saveSettings(next)
  }

  const profilesFor = (account: Account): import('../../../shared/types').SignatureProfile[] => {
    const saved = local.signatureProfiles?.[account.id]
    if (saved?.length) return saved
    return [{ id: 'default', name: t('settings.signatures.defaultName'), text: local.signatures[account.id] ?? account.signature ?? '' }]
  }

  const saveProfiles = (
    accountId: string,
    profiles: import('../../../shared/types').SignatureProfile[],
    defaults = local.defaultSignatures?.[accountId] || {}
  ) => {
    apply({
      signatureProfiles: { ...(local.signatureProfiles || {}), [accountId]: profiles },
      defaultSignatures: { ...(local.defaultSignatures || {}), [accountId]: defaults }
    })
  }

  const startMcp = async (ensureEnabled: boolean) => {
    setMcpBusy(true)
    try {
      if (ensureEnabled && !local.mcp.enabled) {
        const next = { ...local, mcp: { ...local.mcp, enabled: true } }
        setLocal(next)
        await window.onemail.saveSettings(next)
      }
      const result = await window.onemail.startMCP()
      setMcp({ running: true, port: result.port, url: result.url })
      toast('success', t('settings.toast.mcpStarted', { url: result.url }))
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
      await refreshMcp()
    } finally {
      setMcpBusy(false)
    }
  }

  const stopMcp = async () => {
    setMcpBusy(true)
    try {
      await window.onemail.stopMCP()
      toast('success', t('settings.toast.mcpStopped'))
      await refreshMcp()
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setMcpBusy(false)
    }
  }

  const setMcpEnabled = async (enabled: boolean) => {
    const next = { ...local, mcp: { ...local.mcp, enabled } }
    setLocal(next)
    await window.onemail.saveSettings(next)
    if (enabled) await startMcp(false)
    else await stopMcp()
  }

  const configureCodexMcp = async () => {
    setMcpBusy(true)
    try {
      const result = await window.onemail.configureMcpForCodex()
      setCodexConfiguredPath(result.path)
      await refreshMcp()
      toast('success', t('settings.toast.mcpConfigured', { path: result.path }))
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
      await refreshMcp()
    } finally {
      setMcpBusy(false)
    }
  }

  const updateChannel = (channelId: string, patch: Partial<SettingsType['ai']['channels'][number]>) => {
    const channels = local.ai.channels.map((channel) => channel.id === channelId ? { ...channel, ...patch } : channel)
    applyNested('ai', { channels })
  }

  const addChannel = () => {
    const channel = {
      id: crypto.randomUUID(),
      name: t('settings.ai.defaultChannelName', { n: local.ai.channels.length + 1 }),
      baseUrl: 'https://api.openai.com/v1',
      apiKey: '',
      models: []
    }
    applyNested('ai', {
      channels: [...local.ai.channels, channel],
      activeChannelId: local.ai.activeChannelId || channel.id
    })
  }

  const removeChannel = (channelId: string) => {
    const channels = local.ai.channels.filter((channel) => channel.id !== channelId)
    applyNested('ai', {
      channels,
      activeChannelId: local.ai.activeChannelId === channelId ? channels[0]?.id ?? '' : local.ai.activeChannelId
    })
  }

  const readModels = async (channel: SettingsType['ai']['channels'][number]) => {
    setModelBusy(channel.id)
    setChannelErrors((current) => ({ ...current, [channel.id]: '' }))
    try {
      const result = await window.onemail.listAIModels({
        channelId: channel.id,
        baseUrl: channel.baseUrl,
        apiKey: channelKeys[channel.id] ?? channel.apiKey
      })
      const channels = local.ai.channels.map((item) => item.id === channel.id ? { ...item, models: result.models } : item)
      const fallback = result.models[0] ?? ''
      const active = local.ai.activeChannelId === channel.id
      applyNested('ai', {
        channels,
        ...(active ? {
          model: result.models.includes(local.ai.model) ? local.ai.model : fallback,
          summaryModel: result.models.includes(local.ai.summaryModel) ? local.ai.summaryModel : fallback,
          draftModel: result.models.includes(local.ai.draftModel) ? local.ai.draftModel : fallback
        } : {})
      })
      toast('success', t('settings.toast.modelsLoaded', { count: result.models.length }))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setChannelErrors((current) => ({ ...current, [channel.id]: message }))
      toast('error', message)
    } finally {
      setModelBusy('')
    }
  }

  const refreshLan = async () => setLanInfo(await window.onemail.lanSyncInfo())

  const updateAccount = async (account: Account, patch: Partial<Account>) => {
    const next = { ...account, ...patch }
    await window.onemail.updateAccount(next)
    toast('success', t('settings.toast.accountUpdated'))
  }

  const removeAccount = (account: Account) => setRemoveTarget(account)

  const confirmRemoveAccount = async () => {
    const account = removeTarget
    if (!account) return
    await window.onemail.removeAccount(account.id)
    setRemoveTarget(null)
    toast('success', t('settings.toast.accountRemoved'))
  }

  const group = groupForTab(tab)

  return (
    <div className="settings-screen" role="dialog" aria-modal="true" aria-label={t('settings.center.title')}>
      <SettingsNav />
      <main className="settings-main">
        <header className="settings-head">
          <div className="settings-head-copy">
            <IconTile icon={group.icon} size={38} />
            <div>
              <h1>{t(group.titleKey)}</h1>
              <p>{t(group.subtitleKey)}</p>
            </div>
          </div>
          <div className="settings-head-actions">
            <span className="settings-autosave"><Check size={13}/>{t(tab === 'rules' ? 'settings.center.manualSave' : 'settings.common.autoSaved')}</span>
            <button className="btn settings-done" onClick={() => setView('mail')}><X size={15}/>{t('settings.common.done')}</button>
          </div>
        </header>
        {group.tabs.length > 1 ? (
          <nav className="settings-subtabs" aria-label={t(group.titleKey)}>
            {group.tabs.map(item => <button key={item.id} className={cn(tab === item.id && 'active')}
              onClick={() => useApp.setState({ settingsTab: item.id })}>
              <item.icon size={15}/><span>{t(item.labelKey)}</span>
            </button>)}
          </nav>
        ) : null}
        <div className="settings-page" key={tab}>
          {tab === 'general' ? <>
            <SettingsCard icon={Rocket} title={t('settings.center.startup')} description={t('settings.general.subtitle')}>
              <SwitchRow title={t('settings.general.launchAtLogin')} value={local.general.launchAtLogin} onChange={(value) => applyNested('general', { launchAtLogin: value })} />
              <SwitchRow title={t('settings.general.appLock')} description={t('settings.general.appLockDescription')} value={local.general.appLock} onChange={async (value) => {
                if (value) {
                  setPinError('')
                  setPinValue('')
                  setPinPromptOpen(true)
                } else {
                  await window.onemail.setPin(null)
                  applyNested('general', { appLock: false })
                }
              }} />
              <SwitchRow title={t('settings.general.closeToTray')} description={t('settings.general.closeToTrayDescription')} value={local.general.closeToTray} onChange={(value) => applyNested('general', { closeToTray: value })} />
              <SwitchRow title={t('settings.general.checkUpdates')} value={local.general.checkUpdates} onChange={(value) => applyNested('general', { checkUpdates: value })} />
            </SettingsCard>
            <SettingsCard icon={Timer} title={t('settings.general.sendUndoSeconds')} description={t('settings.general.sendUndoSecondsDescription')}>
              <SettingsField>
                <div className="sc-inline-control">
                  <input type="range" min={0} max={30} value={local.general.sendUndoSeconds}
                    onChange={(event) => applyNested('general', { sendUndoSeconds: Math.max(0, Math.min(30, Number(event.target.value) || 0)) })} />
                  <b>{local.general.sendUndoSeconds}s</b>
                </div>
              </SettingsField>
            </SettingsCard>
            <SettingsCard icon={Database} title={t('settings.storage.title')} description={t('settings.storage.hint')}>
              {storage ? <>
                <div className="settings-storage-chart" aria-label={t('settings.storage.title')}>
                  {[
                    ['#0f81fe', storage.database], ['#10b981', storage.attachments], ['#f59e0b', storage.indexes],
                    ['#8b5cf6', storage.previews + storage.backups]
                  ].map(([color, value]) => <i key={String(color)} style={{ width: `${storage.total ? Number(value) / storage.total * 100 : 0}%`, background: String(color) }} />)}
                </div>
                <div className="storage-legend">
                  <div><span>{t('settings.storage.database')}</span><b>{formatBytes(storage.database)}</b></div>
                  <div><span>{t('settings.storage.attachments')}</span><b>{formatBytes(storage.attachments)}</b></div>
                  <div><span>{t('settings.storage.indexes')}</span><b>{formatBytes(storage.indexes)}</b></div>
                  <div><span>{t('settings.storage.previewsBackups')}</span><b>{formatBytes(storage.previews + storage.backups)}</b></div>
                  <div><span>{t('settings.storage.total')}</span><b>{formatBytes(storage.total)}</b></div>
                </div>
                <p className="settings-sub">{t('settings.storage.explain')}</p>
                <div className="sc-button-row"><button className="btn" onClick={() => void window.onemail.storageUsage().then(setStorage)}><RefreshCw size={14}/>{t('settings.storage.refresh')}</button></div>
              </> : <span className="faint">{t('settings.common.loading')}</span>}
            </SettingsCard>
            <SettingsCard icon={Languages} title={t('settings.general.language')}>
              <Segmented ariaLabel={t('settings.general.language')} value={local.general.language}
                options={[{ value: 'zh-CN', label: '简体中文' }, { value: 'en', label: 'English' }]}
                onChange={(language) => applyNested('general', { language: applyLanguage(language) })} />
            </SettingsCard>
            <SettingsCard icon={Database} title={t('settings.center.data')} description={t('settings.center.dataHint')}>
              <div className="sc-button-row">
                <button className="btn" onClick={async () => {
                  const file = await window.onemail.exportData()
                  if (file) toast('success', t('settings.toast.exported', { file }))
                }}><ArrowDownToLine size={14} /> {t('settings.general.exportData')}</button>
                <button className="btn" onClick={async () => {
                  const result = await window.onemail.importData()
                  toast('success', t('settings.toast.imported', { count: result.accounts }))
                }}><ArrowUpFromLine size={14} /> {t('settings.general.importData')}</button>
              </div>
            </SettingsCard>
          </> : null}

          {tab === 'appearance' ? <>
            <SettingsCard icon={Sun} title={t('settings.appearance.theme')} description={t('settings.appearance.subtitle')}>
              <div className="theme-choices">
                {([
                  ['light', t('settings.appearance.themeLight'), Sun],
                  ['dark', t('settings.appearance.themeDark'), Moon],
                  ['system', t('settings.appearance.themeSystem'), Monitor]
                ] as const).map(([value, label, Icon]) => <button key={value}
                  className={cn('theme-choice', local.appearance.theme === value && 'active')}
                  onClick={() => applyNested('appearance', { theme: value })}>
                  <div className={cn('theme-preview', value)}>
                    <span /><span /><span />
                  </div>
                  <span><Icon size={14}/>{label}</span>
                </button>)}
              </div>
            </SettingsCard>
            <SettingsCard icon={Palette} title={t('settings.appearance.accent')}>
              <div className="accent-swatches">
                {['#0f81fe', '#4b6bfb', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4'].map(color => (
                  <button key={color} title={color} className={cn(local.appearance.accent === color && 'active')}
                    style={{ background: color }} onClick={() => applyNested('appearance', { accent: color })}>
                    {local.appearance.accent === color ? <Check size={14} /> : null}
                  </button>
                ))}
              </div>
            </SettingsCard>
            <SettingsCard icon={Monitor} title={t('settings.center.layout')}>
              <SettingsRow title={t('settings.appearance.readingPane')} control={
                <Segmented value={local.appearance.readingPane} ariaLabel={t('settings.appearance.readingPane')}
                  options={[
                    { value: 'right', label: t('settings.appearance.paneRight') },
                    { value: 'bottom', label: t('settings.appearance.paneBottom') },
                    { value: 'off', label: t('settings.appearance.paneOff') }
                  ]} onChange={readingPane => applyNested('appearance', { readingPane })} />
              } />
              <SettingsRow title={t('settings.appearance.density')} control={
                <Segmented value={local.appearance.density} ariaLabel={t('settings.appearance.density')}
                  options={[
                    { value: 'comfortable', label: t('settings.appearance.densityComfortable') },
                    { value: 'standard', label: t('settings.appearance.densityStandard') },
                    { value: 'compact', label: t('settings.appearance.densityCompact') }
                  ]} onChange={density => applyNested('appearance', { density })} />
              } />
              <SwitchRow title={t('settings.appearance.showAvatars')} value={local.appearance.showAvatars} onChange={(value) => applyNested('appearance', { showAvatars: value })} />
              <SwitchRow title={t('settings.appearance.accountColorInList')} value={local.appearance.accountColorInList} onChange={(value) => applyNested('appearance', { accountColorInList: value })} />
              <SettingsRow title={t('settings.appearance.messageList')} description={t('settings.appearance.messageListHint')} control={
                <Segmented value={local.appearance.messageList || 'comfortable'} ariaLabel={t('settings.appearance.messageList')}
                  options={[
                    { value: 'single', label: t('settings.appearance.listSingle') },
                    { value: 'comfortable', label: t('settings.appearance.listComfortable') },
                    { value: 'compact', label: t('settings.appearance.listCompact') }
                  ]} onChange={messageList => applyNested('appearance', { messageList })} />
              } />
              <SettingsRow title={t('settings.appearance.interfaceScale')} description={t('settings.appearance.interfaceScaleHint')} control={
                <div className="sc-inline-control">
                  <input type="range" min={90} max={150} step={5} value={local.appearance.fontScale ?? 100}
                    onChange={(event) => applyNested('appearance', { fontScale: Number(event.target.value) })} />
                  <b>{local.appearance.fontScale ?? 100}%</b>
                </div>
              } />
              <SettingsRow title={t('settings.appearance.corners')} control={
                <div className="sc-inline-control">
                  <input type="range" min={0} max={20} step={2} value={local.appearance.corners ?? 10}
                    onChange={(event) => applyNested('appearance', { corners: Number(event.target.value) })} />
                  <b>{local.appearance.corners ?? 10}px</b>
                </div>
              } />
              <SwitchRow title={t('settings.appearance.reducedMotion')} description={t('settings.appearance.reducedMotionHint')}
                value={!!local.appearance.reducedMotion} onChange={(value) => applyNested('appearance', { reducedMotion: value })} />
            </SettingsCard>
            <SettingsCard icon={SlidersHorizontal} title={t('settings.appearance.sidebarWidth')} description={t('settings.appearance.sidebarWidthHint')}>
              <SettingsField>
                <div className="sc-inline-control">
                  <input type="range" min={210} max={320} step={4} value={local.appearance.sidebarWidth}
                    onChange={(event) => applyNested('appearance', { sidebarWidth: Number(event.target.value) })} />
                  <b>{local.appearance.sidebarWidth}px</b>
                </div>
              </SettingsField>
            </SettingsCard>
          </> : null}

          {tab === 'accounts' ? <><SettingsCard icon={Users} title={t('settings.accounts.title')} description={t('settings.accounts.subtitle')}
            actions={<button className="btn primary" onClick={() => openAccountForm('add')}><Plus size={14} /> {t('settings.accounts.add')}</button>}>
            {accounts.length ? <div className="account-list">
              {accounts.map((account) => (
                <div className="account-row" key={account.id}>
                  <ProviderLogo email={account.email} provider={account.provider} size={34} />
                  <div className="account-copy">
                    <b>{account.displayName || account.email}</b>
                    <span>{account.email} · {account.sync === 'graph' ? 'Microsoft Graph' : account.sync === 'gmail' ? 'Gmail API' : 'IMAP / SMTP'}</span>
                    {account.lastError ? <small className="account-error">{account.lastError}</small> : null}
                  </div>
                  <div className="account-actions">
                    {account.sync === 'graph' && (account.oauth || account.sharedMailboxOwnerId) && !account.sharedMailboxOwnerId ? (
                      <button className="icon-button" title={t('settings.accounts.addShared')} onClick={async () => {
                        const email = window.prompt(t('settings.accounts.addSharedPrompt'))
                        if (!email?.trim()) return
                        try {
                          const shared = await window.onemail.addSharedMailbox(account.id, email)
                          const snapshot = await window.onemail.getSnapshot()
                          useApp.setState({ accounts: snapshot.accounts, folders: snapshot.folders })
                          toast('success', t('settings.accounts.sharedAdded', { email: shared.email }))
                          void useApp.getState().syncAll(shared.id)
                        } catch (error) { toast('error', error instanceof Error ? error.message : String(error)) }
                      }}><Plus size={15} /></button>
                    ) : null}
                    <button className={cn('icon-button', account.notifications && 'active')} title={t('settings.accounts.notifications')}
                      onClick={() => void updateAccount(account, { notifications: !account.notifications })}><Bell size={15} /></button>
                    <button className={cn('chip-button', account.enabled && 'active')} onClick={() => void updateAccount(account, { enabled: !account.enabled })}>
                      {account.enabled ? t('settings.accounts.enable') : t('settings.accounts.disabled')}
                    </button>
                    <button className="icon-button" title={t('settings.accounts.edit')} onClick={() => openAccountForm('edit', account.id)}>
                      <ChevronRight size={16} />
                    </button>
                    <button className="icon-button danger" title={t('settings.accounts.remove')} onClick={() => void removeAccount(account)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div> : <EmptyState icon={Mail} title={t('settings.accounts.add')} description={t('settings.accounts.subtitle')}
              action={<button className="btn primary" onClick={() => openAccountForm('add')}><Plus size={14} /> {t('settings.accounts.add')}</button>} />}
          </SettingsCard>
            <SettingsCard icon={Folder} title={t('settings.folders.visibilityTitle')} description={t('settings.folders.visibilityHint')}>
              <div className="folder-settings-list">
                {folders.slice(0, 80).map(folder => {
                  const key = `${folder.accountId}:${folder.path}`
                  const visibility = local.folderVisibility?.[key] || 'always'
                  const account = accounts.find(item => item.id === folder.accountId)
                  return <div className="simple-row" key={key}>
                    <div className="account-copy"><b>{folder.name}</b><span>{account?.email}</span></div>
                    <select className="select" aria-label={t('settings.folders.sidebarVisibility')} value={visibility}
                      onChange={event => applyNested('folderVisibility', { [key]: event.target.value as 'always' | 'nonempty' | 'more' | 'hidden' })}>
                      <option value="always">{t('settings.folders.always')}</option>
                      <option value="nonempty">{t('settings.folders.nonempty')}</option>
                      <option value="more">{t('settings.folders.underMore')}</option>
                      <option value="hidden">{t('settings.folders.hidden')}</option>
                    </select>
                    <label className="folder-sync-toggle"><input type="checkbox" checked={local.folderSync?.[key] !== false}
                      onChange={event => applyNested('folderSync', { [key]: event.target.checked })} />{t('settings.folders.sync')}</label>
                  </div>
                })}
              </div>
            </SettingsCard>
            <SettingsCard icon={CalendarClock} title={t('settings.autoreply.title')} description={t('settings.autoreply.hint')}>
              {accounts.filter(account => account.sync === 'graph' && (account.oauth || account.sharedMailboxOwnerId) || account.sync === 'gmail' && account.oauth).map(account => {
                const status = local.autoReplies?.[account.id]?.status || 'disabled'
                return <div className="auto-reply-account-row" key={account.id}>
                  <div className="account-copy"><b>{account.email}</b><span>{t(`settings.autoreply.statusValue.${status}`)}</span></div>
                  <button className="btn" onClick={async () => {
                    try { setAutoReplyDraft({ accountId: account.id, config: await window.onemail.getAutoReply(account.id) }) }
                    catch (error) { toast('error', error instanceof Error ? error.message : String(error)) }
                  }}>{t('settings.autoreply.configure')}</button>
                </div>
              })}
              {accounts.some(account => account.sync === 'graph' && (account.oauth || account.sharedMailboxOwnerId) || account.sync === 'gmail' && account.oauth) ? null : <p className="sc-note">{t('settings.autoreply.unsupported')}</p>}
              {autoReplyDraft ? <div className="auto-reply-editor">
                <div className="auto-reply-editor-head"><b>{accounts.find(account => account.id === autoReplyDraft.accountId)?.email}</b><button className="icon-button" onClick={() => setAutoReplyDraft(null)}><X size={14}/></button></div>
                <div className="sc-grid-2">
                  <SettingsField label={t('settings.autoreply.status')}>
                    <select className="select" value={autoReplyDraft.config.status}
                      onChange={event => setAutoReplyDraft({ ...autoReplyDraft, config: { ...autoReplyDraft.config, status: event.target.value as AutoReplySettings['status'] } })}>
                      <option value="disabled">{t('settings.autoreply.statusValue.disabled')}</option>
                      <option value="alwaysEnabled">{t('settings.autoreply.statusValue.alwaysEnabled')}</option>
                      <option value="scheduled">{t('settings.autoreply.statusValue.scheduled')}</option>
                    </select>
                  </SettingsField>
                  <SettingsField label={t('settings.autoreply.audience')}>
                    <select className="select" value={autoReplyDraft.config.externalAudience}
                      onChange={event => setAutoReplyDraft({ ...autoReplyDraft, config: { ...autoReplyDraft.config, externalAudience: event.target.value as AutoReplySettings['externalAudience'] } })}>
                      <option value="none">{t('settings.autoreply.audienceNone')}</option>
                      <option value="contactsOnly">{t('settings.autoreply.audienceContacts')}</option>
                      <option value="all">{t('settings.autoreply.audienceAll')}</option>
                    </select>
                  </SettingsField>
                </div>
                {autoReplyDraft.config.status === 'scheduled' ? <div className="sc-grid-2">
                  <SettingsField label={t('settings.autoreply.start')}><input className="input" type="datetime-local" value={autoReplyDraft.config.scheduledStartDateTime ? new Date(autoReplyDraft.config.scheduledStartDateTime).toISOString().slice(0,16) : ''} onChange={event => setAutoReplyDraft({ ...autoReplyDraft, config: { ...autoReplyDraft.config, scheduledStartDateTime: event.target.value ? new Date(event.target.value).toISOString() : undefined } })} /></SettingsField>
                  <SettingsField label={t('settings.autoreply.end')}><input className="input" type="datetime-local" value={autoReplyDraft.config.scheduledEndDateTime ? new Date(autoReplyDraft.config.scheduledEndDateTime).toISOString().slice(0,16) : ''} onChange={event => setAutoReplyDraft({ ...autoReplyDraft, config: { ...autoReplyDraft.config, scheduledEndDateTime: event.target.value ? new Date(event.target.value).toISOString() : undefined } })} /></SettingsField>
                </div> : null}
                <SettingsField label={t('settings.autoreply.internal')}><textarea className="textarea" value={autoReplyDraft.config.internalReplyMessage} onChange={event => setAutoReplyDraft({ ...autoReplyDraft, config: { ...autoReplyDraft.config, internalReplyMessage: event.target.value } })} /></SettingsField>
                <SettingsField label={t('settings.autoreply.external')}><textarea className="textarea" value={autoReplyDraft.config.externalReplyMessage} onChange={event => setAutoReplyDraft({ ...autoReplyDraft, config: { ...autoReplyDraft.config, externalReplyMessage: event.target.value } })} /></SettingsField>
                <div className="sc-button-row"><button className="btn" onClick={() => setAutoReplyDraft(null)}>{t('settings.common.cancel')}</button><button className="btn primary" onClick={async () => {
                  try {
                    const saved = await window.onemail.setAutoReply(autoReplyDraft.accountId, autoReplyDraft.config)
                    setAutoReplyDraft({ ...autoReplyDraft, config: saved })
                    toast('success', t('settings.autoreply.saved'))
                  } catch (error) { toast('error', error instanceof Error ? error.message : String(error)) }
                }}>{t('settings.common.save')}</button></div>
              </div> : null}
            </SettingsCard></> : null}

          {tab === 'notifications' ? <>
            <SettingsCard icon={Bell} title={t('settings.notifications.title')} description={t('settings.notifications.subtitle')}>
              <SwitchRow title={t('settings.notifications.allow')} value={local.notifications.enabled} onChange={(value) => applyNested('notifications', { enabled: value })} />
              <SwitchRow title={t('settings.notifications.onlyVip')} value={local.notifications.onlyVip} onChange={(value) => applyNested('notifications', { onlyVip: value })} />
              <SwitchRow title={t('settings.notifications.showPreview')} value={local.notifications.showPreview} onChange={(value) => applyNested('notifications', { showPreview: value })} />
              <SwitchRow title={t('settings.notifications.sound')} value={local.notifications.sound} onChange={(value) => applyNested('notifications', { sound: value })} />
              <SwitchRow title={t('settings.notifications.badge')} value={local.notifications.badge} onChange={(value) => applyNested('notifications', { badge: value })} />
              <SwitchRow title={t('settings.notifications.floatingPanel')} description={t('settings.notifications.floatingPanelDescription')} value={local.notifications.floatingPanel} onChange={(value) => applyNested('notifications', { floatingPanel: value })} />
              {local.notifications.floatingPanel ? <SettingsField label={t('settings.notifications.position')}>
                <select className="select" value={local.notifications.floatingPosition}
                  onChange={(event) => applyNested('notifications', { floatingPosition: event.target.value as 'top-right' | 'bottom-right' })}>
                  <option value="top-right">{t('settings.notifications.positionTopRight')}</option>
                  <option value="bottom-right">{t('settings.notifications.positionBottomRight')}</option>
                </select>
              </SettingsField> : null}
              <div className="sc-button-row"><button className="btn" onClick={() => void window.onemail.previewFloatingPanel()}>{t('settings.notifications.preview')}</button></div>
            </SettingsCard>
            <SettingsCard icon={Mail} title={t('settings.center.perAccount')}>
              {accounts.map(account => <SwitchRow key={account.id} title={account.email}
                value={local.notifications.perAccount[account.id] !== false}
                onChange={(value) => applyNested('notifications', { perAccount: { ...local.notifications.perAccount, [account.id]: value } })} />)}
            </SettingsCard>
            <SettingsCard icon={Moon} title={t('settings.notifications.quietHours')} description={t('settings.notifications.quietHoursDescription')}>
              <SettingsRow title={t('settings.notifications.quietHours')} control={
                <Toggle value={local.notifications.quietHours.enabled}
                  onChange={(value) => applyNested('notifications', { quietHours: { ...local.notifications.quietHours, enabled: value } })} />
              } />
              {local.notifications.quietHours.enabled ? <div className="sc-time-row">
                <input className="input" type="time" value={local.notifications.quietHours.start}
                  onChange={(event) => applyNested('notifications', { quietHours: { ...local.notifications.quietHours, start: event.target.value } })} />
                <span>→</span>
                <input className="input" type="time" value={local.notifications.quietHours.end}
                  onChange={(event) => applyNested('notifications', { quietHours: { ...local.notifications.quietHours, end: event.target.value } })} />
              </div> : null}
            </SettingsCard>
          </> : null}

          {tab === 'sounds' ? <SettingsCard icon={Volume2} title={t('settings.sounds.title')} description={t('settings.sounds.subtitle')}>
            <SwitchRow title={t('settings.sounds.newMail')} value={local.sounds.newMail} onChange={(value) => applyNested('sounds', { newMail: value })} />
            <SwitchRow title={t('settings.sounds.sent')} value={local.sounds.sent} onChange={(value) => applyNested('sounds', { sent: value })} />
            <SwitchRow title={t('settings.sounds.error')} value={local.sounds.error} onChange={(value) => applyNested('sounds', { error: value })} />
            <SettingsField label={t('settings.sounds.volume', { value: Math.round(local.sounds.volume * 100) })}>
              <div className="sc-inline-control">
                <input type="range" min={0} max={1} step={0.05} value={local.sounds.volume} onChange={(event) => applyNested('sounds', { volume: Number(event.target.value) })} />
                <b>{Math.round(local.sounds.volume * 100)}%</b>
              </div>
            </SettingsField>
          </SettingsCard> : null}

          {tab === 'shortcuts' ? <SettingsCard icon={Keyboard} title={t('settings.shortcuts.title')} description={t('settings.shortcuts.subtitle')}>
            <div className="shortcut-list">
              {Object.entries(local.shortcuts).map(([key, value]) => (
                <SettingsRow key={key} title={t(`settings.shortcuts.${key}`, { defaultValue: key })}
                  control={<input className="input shortcut-input" value={value} onChange={(event) => applyNested('shortcuts', { [key]: event.target.value })} />} />
              ))}
            </div>
          </SettingsCard> : null}

          {tab === 'license' ? <>
            <SettingsCard icon={CreditCard} title={t('settings.license.title')} description={t('settings.license.subtitle')}
              actions={<button className="btn" onClick={async () => {
                const status = await window.onemail.licenseStatus()
                setLicense(status)
                toast(status.active ? 'success' : 'info', status.message)
              }}>{t('settings.license.verify')}</button>}>
              <div className={cn('license-card', license?.active && 'active')}>
                <IconTile icon={CreditCard} size={38} tone={license?.active ? 'green' : 'neutral'} />
                <div>
                  <b>{license?.active ? t('settings.license.activated') : t('settings.license.notActivated')}</b>
                  <span>{license?.message ?? t('settings.common.checking')}{license?.customerEmail ? ` · ${license.customerEmail}` : ''}</span>
                </div>
              </div>
              <SettingsField label={t('settings.license.keyLabel')}>
                <div className="sc-input-action">
                  <input className="input" value={licenseKey} onChange={(event) => setLicenseKey(event.target.value)} placeholder={t('settings.license.keyPlaceholder')} />
                  <button className="btn primary" onClick={async () => {
                    try {
                      const status = await window.onemail.activateLicense(licenseKey)
                      setLicense(status)
                      setLicenseKey('')
                      toast('success', status.message)
                    } catch (error) {
                      toast('error', error instanceof Error ? error.message : String(error))
                    }
                  }}>{t('settings.license.activate')}</button>
                </div>
              </SettingsField>
              {license?.active ? <button className="btn danger" onClick={async () => {
                const status = await window.onemail.deactivateLicense()
                setLicense(status)
                toast('success', status.message)
              }}>{t('settings.license.deactivate')}</button> : null}
            </SettingsCard>
            <SettingsCard icon={Sparkles} title={t('settings.center.purchase')}>
              <button className="btn" onClick={() => void window.onemail.openExternal('https://buy.polar.sh/polar_cl_ubo4PcUplbaIja7JmciQkQ76JqDb0aIDBsi5S0l9XlW')}>
                {t('settings.license.openCheckout')}
              </button>
            </SettingsCard>
          </> : null}

          {tab === 'transfer' ? <div className="sc-grid-2">
            <SettingsCard icon={ArrowUpFromLine} title={t('settings.transfer.title')} description={t('settings.transfer.subtitle')}>
              <button className="btn primary" onClick={async () => {
                const result = await window.onemail.createTransfer()
                setTransfer(result)
                toast('success', t('settings.toast.transferCreated'))
              }}><Database size={14} /> {t('settings.transfer.createPackage')}</button>
              {transfer ? <>
                <SettingsField label={t('settings.transfer.code')}>
                  <div className="sc-input-action">
                    <input className="input mono" value={transfer.code} readOnly />
                    <button className="btn" onClick={() => void navigator.clipboard.writeText(transfer.code)}>{t('settings.common.copy')}</button>
                  </div>
                </SettingsField>
                <SettingsField label={t('settings.transfer.payloadLabel')}>
                  <textarea className="textarea mono" value={transfer.payload} readOnly />
                </SettingsField>
              </> : null}
            </SettingsCard>
            <SettingsCard icon={ArrowDownToLine} title={t('settings.transfer.importHeading')}>
              <input className="input" id="transfer-code" placeholder={t('settings.transfer.codePlaceholder')} />
              <textarea className="textarea mono" id="transfer-payload" placeholder={t('settings.transfer.payloadPlaceholder')} />
              <button className="btn primary" onClick={async () => {
                const code = (document.getElementById('transfer-code') as HTMLInputElement)?.value ?? ''
                const payload = (document.getElementById('transfer-payload') as HTMLTextAreaElement)?.value ?? ''
                try {
                  const result = await window.onemail.importTransfer(code, payload)
                  toast('success', t('settings.toast.imported', { count: result.accounts }))
                } catch (error) {
                  toast('error', error instanceof Error ? error.message : String(error))
                }
              }}>{t('settings.transfer.importPackage')}</button>
            </SettingsCard>
          </div> : null}

          {tab === 'scheduled' ? <SettingsCard icon={CalendarClock} title={t('settings.scheduled.title')} description={t('settings.scheduled.subtitle')}>
            {scheduled.length === 0 ? <EmptyState icon={CalendarClock} title={t('settings.scheduled.empty')} /> : null}
            <div className="account-list">
              {scheduled.map((item) => (
                <div className="simple-row" key={item.id}>
                  <div className="account-copy">
                    <b>{item.subject || t('settings.scheduled.noSubject')}</b>
                    <span>{item.to.map((address) => address.email).join(', ')} · {new Date(item.sendAt).toLocaleString(i18n.language === 'en' ? 'en-US' : 'zh-CN')}</span>
                  </div>
                  <button className="btn" disabled={item.status === 'sending'} onClick={async () => {
                    try {
                      await window.onemail.cancelScheduled(item.id)
                      toast('success', t('work.recovered'))
                    } catch (error) {
                      toast('error', error instanceof Error ? error.message : String(error))
                    }
                    setScheduled(await window.onemail.listScheduled())
                  }}>{t(item.status === 'sending' ? 'mail.outbox.sending' : 'mail.outbox.cancel')}</button>
                </div>
              ))}
            </div>
          </SettingsCard> : null}

          {tab === 'reading' ? <>
            <SettingsCard icon={Eye} title={t('settings.reading.title')}>
              <SwitchRow title={t('settings.reading.markReadOnOpen')} value={local.reading.markReadOnOpen} onChange={value => applyNested('reading', { markReadOnOpen: value })} />
              <SettingsField label={t('settings.reading.markReadDelay')}>
                <input type="number" className="input" min={0} max={30000} value={local.reading.markReadDelay}
                  onChange={event => applyNested('reading', { markReadDelay: Math.max(0, Number(event.target.value)) })} />
              </SettingsField>
              <SwitchRow title={t('settings.reading.conversationView')} value={local.reading.conversationView} onChange={value => applyNested('reading', { conversationView: value })} />
              <SettingsField label={t('settings.reading.textSize', { size: local.reading.textSize })}>
                <div className="sc-inline-control">
                  <input type="range" min={12} max={22} value={local.reading.textSize} onChange={event => applyNested('reading', { textSize: Number(event.target.value) })} />
                  <b>{local.reading.textSize}px</b>
                </div>
              </SettingsField>
              <SettingsField label={t('settings.reading.translationTarget')}>
                <input className="input" value={local.reading.translationTarget} onChange={event => applyNested('reading', { translationTarget: event.target.value })} />
              </SettingsField>
            </SettingsCard>
            <SettingsCard icon={Sparkles} title={t('work.showCards')}>
              {(['otp', 'invoice', 'meeting', 'parcel', 'request', 'contract', 'digest', 'foreign'] as const).map(kind => {
                const hidden = local.reading.hiddenCards || []
                return <SwitchRow key={kind} title={t(`mail.core.values.${kind}`)} value={!hidden.includes(kind)}
                  onChange={show => applyNested('reading', { hiddenCards: show ? hidden.filter(item => item !== kind) : [...hidden, kind] })} />
              })}
            </SettingsCard>
            {accounts.filter(account => account.enabled && !account.hidden).length ? <SettingsCard icon={Mail} title={t('settings.accounts.title')}>
              {accounts.filter(account => account.enabled && !account.hidden).map(account => {
                const disabled = local.reading.cardDisabledAccounts || []
                return <SwitchRow key={account.id} title={t('work.disabledFor', { name: account.email })} value={!disabled.includes(account.id)}
                  onChange={show => applyNested('reading', { cardDisabledAccounts: show ? disabled.filter(id => id !== account.id) : [...disabled, account.id] })} />
              })}
            </SettingsCard> : null}
          </> : null}

          {tab === 'signatures' ? <SettingsCard icon={Pencil} title={t('settings.signatures.title')} description={t('settings.signatures.multipleHint')}>
            {accounts.map(account => {
              const profiles = profilesFor(account)
              const defaults = local.defaultSignatures?.[account.id] || {}
              const identities = [account.email, ...(account.aliases || [])]
              return <div className="signature-account" key={account.id}>
                <div className="signature-account-head">
                  <b>{account.email}</b>
                  <button className="btn" onClick={() => saveProfiles(account.id, [...profiles, {
                    id: crypto.randomUUID(), name: t('settings.signatures.newName'), text: '', identity: account.email
                  }])}><Plus size={13}/>{t('settings.signatures.add')}</button>
                </div>
                {profiles.map(profile => <div className="signature-profile" key={profile.id}>
                  <div className="signature-profile-row">
                    <input className="input" value={profile.name} placeholder={t('settings.signatures.name')}
                      onChange={event => saveProfiles(account.id, profiles.map(item => item.id === profile.id ? { ...item, name: event.target.value } : item), defaults)} />
                    <select className="select" value={profile.identity || account.email} aria-label={t('settings.signatures.identity')}
                      onChange={event => saveProfiles(account.id, profiles.map(item => item.id === profile.id ? { ...item, identity: event.target.value } : item), defaults)}>
                      {identities.map(identity => <option key={identity} value={identity}>{identity}</option>)}
                    </select>
                    <button className="icon-button danger" title={t('settings.signatures.delete')} disabled={profiles.length <= 1}
                      onClick={() => {
                        const next = profiles.filter(item => item.id !== profile.id)
                        saveProfiles(account.id, next, {
                          new: defaults.new === profile.id ? next[0]?.id : defaults.new,
                          reply: defaults.reply === profile.id ? next[0]?.id : defaults.reply
                        })
                      }}><Trash2 size={14}/></button>
                  </div>
                  <textarea className="textarea" value={profile.text} placeholder={t('settings.signatures.placeholder')}
                    onChange={event => saveProfiles(account.id, profiles.map(item => item.id === profile.id ? { ...item, text: event.target.value } : item), defaults)} />
                  <div className="signature-defaults">
                    <span>{t('settings.signatures.useFor')}</span>
                    <label><input type="checkbox" checked={defaults.new === profile.id}
                      onChange={event => saveProfiles(account.id, profiles, { ...defaults, new: event.target.checked ? profile.id : undefined })} />{t('settings.signatures.defaultNew')}</label>
                    <label><input type="checkbox" checked={defaults.reply === profile.id}
                      onChange={event => saveProfiles(account.id, profiles, { ...defaults, reply: event.target.checked ? profile.id : undefined })} />{t('settings.signatures.defaultReply')}</label>
                  </div>
                </div>)}
              </div>
            })}
          </SettingsCard> : null}

          {tab === 'smart-inbox' ? <>
            <SettingsCard icon={Bot} title={t('settings.smartInbox.title')} description={t('settings.smartInbox.subtitle')}>
              <SwitchRow title={t('settings.smartInbox.enabled')} value={local.smartInbox.enabled} onChange={(value) => applyNested('smartInbox', { enabled: value })} />
              <SwitchRow title={t('settings.smartInbox.vipOnly')} value={local.smartInbox.vipOnlyNotifications} onChange={(value) => applyNested('smartInbox', { vipOnlyNotifications: value })} />
            </SettingsCard>
            <SettingsCard icon={Tag} title={t('settings.center.categories')}>
              {['primary', 'updates', 'social', 'promotions', 'newsletters', 'receipts', 'forums'].map(category => (
                <SwitchRow key={category} title={t(`settings.smartInbox.categories.${category}`)}
                  value={local.smartInbox.categories.includes(category)}
                  onChange={(value) => applyNested('smartInbox', {
                    categories: value ? [...local.smartInbox.categories, category] : local.smartInbox.categories.filter(item => item !== category)
                  })} />
              ))}
            </SettingsCard>
          </> : null}

          {tab === 'rules' ? <SettingsCard icon={Wand2} title={t('settings.rules.title')} description={t('settings.rules.subtitle')}>
            <RuleSettings />
          </SettingsCard> : null}

          {tab === 'folders' ? <SettingsCard icon={Folder} title={t('settings.folders.title')} description={t('settings.folders.subtitle')}>
            {accounts.map(account => <div className="account-block" key={account.id}>
              <div className="account-block-head">
                <ProviderLogo email={account.email} provider={account.provider} size={26} />
                <b>{account.email}</b>
              </div>
              {folders.filter(folder => folder.accountId === account.id && folder.kind === 'custom').map(folder => (
                <div className="simple-row" key={folder.path}>
                  <div className="account-copy"><b>{folder.name}</b><span>{folder.path}</span></div>
                  <button className="icon-button danger" onClick={async () => {
                    await window.onemail.deleteFolder(account.id, folder.path)
                    useApp.setState({ folders: useApp.getState().folders.filter(item => item.path !== folder.path || item.accountId !== account.id) })
                  }}><Trash2 size={14} /></button>
                </div>
              ))}
              <div className="sc-input-action">
                <input className="input" id={`folder-name-${account.id}`} placeholder={t('settings.folders.newName')} />
                <button className="btn" onClick={async () => {
                  const name = (document.getElementById(`folder-name-${account.id}`) as HTMLInputElement)?.value ?? ''
                  if (!name.trim()) return
                  await window.onemail.createFolder(account.id, name.trim())
                  const next = await window.onemail.listFolders(account.id)
                  useApp.setState({ folders: [...useApp.getState().folders.filter(item => item.accountId !== account.id), ...next] })
                  toast('success', t('settings.toast.folderCreated'))
                }}><Plus size={14} /> {t('settings.folders.create')}</button>
              </div>
            </div>)}
          </SettingsCard> : null}

          {tab === 'labels' ? <SettingsCard icon={Tag} title={t('settings.labels.title')} description={t('settings.labels.subtitle')}>
            {accounts.map(account => <div className="account-block" key={account.id}>
              <div className="account-block-head">
                <ProviderLogo email={account.email} provider={account.provider} size={26} />
                <b>{account.email}</b>
              </div>
              {labels.filter(label => label.accountId === account.id).map(label => (
                <div className="simple-row" key={label.id}>
                  <span className="label-dot" style={{ color: label.color }} />
                  <div className="account-copy"><b>{label.name}</b><span>{label.serverName}</span></div>
                  <button className="icon-button danger" onClick={async () => {
                    await window.onemail.deleteLabel(label.id)
                    useApp.setState({ labels: await window.onemail.listLabels() })
                  }}><Trash2 size={14} /></button>
                </div>
              ))}
              <div className="sc-input-action">
                <input className="input" id={`label-name-${account.id}`} placeholder={t('settings.labels.newName')} />
                <input className="input color-input" type="color" id={`label-color-${account.id}`} defaultValue="#4b6bfb" />
                <button className="btn" onClick={async () => {
                  const name = (document.getElementById(`label-name-${account.id}`) as HTMLInputElement)?.value ?? ''
                  const color = (document.getElementById(`label-color-${account.id}`) as HTMLInputElement)?.value ?? '#4b6bfb'
                  if (!name.trim()) return
                  await window.onemail.createLabel(account.id, name.trim(), color)
                  useApp.setState({ labels: await window.onemail.listLabels() })
                }}><Plus size={14} /> {t('settings.labels.add')}</button>
              </div>
            </div>)}
          </SettingsCard> : null}

          {tab === 'vip' ? <SettingsCard icon={Sparkles} title={t('settings.vip.title')} description={t('settings.vip.subtitle')}>
            {contacts.length === 0 ? <EmptyState icon={Sparkles} title={t('settings.vip.empty')} /> : null}
            <div className="account-list">
              {contacts.map(contact => (
                <div className="account-row" key={contact.id}>
                  <Avatar name={contact.name} email={contact.email} />
                  <div className="account-copy"><b>{contact.name || contact.email}</b><span>{contact.email}</span></div>
                  <div className="account-actions">
                    <button className={cn('chip-button', contact.vip && 'active')} onClick={async () => {
                      await window.onemail.saveContact({ ...contact, vip: !contact.vip })
                      setContacts(await window.onemail.listContacts())
                    }}>{t('settings.vip.important')}</button>
                    <button className="btn" onClick={async () => {
                      await window.onemail.saveContact({ ...contact, blocked: !contact.blocked })
                      setContacts(await window.onemail.listContacts())
                    }}>{contact.blocked ? t('settings.vip.unblock') : t('settings.vip.block')}</button>
                    <button className="icon-button danger" onClick={async () => {
                      await window.onemail.deleteContact(contact.id)
                      setContacts(await window.onemail.listContacts())
                    }}><Trash2 size={14} /></button>
                  </div>
                </div>
              ))}
            </div>
            <div className="sc-input-action add-contact">
              <input className="input" id="vip-name" placeholder={t('settings.vip.namePlaceholder')} />
              <input className="input" id="vip-email" placeholder="email@example.com" />
              <button className="btn" onClick={async () => {
                const name = (document.getElementById('vip-name') as HTMLInputElement)?.value ?? ''
                const email = (document.getElementById('vip-email') as HTMLInputElement)?.value ?? ''
                if (!email.includes('@')) return
                await window.onemail.saveContact({ id: crypto.randomUUID(), name, email, vip: true, blocked: false, messageCount: 0 })
                setContacts(await window.onemail.listContacts())
              }}><Plus size={14} /> {t('settings.vip.add')}</button>
            </div>
          </SettingsCard> : null}

          {tab === 'privacy' ? <SettingsCard icon={Shield} title={t('settings.privacy.title')} description={t('settings.privacy.subtitle')}>
            <SwitchRow title={t('settings.privacy.blockTrackers')} value={local.privacy.blockTrackers} onChange={(value) => applyNested('privacy', { blockTrackers: value })} />
            <SwitchRow title={t('settings.privacy.stripPixels')} value={local.privacy.stripTrackingPixels} onChange={(value) => applyNested('privacy', { stripTrackingPixels: value })} />
            <SwitchRow title={t('settings.privacy.proxyLinks')} description={t('settings.privacy.proxyLinksDescription')} value={local.privacy.proxyLinks} onChange={(value) => applyNested('privacy', { proxyLinks: value })} />
            <SwitchRow title={t('settings.privacy.readReceipts')} value={local.privacy.sendReadReceipts} onChange={(value) => applyNested('privacy', { sendReadReceipts: value })} />
            <SettingsField label={t('settings.privacy.trackingBaseUrl')}>
              <input className="input" value={local.privacy.trackingBaseUrl} onChange={(event) => applyNested('privacy', { trackingBaseUrl: event.target.value })} placeholder="https://your-tracking-host" />
            </SettingsField>
          </SettingsCard> : null}

          {tab === 'oauth' ? <SettingsCard icon={KeyRound} title={t('settings.oauth.title')} description={t('settings.oauth.subtitle')}>
            <SettingsField label={t('settings.oauth.microsoftClientId')}>
              <input className="input" value={local.oauth.microsoftClientId} onChange={(event) => applyNested('oauth', { microsoftClientId: event.target.value })} />
            </SettingsField>
            <p className="sc-note">{t('settings.oauth.microsoftClientHint')}</p>
            <SettingsField label={t('settings.oauth.googleClientId')}>
              <input className="input" value={local.oauth.googleClientId} onChange={(event) => applyNested('oauth', { googleClientId: event.target.value })} />
            </SettingsField>
            <div className="sc-grid-2">
              <SettingsField label={t('settings.oauth.redirectPort')}>
                <input className="input" type="number" value={local.oauth.redirectPort} onChange={(event) => applyNested('oauth', { redirectPort: Number(event.target.value) })} />
              </SettingsField>
              <SettingsField label={t('settings.oauth.microsoftTenant')}>
                <input className="input" value={local.oauth.tenant} onChange={(event) => applyNested('oauth', { tenant: event.target.value })} />
              </SettingsField>
            </div>
            <p className="sc-note">
              <Trans i18nKey="settings.oauth.redirectHint" values={{ url: `http://127.0.0.1:${local.oauth.redirectPort}/oauth/google` }} components={{ code: <span className="mono" /> }} />
            </p>
          </SettingsCard> : null}

          {tab === 'about' ? <>
            <SettingsCard>
              <div className="about-card">
                <BrandMark size={54} />
                <div>
                  <b>onemail</b>
                  <span>{t('settings.about.tagline')}</span>
                  <small>{t('settings.about.version', { version: '1.6.2' })}</small>
                </div>
              </div>
              <p className="sc-note">{t('settings.about.description')}</p>
            </SettingsCard>
            <SettingsCard icon={Cloud} title={t('settings.about.checkUpdate')}>
              <div className="sc-button-row">
                <button className="btn" onClick={async () => {
                  const result = await window.onemail.checkUpdate()
                  setUpdateInfo(result)
                  toast(result.latest && result.latest !== result.current ? 'info' : 'success', result.message)
                }}><Cloud size={14} /> {t('settings.about.checkUpdate')}</button>
                {updateInfo?.url && /\.exe(\?|$)/i.test(updateInfo.url) && updateInfo.latest !== updateInfo.current ? (
                  <button className="btn primary" onClick={async () => {
                    const result = await window.onemail.downloadUpdate(updateInfo.url!)
                    toast(result.ok ? 'success' : 'error', result.message)
                  }}>{t('settings.about.downloadInstall', { version: updateInfo.latest })}</button>
                ) : null}
              </div>
            </SettingsCard>
          </> : null}

          {tab === 'sync' ? <>
            <SettingsCard icon={Cloud} title={t('settings.sync.title')} description={t('settings.sync.subtitle')}
              actions={<button className="btn" onClick={async () => {
                await window.onemail.syncAccount()
                toast('success', t('settings.toast.synced'))
              }}><RefreshCw size={14} /> {t('settings.sync.syncNow')}</button>}>
              <SwitchRow title={t('settings.sync.syncOnLaunch')} value={local.sync.syncOnLaunch} onChange={(value) => applyNested('sync', { syncOnLaunch: value })} />
              <SwitchRow title={t('settings.sync.idle')} description={t('settings.sync.idleDescription')} value={local.sync.idle} onChange={(value) => applyNested('sync', { idle: value })} />
              <SwitchRow title={t('settings.sync.downloadAttachments')} description={t('settings.sync.downloadAttachmentsDescription')} value={local.sync.downloadAttachments} onChange={(value) => applyNested('sync', { downloadAttachments: value })} />
              <div className="sc-grid-2">
                <SettingsField label={t('settings.sync.interval')}>
                  <input className="input" type="number" min={30} value={local.sync.intervalSeconds} onChange={(event) => applyNested('sync', { intervalSeconds: Number(event.target.value) })} />
                </SettingsField>
                <SettingsField label={t('settings.sync.windowDays')}>
                  <input className="input" type="number" min={7} value={local.sync.syncWindowDays} onChange={(event) => applyNested('sync', { syncWindowDays: Number(event.target.value) })} />
                </SettingsField>
              </div>
              <SettingsRow title={t('work.indexing')} description={t('settings.sync.downloadAttachmentsDescription')} control={
                <div className="sc-button-row">
                  <Toggle value={local.sync.searchCachedAttachments !== false} onChange={value => {
                    applyNested('sync', { searchCachedAttachments: value })
                    if (!value) void window.onemail.clearAttachmentIndex()
                  }} />
                  <button className="btn" onClick={() => void window.onemail.clearAttachmentIndex().then(() => toast('success', t('work.indexCleared')))}>{t('work.clearIndex')}</button>
                </div>
              } />
            </SettingsCard>
            <SettingsCard icon={Server} title={t('settings.sync.deviceSync')} description={t('settings.sync.deviceSyncDescription')}>
              <SwitchRow title={t('settings.sync.enableDeviceSync')} value={local.sync.lan.enabled} onChange={(value) => {
                applyNested('sync', { lan: { ...local.sync.lan, enabled: value } })
                setTimeout(() => void refreshLan(), 180)
              }} />
              <SettingsField label={t('settings.sync.localLink')} description={`${t('settings.sync.portInfo', { port: lanInfo?.port ?? local.sync.lan.port })}${lanInfo?.addresses.length ? ` · ${lanInfo.addresses.join(' / ')}` : ''}`}>
                <div className="sc-input-action">
                  <input className="input mono" readOnly value={lanInfo?.link ?? t('settings.common.generating')} onFocus={(event) => event.currentTarget.select()} />
                  <button className="btn" onClick={async () => {
                    if (!lanInfo) return
                    await navigator.clipboard.writeText(lanInfo.link)
                    toast('success', t('settings.toast.linkCopied'))
                  }}>{t('settings.sync.copyLink')}</button>
                </div>
              </SettingsField>
              <div className="sc-button-row">
                <button className="btn" onClick={async () => {
                  const info = await window.onemail.lanSyncRegenerate()
                  setLanInfo(info)
                  toast('success', t('settings.toast.pairKeyRegenerated'))
                }}>{t('settings.sync.regenerateKey')}</button>
                <button className="btn" onClick={() => void refreshLan()}>{t('settings.sync.refreshLink')}</button>
              </div>
            </SettingsCard>
            <SettingsCard icon={Server} title={t('settings.sync.joinHeading')} description={t('settings.sync.joinDescription')}>
              <div className="sc-input-action">
                <input className="input" value={joinLink} onChange={(event) => setJoinLink(event.target.value)} placeholder="onemail://sync?host=192.168.1.20&port=8766&key=…" />
                <button className="btn primary" onClick={async () => {
                  const result = await window.onemail.lanSyncJoin(joinLink)
                  if (result.info) setLanInfo(result.info)
                  toast(result.ok ? 'success' : 'error', result.message)
                  if (result.ok) setJoinLink('')
                }}>{t('settings.sync.join')}</button>
              </div>
              <div className="sc-button-row">
                <button className="btn" onClick={async () => {
                  const result = await window.onemail.lanSyncPush()
                  toast(result.ok ? 'success' : 'error', result.message)
                }}>{t('settings.sync.pushNow')}</button>
                <button className="btn" onClick={async () => {
                  const result = await window.onemail.lanSyncPull()
                  toast(result.ok ? 'success' : 'error', result.message)
                }}>{t('settings.sync.pullNow')}</button>
              </div>
              <details className="sc-details">
                <summary>{t('settings.sync.advanced')}</summary>
                <div className="sc-grid-2">
                  <SettingsField label={t('settings.sync.localPort')}>
                    <input className="input" type="number" value={local.sync.lan.port} onChange={(event) => applyNested('sync', { lan: { ...local.sync.lan, port: Number(event.target.value) } })} />
                  </SettingsField>
                  <SettingsField label={t('settings.sync.pairKey')}>
                    <input className="input" value={local.sync.lan.code} onChange={(event) => applyNested('sync', { lan: { ...local.sync.lan, code: event.target.value } })} />
                  </SettingsField>
                </div>
                <SettingsField label={t('settings.sync.peerAddress')}>
                  <input className="input" value={local.sync.lan.peerUrl} onChange={(event) => applyNested('sync', { lan: { ...local.sync.lan, peerUrl: event.target.value } })} placeholder="http://192.168.1.20:8766" />
                </SettingsField>
              </details>
            </SettingsCard>
          </> : null}

          {tab === 'ai' ? <>
            <SettingsCard icon={Sparkles} title={t('settings.center.aiChannel')} description={t('settings.ai.subtitle')}
              actions={<button className="btn" onClick={async () => {
                const channels = local.ai.channels.map((channel) => ({ ...channel, apiKey: channelKeys[channel.id] ?? channel.apiKey }))
                await window.onemail.saveSettings({ ...local, ai: { ...local.ai, channels } })
                const result = await window.onemail.testAI()
                toast(result.ok ? 'success' : 'error', result.message)
              }}><Sparkles size={14} /> {t('settings.ai.testConnection')}</button>}>
              <div className="ai-active-card">
                <IconTile icon={Server} size={34} tone={local.ai.channels.length ? 'accent' : 'neutral'} />
                <div>
                  <b>{local.ai.channels.find(item => item.id === local.ai.activeChannelId)?.name || t('settings.ai.noChannels')}</b>
                  <span>{local.ai.channels.find(item => item.id === local.ai.activeChannelId)?.baseUrl || t('settings.ai.subtitle')}</span>
                </div>
              </div>
            </SettingsCard>
            <SettingsCard icon={Server} title={t('settings.ai.channelsSummary', { name: local.ai.channels.find(item => item.id === local.ai.activeChannelId)?.name || t('settings.ai.channelFallback') })}
              actions={<button className="btn" onClick={addChannel}><Plus size={14} /> {t('settings.ai.addChannel')}</button>}>
              {local.ai.channels.length ? <div className="ai-channel-list">
                {local.ai.channels.map((channel) => {
                  const active = local.ai.activeChannelId === channel.id
                  return <div className={cn('ai-channel-card', active && 'active')} key={channel.id}>
                    <div className="ai-channel-head">
                      <Server size={16} />
                      <input className="input ai-channel-name" value={channel.name} placeholder={t('settings.ai.channelNamePlaceholder')}
                        onChange={(event) => updateChannel(channel.id, { name: event.target.value })} />
                      <button className={cn('chip-button', active && 'active')} onClick={() => applyNested('ai', { activeChannelId: channel.id })}>
                        {active ? t('settings.ai.currentChannel') : t('settings.ai.makeCurrent')}
                      </button>
                      <button className="icon-button danger" title={t('settings.ai.deleteChannel')} onClick={() => removeChannel(channel.id)}><Trash2 size={15} /></button>
                    </div>
                    <div className="sc-grid-2">
                      <SettingsField label={t('settings.ai.baseUrl')}>
                        <input className="input" value={channel.baseUrl} placeholder="https://api.openai.com/v1"
                          onChange={(event) => updateChannel(channel.id, { baseUrl: event.target.value })} />
                      </SettingsField>
                      <SettingsField label={t('settings.ai.apiKey')}>
                        <input className="input" type="password" value={channelKeys[channel.id] ?? channel.apiKey}
                          placeholder={t('settings.ai.apiKeyPlaceholder')}
                          onChange={(event) => setChannelKeys((current) => ({ ...current, [channel.id]: event.target.value }))}
                          onBlur={() => {
                            const key = channelKeys[channel.id]
                            if (key !== undefined) updateChannel(channel.id, { apiKey: key })
                          }} />
                      </SettingsField>
                    </div>
                    <div className="ai-channel-foot">
                      <button className="btn" disabled={modelBusy === channel.id} onClick={() => void readModels(channel)}>
                        {modelBusy === channel.id ? <span className="spinner" /> : <RefreshCw size={14} />}
                        {t('settings.ai.loadModels')}
                      </button>
                      <span className="faint">{channel.models.length ? t('settings.ai.modelsLoaded', { count: channel.models.length }) : t('settings.ai.modelsNotLoaded')}</span>
                    </div>
                    {channelErrors[channel.id] ? <div className="field-error">{channelErrors[channel.id]}</div> : null}
                  </div>
                })}
              </div> : <EmptyState icon={Server} title={t('settings.ai.noChannels')}
                description={t('settings.ai.subtitle')}
                action={<button className="btn" onClick={addChannel}><Plus size={14} /> {t('settings.ai.addChannel')}</button>} />}
            </SettingsCard>
            {local.ai.channels.length ? <SettingsCard icon={Bot} title={t('settings.ai.defaultModel')}>
              <div className="sc-grid-2">
                {([
                  ['settings.ai.defaultModel', 'model'],
                  ['settings.ai.summaryModel', 'summaryModel'],
                  ['settings.ai.draftModel', 'draftModel']
                ] as const).map(([label, key]) => {
                  const activeChannel = local.ai.channels.find((channel) => channel.id === local.ai.activeChannelId)
                  const value = local.ai[key as 'model' | 'summaryModel' | 'draftModel']
                  const options = activeChannel?.models ?? []
                  const list = value && !options.includes(value) ? [value, ...options] : options
                  return <SettingsField key={key} label={t(label)}>
                    <select className="select" value={value} disabled={!list.length}
                      onChange={(event) => applyNested('ai', { [key]: event.target.value } as Partial<SettingsType['ai']>)}>
                      {list.length ? list.map((model) => <option key={model} value={model}>{model}</option>) : <option value="">{t('settings.ai.loadModelsFirst')}</option>}
                    </select>
                  </SettingsField>
                })}
              </div>
            </SettingsCard> : null}
            <SettingsCard icon={SlidersHorizontal} title={t('settings.center.aiOptions')}>
              <AIOptions ai={local.ai} change={patch => applyNested('ai', patch)} />
              <SwitchRow title={t('settings.ai.allowMailContent')} description={t('settings.ai.allowMailContentDescription')} value={local.ai.allowMailContent} onChange={(value) => applyNested('ai', { allowMailContent: value })} />
              <SwitchRow title={t('settings.ai.localOnly')} description={t('settings.ai.localOnlyDescription')} value={local.ai.localOnly} onChange={(value) => applyNested('ai', { localOnly: value })} />
            </SettingsCard>
            <SettingsCard icon={CalendarClock} title={t('settings.ai.dailyBrief')} description={t('settings.ai.dailyBriefDescription')}>
              <SwitchRow title={t('settings.ai.dailyBrief')} value={local.ai.dailyBrief.enabled} onChange={(value) => applyNested('ai', { dailyBrief: { ...local.ai.dailyBrief, enabled: value } })} />
              <SettingsField label={t('settings.ai.briefTime')}>
                <input className="input" type="time" value={local.ai.dailyBrief.time} disabled={!local.ai.dailyBrief.enabled}
                  onChange={(event) => applyNested('ai', { dailyBrief: { ...local.ai.dailyBrief, time: event.target.value } })} />
              </SettingsField>
              <SwitchRow title={t('settings.ai.smartCategory')} description={t('settings.ai.smartCategoryDescription')} value={local.ai.smartCategory.enabled}
                onChange={(value) => applyNested('ai', { smartCategory: { enabled: value } })} />
              <button className="btn" disabled={!local.ai.smartCategory.enabled} onClick={async () => {
                try {
                  const result = await window.onemail.classifyMail(40)
                  toast('success', t('settings.toast.classified', { updated: result.updated, total: result.total }))
                } catch (error) {
                  toast('error', error instanceof Error ? error.message : String(error))
                }
              }}><Sparkles size={14} /> {t('settings.ai.classifyNow')}</button>
            </SettingsCard>
          </> : null}

          {tab === 'mcp' ? <>
            <SettingsCard icon={Plug} title={t('settings.mcp.title')} description={t('settings.mcp.subtitle')}>
              <SwitchRow title={t('settings.mcp.enable')} value={local.mcp.enabled} onChange={(value) => void setMcpEnabled(value)} />
              <SwitchRow title={t('settings.mcp.requireApproval')} value={local.mcp.requireApproval} onChange={(value) => applyNested('mcp', { requireApproval: value })} />
              <SwitchRow title={t('settings.mcp.readOnly')} value={local.mcp.readOnly} onChange={(value) => applyNested('mcp', { readOnly: value })} />
              <SettingsField label={t('settings.mcp.port')}>
                <input className="input" type="number" value={local.mcp.port} onChange={(event) => applyNested('mcp', { port: Number(event.target.value) })} />
              </SettingsField>
            </SettingsCard>
            <SettingsCard icon={Server} title={mcp.running ? t('settings.mcp.running') : t('settings.mcp.stopped')}>
              <div className="mcp-status-card">
                <span className={cn('dot', mcp.running && 'on')} />
                <b>{mcp.running ? t('settings.mcp.running') : t('settings.mcp.stopped')}</b>
                <span className="mono">{mcp.url}</span>
              </div>
              {mcp.running && mcp.port !== local.mcp.port ? <p className="sc-note">{t('settings.mcp.portChanged')}</p> : null}
              <div className="sc-button-row">
                <button className="btn" disabled={mcpBusy} onClick={() => void (mcp.running ? stopMcp() : startMcp(true))}>
                  {mcpBusy ? t('settings.common.processing') : mcp.running ? t('settings.mcp.stop') : t('settings.mcp.start')}
                </button>
                <button className="btn primary" disabled={mcpBusy} onClick={() => void configureCodexMcp()}>{t('settings.mcp.configureCodex')}</button>
              </div>
              <p className="sc-note">{t('settings.mcp.configureCodexDescription')}</p>
              {codexConfiguredPath ? <p className="sc-note">{t('settings.mcp.configured')}<span className="mono">{codexConfiguredPath}</span></p> : null}
              <p className="sc-note">{t('settings.mcp.approvalNote')}</p>
            </SettingsCard>
            <SettingsCard icon={Shield} title={t('settings.mcp.folderTitle')} description={t('settings.mcp.folderHint')}>
              {accounts.filter(account => account.enabled && !account.hidden).map(account => {
                const accountFolders = folders.filter(folder => folder.accountId === account.id)
                const restricted = local.agentFolders?.[account.id]
                const allowed = restricted === undefined ? accountFolders.map(folder => folder.path) : restricted
                return <details className="agent-folder-group" key={account.id}>
                  <summary><b>{account.email}</b><span>{restricted === undefined ? t('settings.mcp.allFolders') : t('settings.mcp.allowedFolders', { count: allowed.length, total: accountFolders.length })}</span></summary>
                  <div className="agent-folder-actions">
                    <button className="btn" onClick={() => applyNested('agentFolders', { [account.id]: accountFolders.map(folder => folder.path) })}>{t('settings.mcp.selectAll')}</button>
                    <button className="btn" onClick={() => applyNested('agentFolders', { [account.id]: [] })}>{t('settings.mcp.selectNone')}</button>
                  </div>
                  <div className="agent-folder-options">
                    {accountFolders.map(folder => <label key={folder.path}>
                      <input type="checkbox" checked={allowed.includes(folder.path) || allowed.includes('*')}
                        onChange={event => applyNested('agentFolders', {
                          [account.id]: event.target.checked
                            ? [...new Set([...allowed.filter(path => path !== '*'), folder.path])]
                            : allowed.filter(path => path !== '*' && path !== folder.path)
                        })} />
                      <span>{folder.name}</span>
                    </label>)}
                  </div>
                </details>
              })}
            </SettingsCard>
            <SettingsCard icon={Undo2} title={t('settings.mcp.activityTitle')} description={t('settings.mcp.activityHint')}>
              {agentActivity.length ? <div className="agent-activity-list">
                {agentActivity.slice(0, 30).map(item => <div className="agent-activity-row" key={item.id}>
                  <span className="agent-activity-icon"><Undo2 size={13}/></span>
                  <div><b>{item.tool} · {item.count}</b><span>{new Date(item.time).toLocaleString()} · {item.summary}</span></div>
                  {item.undoable ? <button className="btn" onClick={async () => {
                    const result = await window.onemail.undoAgentActivity(item.id)
                    toast(result.ok ? 'success' : 'error', result.message)
                    setAgentActivity(await window.onemail.listAgentActivity())
                  }}><Undo2 size={13}/>{t('settings.mcp.undo')}</button> : <small>{t('settings.mcp.notUndoable')}</small>}
                </div>)}
              </div> : <p className="sc-note">{t('settings.mcp.noActivity')}</p>}
            </SettingsCard>
          </> : null}
        </div>
      </main>
      {pinPromptOpen ? (
        <div className="mini-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setPinPromptOpen(false)
        }}>
          <form className="mini-modal" onSubmit={async (event) => {
            event.preventDefault()
            if (pinValue.length < 4) {
              setPinError(t('settings.general.pinTooShort'))
              return
            }
            try {
              await window.onemail.setPin(pinValue)
              applyNested('general', { appLock: true })
              setPinPromptOpen(false)
              setPinValue('')
              toast('success', t('settings.toast.pinEnabled'))
            } catch (error) {
              setPinError(error instanceof Error ? error.message : String(error))
            }
          }}>
            <h3>{t('settings.general.pinTitle')}</h3>
            <p className="settings-sub">{t('settings.general.pinDescription')}</p>
            <input className="input" type="password" value={pinValue} onChange={(event) => setPinValue(event.target.value)}
              placeholder={t('settings.general.pinPlaceholder')} autoFocus />
            {pinError ? <p className="field-error">{pinError}</p> : null}
            <div className="row" style={{ marginTop: 14 }}>
              <button className="btn primary" type="submit">{t('settings.general.pinSave')}</button>
              <button className="btn" type="button" onClick={() => setPinPromptOpen(false)}>{t('settings.common.cancel')}</button>
            </div>
          </form>
        </div>
      ) : null}
      {removeTarget ? (
        <ConfirmDialog
          title={t('settings.confirm.removeAccountTitle', { email: removeTarget.email })}
          description={t('settings.confirm.removeAccountDescription')}
          confirmLabel={t('settings.confirm.removeAccountConfirm')}
          danger
          onCancel={() => setRemoveTarget(null)}
          onConfirm={confirmRemoveAccount}
        />
      ) : null}
    </div>
  )
}
