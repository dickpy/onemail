import {
  ArrowLeft,
  ArrowRight,
  Check,
  Cloud,
  Eye,
  EyeOff,
  KeyRound,
  Server,
  ShieldCheck,
  Sparkles
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { DetectedConfig, OAuthDeviceCode, ProviderId } from '../../../shared/types'
import { useApp } from '../store'
import { cn } from '../utils'
import { BrandMark } from './Brand'
import { ProviderLogo } from './ProviderLogo'

const providers: { id: ProviderId; name?: string; nameKey?: string; color: string; mark: string }[] = [
  { id: 'gmail', name: 'Gmail', color: '#ea4335', mark: 'G' },
  { id: 'icloud', name: 'iCloud', color: '#3b82f6', mark: 'i' },
  { id: 'outlook', name: 'Outlook', color: '#0078d4', mark: 'O' },
  { id: 'netease', nameKey: 'account.providers.netease', color: '#d7262e', mark: '163' },
  { id: 'qq', nameKey: 'account.providers.qq', color: '#12b7f5', mark: 'QQ' },
  { id: 'yahoo', name: 'Yahoo', color: '#7b0099', mark: 'Y' },
  { id: 'fastmail', name: 'Fastmail', color: '#1f6feb', mark: 'F' },
  { id: 'imap', nameKey: 'account.providers.imap', color: '#6b7280', mark: '@' }
]

function sampleEmail(id: ProviderId) {
  if (id === 'gmail') return 'user@gmail.com'
  if (id === 'outlook') return 'user@outlook.com'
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
  return undefined
}

export function AddAccount() {
  const { t, i18n } = useTranslation()
  const accounts = useApp((state) => state.accounts)
  const settings = useApp((state) => state.settings)
  const form = useApp((state) => state.accountForm)
  const setView = useApp((state) => state.setView)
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
  const [imapHost, setImapHost] = useState(editing?.imap.host ?? '')
  const [imapPort, setImapPort] = useState(editing?.imap.port ?? 993)
  const [imapSecure, setImapSecure] = useState(editing?.imap.secure ?? true)
  const [smtpHost, setSmtpHost] = useState(editing?.smtp.host ?? '')
  const [smtpPort, setSmtpPort] = useState(editing?.smtp.port ?? 465)
  const [smtpSecure, setSmtpSecure] = useState(editing?.smtp.secure ?? true)
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState<'provider' | 'details'>('provider')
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
      setConfig(detected)
      setProvider(detected.provider)
      setImapHost(detected.imap.host)
      setImapPort(detected.imap.port)
      setImapSecure(detected.imap.secure)
      setSmtpHost(detected.smtp.host)
      setSmtpPort(detected.smtp.port)
      setSmtpSecure(detected.smtp.secure)
      setCustomServers(false)
      if (!editing) setSyncMode(detected.sync)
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
        : 'imap'
  )

  const test = async () => {
    if (isCodeAccount && !password) return toast('error',t('work.required'))
    setBusy(true)
    try {
      const effectiveSync = effectiveSyncMode()
      const result = await window.onemail.testAccount({
        email,
        displayName,
        fullName,
        password,
        provider:resolvedProvider,
        oauth: effectiveSync === 'imap' ? undefined : oauthTokens ?? undefined,
        sync: effectiveSync,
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
    if (!editing && !password && !oauthTokens) {
      toast('error', t(isCodeAccount?'work.required':oauthCapable?'account.errors.needCredential':'account.errors.imapNeedsPassword'))
      return
    }
    setBusy(true)
    try {
      const effectiveSync = effectiveSyncMode()
      const effectiveOAuth = effectiveSync === 'imap' ? undefined : oauthTokens ?? undefined
      if (effectiveSync === 'imap' && !password && !(editing && editing.sync === 'imap')) {
        toast('error', t('account.errors.imapNeedsPassword'))
        return
      }
      if (effectiveSync !== 'imap' && !effectiveOAuth) {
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
          oauth: effectiveOAuth ?? editing.oauth,
          aliases: aliases.split(/\n|,/).map((item) => item.trim()).filter(Boolean),
          signature,
          sync: effectiveSync
        }, password || undefined)
        toast('success', t('account.toast.updated'))
      } else {
        await window.onemail.addAccount({
          email: cleanEmail,
          displayName: displayName || email,
          fullName,
          password: password || undefined,
          provider: resolvedProvider,
          oauth: effectiveOAuth,
          imap: { host: imapHost.trim(), port: imapPort, secure: imapSecure, username: cleanEmail },
          smtp: { host: smtpHost.trim(), port: smtpPort, secure: smtpSecure, username: cleanEmail },
          aliases: aliases.split(/\n|,/).map((item) => item.trim()).filter(Boolean),
          signature,
          sync: effectiveSync
        })
        toast('success', t('account.toast.added'))
      }
      await useApp.getState().refreshSnapshot()
      setView(form?.mode === 'edit' ? 'settings' : 'mail')
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  if (accounts.length === 0 && step === 'provider') {
    return (
      <div className="onboarding">
        <div className="onboarding-card">
          <div className="onboarding-logo"><BrandMark size={68} /></div>
          <h1>{t('account.onboarding.headline')}</h1>
          <p className="lead">{t('account.onboarding.lead')}</p>
          <div className="onboarding-actions">
            <button className="btn primary" style={{ height: 44, padding: '0 22px', borderRadius: 22 }} onClick={() => setStep('details')}>
              {t('account.onboarding.firstAccount')} <ArrowRight size={16} />
            </button>
          </div>
          <div className="provider-strip">
            {providers.slice(0, 5).map((item) => (
              <span key={item.id}><ProviderLogo email={sampleEmail(item.id)} provider={item.id} size={15} />{providerLabel(item)}</span>
            ))}
          </div>
          <p className="faint" style={{ fontSize: 11, marginTop: 30 }}>
            <ShieldCheck size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
            {t('account.onboarding.privacy')}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="onboarding account-onboarding">
      <div className="account-sheet">
        <button className="btn" style={{ marginBottom: 18 }} onClick={() => {
          if (!editing && step==='details') setStep('provider')
          else setView(editing?'settings':'mail')
        }}>
          <ArrowLeft size={14} /> {t('account.back')}
        </button>
        <h1>{isCodeAccount && <ProviderLogo email={email || sampleEmail(resolvedProvider)} provider={resolvedProvider} size={31}/>}
          {editing ? t('account.titleEdit') : isCodeAccount ? providerName(resolvedProvider):t('account.titleAdd')}</h1>
        <p className="muted" style={{ margin: '0 0 24px', lineHeight: 1.6 }}>
          {editing ? t('account.subtitleEdit') : isCodeAccount ? t('work.accountHelp'):t('account.subtitleAdd')}
        </p>
        {step === 'provider' && !editing ? (
          <div className="provider-grid" style={{ marginBottom: 18 }}>
            {providers.map((item) => (
              <button
                key={item.id}
                className="provider-button"
                style={{ borderColor: provider === item.id ? item.color : undefined }}
                onClick={() => {
                  setProvider(item.id)
                  setStep('details')
                }}
              >
                <ProviderLogo email={sampleEmail(item.id)} provider={item.id} size={24} />
                {providerLabel(item)}
              </button>
            ))}
          </div>
        ) : (
          <>
            <div className="field">
              <label>{t('account.email')}</label>
              <div className="row">
                <input className="input" type="email" value={email} disabled={busy} onChange={(event) => {
                  detection.current++
                  setTestResult(undefined)
                  setConfig(null)
                  if (!editing) {
                    setImapHost('')
                    setSmtpHost('')
                    setOauthTokens(null)
                    setSyncMode('imap')
                  }
                  setEmail(event.target.value)
                }} onBlur={() => {if (!customServers && !config) void detect()}} placeholder={t('account.emailPlaceholder')} autoFocus />
                <button className="btn" onClick={() => void detect()} disabled={!email.includes('@') || busy}>{t('account.autoDetect')}</button>
              </div>
            </div>
            {config && !isCodeAccount ? (
              <div className="banner" style={{ marginBottom: 14 }}>
                <Check size={15} />
                <div>
                  <b>{config.provider.toUpperCase()}</b>
                  <span className="muted"> · {config.source === 'known' ? t('account.detected.known') : config.source === 'dns' ? t('account.detected.dns') : t('account.detected.auto')}</span>
                  {config.note ? <div className="faint" style={{ fontSize: 11, marginTop: 3 }}>{config.note}</div> : null}
                </div>
              </div>
            ) : null}
            <details className="account-advanced-settings" {...(editing ? { open: true } : {})}>
              <summary>{t('account.advancedSettings')}</summary>
              <div className="row">
                <div className="field">
                  <label>{t('account.displayName')}</label>
                  <input className="input" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder={t('account.displayNamePlaceholder')} />
                </div>
                <div className="field">
                  <label>{t('account.fullName')}</label>
                  <input className="input" value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder={t('account.fullNamePlaceholder')} />
                </div>
              </div>
              <div className="field">
                <label>{t('account.aliases')}</label>
                <textarea className="textarea" value={aliases} onChange={(event) => setAliases(event.target.value)} placeholder={t('account.aliasesPlaceholder')} style={{ minHeight: 64 }} />
              </div>
              <div className="field">
                <label>{t('account.signature')}</label>
                <textarea className="textarea" value={signature} onChange={(event) => setSignature(event.target.value)} placeholder={t('account.signaturePlaceholder')} style={{ minHeight: 70 }} />
              </div>
            </details>
            {oauthCapable ? (
              <div className="field">
                <label>{t('account.sync')}</label>
                <select className="select" value={syncMode} onChange={(event) => setSyncMode(event.target.value as 'imap' | 'gmail' | 'graph')}>
                  <option value="imap">IMAP / SMTP</option>
                  {isMicrosoftAccount || syncMode === 'graph' ? <option value="graph">Microsoft Graph</option> : null}
                  {isGmailAccount || syncMode === 'gmail' ? <option value="gmail">Gmail API</option> : null}
                </select>
              </div>
            ) : null}
            <div className="field">
              <label>{t(isCodeAccount?'work.credential':'account.password')}</label>
              <div style={{ position: 'relative' }}>
                <input className="input" type={showPassword ? 'text' : 'password'} value={password}
                  onChange={(event) => {setTestResult(undefined);setPassword(event.target.value)}}
                  placeholder={editing ? t('account.passwordPlaceholderEdit') : t(isCodeAccount?'work.required':'account.passwordPlaceholderNew')}
                  onKeyDown={event=>{if (event.key==='Enter' && !busy) void save()}} style={{ paddingRight: 40 }} />
                <button className="icon-button" style={{ position: 'absolute', right: 3, top: 3 }} onClick={() => setShowPassword((value) => !value)}>
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {!isCodeAccount && <span className="faint">{t('account.hints.other')}</span>}
              {resolvedProvider === 'netease' || resolvedProvider === 'qq' ? (
                <button type="button" className="link-button" onClick={() => void window.onemail.openExternal(
                  resolvedProvider === 'qq' ? 'https://mail.qq.com/' : domain.endsWith('126.com')?'https://mail.126.com/':
                    domain.endsWith('yeah.net')?'https://www.yeah.net/':'https://mail.163.com/'
                )}>{t('account.getAuthorizationCode')}</button>
              ) : null}
            </div>
            {oauthCapable ? (
              <div className="row">
                {isMicrosoftAccount || syncMode === 'graph' ? (
                  <button className="btn" onClick={() => void oauth('microsoft')} disabled={busy}>
                    <Cloud size={14} /> {t('account.oauth.microsoft')}
                  </button>
                ) : null}
                {isGmailAccount || syncMode === 'gmail' ? (
                  <button className="btn" onClick={() => void oauth('google')} disabled={busy}>
                    <KeyRound size={14} /> {t('account.oauth.google')}
                  </button>
                ) : null}
              </div>
            ) : null}
            {oauthTokens && oauthCapable ? <p className="muted" style={{ fontSize: 12 }}><Check size={12} /> {t('account.oauth.ready')}</p> : null}
            <button className="link-button" onClick={() => setCustomServers((value) => !value)}>
              <Server size={14} /> {customServers ? t('account.servers.hide') : t('account.servers.show')}
            </button>
            {customServers ? (
              <div style={{ marginTop: 14 }}>
                <div className="row">
                  <div className="field">
                    <label>{t('account.servers.imap')}</label>
                    <input className="input" value={imapHost} onChange={(event) => setImapHost(event.target.value)} placeholder="imap.example.com" />
                  </div>
                  <div className="field" style={{ maxWidth: 100 }}>
                    <label>{t('account.servers.port')}</label>
                    <input className="input" type="number" value={imapPort} onChange={(event) => setImapPort(Number(event.target.value))} />
                  </div>
                  <div className="field" style={{ maxWidth: 90 }}>
                    <label>TLS</label>
                    <select className="select" value={imapSecure ? '1' : '0'} onChange={(event) => setImapSecure(event.target.value === '1')}>
                      <option value="1">SSL</option>
                      <option value="0">STARTTLS</option>
                    </select>
                  </div>
                </div>
                <div className="row">
                  <div className="field">
                    <label>{t('account.servers.smtp')}</label>
                    <input className="input" value={smtpHost} onChange={(event) => setSmtpHost(event.target.value)} placeholder="smtp.example.com" />
                  </div>
                  <div className="field" style={{ maxWidth: 100 }}>
                    <label>{t('account.servers.port')}</label>
                    <input className="input" type="number" value={smtpPort} onChange={(event) => setSmtpPort(Number(event.target.value))} />
                  </div>
                  <div className="field" style={{ maxWidth: 90 }}>
                    <label>TLS</label>
                    <select className="select" value={smtpSecure ? '1' : '0'} onChange={(event) => setSmtpSecure(event.target.value === '1')}>
                      <option value="1">SSL</option>
                      <option value="0">STARTTLS</option>
                    </select>
                  </div>
                </div>
              </div>
            ) : null}
            {testResult && <div role="status" className={testResult.ok?'banner':'banner deadline'}>{testResult.message}</div>}
            <div className="modal-foot" style={{ padding: '18px 0 0', border: 0 }}>
              <button className="btn" onClick={() => void test()} disabled={busy}>{t('account.test')}</button>
              <span className="spacer" />
              <button className="btn primary" onClick={() => void save()} disabled={busy}>
                {busy ? <span className="spinner" /> : <Sparkles size={14} />}
                {editing ? t('account.saveEdit') : t(isCodeAccount?'work.credentials':'account.saveAdd')}
              </button>
            </div>
          </>
        )}
        {accounts.length > 0 && step === 'provider' ? (
          <button className="btn" onClick={() => setStep('details')} style={{ marginTop: 16 }}>
            {t('account.continueWith', { provider: providerName(provider) })}
          </button>
        ) : null}
      </div>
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
              <button className="btn" onClick={() => void cancelOAuth()}>{t('account.device.cancel')}</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
