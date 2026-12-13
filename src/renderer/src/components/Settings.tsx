import {
  Bell,
  Bot,
  CalendarClock,
  Check,
  ChevronRight,
  Cloud,
  Columns3,
  CreditCard,
  Database,
  Eye,
  ImagePlus,
  Info,
  Keyboard,
  Mail,
  Monitor,
  Palette,
  Pencil,
  Plug,
  Plus,
  RefreshCw,
  Server,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  Volume2,
  X
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import type { Account, Contact, LanSyncInfo, LicenseStatus, Rule, ScheduledSend, Settings as SettingsType, Workspace } from '../../../shared/types'
import { useApp } from '../store'
import { Avatar } from './Avatar'
import { BrandMark } from './Brand'
import { cn } from '../utils'
import { ConfirmDialog, PromptDialog } from './PromptDialog'
import { WorkspaceLogo, workspaceIconOptions } from './WorkspaceLogo'
import i18n, { applyLanguage } from '../i18n'

import { SettingsNav } from './SettingsNav'
import { AIOptions } from './AIOptions'

function Toggle({ value, onChange }: { value: boolean; onChange: (value: boolean) => void }) {
  return <button className={cn('switch', value && 'on')} onClick={() => onChange(!value)} aria-pressed={value} />
}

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
  return (
    <div className="switch-row">
      <div className="switch-copy">
        <b>{title}</b>
        {description ? <p>{description}</p> : null}
      </div>
      <Toggle value={value} onChange={onChange} />
    </div>
  )
}

async function prepareWorkspaceImage(file: File): Promise<string> {
  if (file.size > 8 * 1024 * 1024) throw new Error(i18n.t('settings.workspaces.imageTooLarge'))
  const source = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = source
    await image.decode()
    const size = 128
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const context = canvas.getContext('2d')
    if (!context) throw new Error(i18n.t('settings.workspaces.imageInvalid'))
    const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight)
    const width = image.naturalWidth * scale
    const height = image.naturalHeight * scale
    context.drawImage(image,(size-width)/2,(size-height)/2,width,height)
    return canvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(source)
  }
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
  const [rules, setRules] = useState<Rule[]>([])
  const [editingRule, setEditingRule] = useState<Rule | null>(null)
  const [rulePromptOpen, setRulePromptOpen] = useState(false)
  const [ruleGenerating, setRuleGenerating] = useState(false)
  const [contacts, setContacts] = useState<Contact[]>([])
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [workspaceDraft, setWorkspaceDraft] = useState<{ id?: string; name: string; color: string; accountIds: string[]; icon?: string; image?: string; description?: string; keywords?: string[]; labelNames?: string[] }>({
    name: '',
    color: '#4b6bfb',
    accountIds: [],
    icon: 'briefcase'
  })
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
    if (!local) return
    document.documentElement.dataset.theme = local.appearance.theme === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : local.appearance.theme
  }, [local?.appearance.theme])

  useEffect(() => {
    if (tab !== 'mcp') return
    void refreshMcp()
    const timer = window.setInterval(() => void refreshMcp(), 4000)
    return () => window.clearInterval(timer)
  }, [tab])

  useEffect(() => {
    void window.onemail.listRules().then(setRules)
    void window.onemail.listContacts().then(setContacts)
    void window.onemail.listWorkspaces().then(setWorkspaces)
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

  const resetWorkspaceDraft = () => {
    setWorkspaceDraft({ name: '', color: '#4b6bfb', accountIds: [], icon: 'briefcase', description: '', keywords: [], labelNames: [] })
  }

  const toggleWorkspaceAccount = (accountId: string) => {
    setWorkspaceDraft((draft) => ({
      ...draft,
      accountIds: draft.accountIds.includes(accountId)
        ? draft.accountIds.filter((id) => id !== accountId)
        : [...draft.accountIds, accountId]
    }))
  }

  const saveWorkspaceDraft = async () => {
    const name = workspaceDraft.name.trim()
    if (!name) {
      toast('info', t('settings.toast.workspaceNameRequired'))
      return
    }
    const workspace: Workspace = {
      id: workspaceDraft.id ?? crypto.randomUUID(),
      name,
      color: workspaceDraft.color,
      accountIds: workspaceDraft.accountIds,
      icon: workspaceDraft.icon || 'briefcase',
      image: workspaceDraft.image,
      description: workspaceDraft.description?.trim(),
      keywords: workspaceDraft.keywords?.map((item) => item.trim()).filter(Boolean),
      labelNames: workspaceDraft.labelNames?.map((item) => item.trim()).filter(Boolean)
    }
    await window.onemail.saveWorkspace(workspace)
    const next = await window.onemail.listWorkspaces()
    setWorkspaces(next)
    useApp.setState({ workspaces: next })
    resetWorkspaceDraft()
    toast('success', t(workspaceDraft.id ? 'settings.toast.workspaceUpdated' : 'settings.toast.workspaceCreated'))
  }

  const generateRule = async (description: string) => {
    setRuleGenerating(true)
    const fallbackActions: Rule['actions'] = []
    const label = description.match(/(?:标签|label)[：:\s]*([^\s，。,.]+)/i)?.[1]
      || (/财务/.test(description) ? '财务' : undefined)
    if (label) fallbackActions.push({ type: 'label', value: label })
    if (/归档|archive/i.test(description)) fallbackActions.push({ type: 'archive' })
    if (/已读|mark.*read/i.test(description)) fallbackActions.push({ type: 'markRead' })
    if (!fallbackActions.length) fallbackActions.push({ type: 'label', value: 'Work' })
    const fallback: Rule = {
      id: crypto.randomUUID(),
      name: description.slice(0, 40),
      enabled: true,
      match: 'all',
      conditions: [{
        field: /发件人|from/i.test(description) && !/发票|invoice|收据|receipt/i.test(description) ? 'from' : 'subject',
        operator: 'contains',
        value: /发票|invoice/i.test(description) ? '发票'
          : /收据|receipt/i.test(description) ? '收据'
            : description.match(/(?:发件人|from)[：:\s]+([^\s，。,.]+)/i)?.[1] || ''
      }],
      actions: fallbackActions
    }
    try {
      const response = await window.onemail.ai({
        kind: 'ask',
        requestId: crypto.randomUUID(),
        instruction: `Convert the user's automation request into one onemail rule. Return only JSON with no id: {"name":"...","enabled":true,"match":"all|any","conditions":[{"field":"from|to|subject|body|account|hasAttachment|label|unread|starred|date","operator":"contains|is|notContains|before|after|isTrue","value":"..."}],"actions":[{"type":"move|label|markRead|star|notify|delete|spam|archive|pin","value":"..."}]}. Use only supported actions. If the request asks to save a file, use a label plus archive. Request: ${description}`
      })
      const data = JSON.parse(response.text.slice(response.text.indexOf('{'), response.text.lastIndexOf('}') + 1)) as Omit<Rule, 'id'>
      setEditingRule({ ...data, id: crypto.randomUUID() })
      toast('success', t('settings.rules.generated'))
    } catch {
      setEditingRule(fallback)
      toast('info', t('settings.rules.generateFallback'))
    } finally {
      setRuleGenerating(false)
      setRulePromptOpen(false)
    }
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

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) setView('mail')
    }}>
      <div className="modal wide" onMouseDown={(event) => event.stopPropagation()}>
        <div className="settings-layout">
          <SettingsNav/>
          <div className="settings-content" key={tab}>
            {tab === 'reading' && <>
              <h3>{t('settings.reading.title')}</h3>
              <SwitchRow title={t('settings.reading.markReadOnOpen')} value={local.reading.markReadOnOpen} onChange={value => applyNested('reading',{markReadOnOpen:value})}/>
              <label className="field">{t('settings.reading.markReadDelay')}<input type="number" className="input" min={0} max={30000}
                value={local.reading.markReadDelay} onChange={event => applyNested('reading',{markReadDelay:Math.max(0,Number(event.target.value))})}/></label>
              <SwitchRow title={t('settings.reading.conversationView')} value={local.reading.conversationView} onChange={value => applyNested('reading',{conversationView:value})}/>
              <label className="field">{t('settings.reading.textSize', { size: local.reading.textSize })}<input type="range" min={12} max={22} value={local.reading.textSize}
                onChange={event => applyNested('reading',{textSize:Number(event.target.value)})}/></label>
              <label className="field">{t('settings.reading.translationTarget')}<input className="input" value={local.reading.translationTarget}
                onChange={event => applyNested('reading',{translationTarget:event.target.value})}/></label>
            </>}
            {tab === 'general' ? (
              <>
                <h3>{t('settings.general.title')}</h3>
                <p className="settings-sub">{t('settings.general.subtitle')}</p>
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
                <label className="field" style={{ marginTop: 16 }}>
                  {t('settings.general.sendUndoSeconds')}
                  <input type="number" className="input" min={0} max={30} value={local.general.sendUndoSeconds}
                    onChange={(event) => applyNested('general', { sendUndoSeconds: Math.max(0, Math.min(30, Number(event.target.value) || 0)) })} />
                  <span className="faint">{t('settings.general.sendUndoSecondsDescription')}</span>
                </label>
                <div className="field" style={{ marginTop: 16 }}>
                  <label>{t('settings.general.language')}</label>
                  <select className="select" value={local.general.language} onChange={(event) => {
                    const language = applyLanguage(event.target.value)
                    applyNested('general', { language })
                  }}>
                    <option value="zh-CN">简体中文</option>
                    <option value="en">English</option>
                  </select>
                </div>
                <div className="divider" />
                <div className="row">
                  <button className="btn" onClick={async () => {
                    const file = await window.onemail.exportData()
                    if (file) toast('success', t('settings.toast.exported', { file }))
                  }}><Database size={14} /> {t('settings.general.exportData')}</button>
                  <button className="btn" onClick={async () => {
                    const result = await window.onemail.importData()
                    toast('success', t('settings.toast.imported', { count: result.accounts }))
                  }}><Database size={14} /> {t('settings.general.importData')}</button>
                </div>
              </>
            ) : null}

            {tab === 'license' ? (
              <>
                <h3>{t('settings.license.title')}</h3>
                <p className="settings-sub">{t('settings.license.subtitle')}</p>
                <div className="account-card">
                  <CreditCard size={18} className="faint" />
                  <div className="meta">
                    <b>{license?.active ? t('settings.license.activated') : t('settings.license.notActivated')}</b>
                    <span>{license?.message ?? t('settings.common.checking')}{license?.customerEmail ? ` · ${license.customerEmail}` : ''}</span>
                  </div>
                  <button className="btn" onClick={async () => {
                    const status = await window.onemail.licenseStatus()
                    setLicense(status)
                    toast(status.active ? 'success' : 'info', status.message)
                  }}>{t('settings.license.verify')}</button>
                </div>
                <div className="field" style={{ marginTop: 14 }}>
                  <label>{t('settings.license.keyLabel')}</label>
                  <div className="row">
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
                </div>
                {license?.active ? (
                  <button className="btn danger" onClick={async () => {
                    const status = await window.onemail.deactivateLicense()
                    setLicense(status)
                    toast('success', status.message)
                  }}>{t('settings.license.deactivate')}</button>
                ) : null}
                <div className="banner" style={{ marginTop: 16 }}>
                  <span>{t('settings.license.purchaseLabel')}</span>
                  <button onClick={() => void window.onemail.openExternal('https://buy.polar.sh/polar_cl_ubo4PcUplbaIja7JmciQkQ76JqDb0aIDBsi5S0l9XlW')}>{t('settings.license.openCheckout')}</button>
                </div>
              </>
            ) : null}

            {tab === 'transfer' ? (
              <>
                <h3>{t('settings.transfer.title')}</h3>
                <p className="settings-sub">{t('settings.transfer.subtitle')}</p>
                <button className="btn primary" onClick={async () => {
                  const result = await window.onemail.createTransfer()
                  setTransfer(result)
                  toast('success', t('settings.toast.transferCreated'))
                }}><Database size={14} /> {t('settings.transfer.createPackage')}</button>
                {transfer ? (
                  <>
                    <div className="field" style={{ marginTop: 14 }}>
                      <label>{t('settings.transfer.code')}</label>
                      <div className="row">
                        <input className="input mono" value={transfer.code} readOnly />
                        <button className="btn" onClick={() => void navigator.clipboard.writeText(transfer.code)}>{t('settings.common.copy')}</button>
                      </div>
                    </div>
                    <div className="field">
                      <label>{t('settings.transfer.payloadLabel')}</label>
                      <textarea className="textarea mono" value={transfer.payload} readOnly style={{ minHeight: 140, fontSize: 10 }} />
                    </div>
                  </>
                ) : null}
                <div className="divider" />
                <h4 style={{ margin: '0 0 8px' }}>{t('settings.transfer.importHeading')}</h4>
                <input className="input" id="transfer-code" placeholder={t('settings.transfer.codePlaceholder')} />
                <textarea className="textarea mono" id="transfer-payload" placeholder={t('settings.transfer.payloadPlaceholder')} style={{ marginTop: 8, minHeight: 120, fontSize: 10 }} />
                <button className="btn primary" style={{ marginTop: 10 }} onClick={async () => {
                  const code = (document.getElementById('transfer-code') as HTMLInputElement)?.value ?? ''
                  const payload = (document.getElementById('transfer-payload') as HTMLTextAreaElement)?.value ?? ''
                  try {
                    const result = await window.onemail.importTransfer(code, payload)
                    toast('success', t('settings.toast.imported', { count: result.accounts }))
                  } catch (error) {
                    toast('error', error instanceof Error ? error.message : String(error))
                  }
                }}>{t('settings.transfer.importPackage')}</button>
              </>
            ) : null}

            {tab === 'scheduled' ? (
              <>
                <h3>{t('settings.scheduled.title')}</h3>
                <p className="settings-sub">{t('settings.scheduled.subtitle')}</p>
                {scheduled.length === 0 ? <p className="muted">{t('settings.scheduled.empty')}</p> : null}
                {scheduled.map((item) => (
                  <div className="account-card" key={item.id}>
                    <div className="meta">
                      <b>{item.subject || t('settings.scheduled.noSubject')}</b>
                      <span>{item.to.map((address) => address.email).join(', ')} · {new Date(item.sendAt).toLocaleString(i18n.language === 'en' ? 'en-US' : 'zh-CN')}</span>
                    </div>
                    <button className="icon-button" onClick={async () => {
                      await window.onemail.cancelScheduled(item.id)
                      setScheduled(await window.onemail.listScheduled())
                      toast('success', t('settings.toast.canceled'))
                    }}><Trash2 size={14} /></button>
                  </div>
                ))}
              </>
            ) : null}

            {tab === 'workspaces' ? (
              <>
                <h3>{t('settings.workspaces.title')}</h3>
                <p className="settings-sub">{t('settings.workspaces.subtitle')}</p>
                {workspaces.map((workspace) => {
                  const workspaceAccounts = accounts.filter((account) => workspace.accountIds.includes(account.id))
                  return (
                    <div className={cn('account-card', workspaceDraft.id === workspace.id && 'editing')} key={workspace.id}>
                      <WorkspaceLogo workspace={workspace} size={36} />
                      <div className="meta">
                        <b>{workspace.name}</b>
                        <span>
                          {t('settings.workspaces.accountCount', { count: workspace.accountIds.length })}
                          {workspaceAccounts.length ? ` · ${workspaceAccounts.map((account) => account.displayName || account.email).join(i18n.language === 'en' ? ', ' : '、')}` : ''}
                        </span>
                      </div>
                      <button
                        className="icon-button"
                        title={t('settings.workspaces.editTitle')}
                        onClick={() => setWorkspaceDraft({
                          id: workspace.id,
                          name: workspace.name,
                          color: workspace.color,
                          accountIds: [...workspace.accountIds],
                          icon: workspace.icon,
                          image: workspace.image,
                          description: workspace.description,
                          keywords: workspace.keywords ?? [],
                          labelNames: workspace.labelNames ?? []
                        })}
                      >
                        <Pencil size={14} />
                      </button>
                      <button className="icon-button" title={t('settings.workspaces.deleteTitle')} onClick={async () => {
                        await window.onemail.deleteWorkspace(workspace.id)
                        if (workspaceDraft.id === workspace.id) resetWorkspaceDraft()
                        const next = await window.onemail.listWorkspaces()
                        setWorkspaces(next)
                        useApp.setState({ workspaces: next })
                        toast('success', t('settings.toast.workspaceDeleted'))
                      }}><Trash2 size={14} /></button>
                    </div>
                  )
                })}
                <div className="banner workspace-editor" style={{ display: 'block' }}>
                  <div className="workspace-editor-head">
                    <b>{t(workspaceDraft.id ? 'settings.workspaces.editHeading' : 'settings.workspaces.newHeading')}</b>
                    <span>{t(workspaceDraft.id ? 'settings.workspaces.editHint' : 'settings.workspaces.newHint')}</span>
                  </div>
                  <div className="row" style={{ marginTop: 10 }}>
                    <input
                      className="input"
                      value={workspaceDraft.name}
                      placeholder={t('settings.workspaces.namePlaceholder')}
                      onChange={(event) => setWorkspaceDraft((draft) => ({ ...draft, name: event.target.value }))}
                    />
                    <input
                      className="input"
                      type="color"
                      value={workspaceDraft.color}
                      title={t('settings.workspaces.colorTitle')}
                      onChange={(event) => setWorkspaceDraft((draft) => ({ ...draft, color: event.target.value }))}
                      style={{ maxWidth: 56, padding: 3 }}
                    />
                  </div>
                  <div className="workspace-logo-editor">
                    <WorkspaceLogo
                      workspace={{
                        id: workspaceDraft.id ?? 'draft',
                        name: workspaceDraft.name || t('settings.workspaces.defaultName'),
                        color: workspaceDraft.color,
                        accountIds: workspaceDraft.accountIds,
                        icon: workspaceDraft.icon,
                        image: workspaceDraft.image
                      }}
                      size={52}
                    />
                    <div className="workspace-logo-copy">
                      <b>{t('settings.workspaces.logoTitle')}</b>
                      <span>{t('settings.workspaces.logoDescription')}</span>
                    </div>
                  </div>
                  <div className="workspace-icon-grid" role="group" aria-label={t('settings.workspaces.chooseIcon')}>
                    {workspaceIconOptions.map(({ id, Icon }) => {
                      const label = t(`settings.workspace.icon.${id}`)
                      return (
                        <button
                          key={id}
                          type="button"
                          className={cn(workspaceDraft.icon === id && !workspaceDraft.image && 'active')}
                          title={label}
                          aria-label={label}
                          onClick={() => setWorkspaceDraft(draft => ({ ...draft, icon: id, image: undefined }))}
                        >
                          <Icon size={17}/><span>{label}</span>
                        </button>
                      )
                    })}
                  </div>
                  <div className="workspace-image-actions">
                    <label className="btn">
                      <ImagePlus size={14}/>{t('settings.workspaces.uploadLogo')}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        hidden
                        onChange={async event => {
                          const file = event.target.files?.[0]
                          event.target.value = ''
                          if (!file) return
                          try {
                            const image = await prepareWorkspaceImage(file)
                            setWorkspaceDraft(draft => ({ ...draft, image }))
                          } catch (error) {
                            toast('error', error instanceof Error ? error.message : String(error))
                          }
                        }}
                      />
                    </label>
                    {workspaceDraft.image ? <button className="btn" onClick={() => setWorkspaceDraft(draft => ({ ...draft, image: undefined }))}>{t('settings.workspaces.useBuiltInIcon')}</button> : null}
                  </div>
                  <label className="field" style={{ marginTop: 10 }}>
                    {t('settings.workspaces.description')}
                    <input className="input" value={workspaceDraft.description ?? ''}
                      placeholder={t('settings.workspaces.descriptionPlaceholder')}
                      onChange={(event) => setWorkspaceDraft((draft) => ({ ...draft, description: event.target.value }))} />
                  </label>
                  <label className="field" style={{ marginTop: 8 }}>
                    {t('settings.workspaces.keywords')}
                    <input className="input" value={(workspaceDraft.keywords ?? []).join(', ')}
                      placeholder={t('settings.workspaces.keywordsPlaceholder')}
                      onChange={(event) => setWorkspaceDraft((draft) => ({ ...draft, keywords: event.target.value.split(/[,，]/), labelNames: draft.labelNames }))} />
                    <span className="faint">{t('settings.workspaces.keywordsHint')}</span>
                  </label>
                  <div style={{ marginTop: 10 }}>
                    {accounts.length ? accounts.map((account) => (
                      <label key={account.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', fontSize: 12.5 }}>
                        <input
                          type="checkbox"
                          checked={workspaceDraft.accountIds.includes(account.id)}
                          onChange={() => toggleWorkspaceAccount(account.id)}
                        />
                        {account.email}
                      </label>
                    )) : <p className="muted">{t('settings.workspaces.noAccounts')}</p>}
                  </div>
                  <div className="workspace-editor-actions">
                    <button className="btn primary" disabled={!workspaceDraft.name.trim()} onClick={() => void saveWorkspaceDraft()}>
                      {workspaceDraft.id ? <Check size={14} /> : <Plus size={14} />}
                      {t(workspaceDraft.id ? 'settings.workspaces.saveChanges' : 'settings.workspaces.createWorkspace')}
                    </button>
                    {workspaceDraft.id ? <button className="btn" onClick={resetWorkspaceDraft}>{t('settings.common.cancel')}</button> : null}
                  </div>
                </div>
              </>
            ) : null}

            {tab === 'accounts' ? (
              <>
                <h3>{t('settings.accounts.title')}</h3>
                <p className="settings-sub">{t('settings.accounts.subtitle')}</p>
                {accounts.map((account) => (
                  <div className="account-card" key={account.id}>
                    <Avatar name={account.displayName} email={account.email} color={account.color} />
                    <input
                      type="color"
                      value={account.color}
                      title={t('settings.accounts.accountColor')}
                      onChange={(event) => void updateAccount(account, { color: event.target.value })}
                      style={{ width: 24, height: 24, border: 0, background: 'transparent', padding: 0 }}
                    />
                    <div className="meta">
                      <b>{account.displayName}</b>
                      <span>{account.email} · {account.sync === 'graph' ? 'Microsoft Graph' : account.sync === 'gmail' ? 'Gmail API' : 'IMAP / SMTP'}</span>
                    </div>
                    <button className="icon-button" title={t('settings.accounts.notifications')} onClick={() => void updateAccount(account, { notifications: !account.notifications })}>
                      <Bell size={15} className={account.notifications ? '' : 'faint'} />
                    </button>
                    <button className={cn('pill-button', account.enabled && 'primary')} onClick={() => void updateAccount(account, { enabled: !account.enabled })}>
                      {account.enabled ? t('settings.accounts.enable') : t('settings.accounts.disabled')}
                    </button>
                    <button className="icon-button" title={t('settings.accounts.edit')} onClick={() => openAccountForm('edit', account.id)}>
                      <ChevronRight size={16} />
                    </button>
                    <button className="icon-button" title={t('settings.accounts.remove')} onClick={() => void removeAccount(account)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
                <button className="btn primary" style={{ marginTop: 10 }} onClick={() => openAccountForm('add')}>
                  <Plus size={15} /> {t('settings.accounts.add')}
                </button>
              </>
            ) : null}

            {tab === 'notifications' ? (
              <>
                <h3>{t('settings.notifications.title')}</h3>
                <p className="settings-sub">{t('settings.notifications.subtitle')}</p>
                <SwitchRow title={t('settings.notifications.allow')} value={local.notifications.enabled} onChange={(value) => applyNested('notifications', { enabled: value })} />
                <SwitchRow title={t('settings.notifications.onlyVip')} value={local.notifications.onlyVip} onChange={(value) => applyNested('notifications', { onlyVip: value })} />
                <SwitchRow title={t('settings.notifications.showPreview')} value={local.notifications.showPreview} onChange={(value) => applyNested('notifications', { showPreview: value })} />
                <SwitchRow title={t('settings.notifications.sound')} value={local.notifications.sound} onChange={(value) => applyNested('notifications', { sound: value })} />
                <SwitchRow title={t('settings.notifications.badge')} value={local.notifications.badge} onChange={(value) => applyNested('notifications', { badge: value })} />
                <SwitchRow title={t('settings.notifications.floatingPanel')} description={t('settings.notifications.floatingPanelDescription')} value={local.notifications.floatingPanel} onChange={(value) => applyNested('notifications', { floatingPanel: value })} />
                {local.notifications.floatingPanel ? (
                  <div className="field" style={{ marginTop: 10 }}>
                    <label>{t('settings.notifications.position')}</label>
                    <select
                      className="select"
                      value={local.notifications.floatingPosition}
                      onChange={(event) => applyNested('notifications', { floatingPosition: event.target.value as 'top-right' | 'bottom-right' })}
                    >
                      <option value="top-right">{t('settings.notifications.positionTopRight')}</option>
                      <option value="bottom-right">{t('settings.notifications.positionBottomRight')}</option>
                    </select>
                  </div>
                ) : null}
                <button className="btn" style={{ marginTop: 10 }} onClick={() => void window.onemail.previewFloatingPanel()}>{t('settings.notifications.preview')}</button>
                {accounts.map((account) => (
                  <SwitchRow
                    key={account.id}
                    title={t('settings.notifications.accountTitle', { email: account.email })}
                    value={local.notifications.perAccount[account.id] !== false}
                    onChange={(value) => applyNested('notifications', {
                      perAccount: { ...local.notifications.perAccount, [account.id]: value }
                    })}
                  />
                ))}
                <div className="divider" />
                <div className="switch-row">
                  <div className="switch-copy"><b>{t('settings.notifications.quietHours')}</b><p>{t('settings.notifications.quietHoursDescription')}</p></div>
                  <Toggle value={local.notifications.quietHours.enabled} onChange={(value) => applyNested('notifications', { quietHours: { ...local.notifications.quietHours, enabled: value } })} />
                </div>
                {local.notifications.quietHours.enabled ? (
                  <div className="row" style={{ marginTop: 10 }}>
                    <input className="input" type="time" value={local.notifications.quietHours.start} onChange={(event) => applyNested('notifications', { quietHours: { ...local.notifications.quietHours, start: event.target.value } })} />
                    <input className="input" type="time" value={local.notifications.quietHours.end} onChange={(event) => applyNested('notifications', { quietHours: { ...local.notifications.quietHours, end: event.target.value } })} />
                  </div>
                ) : null}
              </>
            ) : null}

            {tab === 'appearance' ? (
              <>
                <h3>{t('settings.appearance.title')}</h3>
                <p className="settings-sub">{t('settings.appearance.subtitle')}</p>
                <div className="field">
                  <label>{t('settings.appearance.theme')}</label>
                  <select className="select" value={local.appearance.theme} onChange={(event) => applyNested('appearance', { theme: event.target.value as SettingsType['appearance']['theme'] })}>
                    <option value="system">{t('settings.appearance.themeSystem')}</option>
                    <option value="light">{t('settings.appearance.themeLight')}</option>
                    <option value="dark">{t('settings.appearance.themeDark')}</option>
                  </select>
                </div>
                <div className="field">
                  <label>{t('settings.appearance.accent')}</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {['#4b6bfb', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4'].map((color) => (
                      <button key={color} style={{ width: 28, height: 28, borderRadius: '50%', background: color, boxShadow: local.appearance.accent === color ? '0 0 0 3px var(--content-bg), 0 0 0 5px ' + color : 'none' }} onClick={() => applyNested('appearance', { accent: color })} />
                    ))}
                  </div>
                </div>
                <div className="field">
                  <label>{t('settings.appearance.readingPane')}</label>
                  <select className="select" value={local.appearance.readingPane} onChange={(event) => applyNested('appearance', { readingPane: event.target.value as 'right' | 'bottom' | 'off' })}>
                    <option value="right">{t('settings.appearance.paneRight')}</option>
                    <option value="bottom">{t('settings.appearance.paneBottom')}</option>
                    <option value="off">{t('settings.appearance.paneOff')}</option>
                  </select>
                </div>
                <div className="field">
                  <label>{t('settings.appearance.density')}</label>
                  <select className="select" aria-label={t('settings.appearance.density')} value={local.appearance.density} onChange={(event) => applyNested('appearance', { density: event.target.value as SettingsType['appearance']['density'] })}>
                    <option value="comfortable">{t('settings.appearance.densityComfortable')}</option>
                    <option value="standard">{t('settings.appearance.densityStandard')}</option>
                    <option value="compact">{t('settings.appearance.densityCompact')}</option>
                  </select>
                </div>
                <SwitchRow title={t('settings.appearance.showAvatars')} value={local.appearance.showAvatars} onChange={(value) => applyNested('appearance', { showAvatars: value })} />
                <SwitchRow title={t('settings.appearance.accountColorInList')} value={local.appearance.accountColorInList} onChange={(value) => applyNested('appearance', { accountColorInList: value })} />
              </>
            ) : null}

            {tab === 'sounds' ? (
              <>
                <h3>{t('settings.sounds.title')}</h3>
                <p className="settings-sub">{t('settings.sounds.subtitle')}</p>
                <SwitchRow title={t('settings.sounds.newMail')} value={local.sounds.newMail} onChange={(value) => applyNested('sounds', { newMail: value })} />
                <SwitchRow title={t('settings.sounds.sent')} value={local.sounds.sent} onChange={(value) => applyNested('sounds', { sent: value })} />
                <SwitchRow title={t('settings.sounds.error')} value={local.sounds.error} onChange={(value) => applyNested('sounds', { error: value })} />
                <div className="field" style={{ marginTop: 16 }}>
                  <label>{t('settings.sounds.volume', { value: Math.round(local.sounds.volume * 100) })}</label>
                  <input type="range" min={0} max={1} step={0.05} value={local.sounds.volume} onChange={(event) => applyNested('sounds', { volume: Number(event.target.value) })} />
                </div>
              </>
            ) : null}

            {tab === 'ai' ? (
              <>
                <h3>{t('settings.ai.title')}</h3>
                <p className="settings-sub">{t('settings.ai.subtitle')}</p>
                <details className="advanced-options" open={!local.ai.channels.length}>
                <summary>{t('settings.ai.channelsSummary', { name: local.ai.channels.find(item => item.id === local.ai.activeChannelId)?.name || t('settings.ai.channelFallback') })}</summary>
                <div className="ai-channel-list">
                  {local.ai.channels.map((channel) => {
                    const active = local.ai.activeChannelId === channel.id
                    return (
                      <div className={cn('ai-channel-card', active && 'active')} key={channel.id}>
                        <div className="ai-channel-head">
                          <Server size={16} />
                          <input
                            className="input ai-channel-name"
                            value={channel.name}
                            placeholder={t('settings.ai.channelNamePlaceholder')}
                            onChange={(event) => updateChannel(channel.id, { name: event.target.value })}
                          />
                          <button
                            className={cn('chip-button', active && 'active')}
                            onClick={() => applyNested('ai', { activeChannelId: channel.id })}
                          >
                            {active ? t('settings.ai.currentChannel') : t('settings.ai.makeCurrent')}
                          </button>
                          <button className="icon-button" title={t('settings.ai.deleteChannel')} onClick={() => removeChannel(channel.id)}>
                            <Trash2 size={15} />
                          </button>
                        </div>
                        <div className="row">
                          <div className="field">
                            <label>{t('settings.ai.baseUrl')}</label>
                            <input
                              className="input"
                              value={channel.baseUrl}
                              placeholder="https://api.openai.com/v1"
                              onChange={(event) => updateChannel(channel.id, { baseUrl: event.target.value })}
                            />
                          </div>
                          <div className="field">
                            <label>{t('settings.ai.apiKey')}</label>
                            <input
                              className="input"
                              type="password"
                              value={channelKeys[channel.id] ?? channel.apiKey}
                              placeholder={t('settings.ai.apiKeyPlaceholder')}
                              onChange={(event) => setChannelKeys((current) => ({ ...current, [channel.id]: event.target.value }))}
                              onBlur={() => {
                                const key = channelKeys[channel.id]
                                if (key !== undefined) updateChannel(channel.id, { apiKey: key })
                              }}
                            />
                          </div>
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
                    )
                  })}
                </div>
                <button className="btn" style={{ marginTop: 4 }} onClick={addChannel}>
                  <Plus size={14} /> {t('settings.ai.addChannel')}
                </button>
                </details>
                {local.ai.channels.length ? (
                  <div className="row" style={{ marginTop: 18 }}>
                    {[
                      ['settings.ai.defaultModel', 'model'],
                      ['settings.ai.summaryModel', 'summaryModel'],
                      ['settings.ai.draftModel', 'draftModel']
                    ].map(([label, key]) => {
                      const activeChannel = local.ai.channels.find((channel) => channel.id === local.ai.activeChannelId)
                      const value = local.ai[key as 'model' | 'summaryModel' | 'draftModel']
                      const options = activeChannel?.models ?? []
                      const list = value && !options.includes(value) ? [value, ...options] : options
                      return (
                        <div className="field" key={key}>
                          <label>{t(label)}</label>
                          <select
                            className="select"
                            value={value}
                            disabled={!list.length}
                            onChange={(event) => applyNested('ai', { [key]: event.target.value } as Partial<SettingsType['ai']>)}
                          >
                            {list.length ? list.map((model) => <option key={model} value={model}>{model}</option>) : (
                              <option value="">{t('settings.ai.loadModelsFirst')}</option>
                            )}
                          </select>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="banner" style={{ marginTop: 14 }}>{t('settings.ai.noChannels')}</div>
                )}
                <AIOptions ai={local.ai} change={patch => applyNested('ai',patch)}/>
                <SwitchRow title={t('settings.ai.allowMailContent')} description={t('settings.ai.allowMailContentDescription')} value={local.ai.allowMailContent} onChange={(value) => applyNested('ai', { allowMailContent: value })} />
                <SwitchRow title={t('settings.ai.localOnly')} description={t('settings.ai.localOnlyDescription')} value={local.ai.localOnly} onChange={(value) => applyNested('ai', { localOnly: value })} />
                <div className="divider" />
                <SwitchRow
                  title={t('settings.ai.dailyBrief')}
                  description={t('settings.ai.dailyBriefDescription')}
                  value={local.ai.dailyBrief.enabled}
                  onChange={(value) => applyNested('ai', {
                    dailyBrief: { ...local.ai.dailyBrief, enabled: value }
                  })}
                />
                <div className="field">
                  <label>{t('settings.ai.briefTime')}</label>
                  <input
                    className="input"
                    type="time"
                    value={local.ai.dailyBrief.time}
                    disabled={!local.ai.dailyBrief.enabled}
                    onChange={(event) => applyNested('ai', {
                      dailyBrief: { ...local.ai.dailyBrief, time: event.target.value }
                    })}
                  />
                </div>
                <SwitchRow
                  title={t('settings.ai.smartCategory')}
                  description={t('settings.ai.smartCategoryDescription')}
                  value={local.ai.smartCategory.enabled}
                  onChange={(value) => applyNested('ai', {
                    smartCategory: { enabled: value }
                  })}
                />
                <button
                  className="btn"
                  disabled={!local.ai.smartCategory.enabled}
                  onClick={async () => {
                    try {
                      const result = await window.onemail.classifyMail(40)
                      toast('success', t('settings.toast.classified', { updated: result.updated, total: result.total }))
                    } catch (error) {
                      toast('error', error instanceof Error ? error.message : String(error))
                    }
                  }}
                >
                  <Sparkles size={14} /> {t('settings.ai.classifyNow')}
                </button>
                <button className="btn" style={{ marginTop: 14 }} onClick={async () => {
                  const channels = local.ai.channels.map((channel) => ({
                    ...channel,
                    apiKey: channelKeys[channel.id] ?? channel.apiKey
                  }))
                  await window.onemail.saveSettings({ ...local, ai: { ...local.ai, channels } })
                  const result = await window.onemail.testAI()
                  toast(result.ok ? 'success' : 'error', result.message)
                }}><Sparkles size={14} /> {t('settings.ai.testConnection')}</button>
              </>
            ) : null}

            {tab === 'sync' ? (
              <>
                <h3>{t('settings.sync.title')}</h3>
                <p className="settings-sub">{t('settings.sync.subtitle')}</p>
                <SwitchRow title={t('settings.sync.syncOnLaunch')} value={local.sync.syncOnLaunch} onChange={(value) => applyNested('sync', { syncOnLaunch: value })} />
                <SwitchRow title={t('settings.sync.idle')} description={t('settings.sync.idleDescription')} value={local.sync.idle} onChange={(value) => applyNested('sync', { idle: value })} />
                <SwitchRow title={t('settings.sync.downloadAttachments')} description={t('settings.sync.downloadAttachmentsDescription')} value={local.sync.downloadAttachments} onChange={(value) => applyNested('sync', { downloadAttachments: value })} />
                <div className="field" style={{ marginTop: 16 }}>
                  <label>{t('settings.sync.interval')}</label>
                  <input className="input" type="number" min={30} value={local.sync.intervalSeconds} onChange={(event) => applyNested('sync', { intervalSeconds: Number(event.target.value) })} />
                </div>
                <div className="field">
                  <label>{t('settings.sync.windowDays')}</label>
                  <input className="input" type="number" min={7} value={local.sync.syncWindowDays} onChange={(event) => applyNested('sync', { syncWindowDays: Number(event.target.value) })} />
                </div>
                <button className="btn" onClick={async () => {
                  await window.onemail.syncAccount()
                  toast('success', t('settings.toast.synced'))
                }}><Cloud size={14} /> {t('settings.sync.syncNow')}</button>
                <div className="divider" />
                <h4 style={{ margin: '0 0 6px' }}>{t('settings.sync.deviceSync')}</h4>
                <p className="settings-sub">{t('settings.sync.deviceSyncDescription')}</p>
                <SwitchRow
                  title={t('settings.sync.enableDeviceSync')}
                  value={local.sync.lan.enabled}
                  onChange={(value) => {
                    applyNested('sync', { lan: { ...local.sync.lan, enabled: value } })
                    setTimeout(() => void refreshLan(), 180)
                  }}
                />
                <div className="field">
                  <label>{t('settings.sync.localLink')}</label>
                  <div className="row">
                    <input
                      className="input"
                      readOnly
                      value={lanInfo?.link ?? t('settings.common.generating')}
                      onFocus={(event) => event.currentTarget.select()}
                    />
                    <button className="btn" onClick={async () => {
                      if (!lanInfo) return
                      await navigator.clipboard.writeText(lanInfo.link)
                      toast('success', t('settings.toast.linkCopied'))
                    }}>{t('settings.sync.copyLink')}</button>
                  </div>
                  <span className="faint" style={{ fontSize: 11 }}>
                    {t('settings.sync.portInfo', { port: lanInfo?.port ?? local.sync.lan.port })}
                    {lanInfo?.addresses.length ? ` · ${lanInfo.addresses.join(' / ')}` : ''}
                  </span>
                </div>
                <div className="row">
                  <button className="btn" onClick={async () => {
                    const info = await window.onemail.lanSyncRegenerate()
                    setLanInfo(info)
                    toast('success', t('settings.toast.pairKeyRegenerated'))
                  }}>{t('settings.sync.regenerateKey')}</button>
                  <button className="btn" onClick={() => void refreshLan()}>{t('settings.sync.refreshLink')}</button>
                </div>
                <div className="divider" />
                <h4 style={{ margin: '0 0 6px' }}>{t('settings.sync.joinHeading')}</h4>
                <p className="settings-sub">{t('settings.sync.joinDescription')}</p>
                <div className="row">
                  <input
                    className="input"
                    value={joinLink}
                    onChange={(event) => setJoinLink(event.target.value)}
                    placeholder="onemail://sync?host=192.168.1.20&port=8766&key=…"
                  />
                  <button className="btn primary" onClick={async () => {
                    const result = await window.onemail.lanSyncJoin(joinLink)
                    if (result.info) setLanInfo(result.info)
                    toast(result.ok ? 'success' : 'error', result.message)
                    if (result.ok) setJoinLink('')
                  }}>{t('settings.sync.join')}</button>
                </div>
                <div className="row">
                  <button className="btn" onClick={async () => {
                    const result = await window.onemail.lanSyncPush()
                    toast(result.ok ? 'success' : 'error', result.message)
                  }}>{t('settings.sync.pushNow')}</button>
                  <button className="btn" onClick={async () => {
                    const result = await window.onemail.lanSyncPull()
                    toast(result.ok ? 'success' : 'error', result.message)
                  }}>{t('settings.sync.pullNow')}</button>
                </div>
                <details style={{ marginTop: 14 }}>
                  <summary className="faint" style={{ cursor: 'pointer', fontSize: 11.5 }}>{t('settings.sync.advanced')}</summary>
                  <div className="row" style={{ marginTop: 10 }}>
                    <div className="field">
                      <label>{t('settings.sync.localPort')}</label>
                      <input className="input" type="number" value={local.sync.lan.port} onChange={(event) => applyNested('sync', { lan: { ...local.sync.lan, port: Number(event.target.value) } })} />
                    </div>
                    <div className="field">
                      <label>{t('settings.sync.pairKey')}</label>
                      <input className="input" value={local.sync.lan.code} onChange={(event) => applyNested('sync', { lan: { ...local.sync.lan, code: event.target.value } })} />
                    </div>
                  </div>
                  <div className="field">
                    <label>{t('settings.sync.peerAddress')}</label>
                    <input className="input" value={local.sync.lan.peerUrl} onChange={(event) => applyNested('sync', { lan: { ...local.sync.lan, peerUrl: event.target.value } })} placeholder="http://192.168.1.20:8766" />
                  </div>
                </details>
              </>
            ) : null}

            {tab === 'signatures' ? (
              <>
                <h3>{t('settings.signatures.title')}</h3>
                <p className="settings-sub">{t('settings.signatures.subtitle')}</p>
                {accounts.map((account) => (
                  <div className="field" key={account.id}>
                    <label>{account.email}</label>
                    <textarea
                      className="textarea"
                      value={local.signatures[account.id] ?? account.signature ?? ''}
                      onChange={(event) => applyNested('signatures', { [account.id]: event.target.value })}
                      placeholder={t('settings.signatures.placeholder')}
                    />
                  </div>
                ))}
              </>
            ) : null}

            {tab === 'smart-inbox' ? (
              <>
                <h3>{t('settings.smartInbox.title')}</h3>
                <p className="settings-sub">{t('settings.smartInbox.subtitle')}</p>
                <SwitchRow title={t('settings.smartInbox.enabled')} value={local.smartInbox.enabled} onChange={(value) => applyNested('smartInbox', { enabled: value })} />
                <SwitchRow title={t('settings.smartInbox.vipOnly')} value={local.smartInbox.vipOnlyNotifications} onChange={(value) => applyNested('smartInbox', { vipOnlyNotifications: value })} />
                <div style={{ marginTop: 16 }}>
                  {['primary', 'updates', 'social', 'promotions', 'newsletters', 'receipts', 'forums'].map((category) => (
                    <SwitchRow
                      key={category}
                      title={t(`settings.smartInbox.categories.${category}`)}
                      value={local.smartInbox.categories.includes(category)}
                      onChange={(value) => applyNested('smartInbox', {
                        categories: value
                          ? [...local.smartInbox.categories, category]
                          : local.smartInbox.categories.filter((item) => item !== category)
                      })}
                    />
                  ))}
                </div>
              </>
            ) : null}

            {tab === 'rules' ? (
              <>
                <h3>{t('settings.rules.title')}</h3>
                <p className="settings-sub">{t('settings.rules.subtitle')}</p>
                {rules.map((rule) => (
                  <div className="account-card" key={rule.id}>
                    <div className="meta">
                      <b>{rule.name || t('settings.rules.unnamed')}</b>
                      <span>{t('settings.rules.summary', {
                        conditions: t('settings.rules.conditionCount', { count: rule.conditions.length }),
                        actions: t('settings.rules.actionCount', { count: rule.actions.length }),
                        status: rule.enabled ? t('settings.rules.enabled') : t('settings.rules.disabled')
                      })}</span>
                    </div>
                    <button className="icon-button" onClick={() => setEditingRule(rule)}><ChevronRight size={16} /></button>
                    <button className="icon-button" onClick={async () => {
                      await window.onemail.deleteRule(rule.id)
                      setRules(await window.onemail.listRules())
                    }}><Trash2 size={15} /></button>
                  </div>
                ))}
                <button className="btn primary" onClick={() => setEditingRule({
                  id: crypto.randomUUID(),
                  name: t('settings.rules.newRuleName'),
                  enabled: true,
                  match: 'all',
                  conditions: [{ field: 'from', operator: 'contains', value: '' }],
                  actions: [{ type: 'label', value: 'Work' }]
                })}><Plus size={14} /> {t('settings.rules.create')}</button>
                <button className="btn" style={{ marginLeft: 8 }} onClick={() => setRulePromptOpen(true)}>
                  <Sparkles size={14} /> {t('settings.rules.generate')}
                </button>
                {rules.length ? (
                  <button className="btn" style={{ marginLeft: 8 }} onClick={async () => {
                    await window.onemail.applyRules()
                    toast('success', t('settings.toast.rulesApplied'))
                  }}>{t('settings.rules.applyExisting')}</button>
                ) : null}
                {editingRule ? (
                  <div className="banner" style={{ display: 'block', marginTop: 16 }}>
                    <div className="row">
                      <div className="field">
                        <label>{t('settings.rules.name')}</label>
                        <input className="input" value={editingRule.name} onChange={(event) => setEditingRule({ ...editingRule, name: event.target.value })} />
                      </div>
                      <div className="field" style={{ maxWidth: 150 }}>
                        <label>{t('settings.rules.match')}</label>
                        <select className="select" value={editingRule.match} onChange={(event) => setEditingRule({ ...editingRule, match: event.target.value as 'all' | 'any' })}>
                          <option value="all">{t('settings.rules.matchAll')}</option>
                          <option value="any">{t('settings.rules.matchAny')}</option>
                        </select>
                      </div>
                    </div>
                    {editingRule.conditions.map((condition, index) => (
                      <div className="row" key={index} style={{ marginBottom: 8 }}>
                        <select className="select" value={condition.field} onChange={(event) => {
                          const conditions = [...editingRule.conditions]
                          conditions[index] = { ...condition, field: event.target.value as Rule['conditions'][number]['field'] }
                          setEditingRule({ ...editingRule, conditions })
                        }}>
                          <option value="from">{t('settings.rules.field.from')}</option>
                          <option value="to">{t('settings.rules.field.to')}</option>
                          <option value="subject">{t('settings.rules.field.subject')}</option>
                          <option value="body">{t('settings.rules.field.body')}</option>
                          <option value="account">{t('settings.rules.field.account')}</option>
                          <option value="hasAttachment">{t('settings.rules.field.hasAttachment')}</option>
                          <option value="label">{t('settings.rules.field.label')}</option>
                        </select>
                        <input className="input" value={condition.value} placeholder={t('settings.rules.valuePlaceholder')} onChange={(event) => {
                          const conditions = [...editingRule.conditions]
                          conditions[index] = { ...condition, value: event.target.value }
                          setEditingRule({ ...editingRule, conditions })
                        }} />
                        <button className="icon-button" onClick={() => setEditingRule({ ...editingRule, conditions: editingRule.conditions.filter((_, i) => i !== index) })}><X size={14} /></button>
                      </div>
                    ))}
                    <button className="btn" onClick={() => setEditingRule({ ...editingRule, conditions: [...editingRule.conditions, { field: 'subject', operator: 'contains', value: '' }] })}><Plus size={13} /> {t('settings.rules.addCondition')}</button>
                    <div className="row" style={{ marginTop: 10 }}>
                      <select className="select" value={editingRule.actions[0]?.type ?? 'label'} onChange={(event) => setEditingRule({ ...editingRule, actions: [{ ...editingRule.actions[0], type: event.target.value as Rule['actions'][number]['type'] }] })}>
                        <option value="label">{t('settings.rules.action.label')}</option>
                        <option value="move">{t('settings.rules.action.move')}</option>
                        <option value="archive">{t('settings.rules.action.archive')}</option>
                        <option value="spam">{t('settings.rules.action.spam')}</option>
                        <option value="delete">{t('settings.rules.action.delete')}</option>
                        <option value="markRead">{t('settings.rules.action.markRead')}</option>
                        <option value="star">{t('settings.rules.action.star')}</option>
                        <option value="pin">{t('settings.rules.action.pin')}</option>
                        <option value="notify">{t('settings.rules.action.notify')}</option>
                      </select>
                      <input className="input" value={editingRule.actions[0]?.value ?? ''} placeholder={t('settings.rules.actionValuePlaceholder')} onChange={(event) => setEditingRule({ ...editingRule, actions: [{ ...editingRule.actions[0], value: event.target.value }] })} />
                    </div>
                    <div className="row" style={{ marginTop: 12 }}>
                      <button className="btn" onClick={() => setEditingRule(null)}>{t('settings.common.cancel')}</button>
                      <button className="btn primary" onClick={async () => {
                        await window.onemail.saveRule(editingRule)
                        setRules(await window.onemail.listRules())
                        setEditingRule(null)
                        toast('success', t('settings.toast.ruleSaved'))
                      }}>{t('settings.rules.save')}</button>
                    </div>
                  </div>
                ) : null}
                {rulePromptOpen ? (
                  <PromptDialog
                    title={t('settings.rules.generateTitle')}
                    description={t('settings.rules.generateDescription')}
                    placeholder={t('settings.rules.generatePlaceholder')}
                    multiline
                    submitLabel={ruleGenerating ? t('settings.rules.generating') : t('settings.rules.generate')}
                    onCancel={() => setRulePromptOpen(false)}
                    onSubmit={(value) => void generateRule(value)}
                  />
                ) : null}
              </>
            ) : null}

            {tab === 'folders' ? (
              <>
                <h3>{t('settings.folders.title')}</h3>
                <p className="settings-sub">{t('settings.folders.subtitle')}</p>
                {accounts.map((account) => (
                  <div key={account.id} style={{ marginBottom: 18 }}>
                    <div className="account-group-title" style={{ color: 'var(--muted)', paddingLeft: 0 }}>
                      <span className="account-mark" style={{ background: account.color }}>{account.email[0]?.toUpperCase()}</span>
                      {account.email}
                    </div>
                    {folders.filter((folder) => folder.accountId === account.id && folder.kind === 'custom').map((folder) => (
                      <div className="account-card" key={folder.path}>
                        <div className="meta"><b>{folder.name}</b><span>{folder.path}</span></div>
                        <button className="icon-button" onClick={async () => {
                          await window.onemail.deleteFolder(account.id, folder.path)
                          useApp.setState({ folders: useApp.getState().folders.filter((item) => item.path !== folder.path || item.accountId !== account.id) })
                        }}><Trash2 size={14} /></button>
                      </div>
                    ))}
                    {true ? (
                      <div className="row" style={{ marginTop: 8 }}>
                        <input className="input" id={`folder-name-${account.id}`} placeholder={t('settings.folders.newName')} />
                        <button className="btn" onClick={async () => {
                          const name = (document.getElementById(`folder-name-${account.id}`) as HTMLInputElement)?.value ?? ''
                          if (!name.trim()) return
                          await window.onemail.createFolder(account.id, name.trim())
                          const next = await window.onemail.listFolders(account.id)
                          useApp.setState({ folders: [...useApp.getState().folders.filter((item) => item.accountId !== account.id), ...next] })
                          toast('success', t('settings.toast.folderCreated'))
                        }}><Plus size={14} /> {t('settings.folders.create')}</button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </>
            ) : null}

            {tab === 'labels' ? (
              <>
                <h3>{t('settings.labels.title')}</h3>
                <p className="settings-sub">{t('settings.labels.subtitle')}</p>
                {accounts.map((account) => (
                  <div key={account.id} style={{ marginBottom: 18 }}>
                    <div className="account-group-title" style={{ color: 'var(--muted)', paddingLeft: 0 }}>
                      <span className="account-mark" style={{ background: account.color }}>{account.email[0]?.toUpperCase()}</span>
                      {account.email}
                    </div>
                    {labels.filter((label) => label.accountId === account.id).map((label) => (
                      <div className="account-card" key={label.id}>
                        <span className="label-dot" style={{ color: label.color }} />
                        <div className="meta"><b>{label.name}</b><span>{label.serverName}</span></div>
                        <button className="icon-button" onClick={async () => {
                          await window.onemail.deleteLabel(label.id)
                          useApp.setState({ labels: await window.onemail.listLabels() })
                        }}><Trash2 size={14} /></button>
                      </div>
                    ))}
                    <div className="row" style={{ marginTop: 8 }}>
                      <input className="input" id={`label-name-${account.id}`} placeholder={t('settings.labels.newName')} />
                      <input className="input" type="color" id={`label-color-${account.id}`} defaultValue="#4b6bfb" style={{ maxWidth: 56, padding: 3 }} />
                      <button className="btn" onClick={async () => {
                        const name = (document.getElementById(`label-name-${account.id}`) as HTMLInputElement)?.value ?? ''
                        const color = (document.getElementById(`label-color-${account.id}`) as HTMLInputElement)?.value ?? '#4b6bfb'
                        if (!name.trim()) return
                        await window.onemail.createLabel(account.id, name.trim(), color)
                        useApp.setState({ labels: await window.onemail.listLabels() })
                      }}><Plus size={14} /> {t('settings.labels.add')}</button>
                    </div>
                  </div>
                ))}
              </>
            ) : null}

            {tab === 'vip' ? (
              <>
                <h3>{t('settings.vip.title')}</h3>
                <p className="settings-sub">{t('settings.vip.subtitle')}</p>
                {contacts.length === 0 ? <p className="muted">{t('settings.vip.empty')}</p> : null}
                {contacts.map((contact) => (
                  <div className="account-card" key={contact.id}>
                    <Avatar name={contact.name} email={contact.email} />
                    <div className="meta">
                      <b>{contact.name || contact.email}</b>
                      <span>{contact.email}</span>
                    </div>
                    <button className={cn('pill-button', contact.vip && 'primary')} onClick={async () => {
                      const next = { ...contact, vip: !contact.vip }
                      await window.onemail.saveContact(next)
                      setContacts(await window.onemail.listContacts())
                    }}>{t('settings.vip.important')}</button>
                    <button className="icon-button" onClick={async () => {
                      const next = { ...contact, blocked: !contact.blocked }
                      await window.onemail.saveContact(next)
                      setContacts(await window.onemail.listContacts())
                    }}>{contact.blocked ? t('settings.vip.unblock') : t('settings.vip.block')}</button>
                    <button className="icon-button" onClick={async () => {
                      await window.onemail.deleteContact(contact.id)
                      setContacts(await window.onemail.listContacts())
                    }}><Trash2 size={14} /></button>
                  </div>
                ))}
                <div className="row" style={{ marginTop: 14 }}>
                  <input className="input" id="vip-name" placeholder={t('settings.vip.namePlaceholder')} />
                  <input className="input" id="vip-email" placeholder="email@example.com" />
                  <button className="btn" onClick={async () => {
                    const name = (document.getElementById('vip-name') as HTMLInputElement)?.value ?? ''
                    const email = (document.getElementById('vip-email') as HTMLInputElement)?.value ?? ''
                    if (!email.includes('@')) return
                    await window.onemail.saveContact({
                      id: crypto.randomUUID(),
                      name,
                      email,
                      vip: true,
                      blocked: false,
                      messageCount: 0
                    })
                    setContacts(await window.onemail.listContacts())
                  }}><Plus size={14} /> {t('settings.vip.add')}</button>
                </div>
              </>
            ) : null}

            {tab === 'privacy' ? (
              <>
                <h3>{t('settings.privacy.title')}</h3>
                <p className="settings-sub">{t('settings.privacy.subtitle')}</p>
                <SwitchRow title={t('settings.privacy.blockTrackers')} value={local.privacy.blockTrackers} onChange={(value) => applyNested('privacy', { blockTrackers: value })} />
                <SwitchRow title={t('settings.privacy.stripPixels')} value={local.privacy.stripTrackingPixels} onChange={(value) => applyNested('privacy', { stripTrackingPixels: value })} />
                <SwitchRow title={t('settings.privacy.proxyLinks')} description={t('settings.privacy.proxyLinksDescription')} value={local.privacy.proxyLinks} onChange={(value) => applyNested('privacy', { proxyLinks: value })} />
                <SwitchRow title={t('settings.privacy.readReceipts')} value={local.privacy.sendReadReceipts} onChange={(value) => applyNested('privacy', { sendReadReceipts: value })} />
                <div className="field" style={{ marginTop: 16 }}>
                  <label>{t('settings.privacy.trackingBaseUrl')}</label>
                  <input className="input" value={local.privacy.trackingBaseUrl} onChange={(event) => applyNested('privacy', { trackingBaseUrl: event.target.value })} placeholder="https://your-tracking-host" />
                </div>
              </>
            ) : null}

            {tab === 'shortcuts' ? (
              <>
                <h3>{t('settings.shortcuts.title')}</h3>
                <p className="settings-sub">{t('settings.shortcuts.subtitle')}</p>
                {Object.entries(local.shortcuts).map(([key, value]) => (
                  <div className="switch-row" key={key}>
                    <div className="switch-copy"><b>{t(`settings.shortcuts.${key}`, { defaultValue: key })}</b></div>
                    <input className="input" style={{ width: 140 }} value={value} onChange={(event) => applyNested('shortcuts', { [key]: event.target.value })} />
                  </div>
                ))}
              </>
            ) : null}

            {tab === 'mcp' ? (
              <>
                <h3>{t('settings.mcp.title')}</h3>
                <p className="settings-sub">{t('settings.mcp.subtitle')}</p>
                <SwitchRow title={t('settings.mcp.enable')} value={local.mcp.enabled} onChange={(value) => void setMcpEnabled(value)} />
                <SwitchRow title={t('settings.mcp.requireApproval')} value={local.mcp.requireApproval} onChange={(value) => applyNested('mcp', { requireApproval: value })} />
                <SwitchRow title={t('settings.mcp.readOnly')} value={local.mcp.readOnly} onChange={(value) => applyNested('mcp', { readOnly: value })} />
                <details className="advanced-options"><summary>{t('settings.mcp.advanced')}</summary>
                <div className="field" style={{ marginTop: 16 }}>
                  <label>{t('settings.mcp.port')}</label>
                  <input className="input" type="number" value={local.mcp.port} onChange={(event) => applyNested('mcp', { port: Number(event.target.value) })} />
                </div>
                </details>
                <div className="mcp-status">
                  <span className={cn('dot', mcp.running && 'on')} />
                  <b>{mcp.running ? t('settings.mcp.running') : t('settings.mcp.stopped')}</b>
                  <span className="mono">{mcp.url}</span>
                </div>
                {mcp.running && mcp.port !== local.mcp.port ? (
                  <p className="settings-sub" style={{ margin: '8px 0 0' }}>{t('settings.mcp.portChanged')}</p>
                ) : null}
                <div className="row" style={{ marginTop: 12 }}>
                  <button className="btn" disabled={mcpBusy} onClick={() => void (mcp.running ? stopMcp() : startMcp(true))}>
                    {mcpBusy ? t('settings.common.processing') : mcp.running ? t('settings.mcp.stop') : t('settings.mcp.start')}
                  </button>
                  <button className="btn primary" disabled={mcpBusy} onClick={() => void configureCodexMcp()}>
                    {t('settings.mcp.configureCodex')}
                  </button>
                </div>
                <p className="settings-sub" style={{ marginTop: 10 }}>{t('settings.mcp.configureCodexDescription')}</p>
                {codexConfiguredPath ? <p className="settings-sub" style={{ marginTop: -8 }}>{t('settings.mcp.configured')}<span className="mono">{codexConfiguredPath}</span></p> : null}
                <p className="settings-sub" style={{ marginTop: 12 }}>{t('settings.mcp.approvalNote')}</p>
              </>
            ) : null}

            {tab === 'oauth' ? (
              <>
                <h3>{t('settings.oauth.title')}</h3>
                <p className="settings-sub">{t('settings.oauth.subtitle')}</p>
                <div className="field">
                  <label>{t('settings.oauth.microsoftClientId')}</label>
                  <input className="input" value={local.oauth.microsoftClientId} onChange={(event) => applyNested('oauth', { microsoftClientId: event.target.value })} />
                </div>
                <div className="field">
                  <label>{t('settings.oauth.googleClientId')}</label>
                  <input className="input" value={local.oauth.googleClientId} onChange={(event) => applyNested('oauth', { googleClientId: event.target.value })} />
                </div>
                <div className="row">
                  <div className="field">
                    <label>{t('settings.oauth.redirectPort')}</label>
                    <input className="input" type="number" value={local.oauth.redirectPort} onChange={(event) => applyNested('oauth', { redirectPort: Number(event.target.value) })} />
                  </div>
                  <div className="field">
                    <label>{t('settings.oauth.microsoftTenant')}</label>
                    <input className="input" value={local.oauth.tenant} onChange={(event) => applyNested('oauth', { tenant: event.target.value })} />
                  </div>
                </div>
                <p className="settings-sub">
                  <Trans i18nKey="settings.oauth.redirectHint" values={{ url: `http://127.0.0.1:${local.oauth.redirectPort}/oauth/google` }} components={{ code: <span className="mono" /> }} />
                </p>
              </>
            ) : null}

            {tab === 'about' ? (
              <>
                <h3>{t('settings.about.title')}</h3>
                <p className="settings-sub">{t('settings.about.version', { version: '1.6.2' })}</p>
                <div className="account-card">
                  <BrandMark size={44} />
                  <div className="meta">
                    <b>onemail</b>
                    <span>{t('settings.about.tagline')}</span>
                  </div>
                </div>
                <p className="settings-sub" style={{ marginTop: 18 }}>
                  {t('settings.about.description')}
                </p>
                <button className="btn" onClick={async () => {
                  const result = await window.onemail.checkUpdate()
                  setUpdateInfo(result)
                  toast(result.latest && result.latest !== result.current ? 'info' : 'success', result.message)
                }}><Cloud size={14} /> {t('settings.about.checkUpdate')}</button>
                {updateInfo?.url && /\.exe(\?|$)/i.test(updateInfo.url) && updateInfo.latest !== updateInfo.current ? (
                  <button className="btn primary" style={{ marginLeft: 8 }} onClick={async () => {
                    const result = await window.onemail.downloadUpdate(updateInfo.url!)
                    toast(result.ok ? 'success' : 'error', result.message)
                  }}>{t('settings.about.downloadInstall', { version: updateInfo.latest })}</button>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
        <div className="modal-foot">
          <span className="faint" style={{ fontSize: 11 }}>{t('settings.common.autoSaved')}</span>
          <span className="spacer" />
          <button className="btn primary" onClick={() => setView('mail')}>{t('settings.common.done')}</button>
        </div>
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
              <input
                className="input"
                type="password"
                value={pinValue}
                onChange={(event) => setPinValue(event.target.value)}
                placeholder={t('settings.general.pinPlaceholder')}
                autoFocus
              />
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
    </div>
  )
}
