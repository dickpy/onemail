import { useState, useEffect, type ReactNode } from 'react'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Search,
  Plus,
  Server,
} from 'lucide-react'
import { AI_PRESETS } from '../../src/renderer/src/components/aiPresets'
import { Brand, Help, mailServices, detect } from './Brands'
import { native, type Settings, type Channel } from './data'
import links from './links.json'
import './connections.css'

type Shared = {
  config: Settings
  notify: (text: string) => void
  busy: boolean
  lock: (b: boolean) => void
  reload: (email?: string) => Promise<void>
  close: () => void
}
const preview = !window.Onemail
function Secret({
  value,
  set,
  placeholder,
}: {
  value: string
  set: (v: string) => void
  placeholder: string
}) {
  const [reveal, show] = useState(false)
  return (
    <div className="key-field">
      <input
        type={reveal ? 'text' : 'password'}
        disabled={preview}
        autoComplete="off"
        placeholder={preview ? '请在 Android 客户端填写' : placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      <button type="button" aria-label={reveal ? '隐藏密钥' : '显示密钥'} onClick={() => show(!reveal)}>
        {reveal ? <EyeOff /> : <Eye />}
      </button>
    </div>
  )
}
function Info({ error, children }: { error?: boolean; children: ReactNode }) {
  return (
    <div className={'connect-info' + (error ? ' bad' : '')} role={error ? 'alert' : 'status'}>
      {error ? <AlertCircle /> : <ShieldCheck />}
      <span>{children}</span>
    </div>
  )
}
function Advanced({ children, summary }: { children: ReactNode; summary: string }) {
  return (
    <details className="connection-more">
      <summary>
        <SlidersHorizontal />
        {summary}
        <ChevronDown />
      </summary>
      {children}
    </details>
  )
}
const servers = (domain = '') => ({
  imap: domain ? 'imap.' + domain : '',
  smtp: domain ? 'smtp.' + domain : '',
  imapPort: '993',
  smtpPort: '465',
})
type ServerFields = ReturnType<typeof servers>
export function MailSetup({
  config,
  notify,
  busy,
  lock,
  reload,
  close,
  existing,
}: { existing: string } & Shared) {
  const [email, address] = useState(existing)
  const [manual, choose] = useState('')
  const [password, secret] = useState('')
  const [error, fail] = useState('')
  const [ready, loaded] = useState(!existing)
  const [custom, set] = useState<ServerFields>()
  const [phase, step] = useState('')
  useEffect(() => {
    const finish = () => step('收件已通过，正在验证发件…')
    window.addEventListener('mailSmtp', finish)
    return () => window.removeEventListener('mailSmtp', finish)
  }, [])
  const inferred = detect(email)
  const selected = manual ? mailServices.find((s) => s.id === manual) : inferred
  const id = selected?.id || ''
  const fields = custom || servers(selected?.domain)
  useEffect(() => {
    if (!existing) return
    let live = true
    native<ServerFields & { provider?: string }>('mailDetails', { email: existing })
      .then((d) => {
        if (!live) return
        choose(d.provider || mailServices.find((s) => d.imap === 'imap.' + s.domain)?.id || 'custom')
        set({ imap: d.imap, smtp: d.smtp, imapPort: String(d.imapPort), smtpPort: String(d.smtpPort) })
        loaded(true)
      })
      .catch((e) => fail(e.message))
    return () => {
      live = false
    }
  }, [existing])
  const short =
    id === 'gmail'
      ? '请开启两步验证后生成应用专用密码。'
      : id === 'netease'
        ? '登录 mail.163.com，在「设置 → POP3/SMTP/IMAP」开启 IMAP/SMTP，填写客户端授权码，不能用登录密码。'
        : id === 'custom'
          ? '填写支持 IMAP 和 SMTP 隐式 TLS 的服务器。'
          : '在邮箱网页版开启 IMAP 和 SMTP，生成客户端授权码。'
  async function save() {
    if (!selected || busy || !ready || preview) return
    const clean = email.trim()
    if (!existing && config.accounts.some((a) => a.toLowerCase() === clean.toLowerCase()))
      return fail('这个账号已添加。请在邮箱管理中左滑，选择「设置」更新授权。')
    if (!fields.imap || !fields.smtp) return fail('请填写收件和发件服务器。')
    fail('')
    lock(true)
    step('正在验证收件…')
    const data = {
      ...fields,
      email: clean,
      provider: id,
      password: ['gmail', 'netease', 'mail126', 'yeah'].includes(id || '')
        ? password.replace(/\s/g, '')
        : password.trim(),
      editing: !!existing,
    }
    try {
      await native('add', data)
      await reload(clean)
      close()
      notify(existing ? '收发设置已更新' : '收发验证通过，邮箱已连接')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      step('')
      lock(false)
    }
  }
  return (
    <form
      className="connect"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <fieldset disabled={busy || !ready}>
        <label className="field-name" htmlFor="email-address">
          邮箱地址
        </label>
        <div className="address-field">
          <Brand id={id || 'custom'} />
          <input
            id="email-address"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            readOnly={!!existing}
            required
            value={email}
            placeholder="输入邮箱地址，自动识别服务商"
            onChange={(e) => {
              const next = e.target.value
              if (manual === 'choose') choose('')
              if (!manual && detect(next)?.id !== id) {
                set(undefined)
                secret('')
              }
              address(next)
              fail('')
            }}
          />
        </div>
        {!selected ? (
          <>
            <h3>常用邮箱</h3>
            <div className="provider-grid">
              {mailServices.map((s) => (
                <button
                  type="button"
                  key={s.id}
                  onClick={() => {
                    choose(s.id)
                    fail('')
                    secret('')
                    set(undefined)
                  }}
                >
                  <Brand id={s.id} />
                  {s.name}
                </button>
              ))}
            </div>
            <Info>支持应用专用密码或客户端授权码。仅支持 OAuth 登录的账号暂时无法接入。</Info>
          </>
        ) : (
          <>
            <div className="connection-choice">
              <span>
                <CheckCircle2 />
                {selected.name}
              </span>
              {!existing && (
                <button
                  type="button"
                  onClick={() => {
                    choose('choose')
                    set(undefined)
                    secret('')
                    fail('')
                  }}
                >
                  更换服务商
                </button>
              )}
            </div>
            {inferred && inferred.id !== id && (
              <Info error>邮箱域名常用于{inferred.name}，请确认你选择的服务商。</Info>
            )}
            <div className="field-name">
              <span>{id === 'gmail' ? '应用专用密码' : '授权码或专用密码'}</span>
              <Help id={id} label={id === 'gmail' ? '获取应用密码' : '获取授权码'} notify={notify} />
            </div>
            <Secret
              value={password}
              set={secret}
              placeholder={existing ? '留空保留原授权' : '输入邮箱客户端授权码'}
            />
            <p>{short}</p>
            <details className="connection-more" open={id === 'custom' || undefined}>
              <summary>
                <Server />
                收发服务器<span>隐式 TLS</span>
                <ChevronDown />
              </summary>
              {(['imap', 'smtp'] as const).map((k) => (
                <div key={k}>
                  <label className="field-name">{k === 'imap' ? '收件 IMAP' : '发件 SMTP'}</label>
                  <div className="hosts">
                    <input
                      aria-label={k + ' 服务器'}
                      placeholder="服务器地址"
                      required
                      autoCapitalize="none"
                      value={fields[k]}
                      onChange={(e) => {
                        set({ ...fields, [k]: e.target.value })
                        secret('')
                      }}
                    />
                    <input
                      aria-label={k + ' 端口'}
                      type="number"
                      required
                      min="1"
                      max="65535"
                      value={fields[(k + 'Port') as keyof ServerFields]}
                      onChange={(e) => {
                        set({ ...fields, [k + 'Port']: e.target.value })
                        secret('')
                      }}
                    />
                  </div>
                </div>
              ))}
            </details>
            <Info>
              {preview
                ? '浏览器可预览配置流程，连接真实邮箱请使用 Android 客户端。'
                : '将分别登录收件和发件服务器验证，不会发送测试邮件。'}
            </Info>
            <button className="primary" disabled={preview || busy || (!existing && !password.trim())}>
              {busy ? <RefreshCw className="spin" /> : <ShieldCheck />}
              {phase || '验证收发并保存'}
            </button>
          </>
        )}
      </fieldset>
      {error && <Info error>{error}</Info>}
    </form>
  )
}

const services = AI_PRESETS.map((s) =>
  s.id === 'deepseek' ? { ...s, models: ['deepseek-flash', 'deepseek-v4-pro'] } : s,
).filter(
  (s) =>
    s.id === 'custom' ||
    (Object.prototype.hasOwnProperty.call(links, s.id) && s.baseUrl.startsWith('https://')),
)
const names: Record<string, string> = {
  qwen: '通义千问',
  bigmodel: '智谱 GLM',
  openai: 'OpenAI',
  doubao: '豆包',
  siliconflow: '硅基流动',
  hunyuan: '腾讯混元',
  wenxin: '百度千帆',
  stepfun: '阶跃星辰',
  custom: '自定义渠道',
}
const title = (key: string) => names[key] || services.find((s) => s.id === key)?.short || '自定义渠道'
export function Models({
  config,
  notify,
  lock,
  busy,
  reload,
  edit,
}: { edit: (c: Channel) => void } & Shared) {
  const [query, search] = useState('')
  const [error, fail] = useState('')
  const channels = config.channels || []
  async function activate(id: string) {
    if (busy || preview) return
    fail('')
    lock(true)
    try {
      await native('activateModel', { id })
      await reload()
      notify(id ? '已切换模型' : '已切回本地助手')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      lock(false)
    }
  }
  const available = services.filter((s) =>
    [s.name, s.id, title(s.id)].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <div className="connect">
      <h3>当前助手</h3>
      <div className="model-list">
        {[
          { id: '', provider: 'local', name: '本地助手', model: '搜索邮件、整理待办、模板回复' },
          ...channels,
        ].map((c) => (
          <div className="channel-row" key={c.id}>
            <button
              aria-pressed={(config.active || '') === c.id}
              disabled={busy}
              onClick={() => activate(c.id)}
            >
              <Brand ai id={c.provider} />
              <span>
                <b>{c.name}</b>
                <small>{c.model}</small>
              </span>
              {(config.active || '') === c.id && <Check />}
            </button>
            {!!c.id && (
              <button
                aria-label={'编辑 ' + c.name}
                disabled={busy}
                onClick={() => edit(channels.find((x) => x.id === c.id)!)}
              >
                <SlidersHorizontal />
              </button>
            )}
          </div>
        ))}
      </div>
      {error && <Info error>{error}</Info>}
      <h3>添加模型渠道</h3>
      <div className="service-search">
        <Search />
        <input placeholder="搜索服务商" value={query} onChange={(e) => search(e.target.value)} />
      </div>
      <div className="model-grid">
        {available
          .sort((a, b) => Number(b.id === 'custom') - Number(a.id === 'custom'))
          .map((s) => (
            <button
              key={s.id}
              disabled={busy}
              onClick={() =>
                edit({ id: '', provider: s.id, base: s.baseUrl, model: s.models[0] || '', name: title(s.id) })
              }
            >
              <Brand ai id={s.id} />
              <span>{title(s.id)}</span>
              <Plus />
            </button>
          ))}
      </div>
      {!available.length && <p>未找到匹配服务，可使用自定义渠道。</p>}
      <Info>在线模型会收到最近对话和所选邮件或相关摘录。你可以在对话框切换检索范围。</Info>
    </div>
  )
}

export function ModelSetup({ channel, notify, busy, lock, close, reload }: { channel: Channel } & Shared) {
  const [data, change] = useState({
    ...channel,
    key: '',
    allowHttp: channel.provider === 'custom' && channel.base.startsWith('http://'),
  })
  const insecure = /^http:\/\//i.test(data.base.trim())
  const [models, list] = useState<string[]>([])
  const [status, label] = useState('')
  const [error, fail] = useState('')
  const [deleting, remove] = useState(false)
  const preset = services.find((s) => s.id === channel.provider)
  const ids = models.length ? models : preset?.models || []
  const [query, search] = useState('')
  const filtered = ids.filter((x) => x.toLowerCase().includes(query.toLowerCase()))
  const canReuse = !!channel.id && data.base === channel.base
  function set(fields: Partial<typeof data>) {
    if ('base' in fields) {
      list([])
      fields.key = ''
      fields.allowHttp = false
    }
    change({ ...data, ...fields })
    label('')
    fail('')
    remove(false)
  }
  async function act(op: 'models' | 'testModel' | 'model' | 'removeModel') {
    if (busy || preview) return
    if (op !== 'removeModel' && insecure && (!data.allowHttp || data.provider !== 'custom'))
      return fail('仅自定义渠道可在确认风险后使用 HTTP')
    fail('')
    label('')
    lock(true)
    try {
      if (op === 'models') {
        const result = await native<string[]>('models', data)
        list(result)
        search('')
        label('已获取 ' + result.length + ' 个模型')
      } else if (op === 'testModel') {
        await native(op, data)
        label('模型回复正常')
      } else {
        await native(op, op === 'model' ? data : { id: channel.id })
        await reload()
        close()
        notify(op === 'model' ? '模型已保存并启用' : '渠道已移除')
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      lock(false)
    }
  }
  const blocked =
    preview || busy || (insecure && !data.allowHttp) || !data.base || (!data.key.trim() && !canReuse)
  return (
    <form
      className="connect"
      onSubmit={(e) => {
        e.preventDefault()
        void act('model')
      }}
    >
      <fieldset disabled={busy}>
        <div className="provider-title">
          <Brand id={channel.provider} ai />
          <div>
            <b>{title(channel.provider)}</b>
            <small>Chat Completions</small>
          </div>
          <Help id={channel.provider} label="获取密钥" notify={notify} />
        </div>
        <label className="field-name" htmlFor="base">
          接口地址
        </label>
        <input
          type="url"
          id="base"
          autoCapitalize="none"
          required
          value={data.base}
          placeholder="https://api.example.com/v1"
          onChange={(e) => set({ base: e.target.value })}
        />
        {insecure &&
          (data.provider === 'custom' ? (
            <label className="risk-check">
              <input
                type="checkbox"
                checked={data.allowHttp}
                onChange={(e) => set({ allowHttp: e.target.checked })}
              />
              <span>
                允许这个地址使用 HTTP
                <br />
                <small>密钥和邮件内容将明文传输，仅在可信内网使用。</small>
              </span>
            </label>
          ) : (
            <p className="bad">内置渠道仅支持 HTTPS</p>
          ))}
        <label className="field-name">API Key</label>
        <Secret
          value={data.key}
          placeholder={canReuse ? '已保存 · 留空保留原密钥' : '输入 API Key'}
          set={(key) => set({ key })}
        />
        <div className="field-name">
          <span>模型 ID</span>
          <button type="button" className="service-help" disabled={blocked} onClick={() => act('models')}>
            <RefreshCw />
            获取模型
          </button>
        </div>
        <input
          aria-label="模型 ID"
          required
          autoCapitalize="none"
          placeholder="输入或选择模型 ID"
          value={data.model}
          onChange={(e) => set({ model: e.target.value })}
        />
        {ids.length > 0 && (
          <>
            <div className="models-title">
              {models.length ? '从服务获取' : '预设参考'} · {ids.length}
            </div>
            {ids.length > 8 && (
              <input placeholder="筛选可用模型" value={query} onChange={(e) => search(e.target.value)} />
            )}
            <div className="model-options">
              {filtered.slice(0, 80).map((id) => (
                <button
                  type="button"
                  aria-pressed={id === data.model}
                  key={id}
                  onClick={() => set({ model: id })}
                >
                  {id}
                  {id === data.model && <Check />}
                </button>
              ))}
              {filtered.length > 80 && <small>仅展示前 80 项，请输入关键词缩小范围。</small>}
              {!filtered.length && <small>未找到匹配模型</small>}
            </div>
          </>
        )}
        <Advanced summary="渠道名称与生成参数">
          <label className="field-name" htmlFor="channel">
            渠道名称
          </label>
          <input required id="channel" value={data.name} onChange={(e) => set({ name: e.target.value })} />
          <label className="field-name" htmlFor="max">
            最大输出 Token
          </label>
          <input
            id="max"
            type="number"
            min="1"
            max="1048576"
            value={data.limit || ''}
            placeholder="模型默认值"
            onChange={(e) => set({ limit: e.target.value ? Number(e.target.value) : undefined })}
          />
          <label className="field-name" htmlFor="temperature">
            温度
          </label>
          <input
            id="temperature"
            type="number"
            min="0"
            max="2"
            step=".1"
            value={data.temperature ?? ''}
            placeholder="模型默认值"
            onChange={(e) => set({ temperature: e.target.value ? Number(e.target.value) : undefined })}
          />
        </Advanced>
        <Info>
          {preview
            ? '请在 Android 客户端填写密钥、测试和保存。'
            : '测试会发送一条不含邮件的简短请求，可能产生费用。启用后会发送最近对话、所选邮件或检索到的相关摘录。'}
        </Info>
        {error && <Info error>{error}</Info>}
        {status && <Info>{status}</Info>}
        <div className="connect-actions">
          <button type="button" disabled={blocked || !data.model} onClick={() => act('testModel')}>
            测试连接
          </button>
          <button className="primary" disabled={blocked || !data.model}>
            {busy ? '处理中…' : '保存并启用'}
          </button>
        </div>
        {channel.id && (
          <button
            type="button"
            className="remove-channel"
            onClick={() => (deleting ? act('removeModel') : remove(true))}
          >
            <Trash2 />
            {deleting ? '再次点击确认移除' : '移除渠道'}
          </button>
        )}
      </fieldset>
    </form>
  )
}
