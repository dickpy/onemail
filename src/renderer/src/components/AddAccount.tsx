import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Mail,
  PlugZap,
  Server,
  ShieldCheck,
  SlidersHorizontal
} from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import type { DetectedConfig, EwsAuth, OAuthDeviceCode, ProviderId } from '../../../shared/types'
import { useApp } from '../store'
import { cn } from '../utils'
import { BrandMark } from './Brand'
import { ProviderLogo } from './ProviderLogo'

const providers: { id: ProviderId; name?: string; nameKey?: string; color: string; mark: string }[] = [
  { id: 'gmail', name: 'Gmail', color: '#ea4335', mark: 'G' },
  { id: 'icloud', name: 'iCloud', color: '#3b82f6', mark: 'i' },
  { id: 'outlook', nameKey: 'account.providers.outlook', color: '#0078d4', mark: 'O' },
  { id: 'exchange', nameKey: 'account.providers.exchange', color: '#2563a8', mark: 'E' },
  { id: 'netease', nameKey: 'account.providers.netease', color: '#d7262e', mark: '163' },
  { id: 'qq', nameKey: 'account.providers.qq', color: '#12b7f5', mark: 'QQ' },
  { id: 'yahoo', name: 'Yahoo', color: '#7b0099', mark: 'Y' },
  { id: 'fastmail', name: 'Fastmail', color: '#1f6feb', mark: 'F' },
  { id: 'zoho', name: 'Zoho', color: '#e42527', mark: 'Z' },
  { id: 'aol', name: 'AOL', color: '#1d7dfa', mark: 'A' },
  { id: 'spacemail', name: 'SpaceMail', color: '#6b5cff', mark: 'S' },
  { id: 'proton', name: 'Proton Mail', color: '#6d4aff', mark: 'P' },
  { id: 'imap', nameKey: 'account.providers.imap', color: '#6b7280', mark: '@' }
]

function sampleEmail(id: ProviderId) {
  if (id === 'gmail') return 'user@gmail.com'
  if (id === 'outlook') return 'user@outlook.com'
  if (id === 'exchange') return 'user@contoso.com'
  if (id === 'icloud') return 'user@icloud.com'
  if (id === 'yahoo') return 'user@yahoo.com'
  if (id === 'fastmail') return 'user@fastmail.com'
  if (id === 'netease') return 'user@163.com'
  if (id === 'qq') return 'user@qq.com'
  if (id === 'zoho') return 'user@zoho.com'
  if (id === 'aol') return 'user@aol.com'
  if (id === 'spacemail') return 'user@spacemail.com'
  if (id === 'proton') return 'user@proton.me'
  return 'user@example.com'
}

function providerForDomain(domain: string): ProviderId | undefined {
  if (['163.com', '126.com', 'yeah.net', '188.com', 'vip.163.com', 'vip.126.com', 'vip.yeah.net', 'vip.188.com'].includes(domain)) return 'netease'
  if (['qq.com', 'foxmail.com', 'vip.qq.com', 'vip.foxmail.com'].includes(domain)) return 'qq'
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

export function AddAccount() {
  const { t, i18n } = useTranslation()
  const accounts = useApp((state) => state.accounts)
  const settings = useApp((state) => state.settings)
  const form = useApp((state) => state.accountForm)
  const closeAccountForm = useApp((state) => state.closeAccountForm)
  const inSettings = useApp((state) => !!state.settingsTab)
  const toast = useApp((state) => state.toast)
  const editing = form?.mode === 'edit' ? accounts.find((account) => account.id === form.accountId) : undefined
  const [provider, setProvider] = useState<ProviderId>(editing?.provider ?? 'gmail')
  const [email, setEmail] = useState(editing?.email ?? '')
  const [displayName, setDisplayName] = useState(editing?.displayName ?? '')
  const [fullName, setFullName] = useState(editing?.fullName ?? '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [config, setConfig] = useState<DetectedConfig | null>(null)
  const [customServers, setCustomServers] = useState(Boolean(editing))
  const [advancedOpen, setAdvancedOpen] = useState(Boolean(editing))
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
  const [step, setStep] = useState<'provider' | 'details'>(editing ? 'details' : 'provider')
  const [oauthTokens, setOauthTokens] = useState<{ accessToken: string; refreshToken?: string; expiresAt?: number } | null>(editing?.oauth ?? null)
  const [deviceCode, setDeviceCode] = useState<OAuthDeviceCode | null>(null)
  const oauthSessionRef = useRef<string | null>(null)
  const oauthCancelledRef = useRef(false)
  const [aliases, setAliases] = useState((editing?.aliases ?? []).join('\n'))
  const [signature, setSignature] = useState(editing?.signature ?? '')
  const [syncMode, setSyncMode] = useState(editing?.sync ?? 'imap')
  const domain = email.trim().split('@')[1]?.toLowerCase() ?? ''
  const detection = useRef(0)
  const resolvedProvider = providerForDomain(domain) ?? provider
  const isGmailAccount = resolvedProvider === 'gmail'
  const isMicrosoftAccount = resolvedProvider === 'outlook'
  const isExchangeAccount = resolvedProvider === 'exchange'
  const isCodeAccount=resolvedProvider==='netease'||resolvedProvider==='qq'
  const oauthCapable = !isCodeAccount && (isGmailAccount || isMicrosoftAccount) && (!!domain || accounts.length>0)
  const [testResult,setTestResult]=useState<{ok:boolean;message:string}>()
  const providerLabel = (item: (typeof providers)[number]) => item.nameKey ? t(item.nameKey) : item.name ?? item.id
  const providerName = (id: ProviderId) => {
    const item = providers.find((entry) => entry.id === id)
    return item ? providerLabel(item) : id
  }

  useEffect(() => {
    if (editing?.imap.host) {
      setImapHost(editing.imap.host)
      setSmtpHost(editing.smtp.host)
    }
  }, [editing])

  useEffect(() => () => {
    oauthCancelledRef.current = true
    const sessionId = oauthSessionRef.current
    if (sessionId) void window.onemail.oauthDeviceCancel(sessionId)
  }, [])

  const detect = async () => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return
    const version=++detection.current
    setBusy(true)
    try {
      const detected = await window.onemail.detectAccount(email.trim())
      if (detection.current!==version) return
      if (provider === 'exchange' && detected.provider === 'imap') {
        setCustomServers(true)
        setConfig(null)
        if (!editing) setSyncMode('ews')
        toast('info', t('account.errors.ewsAutodiscoverFailed'))
        return
      }
      setConfig(detected)
      setProvider(detected.provider)
      setImapHost(detected.imap.host)
      setImapPort(detected.imap.port)
      setImapSecure(detected.imap.secure)
      setSmtpHost(detected.smtp.host)
      setSmtpPort(detected.smtp.port)
      setSmtpSecure(detected.smtp.secure)
      setCustomServers(detected.sync === 'ews')
      if (detected.sync === 'ews') {
        setEwsUrl(detected.ews?.url ?? '')
        setEwsAuth(detected.ews?.auth ?? 'integrated')
        if (!editing) setSyncMode('ews')
      } else if (!editing) {
        setSyncMode(detected.sync)
      }
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      if (detection.current===version) setBusy(false)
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

  const effectiveSyncMode = () => (
    syncMode === 'gmail' && (resolvedProvider === 'gmail' || editing?.sync === 'gmail')
      ? 'gmail'
      : syncMode === 'graph' && (resolvedProvider === 'outlook' || editing?.sync === 'graph')
        ? 'graph'
        : syncMode === 'ews' && (resolvedProvider === 'exchange' || editing?.sync === 'ews')
          ? 'ews'
          : 'imap'
  )
  const usesIntegratedEws = effectiveSyncMode() === 'ews' && ewsAuth === 'integrated'

  const ewsPayload = () => ({
    url: ewsUrl.trim(),
    fallbackUrls: config?.sync === 'ews' ? config.ews?.fallbackUrls : editing?.ews?.fallbackUrls,
    auth: ewsAuth,
    username: ewsUsername.trim() || undefined,
    insecureTls: ewsInsecure
  })

  const test = async () => {
    if (isCodeAccount && !password) return toast('error',t('work.required'))
    const effectiveSync = effectiveSyncMode()
    if (effectiveSync === 'ews' && !ewsUrl.trim()) {
      setTestResult({ ok: false, message: t('account.errors.ewsUrlRequired') })
      return
    }
    setBusy(true)
    try {
      const result = await window.onemail.testAccount({
        email,
        displayName,
        fullName,
        password,
        provider:resolvedProvider,
        oauth: effectiveSync === 'graph' || effectiveSync === 'gmail' ? oauthTokens ?? undefined : undefined,
        sync: effectiveSync,
        ews: effectiveSync === 'ews' ? ewsPayload() : editing?.ews,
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
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      toast('error', t('account.errors.invalidEmail'))
      return
    }
    const effectiveSync = effectiveSyncMode()
    const integratedEws = effectiveSync === 'ews' && ewsAuth === 'integrated'
    if (effectiveSync === 'ews' && !ewsUrl.trim()) {
      toast('error', t('account.errors.ewsUrlRequired'))
      return
    }
    if (!editing && !password && !oauthTokens && !usesIntegratedEws) {
      toast('error', t(isCodeAccount?'work.required':oauthCapable||isExchangeAccount?'account.errors.needCredential':'account.errors.imapNeedsPassword'))
      return
    }
    setBusy(true)
    try {
      const effectiveOAuth = effectiveSync === 'graph' || effectiveSync === 'gmail' ? oauthTokens ?? undefined : undefined
      if (effectiveSync === 'imap' && !password && !(editing && editing.sync === 'imap')) {
        toast('error', t('account.errors.imapNeedsPassword'))
        return
      }
      if ((effectiveSync === 'graph' || effectiveSync === 'gmail') && !effectiveOAuth) {
        toast('error', t('account.errors.oauthNeeded'))
        return
      }
      if (editing) {
        await window.onemail.updateAccount({
          ...editing,
          email: cleanEmail,
          displayName: displayName || editing.displayName,
          fullName,
          provider: resolvedProvider,
          imap: { host: imapHost.trim(), port: imapPort, secure: imapSecure, username: cleanEmail },
          smtp: { host: smtpHost.trim(), port: smtpPort, secure: smtpSecure, username: cleanEmail },
          ews: effectiveSync === 'ews' ? ewsPayload() : editing.ews,
          oauth: effectiveOAuth ?? editing.oauth,
          aliases: aliases.split(/\n|,/).map((item) => item.trim()).filter(Boolean),
          signature,
          sync: effectiveSync
        }, integratedEws ? undefined : password || undefined)
        toast('success', t('account.toast.updated'))
      } else {
        await window.onemail.addAccount({
          email: cleanEmail,
          displayName: displayName || email,
          fullName,
          password: integratedEws ? undefined : password || undefined,
          provider: resolvedProvider,
          oauth: effectiveOAuth,
          imap: { host: imapHost.trim(), port: imapPort, secure: imapSecure, username: cleanEmail },
          smtp: { host: smtpHost.trim(), port: smtpPort, secure: smtpSecure, username: cleanEmail },
          ews: effectiveSync === 'ews' ? ewsPayload() : undefined,
          aliases: aliases.split(/\n|,/).map((item) => item.trim()).filter(Boolean),
          signature,
          sync: effectiveSync
        })
        toast('success', t('account.toast.added'))
      }
      await useApp.getState().refreshSnapshot()
      closeAccountForm()
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const providerTint = providers.find((item) => item.id === resolvedProvider)?.color ?? '#0f81fe'
  const protocolLabel = syncMode === 'gmail'
    ? 'Gmail API'
    : syncMode === 'graph'
      ? 'Microsoft Graph'
      : syncMode === 'ews'
        ? 'Exchange · EWS'
        : isExchangeAccount ? 'Exchange · IMAP' : 'IMAP · SMTP'
  const connected = Boolean(testResult?.ok) || Boolean(oauthTokens && (syncMode === 'graph' || syncMode === 'gmail'))
  const back = () => {
    if (!editing && step === 'details') setStep('provider')
    else closeAccountForm()
  }
  const openWebmail = () => void window.onemail.openExternal(
    resolvedProvider === 'qq'
      ? 'https://mail.qq.com/'
      : domain.endsWith('126.com')
        ? 'https://mail.126.com/'
        : domain.endsWith('yeah.net')
          ? 'https://www.yeah.net/'
          : 'https://mail.163.com/'
  )

  const chooseProvider = (id: ProviderId) => {
    setProvider(id)
    setSyncMode(id === 'gmail' ? 'gmail' : id === 'outlook' ? 'graph' : id === 'exchange' ? 'ews' : 'imap')
    setCustomServers(id === 'exchange' || id === 'imap')
    setAdvancedOpen(id === 'exchange' || id === 'imap')
    setOauthTokens(null)
    setConfig(null)
    setTestResult(undefined)
    setStep('details')
  }
  const providerOption = (item: (typeof providers)[number], featured = false) => (
    <button
      key={item.id}
      type="button"
      className={cn('acct-provider-option', featured && 'acct-provider-option-featured')}
      onClick={() => chooseProvider(item.id)}
    >
      <span className="acct-provider-option-logo">
        <ProviderLogo email={sampleEmail(item.id)} provider={item.id} size={featured ? 30 : 26} />
      </span>
      <span className="acct-provider-option-copy">
        <b>{providerLabel(item)}</b>
        <small>{t(`account.providerHints.${item.id}`)}</small>
      </span>
      <ArrowRight size={15} className="acct-provider-option-arrow" />
    </button>
  )
  const loginProviders = providers.filter(item => ['gmail', 'outlook'].includes(item.id))
  const mailProviders = providers.filter(item => !['gmail', 'outlook', 'imap'].includes(item.id))

  return (
    <div className="account-onboarding" onKeyDown={event => {
      if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
      event.preventDefault()
      if (deviceCode) void cancelOAuth()
      else if (!busy && (accounts.length || step === 'details')) back()
    }}>
      <main className="account-work">
        <div className={cn('account-sheet', step === 'provider' ? 'acct-setup-sheet' : 'acct-detail-sheet')}>
          {editing || step === 'details' || accounts.length > 0 ? <div className="acct-top">
            <button className="acct-back" onClick={back} autoFocus={inSettings}>
              <ArrowLeft size={14} />{t('account.back')}
            </button>
            <div className="acct-top-right">
              <span className="acct-steps" aria-hidden="true">
                <i className={step === 'provider' ? 'on' : 'done'} />
                <i className={step === 'details' ? 'on' : ''} />
              </span>
              {step === 'details' ? (
                <span className={cn('acct-state', connected && 'ok')}>
                  {connected ? t('account.status.connected') : t('account.status.pending')}
                </span>
              ) : null}
            </div>
          </div> : null}

          {step === 'provider' ? (
            <>
              <header className="acct-home-head">
                <span className="acct-home-mark"><BrandMark size={46} /></span>
                <p className="acct-eyebrow">{accounts.length === 0 ? t('account.home.eyebrow') : t('account.titleAdd')}</p>
                <h1>{accounts.length === 0 ? t('account.home.title') : t('account.chooseProvider')}</h1>
                <p className="acct-home-lead">{accounts.length === 0 ? t('account.home.lead') : t('account.subtitleAdd')}</p>
              </header>

              <section className="acct-method-section">
                <div className="acct-method-heading">
                  <span className="acct-method-icon"><KeyRound size={15} /></span>
                  <div><h2>{t('account.methods.login')}</h2><p>{t('account.methods.loginHint')}</p></div>
                </div>
                <div className="acct-provider-list acct-provider-grid acct-provider-grid-featured">
                  {loginProviders.map(item => providerOption(item, true))}
                </div>
              </section>

              <section className="acct-method-section">
                <div className="acct-method-heading">
                  <span className="acct-method-icon"><Mail size={15} /></span>
                  <div><h2>{t('account.methods.providers')}</h2><p>{t('account.methods.providersHint')}</p></div>
                </div>
                <div className="acct-provider-list acct-provider-grid">
                  {mailProviders.map(item => providerOption(item))}
                </div>
              </section>

              <button type="button" className="acct-manual-card" onClick={() => chooseProvider('imap')}>
                <span className="acct-manual-icon"><Building2 size={18} /></span>
                <span className="acct-manual-copy">
                  <b>{t('account.methods.manual')}</b>
                  <small>{t('account.methods.manualHint')}</small>
                </span>
                <span className="acct-manual-action">{t('account.methods.configure')}<ArrowRight size={14} /></span>
              </button>
              <p className="acct-fineprint acct-fineprint-center"><ShieldCheck size={12} />{t('account.onboarding.privacy')}</p>
            </>
          ) : (
            <>
              <header className="acct-head">
                <span className="acct-head-logo" style={{ '--acct-tint': providerTint } as CSSProperties}>
                  <ProviderLogo email={email || sampleEmail(resolvedProvider)} provider={resolvedProvider} size={40} />
                </span>
                <div className="acct-head-copy">
                  <p className="acct-eyebrow">
                    {editing ? t('account.titleEdit') : t('account.titleAdd')}
                    <span className="acct-eyebrow-dot" />
                    {protocolLabel}
                  </p>
                  <h1>{providerName(resolvedProvider)}</h1>
                </div>
              </header>
              <p className="acct-sub">
                {editing ? t('account.subtitleEdit') : t('account.connectLead')}
              </p>

              <div className="acct-form">
                <div className="field acct-field">
                  <label htmlFor="acct-email">{t('account.email')}</label>
                  <div className="acct-inputwrap">
                    <input
                      id="acct-email"
                      className="input"
                      type="email"
                      value={email}
                      disabled={busy}
                      onChange={(event) => {
                        detection.current++
                        setTestResult(undefined)
                        setConfig(null)
                        if (!editing) {
                          setImapHost('')
                          setSmtpHost('')
                          setOauthTokens(null)
                          setSyncMode(provider === 'exchange' ? 'ews' : 'imap')
                        }
                        setEmail(event.target.value)
                      }}
                      onBlur={() => {
                        const untouchedExchange = provider === 'exchange' && !ewsUrl && !imapHost && !smtpHost
                        if (!config && (!customServers || untouchedExchange)) void detect()
                      }}
                      placeholder={t('account.emailPlaceholder')}
                      autoFocus
                    />
                    <button type="button" className="acct-inline" onClick={() => void detect()} disabled={!email.includes('@') || busy}>
                      {t('account.autoDetect')}
                    </button>
                  </div>
                  {config && !isCodeAccount ? (
                    <div className="acct-detect">
                      <CheckCircle2 size={13} />
                      <b>{providerName(config.provider)}</b>
                      <span>{
                        config.source === 'known'
                          ? t('account.detected.known')
                          : config.source === 'dns'
                            ? t('account.detected.dns')
                            : config.source === 'autodiscover'
                              ? t('account.detected.autodiscover')
                              : t('account.detected.auto')
                      }</span>
                      <span className="acct-detect-host">{config.sync === 'ews' && config.ews?.url ? config.ews.url : config.imap.host}</span>
                    </div>
                  ) : null}
                </div>

                {isExchangeAccount ? (
                  <div className="field acct-field">
                    <label>{t('account.sync')}</label>
                    <div className="acct-seg" role="group" aria-label={t('account.sync')}>
                      <button type="button" aria-pressed={syncMode === 'ews'} onClick={() => setSyncMode('ews')}>
                        {t('account.servers.exchangeEws')}
                      </button>
                      <button type="button" aria-pressed={syncMode === 'imap'} onClick={() => setSyncMode('imap')}>
                        {t('account.servers.exchangeImap')}
                      </button>
                    </div>
                  </div>
                ) : null}

                {oauthCapable ? (
                  <div className="field acct-field">
                    <label>{t('account.sync')}</label>
                    <div className="acct-seg" role="group" aria-label={t('account.sync')}>
                      <button type="button" aria-pressed={syncMode === 'imap'} onClick={() => setSyncMode('imap')}>
                        IMAP · SMTP
                      </button>
                      {isMicrosoftAccount || syncMode === 'graph' ? (
                        <button type="button" aria-pressed={syncMode === 'graph'} onClick={() => setSyncMode('graph')}>
                          Microsoft Graph
                        </button>
                      ) : null}
                      {isGmailAccount || syncMode === 'gmail' ? (
                        <button type="button" aria-pressed={syncMode === 'gmail'} onClick={() => setSyncMode('gmail')}>
                          Gmail API
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {syncMode === 'imap' || syncMode === 'ews' ? (
                  usesIntegratedEws ? (
                    <div className="acct-callout">
                      <span className="acct-callout-icon"><ShieldCheck size={14} /></span>
                      <span className="acct-callout-copy">
                        <b>{t('account.calloutIntegratedTitle')}</b>
                        <small>{t('account.hints.integrated')}</small>
                      </span>
                    </div>
                  ) : (
                  <div className="field acct-field">
                    <label htmlFor="acct-secret">{t(isCodeAccount ? 'work.credential' : 'account.password')}</label>
                    <div className="acct-inputwrap">
                      <input
                        id="acct-secret"
                        className="input"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(event) => { setTestResult(undefined); setPassword(event.target.value) }}
                        placeholder={editing ? t('account.passwordPlaceholderEdit') : t(isCodeAccount ? 'work.required' : 'account.passwordPlaceholderNew')}
                        onKeyDown={(event) => { if (event.key === 'Enter' && !busy) void save() }}
                        style={{ paddingRight: 46 }}
                      />
                      <button type="button" className="acct-reveal" onClick={() => setShowPassword((value) => !value)} aria-label={t('account.password')}>
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    {isCodeAccount ? (
                      <div className="acct-callout">
                        <span className="acct-callout-icon"><Info size={14} /></span>
                        <span className="acct-callout-copy">
                          <b>{t('account.calloutCodeTitle')}</b>
                          <small>{t(resolvedProvider === 'qq' ? 'account.hints.qq' : 'account.hints.netease')}</small>
                        </span>
                        <button type="button" className="acct-callout-link" onClick={openWebmail}>
                          {t('account.getAuthorizationCode')}<ArrowUpRight size={12} />
                        </button>
                      </div>
                    ) : isExchangeAccount ? (
                      <div className="acct-callout">
                        <span className="acct-callout-icon"><Info size={14} /></span>
                        <span className="acct-callout-copy">
                          <b>{t('account.calloutExchangeTitle')}</b>
                          <small>{t('account.hints.exchange')}</small>
                        </span>
                        {!customServers ? (
                          <button type="button" className="acct-callout-link" onClick={() => setCustomServers(true)}>
                            {t('account.servers.show')}<ArrowUpRight size={12} />
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <p className="acct-hint">{t('account.hints.other')}</p>
                    )}
                  </div>
                  )
                ) : (
                  <button type="button" className="acct-oauth" onClick={() => void oauth(isGmailAccount ? 'google' : 'microsoft')} disabled={busy}>
                    <span className="acct-oauth-logo">
                      <ProviderLogo email={email || sampleEmail(resolvedProvider)} provider={resolvedProvider} size={28} />
                    </span>
                    <span className="acct-oauth-copy">
                      <b>{isGmailAccount ? t('account.oauth.google') : t('account.oauth.microsoft')}</b>
                      <small>{oauthTokens ? t('account.oauth.ready') : t('account.oauthDescribe')}</small>
                    </span>
                    {oauthTokens ? <CheckCircle2 size={18} className="acct-oauth-check" /> : <ArrowUpRight size={16} className="acct-oauth-arrow" />}
                  </button>
                )}

                <div className="acct-advanced-row">
                  <button type="button" aria-expanded={advancedOpen} onClick={() => setAdvancedOpen((value) => !value)}>
                    <SlidersHorizontal size={14} />
                    <span>{t('account.advancedSettings')}</span>
                    <ChevronDown size={13} className={cn('acct-chev', advancedOpen && 'open')} />
                  </button>
                  <i />
                  <button type="button" aria-expanded={customServers} onClick={() => setCustomServers((value) => !value)}>
                    <Server size={14} />
                    <span>{customServers ? t('account.servers.hide') : t('account.servers.show')}</span>
                    <ChevronDown size={13} className={cn('acct-chev', customServers && 'open')} />
                  </button>
                </div>
                {advancedOpen ? (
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
                ) : null}
                {customServers ? (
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
                ) : null}
              </div>

              {testResult ? (
                <div role="status" className={cn('acct-result', testResult.ok ? 'ok' : 'fail')}>
                  {testResult.ok ? <CheckCircle2 size={15} /> : <Info size={15} />}
                  <span>{testResult.message}</span>
                </div>
              ) : null}

              <div className="acct-foot">
                <button className="btn acct-ghost" onClick={() => void test()} disabled={busy}>
                  <PlugZap size={14} />{t('account.test')}
                </button>
                <span className="spacer" />
                <button className="btn primary acct-primary" onClick={() => void save()} disabled={busy}>
                  {busy ? <span className="spinner" /> : null}
                  {editing ? t('account.saveEdit') : t(isCodeAccount ? 'work.credentials' : 'account.saveAdd')}
                  {!busy ? <ArrowRight size={15} /> : null}
                </button>
              </div>
              <p className="acct-fineprint acct-fineprint-center"><ShieldCheck size={12} />{t('account.privacyShort')}</p>
            </>
          )}
        </div>
      </main>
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
