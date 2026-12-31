import {
  ArrowLeft, ArrowRight, ArrowUpRight, CheckCircle2, ChevronDown, ChevronRight,
  Eye, EyeOff, Info, Mail, MoreHorizontal, Server, ShieldCheck, X
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { legacyMicrosoftId, oauthHosts, providerHelp } from '../../../shared/imapProviders'
import type { ImapOAuthProvider, OAuthTokens, DetectedConfig, EwsAuth, OAuthDeviceCode, ProviderId } from '../../../shared/types'
import { compactGooglePassword } from '../../../shared/gmailLogin'
import { useApp } from '../store'
import { cn } from '../utils'
import { BrandMark } from './Brand'
import { ProviderLogo } from './ProviderLogo'

const commonProviders: ProviderId[] = ['gmail', 'outlook', 'qq', 'netease', 'cloudmail', 'feishu', 'aliyun', 'exmail', 'exchange', 'icloud', 'fastmail']
const moreProviders: ProviderId[] = ['netease-enterprise', 'mail189', 'yahoo', 'zoho', 'aol', 'spacemail', 'proton']
const providerNames: Partial<Record<ProviderId, string>> = {
  cloudmail: 'Cloud Mail', gmail: 'Gmail', icloud: 'iCloud', yahoo: 'Yahoo', fastmail: 'Fastmail',
  zoho: 'Zoho', aol: 'AOL', spacemail: 'SpaceMail', proton: 'Proton Mail'
}
const validAddress = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
type Panel = 'account' | 'server' | 'profile'

function defaultSync(id: ProviderId, googleConfigured: boolean) {
  if (id === 'cloudmail') return 'cloudmail'
  if (id === 'gmail' && googleConfigured) return 'gmail'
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

export function AddAccount() {
  const { t, i18n } = useTranslation()
  const microsoftBrowser = useApp(state => !!state.settings?.oauth.microsoftClientId && state.settings.oauth.microsoftClientId !== legacyMicrosoftId)
  const googleConfigured = useApp(state => Boolean(state.settings?.oauth.googleClientId?.trim()))
  const accounts = useApp((state) => state.accounts)
  const form = useApp((state) => state.accountForm)
  const closeAccountForm = useApp((state) => state.closeAccountForm)
  const toast = useApp((state) => state.toast)
  const editing = form?.mode === 'edit' ? accounts.find((account) => account.id === form.accountId) : undefined
  const zh = i18n.language.startsWith('zh')
  const [route, setRoute] = useState(editing?.mailProxy?.includes('://') ? 'custom' : editing?.mailProxy || 'system')
  const [custom, setCustom] = useState(editing?.mailProxy?.includes('://') ? editing.mailProxy : 'http://127.0.0.1:7890')
  const mailProxy = route === 'custom' ? custom.trim() || 'invalid' : route
  const [provider, setProvider] = useState<ProviderId>(editing?.provider ?? 'imap')
  const [cloudUrl, setCloudUrl] = useState(editing?.cloudUrl ?? '')
  const [available, setAvailable] = useState<ImapOAuthProvider[]>([])
  const [preferOAuth, setPreferOAuth] = useState(!editing || !!editing.oauth?.mailProvider)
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
  const [step, setStep] = useState<'provider' | 'details'>(editing ? 'details' : 'provider')
  const [oauthTokens, setOauthTokens] = useState<OAuthTokens | null>(editing?.oauth ?? null)
  const [deviceCode, setDeviceCode] = useState<OAuthDeviceCode | null>(null)
  const oauthSessionRef = useRef<string | null>(null)
  const oauthCancelledRef = useRef(false)
  const oauthAttempt = useRef(0)
  const [browserPending, setBrowserPending] = useState(false)
  const [aliases, setAliases] = useState((editing?.aliases ?? []).join('\n'))
  const [signature, setSignature] = useState(editing?.signature ?? '')
  const [syncMode, setSyncMode] = useState(editing?.sync ?? 'imap')
  const domain = email.trim().split('@')[1]?.toLowerCase() ?? ''
  const detection = useRef(0)
  const isGmailAccount = provider === 'gmail'
  const isMicrosoftAccount = provider === 'outlook'
  const isExchangeAccount = provider === 'exchange'
  const isCodeAccount = provider === 'netease' || provider === 'qq'
  const googlePassword = isGmailAccount && syncMode === 'imap'
  const googleSignIn = isGmailAccount && syncMode === 'gmail'
  const isCloud = provider === 'cloudmail'
  const imapProvider = available.find(key => key === provider) || editing?.oauth?.mailProvider
  const useImapOAuth = !!imapProvider && preferOAuth && syncMode === 'imap'
  const signingIn = googleSignIn || syncMode === 'graph' || useImapOAuth
  const automaticEmail = googleSignIn || syncMode === 'graph' || (useImapOAuth && provider === 'fastmail')
  const providerLogin = t('account.oauth.providerLogin', {provider: providerNames[provider]})
  const oauthCapable = !!imapProvider || isMicrosoftAccount || (isGmailAccount && (googleConfigured || editing?.sync === 'gmail'))
  const checkNetworkOnly = googlePassword && !password && (!imapHost || (imapHost === 'imap.gmail.com' && imapPort === 993 && smtpHost === 'smtp.gmail.com' && smtpPort === 465))
  const [checkStep, setCheckStep] = useState('')
  useEffect(() => window.onemail.onMailCheck?.(setCheckStep), [])
  useEffect(() => { if (!busy) setCheckStep('') }, [busy])
  const [checkingNetwork, setCheckingNetwork] = useState(false)
  function explain(error: unknown) {
    const message = (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    if (/MAIL_PROXY_INVALID|ERR_PROXY|ERR_TUNNEL/.test(message)) return zh ? '代理连接失败，请检查网络设置中的地址和端口。' : 'Check your proxy address and port.'
    if (/EADDRINUSE/.test(message)) return zh ? '登录回调端口已被占用，请关闭其他授权窗口并重试。' : 'Close other sign-in windows and retry.'
    if (/fetch failed|net::|timeout|timed out|ETIMEDOUT|ECONN|ENOTFOUND/i.test(message)) return zh ? '无法连接邮箱服务，请检查网络与代理后重试。' : 'Check your network and proxy, then retry.'
    if (/登录失败|Login failed|Sign-in failed/i.test(message) && signingIn) return zh ? '授权未完成，请重新授权或选择其他登录方式。' : 'Authorization was not completed. Retry or switch methods.'
    return message.slice(0,260)
  }
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string }>()
  const providerName = (id: ProviderId) => id === 'imap'
    ? t('account.setup.manual')
    : providerNames[id] ?? t('account.providers.' + id)

  useEffect(() => {
    void window.onemail.imapOAuthProviders?.().then(setAvailable).catch(() => undefined)
  }, [])

  useEffect(() => () => {
    oauthCancelledRef.current = true
    const sessionId = oauthSessionRef.current
    if (sessionId) void window.onemail.oauthDeviceCancel(sessionId)
    else if (oauthAttempt.current) void window.onemail.cancelBrowserOAuth?.()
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
      if (!selected) setSyncMode(defaultSync(id, googleConfigured))
      if (id === 'imap' && detected.note) setPanel('server')
    } catch (error) {
      if (version !== detection.current) return
      setPanel('server')
      setTestResult({ ok: false, message:explain(error) })
    } finally {
      if (version === detection.current) setDetecting(false)
    }
  }

  const acceptGrant = (result: OAuthTokens & {email?: string}) => {
    const { email: address, ...tokens } = result
    if (!address || (editing && address.toLowerCase() !== editing.email.toLowerCase())) {
      setTestResult({ok:false, message:t('account.oauth.identityMismatch')})
      return
    }
    setEmail(address)
    setAddressError(false)
    setTestResult(undefined)
    setPassword('')
    setOauthTokens(tokens)
    toast('success', t('account.oauth.connected'))
  }

  const oauth = async (kind: 'microsoft' | 'google' | ImapOAuthProvider, deviceFlow = false) => {
    if (busy) return
    if (!automaticEmail && !validAddress.test(email.trim())) return setAddressError(true)
    stopDetection()
    setTestResult(undefined)
    setBusy(true)
    oauthCancelledRef.current = false
    const attempt = ++oauthAttempt.current
    setBrowserPending(kind !== 'microsoft' || !deviceFlow)
    try {
      if (kind !== 'google' && kind !== 'microsoft') {
        const result = await window.onemail.imapOAuthStart(kind, email.trim(), mailProxy)
        if (attempt === oauthAttempt.current && !oauthCancelledRef.current) acceptGrant(result)
      } else if (kind === 'microsoft' && deviceFlow) {
        const device = await window.onemail.oauthDeviceStart('microsoft', mailProxy)
        if (attempt !== oauthAttempt.current || oauthCancelledRef.current) {
          await window.onemail.oauthDeviceCancel(device.sessionId)
          return
        }
        oauthSessionRef.current = device.sessionId
        setDeviceCode(device)
        try {
          await navigator.clipboard.writeText(device.userCode)
          toast('info', t('account.oauth.codeCopied', { code: device.userCode }))
        } catch {
          toast('info', t('account.oauth.codePrompt', { code: device.userCode }))
        }
        const tokens = await window.onemail.oauthDevicePoll(device.sessionId)
        if (attempt !== oauthAttempt.current || oauthCancelledRef.current) return
        oauthSessionRef.current = null
        setDeviceCode(null)
        setImapHost('outlook.office365.com')
        setSmtpHost('smtp-mail.outlook.com')
        setSmtpPort(587)
        setSmtpSecure(false)
        acceptGrant(tokens)
      } else {
        if (kind === 'google' && !googleConfigured) {
          setSyncMode('imap')
          toast('info', t('account.oauth.googleUseAppPassword'))
          return
        }
        const result = await window.onemail.oauthStart(kind, undefined, mailProxy)
        if (attempt === oauthAttempt.current && !oauthCancelledRef.current) {
          if (kind === 'microsoft') {
            setImapHost('outlook.office365.com')
            setSmtpHost('smtp-mail.outlook.com')
            setSmtpPort(587)
            setSmtpSecure(false)
          }
          acceptGrant(result)
        }
      }
    } catch (error) {
      if (attempt !== oauthAttempt.current || oauthCancelledRef.current) return
      oauthSessionRef.current = null
      setDeviceCode(null)
      setTestResult({ok:false, message:explain(error)})
    } finally {
      if (attempt === oauthAttempt.current) {
        setBusy(false)
        setBrowserPending(false)
      }
    }
  }

  const cancelOAuth = async () => {
    oauthCancelledRef.current = true
    oauthAttempt.current++
    setBrowserPending(false)
    const sessionId = oauthSessionRef.current
    oauthSessionRef.current = null
    setDeviceCode(null)
    setBusy(false)
    if (sessionId) await window.onemail.oauthDeviceCancel(sessionId)
    else await window.onemail.cancelBrowserOAuth()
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
    if (!isCloud && syncMode !== 'ews' && route === 'custom' && !/^(?:http|socks5):\/\/(?:[\w.-]+|\[[a-fA-F0-9:]+\]):\d{1,5}$/.test(mailProxy)) return invalid('account',explain('MAIL_PROXY_INVALID'))
    if (syncMode === 'ews' && !ewsUrl.trim()) return invalid('server', t('account.errors.ewsUrlRequired'))
    if (isCloud && !cloudUrl.trim()) return invalid('account', t('account.oauth.cloudRequired'))
    if (signingIn) {
      if (!oauthTokens) return invalid('account', t('account.oauth.authRequired'))
      return true
    }
    if (googlePassword && (password || testing || editing?.sync !== 'imap') && password.length !== 16) {
      return invalid('account', t('account.oauth.googlePasswordLength'))
    }
    if (!usesIntegratedEws && !password && (testing || editing?.sync !== syncMode || !!editing?.oauth?.mailProvider)) {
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
    if (busy || detecting) return
    if (checkNetworkOnly) {
      setBusy(true)
      setCheckingNetwork(true)
      setTestResult(undefined)
      try {
        setTestResult(await window.onemail.checkGmailNetwork(mailProxy))
      } catch (error) {
        setTestResult({ ok: false, message:explain(error) })
      } finally {
        setCheckingNetwork(false)
        setBusy(false)
      }
      return
    }
    if (!validate(true)) return
    setBusy(true)
    try {
      const result = await window.onemail.testAccount({
        email: email.trim(),
        mailProxy,
        displayName,
        fullName,
        password: signingIn ? undefined : password,
        cloudUrl: isCloud ? cloudUrl.trim() : undefined,
        provider,
        oauth: signingIn ? oauthTokens ?? undefined : undefined,
        sync: syncMode,
        ews: syncMode === 'ews' ? ewsPayload() : editing?.ews,
        imap: { host: imapHost, port: imapPort, secure: imapSecure, username: email },
        smtp: { host: smtpHost, port: smtpPort, secure: smtpSecure, username: email }
      })
      setTestResult(result.ok ? result : {...result,message:explain(result.message)})
    } catch(error) {
      setTestResult({ok:false,message:explain(error)})
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    const cleanEmail = email.trim()
    if (busy || detecting || !validate(false)) return
    setTestResult(undefined)
    setBusy(true)
    try {
      const effectiveOAuth = signingIn ? oauthTokens ?? undefined : undefined
      if (editing) {
        await window.onemail.updateAccount({
          ...editing,
          email: cleanEmail,
          mailProxy,
          displayName: displayName || editing.displayName,
          fullName,
          provider,
          imap: { host: imapHost.trim(), port: imapPort, secure: imapSecure, username: cleanEmail },
          smtp: { host: smtpHost.trim(), port: smtpPort, secure: smtpSecure, username: cleanEmail },
          ews: syncMode === 'ews' ? ewsPayload() : editing.ews,
          auth: effectiveOAuth ? 'oauth' : 'password',
          oauth: effectiveOAuth,
          aliases: aliases.split(/\n|,/).map((item) => item.trim()).filter(Boolean),
          signature,
          sync: syncMode
        }, usesIntegratedEws || signingIn ? undefined : password || undefined)
        toast('success', t('account.toast.updated'))
      } else {
        const created = await window.onemail.addAccount({
          email: cleanEmail,
          mailProxy,
          displayName: displayName || email,
          fullName,
          cloudUrl: isCloud ? cloudUrl.trim() : undefined,
          password: usesIntegratedEws || signingIn ? undefined : password || undefined,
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
        closeAccountForm()
        useApp.getState().visitAccount(created.id)
        useApp.getState().setView('mail')
        useApp.getState().setScope({kind:'unified', unified:'inbox'})
        return
      }
      await useApp.getState().refreshSnapshot()
      closeAccountForm()
    } catch (error) {
      setTestResult({ok:false,message:explain(error)})
    } finally {
      setBusy(false)
    }
  }

  const back = () => {
    stopDetection()
    setTestResult(undefined)
    setAddressError(false)
    if (!editing && step === 'details') setStep('provider')
    else closeAccountForm()
  }

  const openWebmail = () => void window.onemail.openExternal(
    provider !== 'netease' ? providerHelp[provider]! : domain.endsWith('126.com')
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
    if (provider !== id) setRoute('system')
    setProvider(id)
    if (!fromAddress && provider !== id && (step === 'details' || (provider !== 'imap' && providerForDomain(domain) !== id))) setEmail('')
    setCloudUrl('')
    setPreferOAuth(true)
    setSyncMode(defaultSync(id, googleConfigured))
    setManual(id === 'imap' && !fromAddress)
    setConfig(null)
    setOauthTokens(null)
    setPassword('')
    setShowPassword(false)
    setImapHost(id === 'gmail' ? 'imap.gmail.com' : '')
    setImapPort(993)
    setImapSecure(true)
    setSmtpHost(id === 'gmail' ? 'smtp.gmail.com' : '')
    setSmtpPort(465)
    setSmtpSecure(true)
    setEwsUrl('')
    setEwsUsername('')
    setEwsAuth('integrated')
    setEwsInsecure(false)
    if (id === 'cloudmail') return
    if (id === 'outlook') {
      setImapHost('outlook.office365.com')
      setSmtpHost('smtp-mail.outlook.com')
      setSmtpPort(587)
      setSmtpSecure(false)
      return
    }
    if (Object.hasOwn(oauthHosts, id)) {
      const [incoming, outgoing] = oauthHosts[id as ImapOAuthProvider]
      setImapHost(incoming)
      setSmtpHost(outgoing)
      if (!fromAddress && providerForDomain(domain) && providerForDomain(domain) !== id) setEmail('')
      return
    }
    if (id === 'gmail') {
      if (!fromAddress && providerForDomain(domain) && providerForDomain(domain) !== 'gmail') setEmail('')
      return
    }
    if (fromAddress) void detect()
    else if (step === 'provider' && id !== 'imap' && providerForDomain(domain) === id) void detect(id)
    else if (id !== 'imap' && providerForDomain(domain)) setEmail('')
  }

  const changeEmail = (value: string) => {
    stopDetection()
    setAddressError(false)
    setTestResult(undefined)
    setConfig(null)
    if (isCloud) setPassword('')
    if (!editing) {
      setOauthTokens(null)
      if (!manual && !isGmailAccount && !Object.hasOwn(oauthHosts, provider)) {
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
  const panels: Panel[] = isCloud || signingIn ? ['account', 'profile'] : ['account', 'server', 'profile']
  const tabs = panels.map(item => (
    <button type="button" key={item} data-panel={item} aria-pressed={panel === item} onClick={() => setPanel(item)}>
      {t('account.setup.' + item)}
    </button>
  ))
  const name = providerName(provider)
  const title = provider === 'imap' ? name : t('account.setup.connect', { provider: /^[A-Z]/.test(name) && i18n.language.startsWith('zh') ? ' ' + name : name })
  const addressHint = addressError && <span role="alert" className="acct-error">{t('account.errors.invalidEmail')}</span>
  const switchMode = (mode: typeof syncMode) => {
    if (mode === syncMode) return
    stopDetection()
    if (isGmailAccount || isMicrosoftAccount || isExchangeAccount) {
      setPassword('')
      setShowPassword(false)
    }
    setSyncMode(mode)
    setOauthTokens(null)
    setTestResult(undefined)
  }

  return (
    <div className="account-onboarding" onKeyDown={event => {
      if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
      event.preventDefault()
      event.stopPropagation()
      if (deviceCode || browserPending) void cancelOAuth()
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
          <div className="acct-shortcuts">
            {option('gmail')}{option('outlook')}
            <button className="acct-provider-option" type="button" data-provider="microsoft365" onClick={() => {
              chooseProvider('exchange')
              stopDetection()
              setSyncMode('graph')
            }}>{icon('exchange', 32)}Microsoft 365</button>
            {option('qq')}{option('netease')}{option('feishu')}{option('icloud')}{option('cloudmail')}
          </div>
          <button type="button" className="acct-manual-card" onClick={() => chooseProvider('imap')}>
            {t('account.setup.more')}<ChevronRight size={15} />
          </button>
        </form>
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
                {provider === 'fastmail' && !signingIn && <p className="acct-hint">{zh ? '打开 Fastmail 安全设置，为 onemail 创建可收发邮件的应用专用密码。' : 'Create an app password for mail in Fastmail security settings.'}</p>}
                {isCloud && <div className="field acct-field">
                  <label htmlFor="acct-cloud-url">{t('account.oauth.cloudSite')}</label>
                  <input id="acct-cloud-url" className="input" type="url" readOnly={!!editing} value={cloudUrl} autoFocus={!editing}
                    placeholder="https://mail.example.com" onChange={event => { setCloudUrl(event.target.value); setPassword('') }} />
                </div>}
                {(!automaticEmail || oauthTokens || editing) && <div className="field acct-field">
                  <label htmlFor="acct-email">{t('account.email')}</label>
                  <div className="acct-inputwrap">
                    <input id="acct-email" readOnly={automaticEmail || (!!editing && (isCloud || useImapOAuth)) || (useImapOAuth && !!oauthTokens)} type="email" className="input" autoFocus={!automaticEmail && !isCloud} value={email} aria-invalid={addressError}
                      onChange={event => changeEmail(event.target.value)} placeholder={t('account.emailPlaceholder')}
                      onBlur={event => {
                        if (isGmailAccount || isCloud || signingIn || Object.hasOwn(oauthHosts, provider) || event.relatedTarget?.closest('.acct-sidebar, .acct-inline, .acct-back, .acct-close') || manual || config || detecting) return
                        if (validAddress.test(email.trim())) void detect(provider)
                      }} />
                    {!isGmailAccount && !isCloud && !signingIn && !Object.hasOwn(oauthHosts, provider) && <button type="button" className="acct-inline" onClick={() => void detect(provider)} disabled={detecting || !email.includes('@')}>
                      {t('account.autoDetect')}
                    </button>}
                  </div>
                  {addressHint}
                </div>}
                {isExchangeAccount ? (
                  <div className="field acct-field">
                    <label>{t('account.sync')}</label>
                    <div className="acct-seg" role="group" aria-label={t('account.sync')}>
                      <button type="button" aria-pressed={syncMode === 'graph'} onClick={() => switchMode('graph')}>Microsoft 365</button>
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
                    <label>{t('account.oauth.signInMethod')}</label>
                    <div className="acct-seg" role="group" aria-label={t('account.oauth.signInMethod')}>
                      <button type="button" aria-pressed={signingIn} onClick={() => {
                        if (signingIn) return
                        if (imapProvider) {
                          const [incoming,outgoing] = oauthHosts[imapProvider]
                          setImapHost(incoming); setSmtpHost(outgoing); setImapPort(993); setSmtpPort(465)
                          setImapSecure(true); setSmtpSecure(true); setPreferOAuth(true)
                          setPassword(''); setShowPassword(false); setTestResult(undefined)
                        } else switchMode(isGmailAccount ? 'gmail' : 'graph')
                      }}>
                        {imapProvider ? providerLogin : t(isGmailAccount ? 'account.oauth.google' : 'account.oauth.microsoft')}
                      </button>
                      <button type="button" aria-pressed={!signingIn} onClick={() => {
                        if (imapProvider) { setPreferOAuth(false); setOauthTokens(null); setTestResult(undefined) }
                        else switchMode('imap')
                      }}>
                        {isMicrosoftAccount ? 'IMAP · SMTP' : t('account.oauth.appPassword')}
                      </button>
                    </div>
                  </div>
                ) : null}
                {usesIntegratedEws ? (
                  <button type="button" className="acct-integrated" onClick={() => setPanel('server')}>
                    <ShieldCheck size={18} /><span>{t('account.setup.integrated')}</span><ChevronRight size={16} />
                  </button>
                ) : !signingIn ? (
                  <div className="field acct-field">
                    <div className="acct-label">
                      <label htmlFor="acct-secret">{t(googlePassword || Object.hasOwn(oauthHosts, provider) || provider === 'icloud' ? 'account.oauth.appPassword' : isCodeAccount ? 'account.setup.code' : 'account.setup.password')}</label>
                      {providerHelp[provider] && <button type="button" onClick={openWebmail}>
                        {t(isGmailAccount ? 'account.oauth.getGoogleAppPassword' : isCodeAccount ? 'account.getAuthorizationCode' : 'account.oauth.openHelp')}<ArrowUpRight size={13} />
                      </button>}
                    </div>
                    <div className="acct-inputwrap">
                      <input id="acct-secret" className="input" type={showPassword ? 'text' : 'password'} value={password}
                        onChange={event => setPassword(googlePassword ? compactGooglePassword(event.target.value) : event.target.value)}
                        placeholder={editing ? t('account.passwordPlaceholderEdit') : t(isCloud ? 'account.oauth.cloudPassword' : googlePassword ? 'account.oauth.googlePasswordPlaceholder' : isCodeAccount ? 'work.required' : isExchangeAccount ? 'account.setup.password' : 'account.passwordPlaceholderNew')}
                        onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) void save() }} />
                      <button type="button" className="acct-reveal" onClick={() => setShowPassword(!showPassword)} aria-label={t(showPassword ? 'account.setup.hide' : 'account.setup.reveal')}>
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    {isCloud && <p className="acct-hint">{t('account.oauth.cloudHint')}</p>}
                    {provider === 'feishu' && <p className="acct-hint">{t('account.oauth.feishuHint')}</p>}
                    {isCodeAccount && <details className="acct-route"><summary>{zh ? '如何获取授权码？' : 'How to get an authorization code'}</summary>
                      <p className="acct-hint">{zh ? (provider === 'qq' ? '打开 QQ 邮箱网页版，在设置中找到账号与安全，开启 IMAP/SMTP，按提示完成验证后复制授权码。' : '打开网易邮箱网页版，在设置中选择 POP3/SMTP/IMAP，开启 IMAP/SMTP 并完成验证，将生成的授权码粘贴到上方。') : t('work.accountHelp')}</p>
                    </details>}
                    {isGmailAccount && syncMode === 'imap' && <p className="acct-hint">{t('account.oauth.googleAppPasswordHint')}</p>}
                  </div>
                ) : (
                  <><button type="button" className="acct-oauth" onClick={() => void oauth(imapProvider || (isGmailAccount ? 'google' : 'microsoft'), !microsoftBrowser)} disabled={busy}>
                    <span className="acct-oauth-logo">
                      <ProviderLogo email="" provider={provider} size={28} />
                    </span>
                    <span className="acct-oauth-copy">
                      <b>{imapProvider ? providerLogin : isGmailAccount ? t('account.oauth.google') : t('account.oauth.microsoft')}</b>
                      <small>{oauthTokens ? t('account.oauth.granted') : t('account.oauthDescribe')}</small>
                    </span>
                    {oauthTokens ? <CheckCircle2 size={18} className="acct-oauth-check" /> : <ArrowUpRight size={16} className="acct-oauth-arrow" />}
                  </button>
                  {syncMode === 'graph' && microsoftBrowser && <div className="acct-label">
                    <button type="button" onClick={() => void oauth('microsoft',true)}>{t('account.oauth.deviceAlternative')}</button>
                  </div>}</>
                )}
              </>}
              {panel === 'account' && !isCloud && syncMode !== 'ews' && <details className="acct-route">
                <summary>{zh ? '网络与代理' : 'Network and proxy'} · {route === 'system' ? (zh ? '跟随系统' : 'System') : route === 'direct' ? (zh ? '直连' : 'Direct') : 'HTTP / SOCKS5'}</summary>
                <div className="acct-seg">
                  {['system','direct','custom'].map((item,i) => <button type="button" key={item} aria-pressed={route===item}
                    onClick={() => {setRoute(item);setTestResult(undefined)}}>{(zh ? ['跟随系统','直连','自定义'] : ['System','Direct','Custom'])[i]}</button>)}
                </div>
                {route === 'custom' && <input className="input" aria-label="HTTP / SOCKS5" value={custom} placeholder="socks5://127.0.0.1:1080" onChange={event=>setCustom(event.target.value)} />}
                <p className="acct-hint">{zh ? '仅对此邮箱生效。浏览器授权页面使用浏览器自身网络。' : 'Applies to this account. The authorization page uses your browser network.'}</p>
              </details>}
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
            {busy && !checkingNetwork && !browserPending && !deviceCode && <div role="status" className="acct-progress"><span className="spinner" />{checkStep || (zh ? '正在验证邮箱连接…' : 'Verifying mailbox…')}</div>}
            {detecting && <div className="acct-progress" role="status"><span className="spinner" />{t('account.setup.detect')}</div>}
            {checkingNetwork && <div className="acct-progress" role="status"><span className="spinner" />{t('account.oauth.checkingNetwork')}</div>}
            {testResult ? (
              <div role="status" className={cn('acct-result', testResult.ok ? 'ok' : 'fail')}>
                {testResult.ok ? <CheckCircle2 size={15} /> : <Info size={15} />}
                <span>{testResult.message}</span>
                {!testResult.ok && signingIn && !oauthTokens && !busy && <button className="acct-back" style={{marginLeft:'auto',whiteSpace:'nowrap'}} type="button" onClick={() => void oauth(imapProvider || (isGmailAccount ? 'google' : 'microsoft'), !microsoftBrowser)}>{zh ? '重新授权' : 'Retry'}</button>}
              </div>
            ) : null}
            {browserPending && <div className="acct-progress" role="status">
              <span className="spinner" />{t('account.oauth.waiting')}
              <button type="button" className="acct-back" onClick={() => void cancelOAuth()}>{t('account.device.cancel')}</button>
            </div>}
            {(!signingIn || oauthTokens) && <footer className="acct-foot">
              <button type="button" className="acct-ghost" onClick={() => void test()} disabled={busy || detecting || (signingIn && !oauthTokens)}>{t(checkNetworkOnly ? 'account.oauth.checkNetwork' : 'account.test')}</button>
              <button type="button" className="acct-primary" onClick={() => void save()} disabled={busy || detecting || (signingIn && !oauthTokens)}>
                {busy && <span className="spinner" />}
                {editing ? t('account.saveEdit') : t(signingIn ? 'account.setup.add' : 'account.setup.verify')}
              </button>
            </footer>}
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
            {deviceCode.qr && <div style={{textAlign:'center'}}>
              <img width="136" height="136" src={deviceCode.qr} alt={t('account.oauth.scanMicrosoft')} />
              <p className="acct-hint">{t('account.oauth.scanMicrosoft')}</p>
            </div>}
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
