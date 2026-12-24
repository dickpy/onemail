import {
  ArrowLeft, ArrowRight, ArrowUpRight, Check, CheckCircle2, ChevronDown, ChevronRight, Download,
  Eye, EyeOff, Info, Mail, MoreHorizontal, Plus, Search, Server, ShieldCheck, Sparkles, X
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Account, AIChannel, DetectedConfig, EwsAuth, OAuthDeviceCode, ProviderId } from '../../../shared/types'
import { useApp } from '../store'
import { cn } from '../utils'
import { BrandMark } from './Brand'
import { ProviderLogo } from './ProviderLogo'
import { AddChannel, fetchMagpieModels } from './ModelSettings'
import { AIProviderIcon } from './AIProviderIcon'
import { inferPresetId } from './aiPresets'

const commonProviders: ProviderId[] = ['gmail', 'outlook', 'qq', 'netease', 'feishu', 'aliyun', 'exmail', 'exchange', 'icloud']
const moreProviders: ProviderId[] = ['netease-enterprise', 'mail189', 'yahoo', 'fastmail', 'zoho', 'aol', 'spacemail', 'proton']
const providerNames: Partial<Record<ProviderId, string>> = {
  gmail: 'Gmail', icloud: 'iCloud', yahoo: 'Yahoo', fastmail: 'Fastmail',
  zoho: 'Zoho', aol: 'AOL', spacemail: 'SpaceMail', proton: 'Proton Mail'
}
const validAddress = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
type Panel = 'account' | 'server' | 'profile'

function defaultSync(id: ProviderId) {
  if (id === 'gmail') return 'gmail'
  if (id === 'outlook') return 'graph'
  if (id === 'exchange') return 'ews'
  return 'imap'
}

function providerForDomain(domain: string): ProviderId | undefined {
  if (['163.com', '126.com', 'yeah.net', '188.com', 'vip.163.com', 'vip.126.com', 'vip.yeah.net', 'vip.188.com'].includes(domain)) return 'netease'
  if (['qq.com', 'foxmail.com', 'vip.qq.com', 'vip.foxmail.com'].includes(domain)) return 'qq'
  if (domain === 'exmail.qq.com') return 'exmail'
  if (domain === 'feishu.cn' || domain.endsWith('.feishu.cn') || domain === 'larksuite.com' || domain.endsWith('.larksuite.com')) return 'feishu'
  if (domain === 'aliyun.com') return 'aliyun'
  if (domain === 'qiye.163.com' || domain === 'ym.163.com') return 'netease-enterprise'
  if (domain === '189.cn') return 'mail189'
  if (['gmail.com', 'googlemail.com'].includes(domain)) return 'gmail'
  if (['outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'outlook.cn'].includes(domain)) return 'outlook'
  if (['icloud.com', 'me.com', 'mac.com'].includes(domain)) return 'icloud'
  if (['yahoo.com', 'ymail.com', 'rocketmail.com'].includes(domain)) return 'yahoo'
  if (['fastmail.com', 'fastmail.fm'].includes(domain)) return 'fastmail'
  if (['zoho.com', 'zohomail.com'].includes(domain)) return 'zoho'
  if (domain === 'aol.com') return 'aol'
  if (domain === 'spacemail.com') return 'spacemail'
  if (['proton.me', 'protonmail.com', 'pm.me'].includes(domain)) return 'proton'
  if (domain.endsWith('.onmicrosoft.com')) return 'outlook'
  return undefined
}

function AccountAISetup({ account, onDone, onSkip }: { account: Account; onDone(): void; onSkip(): void }) {
  const { t } = useTranslation()
  const setSettings = useApp(state => state.setSettings)
  const [channels, setChannels] = useState<AIChannel[]>(useApp.getState().settings?.ai.channels ?? [])
  const [selected, setSelected] = useState(() => {
    const ai = useApp.getState().settings?.ai
    return ai?.activeChannelId || ai?.channels[0]?.id || ''
  })
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [magpieBusy, setMagpieBusy] = useState(false)
  const [magpieError, setMagpieError] = useState('')
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const magpieChannel = channels.find(channel => inferPresetId(channel) === 'magpie')
  const visibleChannels = channels.filter(channel => inferPresetId(channel) !== 'magpie' &&
    (!term || `${channel.name} ${channel.baseUrl} ${channel.preset ?? ''}`.toLowerCase().includes(term))
  )

  const addChannel = async (channel: AIChannel) => {
    const current = useApp.getState().settings
    if (!current) return
    const nextChannels = [...current.ai.channels, channel]
    const first = !current.ai.channels.length || !current.ai.model
    const modelRefs = first && channel.models[0]
      ? { ...(current.ai.modelRefs ?? {}), default: { channelId: channel.id, model: channel.models[0] } }
      : current.ai.modelRefs
    const next = {
      ...current,
      ai: {
        ...current.ai,
        channels: nextChannels,
        ...(first ? { activeChannelId: channel.id, model: channel.models[0] || current.ai.model, ...(modelRefs ? { modelRefs } : {}) } : {})
      }
    }
    setSettings(next)
    await window.onemail.saveSettings(next).catch(() => undefined)
    setChannels(nextChannels)
    setSelected(channel.id)
    setAdding(false)
    if (channel.loginProvider || channel.preset === 'magpie' || channel.preset === 'ollama') return
    try {
      const result = await window.onemail.listAIModels({ channelId: channel.id, baseUrl: channel.baseUrl, apiKey: channel.apiKey })
      if (!result.models.length) return
      const latest = useApp.getState().settings
      if (!latest) return
      const updatedChannels = latest.ai.channels.map(item => item.id === channel.id
        ? { ...item, models: [...new Set([...result.models, ...(item.manualModels ?? [])])] }
        : item)
      const updated = { ...latest, ai: { ...latest.ai, channels: updatedChannels } }
      setSettings(updated)
      await window.onemail.saveSettings(updated).catch(() => undefined)
      setChannels(updatedChannels)
    } catch {
      // keep preset models when the model list cannot be fetched
    }
  }

  const finish = async () => {
    if (!selected) return onSkip()
    const current = useApp.getState().settings
    if (!current) return onSkip()
    setBusy(true)
    const next = {
      ...current,
      ai: { ...current.ai, accountChannels: { ...(current.ai.accountChannels ?? {}), [account.id]: selected } }
    }
    setSettings(next)
    await window.onemail.saveSettings(next).catch(() => undefined)
    setBusy(false)
    onDone()
  }

  const importMagpie = async () => {
    if (magpieBusy) return
    setMagpieBusy(true)
    setMagpieError('')
    try {
      const { baseUrl, models } = await fetchMagpieModels()
      if (!models.length) throw new Error(t('settings.ai.emptyModels'))
      await addChannel({ id: crypto.randomUUID(), name: 'Magpie', baseUrl, apiKey: '', models, preset: 'magpie' })
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      setMagpieError(/fetch failed|timeout|timed out/i.test(message)
        ? t('settings.ai.serviceOffline', { service: 'Magpie' })
        : message)
    } finally {
      setMagpieBusy(false)
    }
  }

  return <div className="account-sheet acct-setup-sheet acct-ai-sheet" onKeyDown={event => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    if (adding) setAdding(false)
    else onSkip()
  }}>
    <div className="ai-setup-head">
      <span className="ai-setup-hero" aria-hidden="true"><Sparkles size={19} /></span>
      <div>
        <h1>{t('account.aiStep.title')}</h1>
        <p className="acct-ai-lead">{t('account.aiStep.description', { email: account.email })}</p>
      </div>
    </div>
    <button type="button" role="radio" aria-checked={magpieChannel ? selected === magpieChannel.id : false}
      className="ai-channel-card ai-magpie-card" disabled={magpieBusy || busy}
      onClick={() => magpieChannel ? setSelected(magpieChannel.id) : void importMagpie()}>
      <span className="ai-magpie-mark"><AIProviderIcon preset="magpie" size={38}/></span>
      <span className="ai-channel-copy">
        <b>Magpie</b>
        <small>{magpieBusy
          ? t('account.aiStep.magpieSyncing')
          : magpieChannel
            ? t('account.aiStep.magpieModels', { count: magpieChannel.models.length })
            : t('account.aiStep.magpieReady')}</small>
      </span>
      <span className="ai-magpie-action">
        {magpieBusy ? <span className="spinner"/> : magpieChannel
          ? selected === magpieChannel.id ? <Check size={15}/> : null
          : <><Download size={14}/>{t('account.aiStep.importMagpie')}</>}
      </span>
    </button>
    {magpieError ? <p className="ai-setup-error" role="alert">{magpieError}</p> : null}
    <div className="ai-setup-divider"><span>{t('account.aiStep.otherChannels')}</span></div>
    {channels.length > 6 && <label className="model-search ai-setup-search">
      <Search size={15} />
      <input value={query} onChange={event => setQuery(event.target.value)} placeholder={t('account.aiStep.search')} />
    </label>}
    <div className="ai-setup-grid" role="radiogroup" aria-label={t('account.aiStep.title')}>
      {visibleChannels.map(channel => {
        const isSelected = selected === channel.id
        return <button type="button" key={channel.id} role="radio" aria-checked={isSelected} className="ai-channel-card"
          onClick={() => setSelected(channel.id)}>
          <AIProviderIcon preset={inferPresetId(channel)} size={38} />
          <span className="ai-channel-copy">
            <b>{channel.name || channel.baseUrl}</b>
            <small>{channel.models[0] ? t('account.aiStep.modelHint', { model: channel.models[0] }) : channel.baseUrl}</small>
          </span>
          {isSelected && <span className="ai-channel-check"><Check size={12} /></span>}
        </button>
      })}
      <button type="button" className="ai-channel-card ai-channel-add" onClick={() => setAdding(true)}>
        <span className="ai-channel-add-icon"><Plus size={19} /></span>
        <span className="ai-channel-copy">
          <b>{t('account.aiStep.addChannel')}</b>
          <small>{t('account.aiStep.addChannelHint')}</small>
        </span>
      </button>
    </div>
    {!channels.length && !magpieBusy && <p className="ai-setup-empty">{t('account.aiStep.empty')}</p>}
    <p className="ai-setup-hint">{t('account.aiStep.hint')}</p>
    <div className="acct-ai-actions">
      <button type="button" className="btn ai-setup-skip" disabled={busy} onClick={onSkip}>{t('account.aiStep.skip')}</button>
      <button type="button" className="btn primary acct-primary" disabled={busy || !selected} onClick={() => void finish()}>
        {t('account.aiStep.finish')}<ArrowRight size={16} />
      </button>
    </div>
    {adding && <AddChannel close={() => setAdding(false)} add={channel => void addChannel(channel)} />}
  </div>
}

export function AddAccount() {
  const { t, i18n } = useTranslation()
  const accounts = useApp((state) => state.accounts)
  const form = useApp((state) => state.accountForm)
  const closeAccountForm = useApp((state) => state.closeAccountForm)
  const toast = useApp((state) => state.toast)
  const editing = form?.mode === 'edit' ? accounts.find((account) => account.id === form.accountId) : undefined
  const [provider, setProvider] = useState<ProviderId>(editing?.provider ?? 'imap')
  const [email, setEmail] = useState(editing?.email ?? '')
  const [displayName, setDisplayName] = useState(editing?.displayName ?? '')
  const [fullName, setFullName] = useState(editing?.fullName ?? '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [config, setConfig] = useState<DetectedConfig | null>(null)
  const [panel, setPanel] = useState<Panel>('account')
  const [expanded, setExpanded] = useState(false)
  const [detecting, setDetecting] = useState(false)
  const [addressError, setAddressError] = useState(false)
  const [manual, setManual] = useState(Boolean(editing))
  const [imapHost, setImapHost] = useState(editing?.imap.host ?? '')
  const [imapPort, setImapPort] = useState(editing?.imap.port ?? 993)
  const [imapSecure, setImapSecure] = useState(editing?.imap.secure ?? true)
  const [smtpHost, setSmtpHost] = useState(editing?.smtp.host ?? '')
  const [smtpPort, setSmtpPort] = useState(editing?.smtp.port ?? 465)
  const [smtpSecure, setSmtpSecure] = useState(editing?.smtp.secure ?? true)
  const [ewsUrl, setEwsUrl] = useState(editing?.ews?.url ?? '')
  const [ewsAuth, setEwsAuth] = useState<EwsAuth>(editing ? editing.ews?.auth ?? 'basic' : 'integrated')
  const [ewsUsername, setEwsUsername] = useState(editing?.ews?.username ?? '')
  const [ewsInsecure, setEwsInsecure] = useState(editing?.ews?.insecureTls ?? false)
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState<'provider' | 'details' | 'ai'>(editing ? 'details' : 'provider')
  const [pendingAccount, setPendingAccount] = useState<Account | null>(null)
  const [oauthTokens, setOauthTokens] = useState<{ accessToken: string; refreshToken?: string; expiresAt?: number } | null>(editing?.oauth ?? null)
  const [deviceCode, setDeviceCode] = useState<OAuthDeviceCode | null>(null)
  const oauthSessionRef = useRef<string | null>(null)
  const oauthCancelledRef = useRef(false)
  const [aliases, setAliases] = useState((editing?.aliases ?? []).join('\n'))
  const [signature, setSignature] = useState(editing?.signature ?? '')
  const [syncMode, setSyncMode] = useState(editing?.sync ?? 'imap')
  const domain = email.trim().split('@')[1]?.toLowerCase() ?? ''
  const detection = useRef(0)
  const isGmailAccount = provider === 'gmail'
  const isMicrosoftAccount = provider === 'outlook'
  const isExchangeAccount = provider === 'exchange'
  const isCodeAccount = provider === 'netease' || provider === 'qq'
  const oauthCapable = isGmailAccount || isMicrosoftAccount
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string }>()
  const providerName = (id: ProviderId) => id === 'imap'
    ? t('account.setup.manual')
    : providerNames[id] ?? t('account.providers.' + id)

  useEffect(() => () => {
    oauthCancelledRef.current = true
    const sessionId = oauthSessionRef.current
    if (sessionId) void window.onemail.oauthDeviceCancel(sessionId)
  }, [])

  const stopDetection = () => {
    detection.current++
    setDetecting(false)
  }

  const detect = async (selected?: ProviderId) => {
    if (!validAddress.test(email.trim())) {
      setAddressError(true)
      return
    }
    const version = ++detection.current
    setDetecting(true)
    setTestResult(undefined)
    try {
      const detected = await window.onemail.detectAccount(email.trim())
      if (detection.current !== version) return
      if (selected === 'exchange' && detected.sync !== 'ews' && (provider !== selected || syncMode === 'ews')) {
        setPanel('server')
        setTestResult({ ok: false, message: t('account.errors.ewsAutodiscoverFailed') })
        return
      }
      const id = selected ?? detected.provider
      setConfig(detected)
      setProvider(id)
      setExpanded(moreProviders.includes(id))
      setImapHost(detected.imap.host)
      setImapPort(detected.imap.port)
      setImapSecure(detected.imap.secure)
      setSmtpHost(detected.smtp.host)
      setSmtpPort(detected.smtp.port)
      setSmtpSecure(detected.smtp.secure)
      if (detected.sync === 'ews' && id === 'exchange') {
        setEwsUrl(detected.ews?.url ?? '')
        setEwsAuth(detected.ews?.auth ?? 'integrated')
      }
      if (!selected) setSyncMode(defaultSync(id))
      if (id === 'imap' && detected.note) setPanel('server')
    } catch (error) {
      if (version !== detection.current) return
      setPanel('server')
      setTestResult({ ok: false, message: error instanceof Error ? error.message : String(error) })
    } finally {
      if (version === detection.current) setDetecting(false)
    }
  }

  const oauth = async (kind: 'microsoft' | 'google') => {
    setBusy(true)
    oauthCancelledRef.current = false
    try {
      if (kind === 'microsoft') {
        const device = await window.onemail.oauthDeviceStart('microsoft')
        oauthSessionRef.current = device.sessionId
        setDeviceCode(device)
        try {
          await navigator.clipboard.writeText(device.userCode)
          toast('info', t('account.oauth.codeCopied', { code: device.userCode }))
        } catch {
          toast('info', t('account.oauth.codePrompt', { code: device.userCode }))
        }
        const tokens = await window.onemail.oauthDevicePoll(device.sessionId)
        if (oauthCancelledRef.current) return
        oauthSessionRef.current = null
        setDeviceCode(null)
        setOauthTokens(tokens)
        setSyncMode('graph')
        toast('success', t('account.oauth.microsoftSuccess'))
      } else {
        if (!useApp.getState().settings?.oauth.googleClientId?.trim()) {
          setSyncMode('imap')
          toast('info', t('account.oauth.googleUseAppPassword'))
          return
        }
        const tokens = await window.onemail.oauthStart('google')
        setOauthTokens(tokens)
        setSyncMode('gmail')
        toast('success', t('account.oauth.googleSuccess'))
      }
    } catch (error) {
      if (oauthCancelledRef.current) return
      oauthSessionRef.current = null
      setDeviceCode(null)
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const cancelOAuth = async () => {
    oauthCancelledRef.current = true
    const sessionId = oauthSessionRef.current
    oauthSessionRef.current = null
    setDeviceCode(null)
    setBusy(false)
    if (sessionId) await window.onemail.oauthDeviceCancel(sessionId)
    toast('info', t('account.oauth.cancelled'))
  }

  const usesIntegratedEws = syncMode === 'ews' && ewsAuth === 'integrated'

  const ewsPayload = () => ({
    url: ewsUrl.trim(),
    fallbackUrls: config?.sync === 'ews' ? config.ews?.fallbackUrls : editing?.ews?.fallbackUrls,
    auth: ewsAuth,
    username: ewsUsername.trim() || undefined,
    insecureTls: ewsInsecure
  })

  const validate = (testing: boolean) => {
    const invalid = (target: Panel, message: string) => {
      setPanel(target)
      setTestResult({ ok: false, message })
      return false
    }
    if (!validAddress.test(email.trim())) {
      setPanel('account')
      setAddressError(true)
      return false
    }
    if (syncMode === 'ews' && !ewsUrl.trim()) return invalid('server', t('account.errors.ewsUrlRequired'))
    if (syncMode === 'gmail' || syncMode === 'graph') {
      if (!oauthTokens) return invalid('account', t('account.errors.oauthNeeded'))
      return true
    }
    if (!usesIntegratedEws && !password && (testing || editing?.sync !== syncMode)) {
      return invalid('account', t(isCodeAccount ? 'work.required' : 'account.errors.needCredential'))
    }
    if (syncMode === 'imap' && (provider === 'imap' || manual || imapHost || smtpHost)) {
      const validPort = (port: number) => Number.isInteger(port) && port > 0 && port <= 65535
      if (!imapHost.trim() || !smtpHost.trim() || !validPort(imapPort) || !validPort(smtpPort)) {
        return invalid('server', t('account.setup.missing'))
      }
    }
    return true
  }

  const test = async () => {
    if (busy || detecting || !validate(true)) return
    setBusy(true)
    try {
      const result = await window.onemail.testAccount({
        email: email.trim(),
        displayName,
        fullName,
        password,
        provider,
        oauth: syncMode === 'graph' || syncMode === 'gmail' ? oauthTokens ?? undefined : undefined,
        sync: syncMode,
        ews: syncMode === 'ews' ? ewsPayload() : editing?.ews,
        imap: { host: imapHost, port: imapPort, secure: imapSecure, username: email },
        smtp: { host: smtpHost, port: smtpPort, secure: smtpSecure, username: email }
      })
      setTestResult(result)
    } catch(error) {
      setTestResult({ok:false,message:String(error)})
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    const cleanEmail = email.trim()
    if (busy || detecting || !validate(false)) return
    setBusy(true)
    try {
      const effectiveOAuth = syncMode === 'graph' || syncMode === 'gmail' ? oauthTokens ?? undefined : undefined
      if (editing) {
        await window.onemail.updateAccount({
          ...editing,
          email: cleanEmail,
          displayName: displayName || editing.displayName,
          fullName,
          provider,
          imap: { host: imapHost.trim(), port: imapPort, secure: imapSecure, username: cleanEmail },
          smtp: { host: smtpHost.trim(), port: smtpPort, secure: smtpSecure, username: cleanEmail },
          ews: syncMode === 'ews' ? ewsPayload() : editing.ews,
          oauth: effectiveOAuth ?? editing.oauth,
          aliases: aliases.split(/\n|,/).map((item) => item.trim()).filter(Boolean),
          signature,
          sync: syncMode
        }, usesIntegratedEws ? undefined : password || undefined)
        toast('success', t('account.toast.updated'))
      } else {
        const created = await window.onemail.addAccount({
          email: cleanEmail,
          displayName: displayName || email,
          fullName,
          password: usesIntegratedEws ? undefined : password || undefined,
          provider,
          oauth: effectiveOAuth,
          imap: { host: imapHost.trim(), port: imapPort, secure: imapSecure, username: cleanEmail },
          smtp: { host: smtpHost.trim(), port: smtpPort, secure: smtpSecure, username: cleanEmail },
          ews: syncMode === 'ews' ? ewsPayload() : undefined,
          aliases: aliases.split(/\n|,/).map((item) => item.trim()).filter(Boolean),
          signature,
          sync: syncMode
        })
        toast('success', t('account.toast.added'))
        await useApp.getState().refreshSnapshot()
        setPendingAccount(created)
        setStep('ai')
        return
      }
      await useApp.getState().refreshSnapshot()
      closeAccountForm()
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const back = () => {
    stopDetection()
    setTestResult(undefined)
    setAddressError(false)
    if (step === 'ai') closeAccountForm()
    else if (!editing && step === 'details') setStep('provider')
    else closeAccountForm()
  }
  const openWebmail = () => void window.onemail.openExternal(
    isGmailAccount
      ? 'https://myaccount.google.com/apppasswords'
      : provider === 'qq'
      ? 'https://mail.qq.com/'
      : domain.endsWith('126.com')
        ? 'https://mail.126.com/'
        : domain.endsWith('yeah.net')
          ? 'https://www.yeah.net/'
          : 'https://mail.163.com/'
  )

  const chooseProvider = (id: ProviderId, fromAddress = false) => {
    stopDetection()
    setPanel('account')
    setAddressError(false)
    setStep('details')
    setTestResult(undefined)
    setExpanded(moreProviders.includes(id))
    setProvider(id)
    setSyncMode(defaultSync(id))
    setManual(id === 'imap' && !fromAddress)
    setConfig(null)
    setOauthTokens(null)
    setPassword('')
    setShowPassword(false)
    setImapHost('')
    setImapPort(993)
    setImapSecure(true)
    setSmtpHost('')
    setSmtpPort(465)
    setSmtpSecure(true)
    setEwsUrl('')
    setEwsUsername('')
    setEwsAuth('integrated')
    setEwsInsecure(false)
    if (fromAddress) void detect()
    else if (id !== 'imap' && providerForDomain(domain) === id) void detect(id)
    else if (id !== 'imap' && providerForDomain(domain)) setEmail('')
  }

  const changeEmail = (value: string) => {
    stopDetection()
    setAddressError(false)
    setTestResult(undefined)
    setConfig(null)
    if (!editing) {
      setOauthTokens(null)
      if (!manual) {
        setImapHost('')
        setSmtpHost('')
        setEwsUrl('')
      }
    }
    setEmail(value)
  }

  const icon = (id: ProviderId, size: number) => id === 'imap'
    ? <Server size={size} />
    : <ProviderLogo email="" provider={id} title={providerName(id)} size={size} />
  const option = (id: ProviderId) => (
    <button type="button" key={id} className="acct-provider-option" data-provider={id}
      aria-pressed={step === 'details' ? provider === id : undefined}
      onClick={() => { if (step === 'provider' || provider !== id) chooseProvider(id) }}>
      {icon(id, step === 'provider' ? 32 : 20)}{providerName(id)}
    </button>
  )
  const close = accounts.length > 0 && (
    <button className={cn('acct-close', step === 'provider' && 'acct-back')} type="button" disabled={busy} onClick={closeAccountForm} aria-label={t('account.setup.close')}><X size={18} /></button>
  )
  const panels: Panel[] = ['account', 'server', 'profile']
  const tabs = panels.map(item => (
    <button type="button" key={item} data-panel={item} aria-pressed={panel === item} onClick={() => setPanel(item)}>
      {t('account.setup.' + item)}
    </button>
  ))
  const name = providerName(provider)
  const title = provider === 'imap' ? name : t('account.setup.connect', { provider: /^[A-Z]/.test(name) && i18n.language.startsWith('zh') ? ' ' + name : name })
  const addressHint = addressError && <span role="alert" className="acct-error">{t('account.errors.invalidEmail')}</span>
  const switchMode = (mode: typeof syncMode) => {
    stopDetection()
    setSyncMode(mode)
    setTestResult(undefined)
  }

  return (
    <div className="account-onboarding" onKeyDown={event => {
      if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
      event.preventDefault()
      event.stopPropagation()
      if (deviceCode) void cancelOAuth()
      else if (step === 'ai') closeAccountForm()
      else if (!busy && (accounts.length || step === 'details')) back()
    }}>
      {step === 'provider' ? (
        <form className="account-sheet acct-setup-sheet" noValidate onSubmit={event => {
          event.preventDefault()
          if (!validAddress.test(email.trim())) return setAddressError(true)
          chooseProvider(providerForDomain(domain) ?? 'imap', true)
        }}>
          {close}
          <div className="acct-envelope" aria-hidden="true"><i /><BrandMark size={25} /></div>
          <h1>{t('account.setup.title')}</h1>
          <div className="acct-address">
            <Mail size={18} />
            <input autoFocus type="email" autoComplete="email" value={email} onChange={event => changeEmail(event.target.value)}
              aria-label={t('account.email')} aria-invalid={addressError} placeholder={t('account.setup.address')} />
          </div>
          {addressHint}
          <button type="submit" className="acct-primary">{t('account.setup.continue')}<ArrowRight size={16} /></button>
          <div className="acct-divider">{t('account.setup.choose')}</div>
          <div className="acct-shortcuts">{commonProviders.slice(0, 4).map(option)}</div>
          <button type="button" className="acct-manual-card" onClick={() => chooseProvider('imap')}>
            {t('account.setup.more')}<ChevronRight size={15} />
          </button>
        </form>
      ) : step === 'ai' && pendingAccount ? (
        <AccountAISetup account={pendingAccount} onDone={closeAccountForm} onSkip={closeAccountForm} />
      ) : (
        <main className="account-sheet acct-detail-sheet" inert={!!deviceCode}>
          {close}
          <aside className="acct-sidebar" inert={busy}>
            <div className="acct-brand"><BrandMark size={26} />onemail</div>
            {editing ? tabs : <>
              {commonProviders.map(option)}
              <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                <MoreHorizontal size={20} />{t(expanded ? 'account.setup.collapse' : 'account.setup.others')}<ChevronDown size={14} />
              </button>
              {expanded && moreProviders.map(option)}
              <hr />
              {option('imap')}
            </>}
          </aside>
          <section className="acct-editor">
            <header>
              <button type="button" className="acct-back" onClick={back} disabled={busy}><ArrowLeft size={15} />{t('account.back')}</button>
              <h1>{icon(provider, 32)}{editing ? t('account.titleEdit') : title}</h1>
              {!editing && <div className="acct-tabs">{tabs}</div>}
            </header>
            <div key={panel} className="acct-form" inert={busy} onChange={() => {
              setTestResult(undefined)
              if (panel === 'server') {
                stopDetection()
                setManual(true)
              }
            }}>
              {panel === 'account' && <>
                <div className="field acct-field">
                  <label htmlFor="acct-email">{t('account.email')}</label>
                  <div className="acct-inputwrap">
                    <input id="acct-email" type="email" className="input" autoFocus value={email} aria-invalid={addressError}
                      onChange={event => changeEmail(event.target.value)} placeholder={t('account.emailPlaceholder')}
                      onBlur={event => {
                        if (event.relatedTarget?.closest('.acct-sidebar, .acct-inline, .acct-back, .acct-close') || manual || config || detecting) return
                        if (validAddress.test(email.trim())) void detect(provider)
                      }} />
                    <button type="button" className="acct-inline" onClick={() => void detect(provider)} disabled={detecting || !email.includes('@')}>
                      {t('account.autoDetect')}
                    </button>
                  </div>
                  {addressHint}
                </div>
                {isExchangeAccount ? (
                  <div className="field acct-field">
                    <label>{t('account.sync')}</label>
                    <div className="acct-seg" role="group" aria-label={t('account.sync')}>
                      <button type="button" aria-pressed={syncMode === 'ews'} onClick={() => switchMode('ews')}>
                        {t('account.servers.exchangeEws')}
                      </button>
                      <button type="button" aria-pressed={syncMode === 'imap'} onClick={() => switchMode('imap')}>
                        {t('account.servers.exchangeImap')}
                      </button>
                    </div>
                  </div>
                ) : null}

                {oauthCapable ? (
                  <div className="field acct-field">
                    <label>{t('account.sync')}</label>
                    <div className="acct-seg" role="group" aria-label={t('account.sync')}>
                      <button type="button" aria-pressed={syncMode === 'imap'} onClick={() => switchMode('imap')}>
                        IMAP · SMTP
                      </button>
                      {isMicrosoftAccount || syncMode === 'graph' ? (
                        <button type="button" aria-pressed={syncMode === 'graph'} onClick={() => switchMode('graph')}>
                          Microsoft Graph
                        </button>
                      ) : null}
                      {isGmailAccount || syncMode === 'gmail' ? (
                        <button type="button" aria-pressed={syncMode === 'gmail'} onClick={() => switchMode('gmail')}>
                          Gmail API
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
                {usesIntegratedEws ? (
                  <button type="button" className="acct-integrated" onClick={() => setPanel('server')}>
                    <ShieldCheck size={18} /><span>{t('account.setup.integrated')}</span><ChevronRight size={16} />
                  </button>
                ) : syncMode === 'imap' || syncMode === 'ews' ? (
                  <div className="field acct-field">
                    <div className="acct-label">
                      <label htmlFor="acct-secret">{t(isCodeAccount ? 'account.setup.code' : 'account.setup.password')}</label>
                      {(isCodeAccount || (isGmailAccount && syncMode === 'imap')) && <button type="button" onClick={openWebmail}>
                        {t(isGmailAccount ? 'account.oauth.getGoogleAppPassword' : 'account.getAuthorizationCode')}<ArrowUpRight size={13} />
                      </button>}
                    </div>
                    <div className="acct-inputwrap">
                      <input id="acct-secret" className="input" type={showPassword ? 'text' : 'password'} value={password}
                        onChange={event => setPassword(event.target.value)}
                        placeholder={editing ? t('account.passwordPlaceholderEdit') : t(isCodeAccount ? 'work.required' : isExchangeAccount ? 'account.setup.password' : 'account.passwordPlaceholderNew')}
                        onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) void save() }} />
                      <button type="button" className="acct-reveal" onClick={() => setShowPassword(!showPassword)} aria-label={t(showPassword ? 'account.setup.hide' : 'account.setup.reveal')}>
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    {isCodeAccount && <p className="acct-hint">{t('work.accountHelp')}</p>}
                    {isGmailAccount && syncMode === 'imap' && <p className="acct-hint">{t('account.oauth.googleAppPasswordHint')}</p>}
                  </div>
                ) : (
                  <button type="button" className="acct-oauth" onClick={() => void oauth(isGmailAccount ? 'google' : 'microsoft')} disabled={busy}>
                    <span className="acct-oauth-logo">
                      <ProviderLogo email="" provider={provider} size={28} />
                    </span>
                    <span className="acct-oauth-copy">
                      <b>{isGmailAccount ? t('account.oauth.google') : t('account.oauth.microsoft')}</b>
                      <small>{oauthTokens ? t('account.oauth.ready') : t('account.oauthDescribe')}</small>
                    </span>
                    {oauthTokens ? <CheckCircle2 size={18} className="acct-oauth-check" /> : <ArrowUpRight size={16} className="acct-oauth-arrow" />}
                  </button>
                )}
              </>}
              {panel === 'profile' && (
                <div className="acct-details-body">
                  <div className="acct-grid2">
                    <div className="field acct-field">
                      <label>{t('account.displayName')}</label>
                      <input className="input" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder={t('account.displayNamePlaceholder')} />
                    </div>
                    <div className="field acct-field">
                      <label>{t('account.fullName')}</label>
                      <input className="input" value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder={t('account.fullNamePlaceholder')} />
                    </div>
                  </div>
                  <div className="field acct-field">
                    <label>{t('account.aliases')}</label>
                    <textarea className="textarea" value={aliases} onChange={(event) => setAliases(event.target.value)} placeholder={t('account.aliasesPlaceholder')} rows={2} />
                  </div>
                  <div className="field acct-field">
                    <label>{t('account.signature')}</label>
                    <textarea className="textarea" value={signature} onChange={(event) => setSignature(event.target.value)} placeholder={t('account.signaturePlaceholder')} rows={2} />
                  </div>
                </div>
              )}
              {panel === 'server' && (
                <div className="acct-details-body">
                  {syncMode === 'ews' ? (
                    <>
                      <div className="field acct-field">
                        <label htmlFor="acct-ews-url">{t('account.servers.ewsUrl')}</label>
                        <input
                          id="acct-ews-url"
                          className="input"
                          value={ewsUrl}
                          onChange={(event) => setEwsUrl(event.target.value)}
                          placeholder="https://mail.example.com/EWS/Exchange.asmx"
                        />
                      </div>
                      <div className="acct-grid2">
                        <div className="field acct-field">
                          <label htmlFor="acct-ews-auth">{t('account.servers.ewsAuth')}</label>
                          <select
                            id="acct-ews-auth"
                            className="select"
                            value={ewsAuth}
                            onChange={(event) => {
                              const value = event.target.value
                              setEwsAuth(value === 'ntlm' ? 'ntlm' : value === 'integrated' ? 'integrated' : 'basic')
                              setTestResult(undefined)
                            }}
                          >
                            <option value="integrated">{t('account.servers.ewsAuthIntegrated')}</option>
                            <option value="basic">{t('account.servers.ewsAuthBasic')}</option>
                            <option value="ntlm">{t('account.servers.ewsAuthNtlm')}</option>
                          </select>
                        </div>
                        <div className="field acct-field">
                          <label htmlFor="acct-ews-user">{t('account.servers.ewsUsername')}</label>
                          <input
                            id="acct-ews-user"
                            className="input"
                            value={ewsUsername}
                            onChange={(event) => setEwsUsername(event.target.value)}
                            placeholder={t('account.servers.ewsUsernamePlaceholder')}
                            disabled={ewsAuth === 'integrated'}
                          />
                        </div>
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--muted)' }}>
                        <input type="checkbox" checked={ewsInsecure} onChange={(event) => setEwsInsecure(event.target.checked)} />
                        <span>{t('account.servers.ewsInsecure')}</span>
                      </label>
                    </>
                  ) : (
                    <>
                      <div className="acct-server-row">
                        <div className="field acct-field">
                          <label>{t('account.servers.imap')}</label>
                          <input className="input" value={imapHost} onChange={(event) => setImapHost(event.target.value)} placeholder="imap.example.com" />
                        </div>
                        <div className="field acct-field acct-port">
                          <label>{t('account.servers.port')}</label>
                          <input className="input" type="number" value={imapPort} onChange={(event) => setImapPort(Number(event.target.value))} />
                        </div>
                        <div className="field acct-field acct-tls">
                          <label>TLS</label>
                          <select className="select" value={imapSecure ? '1' : '0'} onChange={(event) => setImapSecure(event.target.value === '1')}>
                            <option value="1">SSL</option>
                            <option value="0">STARTTLS</option>
                          </select>
                        </div>
                      </div>
                      <div className="acct-server-row">
                        <div className="field acct-field">
                          <label>{t('account.servers.smtp')}</label>
                          <input className="input" value={smtpHost} onChange={(event) => setSmtpHost(event.target.value)} placeholder="smtp.example.com" />
                        </div>
                        <div className="field acct-field acct-port">
                          <label>{t('account.servers.port')}</label>
                          <input className="input" type="number" value={smtpPort} onChange={(event) => setSmtpPort(Number(event.target.value))} />
                        </div>
                        <div className="field acct-field acct-tls">
                          <label>TLS</label>
                          <select className="select" value={smtpSecure ? '1' : '0'} onChange={(event) => setSmtpSecure(event.target.value === '1')}>
                            <option value="1">SSL</option>
                            <option value="0">STARTTLS</option>
                          </select>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
            {detecting && <div className="acct-progress" role="status"><span className="spinner" />{t('account.setup.detect')}</div>}
            {testResult ? (
              <div role="status" className={cn('acct-result', testResult.ok ? 'ok' : 'fail')}>
                {testResult.ok ? <CheckCircle2 size={15} /> : <Info size={15} />}
                <span>{testResult.message}</span>
              </div>
            ) : null}
            <footer className="acct-foot">
              <button type="button" className="acct-ghost" onClick={() => void test()} disabled={busy || detecting}>{t('account.test')}</button>
              <button type="button" className="acct-primary" onClick={() => void save()} disabled={busy || detecting}>
                {busy && <span className="spinner" />}
                {editing ? t('account.saveEdit') : t(syncMode === 'gmail' || syncMode === 'graph' ? 'account.setup.add' : 'account.setup.verify')}
              </button>
            </footer>
          </section>
        </main>
      )}
      {deviceCode ? (
        <div className="mini-modal-backdrop">
          <div className="mini-modal oauth-device-modal">
            <h3>{t('account.device.title')}</h3>
            <p className="settings-sub">
              {t('account.device.description')}
            </p>
            <div className="oauth-device-code">{deviceCode.userCode}</div>
            <div className="oauth-device-actions">
              <button className="btn" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(deviceCode.userCode)
                  toast('success', t('account.oauth.copied'))
                } catch {
                  toast('error', t('account.oauth.copyFailed'))
                }
              }}>{t('account.device.copy')}</button>
              <button className="btn" onClick={() => void window.onemail.openExternal(deviceCode.verificationUri)}>
                {t('account.device.reopen')}
              </button>
            </div>
            <p className="muted" style={{ fontSize: 12, margin: '14px 0 0' }}>
              {t('account.device.waiting', { code: deviceCode.userCode, time: new Date(deviceCode.expiresAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }) })}
            </p>
            <div className="oauth-device-footer">
              <button className="btn" data-cancel onClick={() => void cancelOAuth()}>{t('account.device.cancel')}</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
