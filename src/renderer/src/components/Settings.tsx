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
import type { Account, Contact, LanSyncInfo, LicenseStatus, Rule, ScheduledSend, Settings as SettingsType, Workspace } from '../../../shared/types'
import { useApp } from '../store'
import { Avatar } from './Avatar'
import { BrandMark } from './Brand'
import { cn } from '../utils'
import { ConfirmDialog } from './PromptDialog'
import { WorkspaceLogo, workspaceIconOptions } from './WorkspaceLogo'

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
  if (file.size > 8 * 1024 * 1024) throw new Error('工作区图片不能超过 8 MB')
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
    if (!context) throw new Error('无法处理图片')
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
  const [contacts, setContacts] = useState<Contact[]>([])
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [workspaceDraft, setWorkspaceDraft] = useState<{ id?: string; name: string; color: string; accountIds: string[]; icon?: string; image?: string }>({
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
    setWorkspaceDraft({ name: '', color: '#4b6bfb', accountIds: [], icon: 'briefcase' })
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
      toast('info', '请输入工作区名称')
      return
    }
    const workspace: Workspace = {
      id: workspaceDraft.id ?? crypto.randomUUID(),
      name,
      color: workspaceDraft.color,
      accountIds: workspaceDraft.accountIds,
      icon: workspaceDraft.icon || 'briefcase',
      image: workspaceDraft.image
    }
    await window.onemail.saveWorkspace(workspace)
    const next = await window.onemail.listWorkspaces()
    setWorkspaces(next)
    useApp.setState({ workspaces: next })
    resetWorkspaceDraft()
    toast('success', workspaceDraft.id ? '工作区已更新' : '工作区已创建')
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
      toast('success', `MCP 已启动：${result.url}`)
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
      toast('success', 'MCP 已停止')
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
      toast('success', `已写入 ${result.path}，重启 Codex 后生效`)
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
      name: `渠道 ${local.ai.channels.length + 1}`,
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
      toast('success', `已读取 ${result.models.length} 个模型`)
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
    toast('success', '账户已更新')
  }

  const removeAccount = (account: Account) => setRemoveTarget(account)

  const confirmRemoveAccount = async () => {
    const account = removeTarget
    if (!account) return
    await window.onemail.removeAccount(account.id)
    setRemoveTarget(null)
    toast('success', '账户已移除')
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
              <h3>阅读</h3>
              <SwitchRow title="打开邮件后标为已读" value={local.reading.markReadOnOpen} onChange={value => applyNested('reading',{markReadOnOpen:value})}/>
              <label className="field">标为已读的延迟（毫秒）<input type="number" className="input" min={0} max={30000}
                value={local.reading.markReadDelay} onChange={event => applyNested('reading',{markReadDelay:Math.max(0,Number(event.target.value))})}/></label>
              <SwitchRow title="按对话整理" value={local.reading.conversationView} onChange={value => applyNested('reading',{conversationView:value})}/>
              <label className="field">正文字号 · {local.reading.textSize}px<input type="range" min={12} max={22} value={local.reading.textSize}
                onChange={event => applyNested('reading',{textSize:Number(event.target.value)})}/></label>
              <label className="field">翻译目标语言<input className="input" value={local.reading.translationTarget}
                onChange={event => applyNested('reading',{translationTarget:event.target.value})}/></label>
            </>}
            {tab === 'general' ? (
              <>
                <h3>通用</h3>
                <p className="settings-sub">启动、窗口和语言。</p>
                <SwitchRow title="开机启动" value={local.general.launchAtLogin} onChange={(value) => applyNested('general', { launchAtLogin: value })} />
                <SwitchRow title="应用锁" description="打开时需要用 PIN 解锁。" value={local.general.appLock} onChange={async (value) => {
                  if (value) {
                    setPinError('')
                    setPinValue('')
                    setPinPromptOpen(true)
                  } else {
                    await window.onemail.setPin(null)
                    applyNested('general', { appLock: false })
                  }
                }} />
                <SwitchRow title="最小化到托盘" description="关闭窗口时继续在后台收取邮件。" value={local.general.closeToTray} onChange={(value) => applyNested('general', { closeToTray: value })} />
                <SwitchRow title="检查更新" value={local.general.checkUpdates} onChange={(value) => applyNested('general', { checkUpdates: value })} />
                <div className="field" style={{ marginTop: 16 }}>
                  <label>语言</label>
                  <select className="select" value={local.general.language} onChange={(event) => applyNested('general', { language: event.target.value as 'zh-CN' | 'en' })}>
                    <option value="zh-CN">简体中文</option>
                    <option value="en">English</option>
                  </select>
                </div>
                <div className="divider" />
                <div className="row">
                  <button className="btn" onClick={async () => {
                    const file = await window.onemail.exportData()
                    if (file) toast('success', `已导出到 ${file}`)
                  }}><Database size={14} /> 导出数据</button>
                  <button className="btn" onClick={async () => {
                    const result = await window.onemail.importData()
                    toast('success', `已导入 ${result.accounts} 个账户`)
                  }}><Database size={14} /> 导入数据</button>
                </div>
              </>
            ) : null}

            {tab === 'license' ? (
              <>
                <h3>授权</h3>
                <p className="settings-sub">onemail 使用 Polar 授权。激活后授权码只保存在本机。</p>
                <div className="account-card">
                  <CreditCard size={18} className="faint" />
                  <div className="meta">
                    <b>{license?.active ? '已激活' : '未激活'}</b>
                    <span>{license?.message ?? '正在检查…'}{license?.customerEmail ? ` · ${license.customerEmail}` : ''}</span>
                  </div>
                  <button className="btn" onClick={async () => {
                    const status = await window.onemail.licenseStatus()
                    setLicense(status)
                    toast(status.active ? 'success' : 'info', status.message)
                  }}>验证</button>
                </div>
                <div className="field" style={{ marginTop: 14 }}>
                  <label>授权码</label>
                  <div className="row">
                    <input className="input" value={licenseKey} onChange={(event) => setLicenseKey(event.target.value)} placeholder="粘贴 Polar 授权码" />
                    <button className="btn primary" onClick={async () => {
                      try {
                        const status = await window.onemail.activateLicense(licenseKey)
                        setLicense(status)
                        setLicenseKey('')
                        toast('success', status.message)
                      } catch (error) {
                        toast('error', error instanceof Error ? error.message : String(error))
                      }
                    }}>激活</button>
                  </div>
                </div>
                {license?.active ? (
                  <button className="btn danger" onClick={async () => {
                    const status = await window.onemail.deactivateLicense()
                    setLicense(status)
                    toast('success', status.message)
                  }}>停用并移除授权</button>
                ) : null}
                <div className="banner" style={{ marginTop: 16 }}>
                  <span>购买地址：</span>
                  <button onClick={() => void window.onemail.openExternal('https://buy.polar.sh/polar_cl_ubo4PcUplbaIja7JmciQkQ76JqDb0aIDBsi5S0l9XlW')}>打开 Polar 结账页</button>
                </div>
              </>
            ) : null}

            {tab === 'transfer' ? (
              <>
                <h3>迁移</h3>
                <p className="settings-sub">把账户、密码、标签、设置、规则、日历和备忘录加密导出到另一台 Windows 电脑。</p>
                <button className="btn primary" onClick={async () => {
                  const result = await window.onemail.createTransfer()
                  setTransfer(result)
                  toast('success', '迁移包已生成')
                }}><Database size={14} /> 生成迁移包</button>
                {transfer ? (
                  <>
                    <div className="field" style={{ marginTop: 14 }}>
                      <label>迁移码</label>
                      <div className="row">
                        <input className="input mono" value={transfer.code} readOnly />
                        <button className="btn" onClick={() => void navigator.clipboard.writeText(transfer.code)}>复制</button>
                      </div>
                    </div>
                    <div className="field">
                      <label>迁移数据（复制到另一台电脑）</label>
                      <textarea className="textarea mono" value={transfer.payload} readOnly style={{ minHeight: 140, fontSize: 10 }} />
                    </div>
                  </>
                ) : null}
                <div className="divider" />
                <h4 style={{ margin: '0 0 8px' }}>导入</h4>
                <input className="input" id="transfer-code" placeholder="迁移码" />
                <textarea className="textarea mono" id="transfer-payload" placeholder="迁移数据" style={{ marginTop: 8, minHeight: 120, fontSize: 10 }} />
                <button className="btn primary" style={{ marginTop: 10 }} onClick={async () => {
                  const code = (document.getElementById('transfer-code') as HTMLInputElement)?.value ?? ''
                  const payload = (document.getElementById('transfer-payload') as HTMLTextAreaElement)?.value ?? ''
                  try {
                    const result = await window.onemail.importTransfer(code, payload)
                    toast('success', `已导入 ${result.accounts} 个账户`)
                  } catch (error) {
                    toast('error', error instanceof Error ? error.message : String(error))
                  }
                }}>导入迁移包</button>
              </>
            ) : null}

            {tab === 'scheduled' ? (
              <>
                <h3>定时发送</h3>
                <p className="settings-sub">邮件会保存在本机，到时间后由 onemail 发送。</p>
                {scheduled.length === 0 ? <p className="muted">没有待发送的邮件。</p> : null}
                {scheduled.map((item) => (
                  <div className="account-card" key={item.id}>
                    <div className="meta">
                      <b>{item.subject || '（无主题）'}</b>
                      <span>{item.to.map((address) => address.email).join(', ')} · {new Date(item.sendAt).toLocaleString('zh-CN')}</span>
                    </div>
                    <button className="icon-button" onClick={async () => {
                      await window.onemail.cancelScheduled(item.id)
                      setScheduled(await window.onemail.listScheduled())
                      toast('success', '已取消')
                    }}><Trash2 size={14} /></button>
                  </div>
                ))}
              </>
            ) : null}

            {tab === 'workspaces' ? (
              <>
                <h3>工作区</h3>
                <p className="settings-sub">工作区只显示其账户的邮件；其他账户仍会在后台静默收取。</p>
                {workspaces.map((workspace) => {
                  const workspaceAccounts = accounts.filter((account) => workspace.accountIds.includes(account.id))
                  return (
                    <div className={cn('account-card', workspaceDraft.id === workspace.id && 'editing')} key={workspace.id}>
                      <WorkspaceLogo workspace={workspace} size={36} />
                      <div className="meta">
                        <b>{workspace.name}</b>
                        <span>
                          {workspace.accountIds.length} 个账户
                          {workspaceAccounts.length ? ` · ${workspaceAccounts.map((account) => account.displayName || account.email).join('、')}` : ''}
                        </span>
                      </div>
                      <button
                        className="icon-button"
                        title="编辑工作区"
                        onClick={() => setWorkspaceDraft({
                          id: workspace.id,
                          name: workspace.name,
                          color: workspace.color,
                          accountIds: [...workspace.accountIds],
                          icon: workspace.icon,
                          image: workspace.image
                        })}
                      >
                        <Pencil size={14} />
                      </button>
                      <button className="icon-button" title="删除工作区" onClick={async () => {
                        await window.onemail.deleteWorkspace(workspace.id)
                        if (workspaceDraft.id === workspace.id) resetWorkspaceDraft()
                        const next = await window.onemail.listWorkspaces()
                        setWorkspaces(next)
                        useApp.setState({ workspaces: next })
                        toast('success', '工作区已删除')
                      }}><Trash2 size={14} /></button>
                    </div>
                  )
                })}
                <div className="banner workspace-editor" style={{ display: 'block' }}>
                  <div className="workspace-editor-head">
                    <b>{workspaceDraft.id ? '编辑工作区' : '新建工作区'}</b>
                    <span>{workspaceDraft.id ? '修改名称、颜色或账户后保存' : '为新工作区选择要显示的账户'}</span>
                  </div>
                  <div className="row" style={{ marginTop: 10 }}>
                    <input
                      className="input"
                      value={workspaceDraft.name}
                      placeholder="工作区名称"
                      onChange={(event) => setWorkspaceDraft((draft) => ({ ...draft, name: event.target.value }))}
                    />
                    <input
                      className="input"
                      type="color"
                      value={workspaceDraft.color}
                      title="工作区颜色"
                      onChange={(event) => setWorkspaceDraft((draft) => ({ ...draft, color: event.target.value }))}
                      style={{ maxWidth: 56, padding: 3 }}
                    />
                  </div>
                  <div className="workspace-logo-editor">
                    <WorkspaceLogo
                      workspace={{
                        id: workspaceDraft.id ?? 'draft',
                        name: workspaceDraft.name || '工作区',
                        color: workspaceDraft.color,
                        accountIds: workspaceDraft.accountIds,
                        icon: workspaceDraft.icon,
                        image: workspaceDraft.image
                      }}
                      size={52}
                    />
                    <div className="workspace-logo-copy">
                      <b>工作区 Logo</b>
                      <span>选择内置图标，或上传自己的方形图片。图片会自动裁切到 128×128。</span>
                    </div>
                  </div>
                  <div className="workspace-icon-grid" role="group" aria-label="选择工作区图标">
                    {workspaceIconOptions.map(({ id, label, Icon }) => (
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
                    ))}
                  </div>
                  <div className="workspace-image-actions">
                    <label className="btn">
                      <ImagePlus size={14}/>上传 Logo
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
                    {workspaceDraft.image ? <button className="btn" onClick={() => setWorkspaceDraft(draft => ({ ...draft, image: undefined }))}>使用内置图标</button> : null}
                  </div>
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
                    )) : <p className="muted">还没有可用账户。</p>}
                  </div>
                  <div className="workspace-editor-actions">
                    <button className="btn primary" disabled={!workspaceDraft.name.trim()} onClick={() => void saveWorkspaceDraft()}>
                      {workspaceDraft.id ? <Check size={14} /> : <Plus size={14} />}
                      {workspaceDraft.id ? '保存修改' : '创建工作区'}
                    </button>
                    {workspaceDraft.id ? <button className="btn" onClick={resetWorkspaceDraft}>取消</button> : null}
                  </div>
                </div>
              </>
            ) : null}

            {tab === 'accounts' ? (
              <>
                <h3>账户</h3>
                <p className="settings-sub">所有账户集中在一个窗口。密码只保存在这台电脑的 Windows 凭据保护中。</p>
                {accounts.map((account) => (
                  <div className="account-card" key={account.id}>
                    <Avatar name={account.displayName} email={account.email} color={account.color} />
                    <input
                      type="color"
                      value={account.color}
                      title="账户颜色"
                      onChange={(event) => void updateAccount(account, { color: event.target.value })}
                      style={{ width: 24, height: 24, border: 0, background: 'transparent', padding: 0 }}
                    />
                    <div className="meta">
                      <b>{account.displayName}</b>
                      <span>{account.email} · {account.sync === 'graph' ? 'Microsoft Graph' : account.sync === 'gmail' ? 'Gmail API' : 'IMAP / SMTP'}</span>
                    </div>
                    <button className="icon-button" title="通知" onClick={() => void updateAccount(account, { notifications: !account.notifications })}>
                      <Bell size={15} className={account.notifications ? '' : 'faint'} />
                    </button>
                    <button className={cn('pill-button', account.enabled && 'primary')} onClick={() => void updateAccount(account, { enabled: !account.enabled })}>
                      {account.enabled ? '启用' : '已关闭'}
                    </button>
                    <button className="icon-button" title="编辑" onClick={() => openAccountForm('edit', account.id)}>
                      <ChevronRight size={16} />
                    </button>
                    <button className="icon-button" title="移除" onClick={() => void removeAccount(account)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
                <button className="btn primary" style={{ marginTop: 10 }} onClick={() => openAccountForm('add')}>
                  <Plus size={15} /> 添加账户
                </button>
              </>
            ) : null}

            {tab === 'notifications' ? (
              <>
                <h3>通知</h3>
                <p className="settings-sub">新邮件到达时，用 Windows 通知提醒你。</p>
                <SwitchRow title="允许通知" value={local.notifications.enabled} onChange={(value) => applyNested('notifications', { enabled: value })} />
                <SwitchRow title="只通知重要联系人" value={local.notifications.onlyVip} onChange={(value) => applyNested('notifications', { onlyVip: value })} />
                <SwitchRow title="显示邮件预览" value={local.notifications.showPreview} onChange={(value) => applyNested('notifications', { showPreview: value })} />
                <SwitchRow title="通知声音" value={local.notifications.sound} onChange={(value) => applyNested('notifications', { sound: value })} />
                <SwitchRow title="未读数徽标" value={local.notifications.badge} onChange={(value) => applyNested('notifications', { badge: value })} />
                <SwitchRow title="浮动邮件面板" description="新邮件到达时在屏幕角落显示，类似原版刘海面板。" value={local.notifications.floatingPanel} onChange={(value) => applyNested('notifications', { floatingPanel: value })} />
                {local.notifications.floatingPanel ? (
                  <div className="field" style={{ marginTop: 10 }}>
                    <label>弹出位置</label>
                    <select
                      className="select"
                      value={local.notifications.floatingPosition}
                      onChange={(event) => applyNested('notifications', { floatingPosition: event.target.value as 'top-right' | 'bottom-right' })}
                    >
                      <option value="top-right">屏幕右上角</option>
                      <option value="bottom-right">屏幕右下角</option>
                    </select>
                  </div>
                ) : null}
                <button className="btn" style={{ marginTop: 10 }} onClick={() => void window.onemail.previewFloatingPanel()}>预览浮动面板</button>
                {accounts.map((account) => (
                  <SwitchRow
                    key={account.id}
                    title={`通知：${account.email}`}
                    value={local.notifications.perAccount[account.id] !== false}
                    onChange={(value) => applyNested('notifications', {
                      perAccount: { ...local.notifications.perAccount, [account.id]: value }
                    })}
                  />
                ))}
                <div className="divider" />
                <div className="switch-row">
                  <div className="switch-copy"><b>免打扰</b><p>在这段时间内不显示通知。</p></div>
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
                <h3>外观</h3>
                <p className="settings-sub">主题、密度和阅读窗格。</p>
                <div className="field">
                  <label>主题</label>
                  <select className="select" value={local.appearance.theme} onChange={(event) => applyNested('appearance', { theme: event.target.value as SettingsType['appearance']['theme'] })}>
                    <option value="system">跟随系统</option>
                    <option value="light">浅色</option>
                    <option value="dark">深色</option>
                  </select>
                </div>
                <div className="field">
                  <label>强调色</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {['#4b6bfb', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4'].map((color) => (
                      <button key={color} style={{ width: 28, height: 28, borderRadius: '50%', background: color, boxShadow: local.appearance.accent === color ? '0 0 0 3px var(--content-bg), 0 0 0 5px ' + color : 'none' }} onClick={() => applyNested('appearance', { accent: color })} />
                    ))}
                  </div>
                </div>
                <div className="field">
                  <label>阅读窗格</label>
                  <select className="select" value={local.appearance.readingPane} onChange={(event) => applyNested('appearance', { readingPane: event.target.value as 'right' | 'bottom' | 'off' })}>
                    <option value="right">右侧</option>
                    <option value="bottom">底部</option>
                    <option value="off">关闭</option>
                  </select>
                </div>
                <div className="field">
                  <label>列表密度</label>
                  <select className="select" aria-label="列表密度" value={local.appearance.density} onChange={(event) => applyNested('appearance', { density: event.target.value as SettingsType['appearance']['density'] })}>
                    <option value="comfortable">舒适</option>
                    <option value="standard">标准</option>
                    <option value="compact">紧凑</option>
                  </select>
                </div>
                <SwitchRow title="显示头像" value={local.appearance.showAvatars} onChange={(value) => applyNested('appearance', { showAvatars: value })} />
                <SwitchRow title="在列表中显示账户颜色" value={local.appearance.accountColorInList} onChange={(value) => applyNested('appearance', { accountColorInList: value })} />
              </>
            ) : null}

            {tab === 'sounds' ? (
              <>
                <h3>声音</h3>
                <p className="settings-sub">新邮件、发送和错误提示音。</p>
                <SwitchRow title="新邮件" value={local.sounds.newMail} onChange={(value) => applyNested('sounds', { newMail: value })} />
                <SwitchRow title="发送成功" value={local.sounds.sent} onChange={(value) => applyNested('sounds', { sent: value })} />
                <SwitchRow title="错误" value={local.sounds.error} onChange={(value) => applyNested('sounds', { error: value })} />
                <div className="field" style={{ marginTop: 16 }}>
                  <label>音量：{Math.round(local.sounds.volume * 100)}%</label>
                  <input type="range" min={0} max={1} step={0.05} value={local.sounds.volume} onChange={(event) => applyNested('sounds', { volume: Number(event.target.value) })} />
                </div>
              </>
            ) : null}

            {tab === 'ai' ? (
              <>
                <h3>AI</h3>
                <p className="settings-sub">可以配置多个渠道。只需填写名称、接口地址和 API Key，模型列表会自动读取。</p>
                <details className="advanced-options" open={!local.ai.channels.length}>
                <summary>渠道与接口 · {local.ai.channels.find(item => item.id === local.ai.activeChannelId)?.name || '添加渠道'}</summary>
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
                            placeholder="渠道名称"
                            onChange={(event) => updateChannel(channel.id, { name: event.target.value })}
                          />
                          <button
                            className={cn('chip-button', active && 'active')}
                            onClick={() => applyNested('ai', { activeChannelId: channel.id })}
                          >
                            {active ? '当前渠道' : '设为当前'}
                          </button>
                          <button className="icon-button" title="删除渠道" onClick={() => removeChannel(channel.id)}>
                            <Trash2 size={15} />
                          </button>
                        </div>
                        <div className="row">
                          <div className="field">
                            <label>接口地址</label>
                            <input
                              className="input"
                              value={channel.baseUrl}
                              placeholder="https://api.openai.com/v1"
                              onChange={(event) => updateChannel(channel.id, { baseUrl: event.target.value })}
                            />
                          </div>
                          <div className="field">
                            <label>API Key</label>
                            <input
                              className="input"
                              type="password"
                              value={channelKeys[channel.id] ?? channel.apiKey}
                              placeholder="留空则沿用已保存的密钥"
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
                            读取模型
                          </button>
                          <span className="faint">{channel.models.length ? `已读取 ${channel.models.length} 个模型` : '尚未读取模型'}</span>
                        </div>
                        {channelErrors[channel.id] ? <div className="field-error">{channelErrors[channel.id]}</div> : null}
                      </div>
                    )
                  })}
                </div>
                <button className="btn" style={{ marginTop: 4 }} onClick={addChannel}>
                  <Plus size={14} /> 添加渠道
                </button>
                </details>
                {local.ai.channels.length ? (
                  <div className="row" style={{ marginTop: 18 }}>
                    {[
                      ['默认模型', 'model'],
                      ['摘要模型', 'summaryModel'],
                      ['起草模型', 'draftModel']
                    ].map(([label, key]) => {
                      const activeChannel = local.ai.channels.find((channel) => channel.id === local.ai.activeChannelId)
                      const value = local.ai[key as 'model' | 'summaryModel' | 'draftModel']
                      const options = activeChannel?.models ?? []
                      const list = value && !options.includes(value) ? [value, ...options] : options
                      return (
                        <div className="field" key={key}>
                          <label>{label}</label>
                          <select
                            className="select"
                            value={value}
                            disabled={!list.length}
                            onChange={(event) => applyNested('ai', { [key]: event.target.value } as Partial<SettingsType['ai']>)}
                          >
                            {list.length ? list.map((model) => <option key={model} value={model}>{model}</option>) : (
                              <option value="">先读取模型</option>
                            )}
                          </select>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="banner" style={{ marginTop: 14 }}>还没有渠道。添加渠道并读取模型后才能使用 AI。</div>
                )}
                <AIOptions ai={local.ai} change={patch => applyNested('ai',patch)}/>
                <SwitchRow title="允许 AI 读取邮件内容" description="关闭时，AI 只能处理你手动输入的文字。" value={local.ai.allowMailContent} onChange={(value) => applyNested('ai', { allowMailContent: value })} />
                <SwitchRow title="只在本地运行" description="仅调用本机回环地址的模型，同时限制外部助手读取邮件。" value={local.ai.localOnly} onChange={(value) => applyNested('ai', { localOnly: value })} />
                <div className="divider" />
                <SwitchRow
                  title="每日简报"
                  description="每天按设定时间整理过去 24 小时的收件箱，最多分析最近 80 封。"
                  value={local.ai.dailyBrief.enabled}
                  onChange={(value) => applyNested('ai', {
                    dailyBrief: { ...local.ai.dailyBrief, enabled: value }
                  })}
                />
                <div className="field">
                  <label>生成时间</label>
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
                  title="智能分类"
                  description="用模型把邮件分到主要、动态、推广、社交等分类；你手动改判的邮件不会被覆盖。"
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
                      toast('success', `已分类 ${result.updated} / ${result.total} 封`)
                    } catch (error) {
                      toast('error', error instanceof Error ? error.message : String(error))
                    }
                  }}
                >
                  <Sparkles size={14} /> 立即分类最近邮件
                </button>
                <button className="btn" style={{ marginTop: 14 }} onClick={async () => {
                  const channels = local.ai.channels.map((channel) => ({
                    ...channel,
                    apiKey: channelKeys[channel.id] ?? channel.apiKey
                  }))
                  await window.onemail.saveSettings({ ...local, ai: { ...local.ai, channels } })
                  const result = await window.onemail.testAI()
                  toast(result.ok ? 'success' : 'error', result.message)
                }}><Sparkles size={14} /> 测试连接</button>
              </>
            ) : null}

            {tab === 'sync' ? (
              <>
                <h3>同步</h3>
                <p className="settings-sub">新邮件通过 IMAP IDLE 即时推送；未建立 IDLE 时每 20 秒检查一次收件箱。完整同步按下方间隔执行。</p>
                <SwitchRow title="启动时同步" value={local.sync.syncOnLaunch} onChange={(value) => applyNested('sync', { syncOnLaunch: value })} />
                <SwitchRow title="IMAP IDLE" description="服务器支持时即时收到新邮件；关闭后仍有 20 秒收件箱检查兜底。" value={local.sync.idle} onChange={(value) => applyNested('sync', { idle: value })} />
                <SwitchRow title="下载附件" description="提前缓存附件，离线也能打开。" value={local.sync.downloadAttachments} onChange={(value) => applyNested('sync', { downloadAttachments: value })} />
                <div className="field" style={{ marginTop: 16 }}>
                  <label>完整同步间隔（秒）</label>
                  <input className="input" type="number" min={30} value={local.sync.intervalSeconds} onChange={(event) => applyNested('sync', { intervalSeconds: Number(event.target.value) })} />
                </div>
                <div className="field">
                  <label>同步最近多少天</label>
                  <input className="input" type="number" min={7} value={local.sync.syncWindowDays} onChange={(event) => applyNested('sync', { syncWindowDays: Number(event.target.value) })} />
                </div>
                <button className="btn" onClick={async () => {
                  await window.onemail.syncAccount()
                  toast('success', '同步完成')
                }}><Cloud size={14} /> 立即同步</button>
                <div className="divider" />
                <h4 style={{ margin: '0 0 6px' }}>设备同步</h4>
                <p className="settings-sub">用一条链接把两台 Windows 电脑配成一组。链接包含本机地址和 AES-GCM 密钥，只在你自己的设备间传递。</p>
                <SwitchRow
                  title="启用设备同步"
                  value={local.sync.lan.enabled}
                  onChange={(value) => {
                    applyNested('sync', { lan: { ...local.sync.lan, enabled: value } })
                    setTimeout(() => void refreshLan(), 180)
                  }}
                />
                <div className="field">
                  <label>本机同步链接</label>
                  <div className="row">
                    <input
                      className="input"
                      readOnly
                      value={lanInfo?.link ?? '正在生成…'}
                      onFocus={(event) => event.currentTarget.select()}
                    />
                    <button className="btn" onClick={async () => {
                      if (!lanInfo) return
                      await navigator.clipboard.writeText(lanInfo.link)
                      toast('success', '同步链接已复制')
                    }}>复制链接</button>
                  </div>
                  <span className="faint" style={{ fontSize: 11 }}>
                    端口 {lanInfo?.port ?? local.sync.lan.port}
                    {lanInfo?.addresses.length ? ` · ${lanInfo.addresses.join(' / ')}` : ''}
                  </span>
                </div>
                <div className="row">
                  <button className="btn" onClick={async () => {
                    const info = await window.onemail.lanSyncRegenerate()
                    setLanInfo(info)
                    toast('success', '已生成新的配对密钥，另一台电脑需要重新加入')
                  }}>重新生成配对密钥</button>
                  <button className="btn" onClick={() => void refreshLan()}>刷新链接</button>
                </div>
                <div className="divider" />
                <h4 style={{ margin: '0 0 6px' }}>加入另一台电脑</h4>
                <p className="settings-sub">在另一台电脑的“设置 → 同步”里复制链接，粘贴到这里。</p>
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
                  }}>加入</button>
                </div>
                <div className="row">
                  <button className="btn" onClick={async () => {
                    const result = await window.onemail.lanSyncPush()
                    toast(result.ok ? 'success' : 'error', result.message)
                  }}>立即推送</button>
                  <button className="btn" onClick={async () => {
                    const result = await window.onemail.lanSyncPull()
                    toast(result.ok ? 'success' : 'error', result.message)
                  }}>立即拉取</button>
                </div>
                <details style={{ marginTop: 14 }}>
                  <summary className="faint" style={{ cursor: 'pointer', fontSize: 11.5 }}>高级：手动地址与端口</summary>
                  <div className="row" style={{ marginTop: 10 }}>
                    <div className="field">
                      <label>本机端口</label>
                      <input className="input" type="number" value={local.sync.lan.port} onChange={(event) => applyNested('sync', { lan: { ...local.sync.lan, port: Number(event.target.value) } })} />
                    </div>
                    <div className="field">
                      <label>配对密钥</label>
                      <input className="input" value={local.sync.lan.code} onChange={(event) => applyNested('sync', { lan: { ...local.sync.lan, code: event.target.value } })} />
                    </div>
                  </div>
                  <div className="field">
                    <label>另一台电脑地址</label>
                    <input className="input" value={local.sync.lan.peerUrl} onChange={(event) => applyNested('sync', { lan: { ...local.sync.lan, peerUrl: event.target.value } })} placeholder="http://192.168.1.20:8766" />
                  </div>
                </details>
              </>
            ) : null}

            {tab === 'signatures' ? (
              <>
                <h3>签名</h3>
                <p className="settings-sub">每个发件地址可以有自己的签名。</p>
                {accounts.map((account) => (
                  <div className="field" key={account.id}>
                    <label>{account.email}</label>
                    <textarea
                      className="textarea"
                      value={local.signatures[account.id] ?? account.signature ?? ''}
                      onChange={(event) => applyNested('signatures', { [account.id]: event.target.value })}
                      placeholder="此账户的签名"
                    />
                  </div>
                ))}
              </>
            ) : null}

            {tab === 'smart-inbox' ? (
              <>
                <h3>智能收件箱</h3>
                <p className="settings-sub">把邮件分到主要、动态、优惠、订阅和收据。</p>
                <SwitchRow title="启用智能收件箱" value={local.smartInbox.enabled} onChange={(value) => applyNested('smartInbox', { enabled: value })} />
                <SwitchRow title="只通知重要联系人" value={local.smartInbox.vipOnlyNotifications} onChange={(value) => applyNested('smartInbox', { vipOnlyNotifications: value })} />
                <div style={{ marginTop: 16 }}>
                  {['primary', 'updates', 'social', 'promotions', 'newsletters', 'receipts', 'forums'].map((category) => (
                    <SwitchRow
                      key={category}
                      title={{ primary: '主要', updates: '动态', social: '社交', promotions: '优惠', newsletters: '订阅', receipts: '收据与提醒', forums: '论坛' }[category] ?? category}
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
                <h3>规则</h3>
                <p className="settings-sub">按发件人、主题、账户、标签或日期自动归档、加标签和通知。</p>
                {rules.map((rule) => (
                  <div className="account-card" key={rule.id}>
                    <div className="meta">
                      <b>{rule.name || '未命名规则'}</b>
                      <span>{rule.conditions.length} 个条件 · {rule.actions.length} 个动作 · {rule.enabled ? '已启用' : '已停用'}</span>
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
                  name: '新规则',
                  enabled: true,
                  match: 'all',
                  conditions: [{ field: 'from', operator: 'contains', value: '' }],
                  actions: [{ type: 'label', value: 'Work' }]
                })}><Plus size={14} /> 新建规则</button>
                {rules.length ? (
                  <button className="btn" style={{ marginLeft: 8 }} onClick={async () => {
                    await window.onemail.applyRules()
                    toast('success', '规则已应用到收件箱')
                  }}>应用到现有邮件</button>
                ) : null}
                {editingRule ? (
                  <div className="banner" style={{ display: 'block', marginTop: 16 }}>
                    <div className="row">
                      <div className="field">
                        <label>规则名称</label>
                        <input className="input" value={editingRule.name} onChange={(event) => setEditingRule({ ...editingRule, name: event.target.value })} />
                      </div>
                      <div className="field" style={{ maxWidth: 150 }}>
                        <label>匹配</label>
                        <select className="select" value={editingRule.match} onChange={(event) => setEditingRule({ ...editingRule, match: event.target.value as 'all' | 'any' })}>
                          <option value="all">全部条件</option>
                          <option value="any">任一条件</option>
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
                          <option value="from">发件人</option>
                          <option value="to">收件人</option>
                          <option value="subject">主题</option>
                          <option value="body">正文</option>
                          <option value="account">账户</option>
                          <option value="hasAttachment">有附件</option>
                          <option value="label">标签</option>
                        </select>
                        <input className="input" value={condition.value} placeholder="值" onChange={(event) => {
                          const conditions = [...editingRule.conditions]
                          conditions[index] = { ...condition, value: event.target.value }
                          setEditingRule({ ...editingRule, conditions })
                        }} />
                        <button className="icon-button" onClick={() => setEditingRule({ ...editingRule, conditions: editingRule.conditions.filter((_, i) => i !== index) })}><X size={14} /></button>
                      </div>
                    ))}
                    <button className="btn" onClick={() => setEditingRule({ ...editingRule, conditions: [...editingRule.conditions, { field: 'subject', operator: 'contains', value: '' }] })}><Plus size={13} /> 条件</button>
                    <div className="row" style={{ marginTop: 10 }}>
                      <select className="select" value={editingRule.actions[0]?.type ?? 'label'} onChange={(event) => setEditingRule({ ...editingRule, actions: [{ ...editingRule.actions[0], type: event.target.value as Rule['actions'][number]['type'] }] })}>
                        <option value="label">加标签</option>
                        <option value="move">移到文件夹</option>
                        <option value="archive">归档</option>
                        <option value="spam">移到垃圾邮件</option>
                        <option value="delete">删除</option>
                        <option value="markRead">标记已读</option>
                        <option value="star">加星标</option>
                        <option value="pin">置顶</option>
                        <option value="notify">通知</option>
                      </select>
                      <input className="input" value={editingRule.actions[0]?.value ?? ''} placeholder="标签名或文件夹" onChange={(event) => setEditingRule({ ...editingRule, actions: [{ ...editingRule.actions[0], value: event.target.value }] })} />
                    </div>
                    <div className="row" style={{ marginTop: 12 }}>
                      <button className="btn" onClick={() => setEditingRule(null)}>取消</button>
                      <button className="btn primary" onClick={async () => {
                        await window.onemail.saveRule(editingRule)
                        setRules(await window.onemail.listRules())
                        setEditingRule(null)
                        toast('success', '规则已保存')
                      }}>保存规则</button>
                    </div>
                  </div>
                ) : null}
              </>
            ) : null}

            {tab === 'folders' ? (
              <>
                <h3>文件夹</h3>
                <p className="settings-sub">IMAP 账户可以在服务器上创建、重命名和删除文件夹。</p>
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
                        <input className="input" id={`folder-name-${account.id}`} placeholder="新文件夹名" />
                        <button className="btn" onClick={async () => {
                          const name = (document.getElementById(`folder-name-${account.id}`) as HTMLInputElement)?.value ?? ''
                          if (!name.trim()) return
                          await window.onemail.createFolder(account.id, name.trim())
                          const next = await window.onemail.listFolders(account.id)
                          useApp.setState({ folders: [...useApp.getState().folders.filter((item) => item.accountId !== account.id), ...next] })
                          toast('success', '文件夹已创建')
                        }}><Plus size={14} /> 创建</button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </>
            ) : null}

            {tab === 'labels' ? (
              <>
                <h3>标签</h3>
                <p className="settings-sub">标签会在支持 IMAP 关键字的服务器上同步；Gmail 使用 onemail/ 前缀。</p>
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
                      <input className="input" id={`label-name-${account.id}`} placeholder="新标签名" />
                      <input className="input" type="color" id={`label-color-${account.id}`} defaultValue="#4b6bfb" style={{ maxWidth: 56, padding: 3 }} />
                      <button className="btn" onClick={async () => {
                        const name = (document.getElementById(`label-name-${account.id}`) as HTMLInputElement)?.value ?? ''
                        const color = (document.getElementById(`label-color-${account.id}`) as HTMLInputElement)?.value ?? '#4b6bfb'
                        if (!name.trim()) return
                        await window.onemail.createLabel(account.id, name.trim(), color)
                        useApp.setState({ labels: await window.onemail.listLabels() })
                      }}><Plus size={14} /> 添加</button>
                    </div>
                  </div>
                ))}
              </>
            ) : null}

            {tab === 'vip' ? (
              <>
                <h3>重要联系人</h3>
                <p className="settings-sub">标为重要的联系人。开启“只通知重要联系人”后，只有他们的新邮件会打扰你。</p>
                {contacts.length === 0 ? <p className="muted">还没有联系人。从邮件右键菜单或下方添加。</p> : null}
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
                    }}>重要</button>
                    <button className="icon-button" onClick={async () => {
                      const next = { ...contact, blocked: !contact.blocked }
                      await window.onemail.saveContact(next)
                      setContacts(await window.onemail.listContacts())
                    }}>{contact.blocked ? '解除' : '屏蔽'}</button>
                    <button className="icon-button" onClick={async () => {
                      await window.onemail.deleteContact(contact.id)
                      setContacts(await window.onemail.listContacts())
                    }}><Trash2 size={14} /></button>
                  </div>
                ))}
                <div className="row" style={{ marginTop: 14 }}>
                  <input className="input" id="vip-name" placeholder="名字" />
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
                  }}><Plus size={14} /> 添加</button>
                </div>
              </>
            ) : null}

            {tab === 'privacy' ? (
              <>
                <h3>隐私</h3>
                <p className="settings-sub">拦截追踪器，控制远程内容和已读回执。</p>
                <SwitchRow title="拦截追踪器" value={local.privacy.blockTrackers} onChange={(value) => applyNested('privacy', { blockTrackers: value })} />
                <SwitchRow title="移除追踪像素" value={local.privacy.stripTrackingPixels} onChange={(value) => applyNested('privacy', { stripTrackingPixels: value })} />
                <SwitchRow title="代理发出的链接" description="把链接改写为可统计点击的地址。" value={local.privacy.proxyLinks} onChange={(value) => applyNested('privacy', { proxyLinks: value })} />
                <SwitchRow title="请求已读回执" value={local.privacy.sendReadReceipts} onChange={(value) => applyNested('privacy', { sendReadReceipts: value })} />
                <div className="field" style={{ marginTop: 16 }}>
                  <label>追踪服务地址</label>
                  <input className="input" value={local.privacy.trackingBaseUrl} onChange={(event) => applyNested('privacy', { trackingBaseUrl: event.target.value })} placeholder="https://your-tracking-host" />
                </div>
              </>
            ) : null}

            {tab === 'shortcuts' ? (
              <>
                <h3>快捷键</h3>
                <p className="settings-sub">和 macOS 版保持一致，使用 Ctrl 代替 ⌘。</p>
                {Object.entries(local.shortcuts).map(([key, value]) => (
                  <div className="switch-row" key={key}>
                    <div className="switch-copy"><b>{{
                      compose: '新建邮件', search: '搜索', sync: '同步', reply: '回复', replyAll: '回复所有人', forward: '转发',
                      archive: '归档', delete: '删除', spam: '移到垃圾邮件', unread: '标记未读', star: '星标', pin: '置顶', settings: '设置'
                    }[key] ?? key}</b></div>
                    <input className="input" style={{ width: 140 }} value={value} onChange={(event) => applyNested('shortcuts', { [key]: event.target.value })} />
                  </div>
                ))}
              </>
            ) : null}

            {tab === 'mcp' ? (
              <>
                <h3>MCP</h3>
                <p className="settings-sub">让 Codex、Claude Code 等代理读取邮件并使用 onemail。</p>
                <SwitchRow title="启用 MCP 服务器" value={local.mcp.enabled} onChange={(value) => void setMcpEnabled(value)} />
                <SwitchRow title="写操作需要批准" value={local.mcp.requireApproval} onChange={(value) => applyNested('mcp', { requireApproval: value })} />
                <SwitchRow title="只读模式" value={local.mcp.readOnly} onChange={(value) => applyNested('mcp', { readOnly: value })} />
                <details className="advanced-options"><summary>高级连接设置</summary>
                <div className="field" style={{ marginTop: 16 }}>
                  <label>端口</label>
                  <input className="input" type="number" value={local.mcp.port} onChange={(event) => applyNested('mcp', { port: Number(event.target.value) })} />
                </div>
                </details>
                <div className="mcp-status">
                  <span className={cn('dot', mcp.running && 'on')} />
                  <b>{mcp.running ? '运行中' : '未运行'}</b>
                  <span className="mono">{mcp.url}</span>
                </div>
                {mcp.running && mcp.port !== local.mcp.port ? (
                  <p className="settings-sub" style={{ margin: '8px 0 0' }}>端口已修改，需停止后重新启动才会生效。</p>
                ) : null}
                <div className="row" style={{ marginTop: 12 }}>
                  <button className="btn" disabled={mcpBusy} onClick={() => void (mcp.running ? stopMcp() : startMcp(true))}>
                    {mcpBusy ? '处理中…' : mcp.running ? '停止 MCP' : '启动 MCP'}
                  </button>
                  <button className="btn primary" disabled={mcpBusy} onClick={() => void configureCodexMcp()}>
                    一键配置到 Codex
                  </button>
                </div>
                <p className="settings-sub" style={{ marginTop: 10 }}>一键配置会启动 MCP，并把 HTTP 端点写入 Codex 的 config.toml，重启 Codex 后生效。</p>
                {codexConfiguredPath ? <p className="settings-sub" style={{ marginTop: -8 }}>已配置：<span className="mono">{codexConfiguredPath}</span></p> : null}
                <p className="settings-sub" style={{ marginTop: 12 }}>发送、删除和批量修改始终需要逐次确认。</p>
              </>
            ) : null}

            {tab === 'oauth' ? (
              <>
                <h3>OAuth</h3>
                <p className="settings-sub">Gmail 和 Microsoft Graph 使用 OAuth 登录。Microsoft 使用设备码登录，不需要本地回调地址；IMAP 账户也可以继续用 App 专用密码。</p>
                <div className="field">
                  <label>Microsoft Client ID</label>
                  <input className="input" value={local.oauth.microsoftClientId} onChange={(event) => applyNested('oauth', { microsoftClientId: event.target.value })} />
                </div>
                <div className="field">
                  <label>Google Client ID</label>
                  <input className="input" value={local.oauth.googleClientId} onChange={(event) => applyNested('oauth', { googleClientId: event.target.value })} />
                </div>
                <div className="row">
                  <div className="field">
                    <label>回调端口</label>
                    <input className="input" type="number" value={local.oauth.redirectPort} onChange={(event) => applyNested('oauth', { redirectPort: Number(event.target.value) })} />
                  </div>
                  <div className="field">
                    <label>Microsoft 租户</label>
                    <input className="input" value={local.oauth.tenant} onChange={(event) => applyNested('oauth', { tenant: event.target.value })} />
                  </div>
                </div>
                <p className="settings-sub">Google 回调地址：<span className="mono">http://127.0.0.1:{local.oauth.redirectPort}/oauth/google</span>。Microsoft 设备码登录不需要回调地址。</p>
              </>
            ) : null}

            {tab === 'about' ? (
              <>
                <h3>关于</h3>
                <p className="settings-sub">onemail · 1.6.2</p>
                <div className="account-card">
                  <BrandMark size={44} />
                  <div className="meta">
                    <b>onemail</b>
                    <span>独立的多账户邮件客户端</span>
                  </div>
                </div>
                <p className="settings-sub" style={{ marginTop: 18 }}>
                  通信层支持 IMAP4rev1、SMTP、Gmail API 和 Microsoft Graph。原生 Windows 通知、托盘、
                  多账户隔离、通讯录、AI 写作与本地凭据保护。
                </p>
                <button className="btn" onClick={async () => {
                  const result = await window.onemail.checkUpdate()
                  setUpdateInfo(result)
                  toast(result.latest && result.latest !== result.current ? 'info' : 'success', result.message)
                }}><Cloud size={14} /> 检查更新</button>
                {updateInfo?.url && /\.exe(\?|$)/i.test(updateInfo.url) && updateInfo.latest !== updateInfo.current ? (
                  <button className="btn primary" style={{ marginLeft: 8 }} onClick={async () => {
                    const result = await window.onemail.downloadUpdate(updateInfo.url!)
                    toast(result.ok ? 'success' : 'error', result.message)
                  }}>下载并安装 {updateInfo.latest}</button>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
        <div className="modal-foot">
          <span className="faint" style={{ fontSize: 11 }}>设置会自动保存</span>
          <span className="spacer" />
          <button className="btn primary" onClick={() => setView('mail')}>完成</button>
        </div>
        {pinPromptOpen ? (
          <div className="mini-modal-backdrop" onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPinPromptOpen(false)
          }}>
            <form className="mini-modal" onSubmit={async (event) => {
              event.preventDefault()
              if (pinValue.length < 4) {
                setPinError('PIN 至少 4 位')
                return
              }
              try {
                await window.onemail.setPin(pinValue)
                applyNested('general', { appLock: true })
                setPinPromptOpen(false)
                setPinValue('')
                toast('success', '应用锁已开启')
              } catch (error) {
                setPinError(error instanceof Error ? error.message : String(error))
              }
            }}>
              <h3>设置应用锁 PIN</h3>
              <p className="settings-sub">打开 onemail 时需要输入这个 PIN。至少 4 位。</p>
              <input
                className="input"
                type="password"
                value={pinValue}
                onChange={(event) => setPinValue(event.target.value)}
                placeholder="输入 PIN"
                autoFocus
              />
              {pinError ? <p className="field-error">{pinError}</p> : null}
              <div className="row" style={{ marginTop: 14 }}>
                <button className="btn primary" type="submit">保存 PIN</button>
                <button className="btn" type="button" onClick={() => setPinPromptOpen(false)}>取消</button>
              </div>
            </form>
          </div>
        ) : null}
        {removeTarget ? (
          <ConfirmDialog
            title={`移除 ${removeTarget.email}？`}
            description="邮件仍会保留在服务器上，本地缓存和账户设置会从 onemail 移除。"
            confirmLabel="移除账户"
            danger
            onCancel={() => setRemoveTarget(null)}
            onConfirm={confirmRemoveAccount}
          />
        ) : null}
      </div>
    </div>
  )
}
