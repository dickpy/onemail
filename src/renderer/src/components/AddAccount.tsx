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
import type { DetectedConfig, OAuthDeviceCode, ProviderId } from '../../../shared/types'
import { useApp } from '../store'
import { cn } from '../utils'
import { BrandMark } from './Brand'
import { ProviderLogo } from './ProviderLogo'

const providers: { id: ProviderId; name: string; color: string; mark: string }[] = [
  { id: 'gmail', name: 'Gmail', color: '#ea4335', mark: 'G' },
  { id: 'icloud', name: 'iCloud', color: '#3b82f6', mark: 'i' },
  { id: 'outlook', name: 'Outlook', color: '#0078d4', mark: 'O' },
  { id: 'netease', name: '网易邮箱', color: '#d7262e', mark: '163' },
  { id: 'qq', name: 'QQ 邮箱', color: '#12b7f5', mark: 'QQ' },
  { id: 'yahoo', name: 'Yahoo', color: '#7b0099', mark: 'Y' },
  { id: 'fastmail', name: 'Fastmail', color: '#1f6feb', mark: 'F' },
  { id: 'imap', name: '其他 IMAP', color: '#6b7280', mark: '@' }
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
  const domain = email.split('@')[1]?.toLowerCase() ?? ''
  const resolvedProvider = providerForDomain(domain) ?? provider
  const isGmailAccount = resolvedProvider === 'gmail'
  const isMicrosoftAccount = resolvedProvider === 'outlook'
  const oauthCapable = isGmailAccount || isMicrosoftAccount || syncMode === 'gmail' || syncMode === 'graph'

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
    if (!email.includes('@')) return
    setBusy(true)
    try {
      const detected = await window.onemail.detectAccount(email)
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
      setBusy(false)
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
          toast('info', `Microsoft 登录代码已复制：${device.userCode}`)
        } catch {
          toast('info', `请在 Microsoft 登录页输入代码：${device.userCode}`)
        }
        const tokens = await window.onemail.oauthDevicePoll(device.sessionId)
        if (oauthCancelledRef.current) return
        oauthSessionRef.current = null
        setDeviceCode(null)
        setOauthTokens(tokens)
        setSyncMode('graph')
        toast('success', 'Microsoft 登录成功')
      } else {
        const tokens = await window.onemail.oauthStart('google')
        setOauthTokens(tokens)
        setSyncMode('gmail')
        toast('success', '登录成功')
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
    toast('info', '已取消 Microsoft 登录')
  }

  const effectiveSyncMode = () => (
    syncMode === 'gmail' && (resolvedProvider === 'gmail' || editing?.sync === 'gmail')
      ? 'gmail'
      : syncMode === 'graph' && (resolvedProvider === 'outlook' || editing?.sync === 'graph')
        ? 'graph'
        : 'imap'
  )

  const test = async () => {
    setBusy(true)
    try {
      const effectiveSync = effectiveSyncMode()
      const result = await window.onemail.testAccount({
        email,
        displayName,
        fullName,
        password,
        provider,
        oauth: effectiveSync === 'imap' ? undefined : oauthTokens ?? undefined,
        sync: effectiveSync,
        imap: { host: imapHost, port: imapPort, secure: imapSecure, username: email },
        smtp: { host: smtpHost, port: smtpPort, secure: smtpSecure, username: email }
      })
      toast(result.ok ? 'success' : 'error', result.message)
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    const cleanEmail = email.trim()
    if (!cleanEmail.includes('@')) {
      toast('error', '请输入完整的邮箱地址')
      return
    }
    if (!editing && !password && !oauthTokens) {
      toast('error', '请输入密码或使用 OAuth 登录')
      return
    }
    setBusy(true)
    try {
      const effectiveSync = effectiveSyncMode()
      const effectiveOAuth = effectiveSync === 'imap' ? undefined : oauthTokens ?? undefined
      if (effectiveSync === 'imap' && !password && !(editing && editing.sync === 'imap')) {
        toast('error', 'IMAP / SMTP 账户需要填写密码、App 专用密码或授权码')
        return
      }
      if (effectiveSync !== 'imap' && !effectiveOAuth) {
        toast('error', '请先完成 Google / Microsoft 登录，或把连接方式改回 IMAP / SMTP')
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
        toast('success', '账户已更新')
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
        toast('success', '账户已添加，正在同步')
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
          <h1>所有账户，一处收件。</h1>
          <p className="lead">
            Gmail、iCloud、Outlook、网易邮箱、QQ 邮箱和任何 IMAP 账户，同一个窗口。
            新邮件即时通知，AI 按需起草和摘要。
          </p>
          <div className="onboarding-actions">
            <button className="btn primary" style={{ height: 44, padding: '0 22px', borderRadius: 22 }} onClick={() => setStep('details')}>
              添加你的第一个账户 <ArrowRight size={16} />
            </button>
          </div>
          <div className="provider-strip">
            {providers.slice(0, 5).map((item) => (
              <span key={item.id}><ProviderLogo email={sampleEmail(item.id)} provider={item.id} size={15} />{item.name}</span>
            ))}
          </div>
          <p className="faint" style={{ fontSize: 11, marginTop: 30 }}>
            <ShieldCheck size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
            密码只保存在这台电脑上，由 Windows 凭据保护加密。
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="onboarding" style={{ placeItems: 'start center', overflowY: 'auto', padding: '40px 20px' }}>
      <div style={{ width: 'min(680px, 94vw)', paddingBottom: 40 }}>
        <button className="btn" style={{ marginBottom: 18 }} onClick={() => setView(accounts.length ? (form?.mode === 'edit' ? 'settings' : 'mail') : 'mail')}>
          <ArrowLeft size={14} /> 返回
        </button>
        <h1 style={{ fontSize: 30, letterSpacing: '-0.03em', margin: '0 0 8px' }}>{editing ? '编辑账户' : '添加账户'}</h1>
        <p className="muted" style={{ margin: '0 0 24px', lineHeight: 1.6 }}>
          {editing ? '修改账户设置，密码留空则保持不变。' : '选择一个提供商，onemail 会自动找到服务器设置。'}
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
                {item.name}
              </button>
            ))}
          </div>
        ) : (
          <>
            <div className="field">
              <label>邮箱地址</label>
              <div className="row">
                <input className="input" value={email} onChange={(event) => setEmail(event.target.value)} onBlur={() => void detect()} placeholder="you@example.com" autoFocus />
                <button className="btn" onClick={() => void detect()} disabled={!email.includes('@') || busy}>自动检测</button>
              </div>
            </div>
            {config ? (
              <div className="banner" style={{ marginBottom: 14 }}>
                <Check size={15} />
                <div>
                  <b>{config.provider.toUpperCase()}</b>
                  <span className="muted"> · {config.source === 'known' ? '已知提供商' : config.source === 'dns' ? 'DNS 推断' : '自动配置'}</span>
                  {config.note ? <div className="faint" style={{ fontSize: 11, marginTop: 3 }}>{config.note}</div> : null}
                </div>
              </div>
            ) : null}
            <div className="row">
              <div className="field">
                <label>显示名称</label>
                <input className="input" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="你的名字" />
              </div>
              <div className="field">
                <label>完整名称（发件人）</label>
                <input className="input" value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="可选" />
              </div>
            </div>
            <div className="field">
              <label>其他发件地址 / 别名</label>
              <textarea className="textarea" value={aliases} onChange={(event) => setAliases(event.target.value)} placeholder="每行一个地址" style={{ minHeight: 64 }} />
            </div>
            <div className="field">
              <label>签名</label>
              <textarea className="textarea" value={signature} onChange={(event) => setSignature(event.target.value)} placeholder="会显示在从此账户撰写的邮件末尾" style={{ minHeight: 70 }} />
            </div>
            {oauthCapable ? (
              <div className="field">
                <label>连接方式</label>
                <select className="select" value={syncMode} onChange={(event) => setSyncMode(event.target.value as 'imap' | 'gmail' | 'graph')}>
                  <option value="imap">IMAP / SMTP</option>
                  {isMicrosoftAccount || syncMode === 'graph' ? <option value="graph">Microsoft Graph</option> : null}
                  {isGmailAccount || syncMode === 'gmail' ? <option value="gmail">Gmail API</option> : null}
                </select>
              </div>
            ) : null}
            <div className="field">
              <label>密码 / App 专用密码 / 授权码</label>
              <div style={{ position: 'relative' }}>
                <input className="input" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={editing ? '留空则不修改' : '粘贴 App 专用密码或授权码'} style={{ paddingRight: 40 }} />
                <button className="icon-button" style={{ position: 'absolute', right: 3, top: 3 }} onClick={() => setShowPassword((value) => !value)}>
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <span className="faint" style={{ fontSize: 11 }}>
                {resolvedProvider === 'netease'
                  ? '网易邮箱请填写客户端授权码，并先在网页版开启 IMAP/SMTP 服务。'
                  : resolvedProvider === 'qq'
                    ? 'QQ 邮箱请填写客户端授权码，并先在网页版开启 IMAP/SMTP 服务。'
                    : 'Gmail、iCloud、Yahoo、Fastmail 需要 App 专用密码，而不是账户密码。'}
              </span>
            </div>
            {oauthCapable ? (
              <div className="row">
                {isMicrosoftAccount || syncMode === 'graph' ? (
                  <button className="btn" onClick={() => void oauth('microsoft')} disabled={busy}>
                    <Cloud size={14} /> Microsoft 登录
                  </button>
                ) : null}
                {isGmailAccount || syncMode === 'gmail' ? (
                  <button className="btn" onClick={() => void oauth('google')} disabled={busy}>
                    <KeyRound size={14} /> Google 登录
                  </button>
                ) : null}
              </div>
            ) : (
              <p className="faint" style={{ fontSize: 11, margin: '2px 0 0' }}>
                此账户使用 IMAP / SMTP 与授权码登录，不需要 Google 或 Microsoft 登录。
              </p>
            )}
            {oauthTokens && oauthCapable ? <p className="muted" style={{ fontSize: 12 }}><Check size={12} /> OAuth 已获取，保存后使用 Graph / Gmail API。</p> : null}
            <div className="divider" />
            <button className="btn" onClick={() => setCustomServers((value) => !value)}>
              <Server size={14} /> {customServers ? '隐藏服务器设置' : '手动设置服务器'}
            </button>
            {customServers ? (
              <div style={{ marginTop: 14 }}>
                <div className="row">
                  <div className="field">
                    <label>IMAP 服务器</label>
                    <input className="input" value={imapHost} onChange={(event) => setImapHost(event.target.value)} placeholder="imap.example.com" />
                  </div>
                  <div className="field" style={{ maxWidth: 100 }}>
                    <label>端口</label>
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
                    <label>SMTP 服务器</label>
                    <input className="input" value={smtpHost} onChange={(event) => setSmtpHost(event.target.value)} placeholder="smtp.example.com" />
                  </div>
                  <div className="field" style={{ maxWidth: 100 }}>
                    <label>端口</label>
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
            <div className="modal-foot" style={{ padding: '18px 0 0', border: 0 }}>
              <button className="btn" onClick={() => void test()} disabled={busy}>测试连接</button>
              <span className="spacer" />
              <button className="btn primary" onClick={() => void save()} disabled={busy}>
                {busy ? <span className="spinner" /> : <Sparkles size={14} />}
                {editing ? '保存更改' : '添加账户'}
              </button>
            </div>
          </>
        )}
        {accounts.length > 0 && step === 'provider' ? (
          <button className="btn" onClick={() => setStep('details')} style={{ marginTop: 16 }}>
            继续使用 {provider}
          </button>
        ) : null}
      </div>
      {deviceCode ? (
        <div className="mini-modal-backdrop">
          <div className="mini-modal oauth-device-modal">
            <h3>完成 Microsoft 登录</h3>
            <p className="settings-sub">
              浏览器已打开 Microsoft 登录页。输入下面的代码并允许 onemail 访问邮件，完成后这里会自动继续。
            </p>
            <div className="oauth-device-code">{deviceCode.userCode}</div>
            <div className="oauth-device-actions">
              <button className="btn" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(deviceCode.userCode)
                  toast('success', '登录代码已复制')
                } catch {
                  toast('error', '复制失败，请手动输入代码')
                }
              }}>复制代码</button>
              <button className="btn" onClick={() => void window.onemail.openExternal(deviceCode.verificationUri)}>
                重新打开登录页
              </button>
            </div>
            <p className="muted" style={{ fontSize: 12, margin: '14px 0 0' }}>
              等待授权中… 代码 {deviceCode.userCode} 有效至 {new Date(deviceCode.expiresAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
            </p>
            <div className="oauth-device-footer">
              <button className="btn" onClick={() => void cancelOAuth()}>取消登录</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
