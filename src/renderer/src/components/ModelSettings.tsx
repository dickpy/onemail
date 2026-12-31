import { isMagpieImport, syncMagpie } from '../../../shared/magpie'
import { isNativeLogin, loginProviders, nativeLoginSites, providerModels, type LoginProvider } from '../../../shared/aiProviders'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { SlidersHorizontal, Bot, Check, ChevronDown, Download, Eye, EyeOff, FileText, Layers, Mail, MoreHorizontal, Pencil, PenLine, Plus, RefreshCw, Search, Server, Sparkles, Tags, Trash2, X } from 'lucide-react'
import type { Account, AIChannel, AISettings, ModelRef, ModelRoles } from '../../../shared/types'
import { useApp } from '../store'
import { cn } from '../utils'
import { SettingsCard } from './settings/SettingsUI'
import { ConfirmDialog } from './PromptDialog'
import { AI_PRESETS, inferPresetId } from './aiPresets'
import { AIProviderIcon, ModelIcon } from './AIProviderIcon'

const keyPages: Record<string, string> = {
  deepseek: 'platform.deepseek.com/api_keys', qwen: 'bailian.console.aliyun.com/?tab=model#/api-key',
  openai: 'platform.openai.com/api-keys', anthropic: 'console.anthropic.com/settings/keys',
  gemini: 'aistudio.google.com/apikey', zai: 'z.ai/manage-apikey/apikey-list',
  kimi: 'platform.moonshot.cn/console/api-keys', minimax: 'platform.minimaxi.com/user-center/basic-information/interface-key',
  siliconflow: 'cloud.siliconflow.cn/account/ak', openrouter: 'openrouter.ai/settings/keys',
  doubao: 'console.volcengine.com/ark/region:ark+cn-beijing/apikey', hunyuan: 'console.cloud.tencent.com/hunyuan/api-key',
  wenxin: 'console.bce.baidu.com/qianfan/ais/console/apiKey', spark: 'console.xfyun.cn/',
  stepfun: 'platform.stepfun.com/interface-key', baichuan: 'platform.baichuan-ai.com/console/apikey',
  yi: 'platform.lingyiwanwu.com/apikeys', bigmodel: 'bigmodel.cn/usercenter/proj-mgmt/apikeys',
  groq: 'console.groq.com/keys', mistral: 'console.mistral.ai/api-keys',
  grok: 'console.x.ai/', together: 'api.together.ai/settings/api-keys',
  perplexity: 'www.perplexity.ai/account/api/keys', nvidia: 'build.nvidia.com/',
  'opencode-zen': 'opencode.ai/zen'
}

function KeyLink({ id }: { id?: string }) {
  const { t } = useTranslation()
  const page = id && keyPages[id]
  return <button type="button" className="key-page" onClick={event => {
    const url = String(new FormData(event.currentTarget.form!).get('baseUrl') ?? '').trim()
    if (page) void window.onemail.openExternal('https://' + page)
    else if (/^https?:\/\//i.test(url) && URL.canParse(url)) void window.onemail.openExternal(new URL(url).origin)
    else (event.currentTarget.form?.elements.namedItem('baseUrl') as HTMLInputElement)?.reportValidity()
  }}>{t('settings.ai.getKey')} ↗</button>
}

const roles = {
  model: 'ai.defaultModel',
  summaryModel: 'ai.summaryModel',
  draftModel: 'ai.draftModel',
  classificationModel: 'ai.options.classificationModel',
  analysisModel: 'ai.options.analysisModel'
} as const
const roleIcons = { model: Sparkles, summaryModel: FileText, draftModel: PenLine, classificationModel: Tags, analysisModel: Layers }
type Role = keyof typeof roles
type RefRole = keyof ModelRoles
const roleToRef: Record<Role, RefRole> = {
  model: 'default',
  summaryModel: 'summary',
  draftModel: 'draft',
  classificationModel: 'classification',
  analysisModel: 'analysis'
}

interface ResolvedRole {
  ref?: ModelRef
  inherited?: 'default' | 'summary'
}

function resolveRoles(ai: AISettings): Record<RefRole, ResolvedRole> {
  const explicit = ai.modelRefs ?? {}
  const fallback = ai.channels.find(channel => channel.id === ai.activeChannelId) ?? ai.channels[0]
  const legacy = (model?: string): ModelRef | undefined => {
    if (!model) return undefined
    const owner = ai.channels.find(channel => channel.models.includes(model)) ?? fallback
    return owner ? { channelId: owner.id, model } : undefined
  }
  const def: ResolvedRole = explicit.default ? { ref: explicit.default } : legacy(ai.model || fallback?.models[0]) ? { ref: legacy(ai.model || fallback?.models[0]) } : {}
  const summary: ResolvedRole = explicit.summary ? { ref: explicit.summary } : def.ref ? { ref: def.ref, inherited: 'default' } : {}
  const draft: ResolvedRole = explicit.draft ? { ref: explicit.draft } : def.ref ? { ref: def.ref, inherited: 'default' } : {}
  const classification: ResolvedRole = explicit.classification ? { ref: explicit.classification }
    : explicit.summary ? { ref: explicit.summary, inherited: 'summary' }
      : def.ref ? { ref: def.ref, inherited: 'default' } : {}
  const analysis: ResolvedRole = explicit.analysis ? { ref: explicit.analysis } : def.ref ? { ref: def.ref, inherited: 'default' } : {}
  return { default: def, summary, draft, classification, analysis }
}

export async function fetchMagpieModels() {
  const baseUrl = await window.onemail.localAIEndpoint('magpie')
  const result = await window.onemail.listAIModels({ baseUrl })
  return { baseUrl, models: result.models }
}

export function AddChannel({ add, close, hasMagpie }: { hasMagpie?: boolean; add(channel: AIChannel): void; close(): void }) {
  const { t } = useTranslation()
  const [presetId, setPresetId] = useState('deepseek')
  const [useLogin, setUseLogin] = useState(false)
  const [pending, setPending] = useState<'sync' | 'login' | 'import'>()
  const [endpoint, setEndpoint] = useState('')
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const [showKey, setShowKey] = useState(false)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [confirmChannel, setConfirmChannel] = useState<AIChannel | null>(null)
  const [enterpriseDomain, setEnterpriseDomain] = useState('')
  const preset = AI_PRESETS.find(item => item.id === presetId) ?? AI_PRESETS[0]
  const custom = preset.id === 'custom'
  const provider = loginProviders[preset.id as keyof typeof loginProviders] as LoginProvider | undefined
  const login = useLogin ? provider : undefined
  const nativeLogin = isNativeLogin(login)
  const service = login || preset.id === 'magpie' ? 'magpie' : preset.id === 'ollama' ? 'ollama' : undefined
  useEffect(() => {
    if (!service || nativeLogin) return
    let cancelled = false
    setEndpoint('')
    window.onemail.localAIEndpoint(service).then(url => {
      if (!cancelled) setEndpoint(url)
    }).catch(() => {
      if (!cancelled) setEndpoint(service === 'magpie' ? 'http://127.0.0.1:3425/v1' : 'http://127.0.0.1:11434/v1')
    })
    return () => { cancelled = true }
  }, [service, nativeLogin])
  async function importMagpie() {
    setError('')
    setPending('import')
    try {
      const { baseUrl, models } = await fetchMagpieModels()
      if (!mounted.current) return
      if (!models.length) throw new Error(t('settings.ai.emptyModels'))
      add({ id: crypto.randomUUID(), name: 'Magpie', baseUrl, apiKey: '', models, preset: 'magpie' })
    } catch (reason) {
      if (!mounted.current) return
      const message = reason instanceof Error ? reason.message : String(reason)
      setError(/fetch failed|timeout|timed out/i.test(message) ? t('settings.ai.serviceOffline', { service: 'Magpie' }) : message)
    } finally {
      if (mounted.current) setPending(undefined)
    }
  }
  async function connect(channel: AIChannel, newLogin: boolean, inputs?: Record<string, string>) {
    if (newLogin && (login === 'workbuddy' || login === 'workbuddy-ai') && !inputs?.confirmed) {
      setConfirmChannel(channel)
      return
    }
    setError('')
    setPending(newLogin ? 'login' : 'sync')
    try {
      if (newLogin && login) {
        const signed = await window.onemail.signInAI(login, inputs)
        if (!signed.ok) throw new Error(signed.message || t('settings.ai.loginFailed'))
        if (!mounted.current) return
        setPending('sync')
      }
      const result = await window.onemail.listAIModels({ baseUrl: channel.baseUrl, apiKey: channel.apiKey, loginProvider: login })
      if (!mounted.current) return
      let models = providerModels(result.models, login)
      if (login && !models.length) models = result.models
      if (!models.length) throw new Error(t(login ? 'settings.ai.noLoginModels' : 'settings.ai.emptyModels'))
      add({ ...channel, models })
    } catch (reason) {
      if (!mounted.current) return
      const message = reason instanceof Error ? reason.message : String(reason)
      setError(/fetch failed|timeout|timed out/i.test(message) ? t('settings.ai.serviceOffline', { service: service === 'magpie' ? 'Magpie' : 'Ollama' }) : message)
    } finally {
      if (mounted.current) setPending(undefined)
    }
  }
  const term = query.trim().toLowerCase()
  const visiblePresets = AI_PRESETS.filter(item =>
    !(hasMagpie && item.id === 'magpie') &&
    (!term || `${item.short} ${item.name} ${item.id}`.toLowerCase().includes(term))
  )
  return createPortal(<div className="mini-modal-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget) close()
  }}>
    <form className="mini-modal model-create channel-add" onSubmit={event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      if (pending) return
      let baseUrl = login ? (nativeLoginSites[login] ?? endpoint) : custom || service ? String(data.get('baseUrl') || '').trim() : preset.baseUrl
      if (!URL.canParse(baseUrl) || !/^https?:\/\//i.test(baseUrl)) {
        setError(t('settings.ai.presetUrlRequired'))
        return
      }
      if (service && new URL(baseUrl).pathname === '/') baseUrl = new URL(baseUrl).origin + '/v1'
      const apiKey = String(data.get('apiKey') ?? '').trim()
      const manualModel = custom ? String(data.get('model')).trim() : ''
      if (!login && preset.needsKey && !apiKey) {
        setError(t('settings.ai.presetKeyRequired'))
        return
      }
      const channel: AIChannel = {
        id: crypto.randomUUID(),
        name: String(data.get('name')).trim() || (custom ? new URL(baseUrl).hostname : preset.name),
        baseUrl,
        apiKey,
        models: custom ? (manualModel ? [manualModel] : []) : [...preset.models],
        preset: preset.id,
        loginProvider: login,
        manualModels: manualModel ? [manualModel] : undefined
      }
      if (service) {
        const submitter = (event.nativeEvent as SubmitEvent).submitter
        const inputs = preset.id === 'qwenwork-enterprise' ? { domain: enterpriseDomain.trim() } : undefined
        void connect(channel, submitter?.getAttribute('name') === 'login', inputs)
      } else add(channel)
    }}>
      <header className="channel-add-head">
        <div>
          <h3>{t('settings.ai.addChannel')}</h3>
          <p>{t('settings.ai.addChannelSubtitle')}</p>
        </div>
        <button type="button" className="icon-button channel-add-close" aria-label={t('common.prompt.cancel')} onClick={close}>
          <X size={16} />
        </button>
      </header>
      <div className="channel-add-body">
        <aside className="channel-add-list">
          <label className="model-search provider-search">
            <Search size={15} />
            <input value={query} onChange={event => setQuery(event.target.value)} placeholder={t('settings.ai.searchProvider')} />
          </label>
          <div className="provider-grid" role="radiogroup" aria-label={t('settings.ai.choosePreset')}>
            {visiblePresets.map(item => {
              const selected = item.id === preset.id
              return <button type="button" key={item.id} role="radio" aria-checked={selected} disabled={!!pending} className="provider-tile"
                title={item.name}
                onClick={() => {
                  if (item.id === 'magpie') {
                    void importMagpie()
                    return
                  }
                  setUseLogin(!!item.loginOnly)
                  setPresetId(item.id)
                  setError('')
                  setShowKey(false)
                }}>
                <span className="provider-tile-logo"><AIProviderIcon preset={item.id} size={27} /></span>
                <span className="provider-tile-name">{item.id === 'custom' ? t('settings.ai.presetCustom') : item.short}</span>
                {item.id === 'magpie' && pending === 'import'
                  ? <span className="provider-tile-check"><span className="spinner" /></span>
                  : selected && <span className="provider-tile-check"><Check size={11} /></span>}
              </button>
            })}
            {!visiblePresets.length && <p className="provider-empty">{t('settings.ai.noMatch')}</p>}
          </div>
        </aside>
        <section className="channel-add-panel">
          <div className="channel-picked">
            <AIProviderIcon preset={preset.id} size={44} />
            <div className="channel-picked-copy">
              <b>{custom ? t('settings.ai.presetCustom') : preset.name}</b>
              <span>{login
                ? t('settings.ai.accountLogin')
                : service
                  ? (preset.id === 'magpie' ? 'Magpie' : 'Ollama')
                  : custom
                    ? t('settings.ai.presetCustom')
                    : preset.baseUrl.replace(/^https?:\/\//, '')}</span>
            </div>
          </div>
          {provider && (preset.loginOnly
            ? <div className="model-mode">
                <button type="button" aria-pressed="true">{t('settings.ai.accountLogin')}</button>
              </div>
            : <div className="model-mode">
                <button type="button" disabled={!!pending} aria-pressed={!login} onClick={() => { setUseLogin(false); setError('') }}>API Key</button>
                <button type="button" disabled={!!pending} aria-pressed={!!login} onClick={() => { setUseLogin(true); setError('') }}>{t('settings.ai.accountLogin')}</button>
              </div>)}
          <div className="model-create-fields" key={preset.id + (login || '')}>
            {login && <div className="model-login">
              <p className="sc-note">{t('settings.ai.loginTip', { provider: preset.short })}</p>
              {preset.id === 'qwenwork-enterprise' && <label className="model-login-domain">{t('settings.ai.enterpriseDomain')}
                <input className="input" value={enterpriseDomain} onChange={event => setEnterpriseDomain(event.target.value)}
                  placeholder="your-company.vpc.qwenwork.cn" />
              </label>}
              <button className="btn" name="login" type="submit"
                disabled={!!pending || (!nativeLogin && !endpoint) || (preset.id === 'qwenwork-enterprise' && !enterpriseDomain.trim())}>
                {t(pending === 'login' ? 'settings.ai.loggingIn' : 'settings.ai.newLogin')}
              </button>
            </div>}
            {service && !login && <label>{t('settings.ai.baseUrl')}
              <input className="input" required type="url" name="baseUrl" value={endpoint} disabled={!!pending} onChange={event => setEndpoint(event.target.value)}/>
            </label>}
            {custom && <label>{t('settings.ai.baseUrl')}<input className="input" required type="url" pattern="https?://.+" name="baseUrl" placeholder="https://api.openai.com/v1"/></label>}
            {custom && <label>{t('settings.ai.customModel')}<input className="input" name="model" placeholder="gpt-4o-mini"/></label>}
            {!login && <label>{t('settings.ai.apiKey')}
              <span className="secret-input">
                <input autoFocus className="input" type={showKey ? 'text' : 'password'} name="apiKey" autoComplete="new-password"
                  placeholder={preset.needsKey ? 'sk-...' : t('settings.ai.apiKeyOptional')}/>
                <button type="button" className="secret-toggle" onClick={() => setShowKey(!showKey)}
                  aria-label={showKey ? t('settings.ai.hideKey') : t('settings.ai.showKey')}>
                  {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </span>
            </label>}
            <label>{t('settings.ai.channelNamePlaceholder')}<input className="input" name="name"
              placeholder={custom ? t('settings.ai.autoName') : preset.name}/></label>
          </div>
          {!custom && !service && <div className="provider-endpoint"><span>{t('settings.ai.baseUrl')}</span><code>{preset.baseUrl}</code></div>}
          {!login && (preset.needsKey || custom) && <KeyLink id={preset.id}/>}
          {error && <div role="alert" className="field-error">{error}</div>}
        </section>
      </div>
      <footer className="channel-add-foot">
        <div className="model-toolbar model-create-actions">
          <button type="button" className="btn" data-cancel onClick={close}>{t('common.prompt.cancel')}</button>
          <button className="btn primary" type="submit" disabled={!!pending || (!!service && !nativeLogin && !endpoint)}>
            {pending && <span className="spinner"/>}
            {t(login ? 'settings.ai.useLogin' : service ? 'settings.ai.syncAdd' : 'settings.ai.addActive')}
          </button>
        </div>
      </footer>
    </form>
    {confirmChannel && <ConfirmDialog
      title={t('settings.ai.workbuddyRiskTitle')}
      description={t('settings.ai.workbuddyRisk')}
      confirmLabel={t('settings.ai.workbuddyRiskConfirm')}
      onCancel={() => setConfirmChannel(null)}
      onConfirm={() => {
        const target = confirmChannel
        setConfirmChannel(null)
        void connect(target, true, { confirmed: '1' })
      }}
    />}
  </div>, document.querySelector('.settings-screen') ?? document.querySelector('.account-onboarding') ?? document.body)
}

function ChannelEditDialog({ channel, startOnProfile, save, close }: { channel: AIChannel; startOnProfile: boolean; save(patch: Partial<AIChannel>): void; close(): void }) {
  const { t } = useTranslation()
  const [showProfile, setShowProfile] = useState(startOnProfile && !!channel.models.length)
  const [profiles, setProfiles] = useState(channel.profiles ?? {})
  const [model, setModel] = useState(channel.models[0] ?? '')
  const profile = profiles[model] ?? {}
  const update = (patch: typeof profile) => setProfiles({ ...profiles, [model]: { ...profile, ...patch } })
  const preset = inferPresetId(channel)
  const [showKey, setShowKey] = useState(false)
  const [error, setError] = useState('')
  return <div className="mini-modal-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget) close()
  }}>
    <form className="mini-modal channel-edit" onInvalid={e=>{
      const field = e.target as HTMLElement
      setShowProfile(!!field.closest('.profile-editor'))
    }} onSubmit={event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      const baseUrl = String(data.get('baseUrl')).trim()
      const name = String(data.get('name')).trim()
      const apiKey = String(data.get('apiKey') ?? '').trim()
      if (!/^https?:\/\/.+/.test(baseUrl)) {
        setError(t('settings.ai.presetUrlRequired'))
        return
      }
      const invalid = Object.keys(profiles).find(id => {
        const p = profiles[id]
        return p.context && p.output && p.output >= p.context
      })
      if (invalid) {
        setShowProfile(true)
        setModel(invalid)
        setError(t('settings.ai.invalidLimit'))
        return
      }
      save({ profiles, ...(name ? { name } : {}), baseUrl, ...(apiKey ? { apiKey } : {}) })
    }}>
      <header className="provider-identity">
        <AIProviderIcon preset={preset} size={36}/>
        <div><b>{channel.name || channel.baseUrl}</b><small>{t('settings.ai.modelsLoaded',{ count: channel.models.length })}</small></div>
        <button type="button" className="icon-button" onClick={close} aria-label={t('common.prompt.cancel')}><X size={17}/></button>
      </header>
      {model && <div className="provider-tabs">
        <button type="button" aria-pressed={!showProfile} onClick={()=>setShowProfile(false)}>{t('settings.ai.editChannel')}</button>
        <button type="button" aria-pressed={showProfile} onClick={()=>setShowProfile(true)}>{t('settings.ai.profiles')}</button>
      </div>}
      <div hidden={showProfile}>
      <div className="model-create-fields">
        <label>{t('settings.ai.channelNamePlaceholder')}<input className="input" name="name" defaultValue={channel.name} placeholder={t('settings.ai.channelNamePlaceholder')}/></label>
        <label>{t('settings.ai.baseUrl')}<input className="input" name="baseUrl" type="url" required readOnly={!!channel.loginProvider} defaultValue={channel.baseUrl} placeholder="https://api.openai.com/v1"/></label>
        {!channel.loginProvider && <label>{t('settings.ai.apiKey')}
          <span className="secret-input">
            <input className="input" type={showKey ? 'text' : 'password'} name="apiKey" autoComplete="new-password" placeholder={t('settings.ai.apiKeyPlaceholder')}/>
            <button type="button" className="secret-toggle" onClick={() => setShowKey(!showKey)}
              aria-label={showKey ? t('settings.ai.hideKey') : t('settings.ai.showKey')}>
              {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </span>
        </label>}
      </div>
      {!channel.loginProvider && preset !== 'ollama' && preset !== 'magpie' && <KeyLink id={preset}/>}
      </div>
      {model && <section className="profile-editor" hidden={!showProfile}>
        <div className="provider-identity"><ModelIcon model={model} preset={preset} size={23}/>
        <select className="select" aria-label={t('settings.ai.profiles')} value={model} onChange={e => setModel(e.target.value)}>
          {channel.models.map(id => <option key={id}>{id}</option>)}
        </select>
        </div>
        <small>{t('settings.ai.profileNote')}</small>
        <div className="profile-grid">
          {(['context','output','inputPrice','outputPrice'] as const).map((field,i) =>
            <label key={field}>{t('settings.ai.' + ['contextSize','outputSize','priceIn','priceOut'][i])}
              <input className="input" type="number" placeholder="—" min={i < 2 ? 1 : 0} step={i < 2 ? 1 : 'any'}
                value={profile[field] ?? ''} onChange={e => update({ [field]: e.target.value === '' ? undefined : e.target.valueAsNumber })}/>
            </label>)}
        </div>
        <div className="model-effort">
          <b>{t('settings.ai.defaultThinking')}</b>
          <div className="provider-tabs" role="group" aria-label={t('settings.ai.defaultThinking')}>
            {(['','low','medium','high'] as const).map(v=><button type="button" key={v}
              aria-pressed={(profile.effort ?? '')===v} onClick={()=>update({effort:v || undefined})}>
              {v ? t('workspace.agent.effortShort.' + v) : t('settings.ai.automatic')}
            </button>)}
          </div>
        </div>
        {preset !== 'anthropic' && <label><input type="checkbox" checked={!!profile.nativeEffort} onChange={e => update({nativeEffort:e.target.checked})}/> {t('settings.ai.sendEffort')}</label>}
        <button type="button" className="key-page" onClick={() => setProfiles({...profiles,[model]:{}})}>{t('settings.ai.resetModel')}</button>
      </section>}
      {error && <div role="alert" className="field-error">{error}</div>}
      <div className="model-toolbar model-create-actions">
        <button type="button" className="btn" data-cancel onClick={close}>{t('common.prompt.cancel')}</button>
        <button className="btn primary" type="submit">{t('common.prompt.ok')}</button>
      </div>
    </form>
  </div>
}

type PickerOption =
  | { kind: 'inherit'; key: string; label: string }
  | { kind: 'model'; key: string; channelId: string; model: string }
  | { kind: 'custom'; key: string; channelId: string; model: string }

function ModelPicker({ anchor, title, ai, role, current, select, close }: {
  anchor: HTMLButtonElement
  title: string
  ai: AISettings
  role: RefRole
  current?: ModelRef
  select(ref: ModelRef | null, custom?: boolean): void
  close(): void
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = menu.current
    if (!node) return
    const position = () => {
      const box = anchor.getBoundingClientRect()
      const width = Math.min(Math.max(box.width, 320), window.innerWidth - 24)
      const below = window.innerHeight - box.bottom - 16
      const above = box.top - 16
      const up = below < 290 && above > below
      node.style.width = width + 'px'
      node.style.maxHeight = Math.min(372, up ? above : below) + 'px'
      node.style.left = Math.max(12, box.right - width) + 'px'
      node.style.top = up ? 'auto' : box.bottom + 5 + 'px'
      node.style.bottom = up ? window.innerHeight - box.top + 5 + 'px' : 'auto'
    }
    position()
    node.showPopover()
    node.querySelector('input')?.focus({ preventScroll: true })
    const page = anchor.closest('.settings-page')
    page?.addEventListener('scroll', position)
    window.addEventListener('resize', position)
    return () => {
      page?.removeEventListener('scroll', position)
      window.removeEventListener('resize', position)
    }
  }, [anchor])
  const term = query.trim()
  const lower = term.toLowerCase()
  const inheritLabel = role === 'summary' || role === 'draft' || role === 'analysis'
    ? t('settings.ai.options.followDefault')
    : role === 'classification' ? t('settings.ai.followSummary') : ''
  const explicit = current !== undefined
  const channels = ai.channels.map(channel => {
    const models = [...new Set([...channel.models, ...(channel.manualModels ?? [])])]
      .filter(model => !lower || model.toLowerCase().includes(lower) || channel.name.toLowerCase().includes(lower) || channel.baseUrl.toLowerCase().includes(lower))
    return { channel, models }
  }).filter(group => group.models.length)
  const exactExists = ai.channels.some(channel =>
    [...new Set([...channel.models, ...(channel.manualModels ?? [])])].some(model => model.toLowerCase() === lower)
  )
  const customChannel = ai.channels.find(channel => channel.id === current?.channelId)
    ?? ai.channels.find(channel => channel.models.length) ?? ai.channels[0]
  const showCustom = !!term && !exactExists && !!customChannel
  const showInherit = !!inheritLabel && !term
  const flat: PickerOption[] = [
    ...(showInherit ? [{ kind: 'inherit' as const, key: 'inherit', label: inheritLabel }] : []),
    ...channels.flatMap(group => group.models.map(model => ({ kind: 'model' as const, key: `${group.channel.id}:${model}`, channelId: group.channel.id, model }))),
    ...(showCustom ? [{ kind: 'custom' as const, key: `custom:${term}`, channelId: customChannel.id, model: term }] : [])
  ]
  useEffect(() => { setCursor(0) }, [query])
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('.highlight')?.scrollIntoView({ block: 'nearest' })
  }, [cursor])
  const choose = (option: PickerOption | undefined) => {
    if (!option) return
    if (option.kind === 'inherit') select(null)
    else select({ channelId: option.channelId, model: option.model }, option.kind === 'custom')
  }
  let flatIndex = -1
  return <div ref={menu} className="model-picker" popover="auto" aria-label={title}
    onToggle={event => { if (event.newState === 'closed') close() }}
    onKeyDown={event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        close()
        anchor.focus()
      }
    }}>
      <label className="model-search">
        <Search size={15}/>
        <input autoFocus value={query} placeholder={t('settings.ai.findModel')}
          onChange={event => { setQuery(event.target.value); setCursor(0) }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || !flat.length) return
            if (event.key === 'Enter') {
              event.preventDefault()
              choose(flat[cursor])
            }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              setCursor((cursor + (event.key === 'ArrowDown' ? 1 : -1) + flat.length) % flat.length)
            }
          }}/>
      </label>
      <div className="model-results model-group-results" role="listbox" aria-label={title} ref={list}>
        {showInherit && (() => {
          flatIndex++
          const index = flatIndex
          const active = !explicit && cursor === index
          return <button className={cn('model-group-inherit', active && 'highlight', !explicit && 'selected')}
            onClick={() => choose(flat[index])}>
            <span>{inheritLabel}</span>
            {!explicit && <Check size={15}/>}
          </button>
        })()}
        {channels.map(group => <div key={group.channel.id} className="model-group">
          <div className="model-group-head">
            <AIProviderIcon preset={inferPresetId(group.channel)} size={16}/>
            <span>{group.channel.name || group.channel.baseUrl}</span>
            <small>{t('settings.ai.modelCount', { count: group.models.length })}</small>
          </div>
          {group.models.map(model => {
            flatIndex++
            const index = flatIndex
            const option = flat[index]
            const selected = explicit && current?.channelId === group.channel.id && current?.model === model
            return <button role="option" aria-selected={selected} key={`${group.channel.id}:${model}`} className={cn('model-group-option', cursor === index && 'highlight', selected && 'selected')}
              onClick={() => choose(option)}>
              <ModelIcon model={model} preset={inferPresetId(group.channel)} size={22}/>
              <span className="model-id">{model}</span>
              {selected ? <Check size={15}/> : null}
            </button>
          })}
        </div>)}
        {showCustom && (() => {
          flatIndex++
          const index = flatIndex
          return <button className={cn('model-group-option custom', cursor === index && 'highlight')} onClick={() => choose(flat[index])}>
            <ModelIcon model={term} size={22}/>
            <span>{t('settings.ai.useId', { id: term })}</span>
          </button>
        })()}
        {!flat.length && <p className="sc-note model-picker-empty">{t('settings.ai.pickerEmpty')}</p>}
      </div>
  </div>
}

function AccountChannelPicker({ account, ai, select, close }: {
  account: Account
  ai: AISettings
  select(channelId: string): void
  close(): void
}) {
  const { t } = useTranslation()
  const boundId = ai.accountChannels?.[account.id]
  return <div className="mini-modal-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget) close()
  }}>
    <div className="mini-modal channel-bind-picker" role="dialog" aria-label={t('settings.ai.accountBindingFor', { email: account.email })}>
      <div className="model-toolbar">
        <h3>{t('settings.ai.accountBindingFor', { email: account.email })}</h3>
        <button data-cancel className="icon-button" aria-label={t('common.window.close')} onClick={close}><X size={16}/></button>
      </div>
      <div className="model-results channel-bind-list">
        <button className={cn('channel-bind-option', !boundId && 'selected')} onClick={() => select('')}>
          <span className="channel-bind-icon"><Mail size={16}/></span>
          <span>{t('settings.ai.followDefaultChannel')}</span>
          {!boundId && <Check size={15}/>}
        </button>
        {ai.channels.map(channel => {
          const selected = boundId === channel.id
          return <button key={channel.id} className={cn('channel-bind-option', selected && 'selected')} onClick={() => select(channel.id)}>
            <AIProviderIcon preset={inferPresetId(channel)} size={20}/>
            <span>{channel.name || channel.baseUrl}</span>
            {selected && <Check size={15}/>}
          </button>
        })}
      </div>
    </div>
  </div>
}

function isSynced(channel: AIChannel) {
  return !!channel.loginProvider || ['magpie', 'ollama'].includes(inferPresetId(channel))
}

export function ModelSettings({ ai, change }: { ai: AISettings; change(patch: Partial<AISettings>): void }) {
  const { t } = useTranslation()
  const toast = useApp(state => state.toast)
  const accounts = useApp(state => state.accounts)
  const [dialog, setDialog] = useState<'add' | 'edit' | 'delete' | 'bind'>()
  const [target, setTarget] = useState<string>()
  const [picker, setPicker] = useState<{ role: Role; anchor: HTMLButtonElement }>()
  const [busy, setBusy] = useState<string>()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [startOnProfile, setStartOnProfile] = useState(false)
  const [menuFor, setMenuFor] = useState<string>()
  const latest = useRef({ ai, change })
  latest.current = { ai, change }
  const request = useRef(0)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => () => { request.current++ }, [])
  useEffect(() => {
    if (!menuFor) return
    const closeMenu = () => setMenuFor(undefined)
    document.addEventListener('pointerdown', closeMenu)
    return () => document.removeEventListener('pointerdown', closeMenu)
  }, [menuFor])

  const resolved = resolveRoles(ai)
  const totalModels = ai.channels.reduce((sum, channel) => sum + channel.models.length, 0)
  const editingChannel = dialog === 'edit' ? ai.channels.find(channel => channel.id === target) : undefined
  const deletingChannel = dialog === 'delete' ? ai.channels.find(channel => channel.id === target) : undefined
  const bindAccount = dialog === 'bind' ? accounts.find(account => account.id === target) : undefined

  const hasMagpie = ai.channels.some(isMagpieImport)
  async function importMagpie() {
    if (busy) return
    const version = ++request.current
    setBusy('magpie-import')
    try {
      const { baseUrl, models } = await fetchMagpieModels()
      if (version !== request.current) return
      if (!models.length) throw new Error(t('settings.ai.emptyModels'))
      const { ai: current, change: save } = latest.current
      const next = syncMagpie(current, { id: crypto.randomUUID(), name:'Magpie', baseUrl, models, apiKey:'', preset:'magpie' })
      save({ channels:next.channels, modelRefs:next.modelRefs, activeChannelId:next.activeChannelId, ...syncLegacy(next) })
      toast('success', t('settings.toast.modelsLoaded', { count: models.length }))
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      toast('error', /fetch failed|timeout|timed out/i.test(message)
        ? t('settings.ai.serviceOffline', { service: 'Magpie' })
        : message)
    } finally {
      setBusy(undefined)
    }
  }

  async function refreshModels(channel: AIChannel, options?: { silent?: boolean; apiKey?: string }) {
    const version = ++request.current
    setBusy(channel.id)
    setErrors(prev => {
      const next = { ...prev }
      delete next[channel.id]
      return next
    })
    try {
      const result = await window.onemail.listAIModels({ channelId: channel.id, baseUrl: channel.baseUrl, apiKey: options?.apiKey, loginProvider: channel.loginProvider })
      if (version !== request.current) return
      const { ai: current, change: save } = latest.current
      const stored = current.channels.find(item => item.id === channel.id)
      if (!stored || stored.baseUrl !== channel.baseUrl) return
      let fetched = providerModels(result.models, stored.loginProvider)
      if (stored.loginProvider && !fetched.length) fetched = result.models
      if (!fetched.length) throw new Error(t(stored.loginProvider ? 'settings.ai.noLoginModels' : 'settings.ai.emptyModels'))
      const synced = isSynced(stored)
      const models = [...new Set([...fetched, ...(stored.manualModels ?? []), ...(synced ? [] : stored.models)])]
      const channels = current.channels.map(item => item.id === channel.id ? { ...stored, models } : item)
      const modelRefs = { ...current.modelRefs }
      if (synced) {
        for (const key of Object.keys(modelRefs) as RefRole[]) {
          const ref = modelRefs[key]
          if (ref?.channelId === channel.id && !models.includes(ref.model)) {
            modelRefs[key] = { channelId: channel.id, model: models[0] }
          }
        }
      }
      if (!modelRefs.default && current.activeChannelId === channel.id) modelRefs.default = { channelId: channel.id, model: models[0] }
      save({ channels, modelRefs, ...syncLegacy({ ...current, channels, modelRefs }) })
      toast('success', t('settings.toast.modelsLoaded', { count: fetched.length }))
    } catch (reason) {
      if (version === request.current && !options?.silent) {
        setErrors(prev => ({ ...prev, [channel.id]: reason instanceof Error ? reason.message : String(reason) }))
      }
    } finally {
      if (version === request.current) setBusy(undefined)
    }
  }

  async function testConnection() {
    if (busy) return
    setBusy('test')
    try {
      const result = await window.onemail.testAI()
      if (!result.ok) throw new Error(result.message)
      toast('success', t('settings.ai.connected'))
    } catch (reason) {
      toast('error', reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(undefined)
    }
  }

  function syncLegacy(nextAi: AISettings) {
    const explicit = nextAi.modelRefs ?? {}
    const eff = resolveRoles(nextAi)
    return {
      model: eff.default.ref?.model ?? '',
      summaryModel: explicit.summary ? eff.summary.ref?.model ?? '' : '',
      draftModel: explicit.draft ? eff.draft.ref?.model ?? '' : '',
      classificationModel: explicit.classification ? eff.classification.ref?.model ?? '' : '',
      analysisModel: explicit.analysis ? eff.analysis.ref?.model ?? '' : ''
    }
  }

  function applyRole(refRole: RefRole, ref: ModelRef | null, custom?: boolean) {
    const refs: ModelRoles = { ...(ai.modelRefs ?? {}) }
    if (ref) refs[refRole] = ref
    else delete refs[refRole]
    let channels = ai.channels
    if (custom && ref) {
      channels = channels.map(channel => channel.id === ref.channelId && !channel.models.includes(ref.model)
        ? { ...channel, models: [...channel.models, ref.model], manualModels: [...new Set([...(channel.manualModels ?? []), ref.model])] }
        : channel)
    }
    const nextAi: AISettings = { ...ai, channels, modelRefs: refs }
    change({ channels, modelRefs: refs, ...syncLegacy(nextAi) })
    setPicker(undefined)
  }

  function resetRoles() {
    const def = resolved.default.ref
    const refs: ModelRoles = def ? { default: def } : {}
    const nextAi: AISettings = { ...ai, modelRefs: refs }
    change({ modelRefs: refs, ...syncLegacy(nextAi) })
  }

  function addNewChannel(channel: AIChannel) {
    if (isMagpieImport(channel)) {
      const next = syncMagpie(latest.current.ai, channel)
      latest.current.change({channels:next.channels, modelRefs:next.modelRefs, activeChannelId:next.activeChannelId, ...syncLegacy(next)})
      setDialog(undefined)
      return
    }
    const channels = [...ai.channels, channel]
    const refs: ModelRoles = { ...(ai.modelRefs ?? {}) }
    const first = !refs.default && !!channel.models[0]
    if (first) refs.default = { channelId: channel.id, model: channel.models[0] }
    const nextAi: AISettings = { ...ai, channels, modelRefs: refs, activeChannelId: ai.activeChannelId || channel.id }
    change({ channels, modelRefs: refs, activeChannelId: nextAi.activeChannelId, ...syncLegacy(nextAi) })
    setDialog(undefined)
    if (!isSynced(channel)) void refreshModels(channel, { silent: true, apiKey: channel.apiKey })
  }

  function saveChannelEdit(patch: Partial<AIChannel>) {
    if (!editingChannel) return
    change({ channels: ai.channels.map(channel => channel.id === editingChannel.id ? { ...channel, ...patch } : channel) })
    setErrors(prev => {
      const next = { ...prev }
      delete next[editingChannel.id]
      return next
    })
    setDialog(undefined)
    setTarget(undefined)
  }

  function deleteChannel(channel: AIChannel) {
    const remaining = ai.channels.filter(item => item.id !== channel.id)
    const refs: ModelRoles = { ...(ai.modelRefs ?? {}) }
    for (const key of Object.keys(refs) as RefRole[]) {
      if (refs[key]?.channelId === channel.id) delete refs[key]
    }
    if (!refs.default && remaining[0]?.models[0]) refs.default = { channelId: remaining[0].id, model: remaining[0].models[0] }
    const accountChannels = Object.fromEntries(Object.entries(ai.accountChannels ?? {}).filter(([, channelId]) => channelId !== channel.id))
    const activeChannelId = remaining.some(item => item.id === ai.activeChannelId) ? ai.activeChannelId : remaining[0]?.id ?? ''
    const nextAi: AISettings = { ...ai, channels: remaining, modelRefs: refs, accountChannels, activeChannelId }
    change({ channels: remaining, modelRefs: refs, accountChannels, activeChannelId, ...syncLegacy(nextAi) })
    setDialog(undefined)
    setTarget(undefined)
  }

  return <>
    <section className="sc-card channel-card-section" data-setting="ai.channels">
      <header className="sc-card-head">
        <Layers size={16} />
        <div className="sc-card-copy">
          <h3>{t('settings.ai.channels')}</h3>
          <p>{t('settings.ai.channelsSummaryNew', { count: ai.channels.length, models: totalModels })}</p>
        </div>
        <div className="sc-card-actions">
          {!hasMagpie && <button className="btn" disabled={!!busy} onClick={() => void importMagpie()}>
            {busy === 'magpie-import' ? <span className="spinner"/> : <Download size={14}/>}{t('settings.ai.importMagpie')}
          </button>}
          <button className="btn" disabled={!!busy} onClick={() => void testConnection()}>
            {busy === 'test' && <span className="spinner"/>}{t('settings.ai.testConnection')}
          </button>
          <button className="btn primary" disabled={!!busy} onClick={() => setDialog('add')}><Plus size={14}/>{t('settings.ai.addChannel')}</button>
        </div>
      </header>
      <div className="channel-grid">
        {ai.channels.map(channel => {
          const ready = channel.models.length > 0
          return <article className={cn('channel-card', !ready && 'is-empty')} key={channel.id} data-channel={channel.id}>
            <div className="channel-card-main">
              <span className="channel-card-logo"><AIProviderIcon preset={inferPresetId(channel)} size={40} /></span>
              <div className="channel-card-copy">
                <div className="channel-card-title">
                  <b title={channel.name || channel.baseUrl}>{channel.name || channel.baseUrl}</b>
                  <span className={cn('channel-status', ready ? 'ok' : 'warn')}><i/>{t(ready ? 'settings.ai.statusReady' : 'settings.ai.statusPending')}</span>
                </div>
                <div className="channel-url" title={channel.baseUrl}>{channel.loginProvider ? t('settings.ai.viaLogin') : inferPresetId(channel) === 'magpie' ? 'Magpie · ' : ''}{channel.baseUrl.replace(/^https?:\/\//, '')}</div>
              </div>
              <div className="channel-row-actions">
                {ready && <button type="button" className="channel-params" onClick={()=>{setStartOnProfile(true);setTarget(channel.id);setDialog('edit')}}>
                  <SlidersHorizontal size={14}/>{t('settings.ai.profiles')}
                </button>}
                <button type="button" className="icon-button" title={t(isSynced(channel) ? 'settings.ai.syncModels' : 'settings.ai.loadModels')}
                  disabled={!!busy} onClick={() => void (isMagpieImport(channel) ? importMagpie() : refreshModels(channel))}>
                  <RefreshCw size={15} className={busy === channel.id || (isMagpieImport(channel) && busy === 'magpie-import') ? 'spin' : ''}/>
                </button>
              </div>
              <div className="channel-menu-wrap">
                <button className="icon-button channel-more" aria-label={t('settings.ai.channelActions')} aria-expanded={menuFor === channel.id}
                  onClick={() => setMenuFor(menuFor === channel.id ? undefined : channel.id)}><MoreHorizontal size={16}/></button>
                {menuFor === channel.id && <div className="channel-menu" onPointerDown={event => event.stopPropagation()}>
                  <button onClick={() => { setMenuFor(undefined); setStartOnProfile(false); setTarget(channel.id); setDialog('edit') }}><Pencil size={14}/>{t('settings.ai.editChannel')}</button>
                  <button className="danger" onClick={() => { setMenuFor(undefined); setTarget(channel.id); setDialog('delete') }}><Trash2 size={14}/>{t('settings.ai.deleteChannel')}</button>
                </div>}
              </div>
            </div>
            {!ready && <div className="channel-empty">{t('settings.ai.channelEmptyHint')}</div>}
            {ready && <details className="inline-models">
              <summary><ChevronDown size={13}/>{t('settings.ai.modelsLoaded',{ count:channel.models.length })}</summary>
              <div>{channel.models.map(model=><span key={model} title={model}>
                <ModelIcon model={model} preset={inferPresetId(channel)} size={15}/>{model}
              </span>)}</div>
            </details>}
            {errors[channel.id] && <div role="alert" className="field-error">{errors[channel.id]}</div>}
          </article>
        })}
        {!ai.channels.length && <p className="sc-note channel-grid-empty">{t('settings.ai.noChannels')}</p>}
      </div>
    </section>

    <SettingsCard icon={Bot} setting="ai.models" className="model-roles" description={t('settings.ai.modelsHint')} actions={
      <button className="btn" disabled={!ai.channels.length} onClick={resetRoles}>{t('settings.ai.resetRoles')}</button>
    }>
      <div className="model-role-list" ref={listRef}>
        {(Object.keys(roles) as Role[]).map(key => {
          const Icon = roleIcons[key]
          const refKey = roleToRef[key]
          const item = resolved[refKey]
          const channel = item.ref ? ai.channels.find(entry => entry.id === item.ref!.channelId) : undefined
          const label = t(`settings.${roles[key]}`)
          const explicit = !!(ai.modelRefs ?? {})[refKey]
          const inheritedLabel = item.inherited === 'summary' ? t('settings.ai.followSummary') : t('settings.ai.options.followDefault')
          const showInherited = key !== 'model' && !explicit
          return <div className="model-role" data-setting={roles[key]} key={key}>
            <span className="model-role-icon"><Icon size={15}/></span>
            <span className="model-role-copy"><b>{label}</b><small>{t(`settings.ai.roleHints.${key}`)}</small></span>
            <button className={cn('model-choice', showInherited && 'is-inherited')} aria-label={label}
              aria-expanded={picker?.role === key} aria-haspopup="listbox"
              onClick={event => setPicker(picker?.role === key ? undefined : { role: key, anchor: event.currentTarget })}>
              {channel && item.ref ? <ModelIcon model={item.ref.model} preset={inferPresetId(channel)} size={22}/> : <Server size={16}/>}
              <span className="model-choice-text" title={showInherited ? inheritedLabel : item.ref?.model}>
                {showInherited ? inheritedLabel : item.ref?.model || t('settings.ai.findModel')}
              </span>
              <ChevronDown size={14}/>
            </button>
          </div>
        })}
      </div>
    </SettingsCard>

    {accounts.length > 0 && <SettingsCard icon={Mail} setting="ai.accountChannels" title={t('settings.ai.accountBinding')} description={t('settings.ai.accountBindingHint')}>
      <div className="account-bind-list">
        {accounts.map(account => {
          const boundId = ai.accountChannels?.[account.id]
          const bound = boundId ? ai.channels.find(channel => channel.id === boundId) : undefined
          const defaultChannel = resolved.default.ref ? ai.channels.find(channel => channel.id === resolved.default.ref!.channelId) : undefined
          const effectiveChannel = bound ?? defaultChannel
          return <div className="account-bind-row" key={account.id}>
            <span className="account-bind-avatar">{(account.displayName || account.email).slice(0, 1).toUpperCase()}</span>
            <span className="account-bind-email" title={account.email}>{account.email}</span>
            <button className={cn('model-choice account-bind-choice', !bound && 'is-inherited')}
              aria-label={t('settings.ai.accountBindingFor', { email: account.email })}
              onClick={() => { setTarget(account.id); setDialog('bind') }}>
              {effectiveChannel ? <AIProviderIcon preset={inferPresetId(effectiveChannel)} size={20}/> : <Mail size={16}/>}
              <span className="model-choice-text">{bound ? (bound.name || bound.baseUrl) : t('settings.ai.followDefaultChannel')}</span>
              <ChevronDown size={14}/>
            </button>
          </div>
        })}
      </div>
    </SettingsCard>}

    {picker && <ModelPicker key={picker.role} anchor={picker.anchor} title={t(`settings.${roles[picker.role]}`)}
      ai={ai} role={roleToRef[picker.role]} current={ai.modelRefs?.[roleToRef[picker.role]]}
      select={(ref, custom) => applyRole(roleToRef[picker.role], ref, custom)}
      close={() => setPicker(current => current === picker ? undefined : current)} />}

    {dialog === 'add' && <AddChannel hasMagpie={hasMagpie} close={() => setDialog(undefined)} add={addNewChannel}/>}

    {dialog === 'edit' && editingChannel && <ChannelEditDialog startOnProfile={startOnProfile} channel={editingChannel} save={saveChannelEdit} close={() => {
      setDialog(undefined)
      setTarget(undefined)
    }}/>}

    {dialog === 'delete' && deletingChannel && <ConfirmDialog danger title={t('settings.ai.deleteChannel')}
      description={t('settings.ai.deletePrompt', { name: deletingChannel.name })}
      confirmLabel={t('settings.ai.deleteChannel')}
      onCancel={() => { setDialog(undefined); setTarget(undefined) }}
      onConfirm={() => deleteChannel(deletingChannel)}/>}

    {dialog === 'bind' && bindAccount && <AccountChannelPicker account={bindAccount} ai={ai} close={() => {
      setDialog(undefined)
      setTarget(undefined)
    }} select={channelId => {
      const next = { ...(ai.accountChannels ?? {}) }
      if (channelId) next[bindAccount.id] = channelId
      else delete next[bindAccount.id]
      change({ accountChannels: next })
      setDialog(undefined)
      setTarget(undefined)
    }}/>}
  </>
}
