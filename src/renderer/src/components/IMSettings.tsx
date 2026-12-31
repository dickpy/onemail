import qq from '../assets/qq.svg'
import wecom from '../assets/wecom.svg'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Trash2, Pencil, ChevronDown, Radio, Check,
  ChevronUp,
  Webhook,
  MessagesSquare,
  Monitor,
  Plus,
  LockKeyhole,
  CheckCircle2,
  LoaderCircle,
  QrCode,
  RefreshCw
} from 'lucide-react'
import { privateDefaults, routeAccounts, type BotKind, type PairState, type Route } from '../../../shared/automation'
import { useApp } from '../store'
import { useTaskState } from './AgentTasks'
import { confirmAction } from './PromptDialog'
import feishu from '../assets/mail/feishu.png'

function PairPanel({
  kind,
  platform,
  name,
  route, patch,
  onSaved
}: {
  kind: BotKind
  platform: string
  name: string
  route: Route
  patch: (p: Partial<Route>) => void
  onSaved: (id: string) => void
}) {
  const { i18n } = useTranslation()
  const t = (cn: string, en: string) => (i18n.language.startsWith('zh') ? cn : en)
  const api = window.onemail.automation
  const [attempt, restart] = useState(0)
  const [ticket, setTicket] = useState('')
  const [state, update] = useState<PairState>({ phase: 'starting' })
  const [saving, busy] = useState(false)
  const [error, say] = useState('')
  useEffect(() => {
    let closed = false,
      id = ''
    let timer: ReturnType<typeof setTimeout>
    const cancel = () => {
      if (id) void api.cancelPair(id).catch(() => {})
    }
    const poll = async () => {
      try {
        if (!id) id = await api.startPair(kind)
        if (closed) return cancel()
        const next = await api.pairState(id)
        if (closed) return
        setTicket(id)
        update(next)
        if (next.phase !== 'expired' && next.phase !== 'failed') timer = setTimeout(poll, 1200)
      } catch {
        cancel()
        if (!closed) update({ phase: 'failed' })
      }
    }
    void poll()
    return () => {
      closed = true
      clearTimeout(timer)
      cancel()
    }
  }, [kind, attempt, api])
  const save = async () => {
    busy(true)
    try {
      const { remote, assistant, summary, accountIds } = route
      onSaved(await api.savePair(ticket, name.trim(), { remote, assistant, summary, accountIds }))
    } catch (e) {
      say(String(e))
      busy(false)
    }
  }
  return (
    <section className="im-pair" aria-live="polite">
      {state.phase === 'starting' && (
        <>
          <LoaderCircle className="animate-spin" size={25} />
          <b>
            {t('正在连接', 'Connecting to ')}
            {platform}…
          </b>
        </>
      )}
      {state.phase === 'scan' && (
        <>
          <img width={224} height={224} src={state.image} alt={t('机器人授权二维码', 'Bot authorization QR code')} />
          <b>
            {t('用手机', 'Open ')}
            {platform}
            {t('扫一扫，在手机上确认授权', ' and scan to authorize')}
          </b>
          <small>{t('仅用于连接机器人，请勿转发二维码。', 'For bot access only. Keep this code private.')}</small>
        </>
      )}
      {state.phase === 'verify' && (
        <>
          <MessagesSquare size={28} />
          <b>{t('向刚连接的机器人私聊发送', 'Send this in a private chat with the bot')}</b>
          <code>{state.code}</code>
          <small>
            {t('5 分钟内有效。请勿发到群里或分享给他人。', 'Valid for 5 minutes. Do not share or post to groups.')}
          </small>
        </>
      )}
      {state.phase === 'ready' && (
        <>
          <CheckCircle2 className="im-ok" size={30} />
          <b>{t('已授权，请核对本人私聊', 'Authorized · verify your private chat')}</b>
          <small>
            {t('机器人', 'Bot')} · {state.appId}
            <br />
            {t('接收人', 'Recipient')} · {state.target}
          </small>
          <ChannelOptions route={route} patch={patch} />
          <button className="au-btn primary" disabled={saving || !name.trim() || emptySelection(route)} onClick={() => void save()}>
            {t('确认并保存通道', 'Confirm and save')}
          </button>
        </>
      )}
      {state.phase === 'failed' && (
        <b>{t('连接失败，请检查网络或改用手动配置。', 'Connection failed. Check your network or use manual setup.')}</b>
      )}
      {state.phase === 'expired' && <b>{t('本次授权已过期', 'Authorization expired')}</b>}
      {error && <small className="im-error">{error}</small>}
      {['scan', 'failed', 'expired'].includes(state.phase) && (
        <button
          className="au-link au-flex"
          onClick={() => {
            say('')
            update({ phase: 'starting' })
            restart((n) => n + 1)
          }}
        >
          <RefreshCw size={14} />
          {t('刷新二维码', 'Refresh QR code')}
        </button>
      )}
    </section>
  )
}

function emptySelection(r: Route) {
  return r.remote && Array.isArray(r.accountIds) && !r.accountIds.length
}

function ChannelOptions({ route: v, patch }: { route: Route; patch: (p: Partial<Route>) => void }) {
  const { i18n } = useTranslation()
  const t = (cn: string, en: string) => i18n.language.startsWith('zh') ? cn : en
  const accounts = useApp(s => s.accounts).filter(a => a.enabled && !a.hidden)
  const selected = routeAccounts(v, accounts.map(a => a.id))
  return <div className="im-options">
    {v.private && <>
      <label>
        {t('远程助手 · 查信和确认发送', 'Remote search & send')}
        <select value={!v.remote ? 'off' : v.accountIds === 'all' ? 'all' : 'custom'}
          onChange={e => {
            const mode = e.target.value
            patch({ remote: mode !== 'off', accountId: '', assistant: mode !== 'off' && (!v.remote || v.assistant),
              accountIds: mode === 'all' ? 'all' : mode === 'custom' ? selected : undefined })
          }}>
          <option value="all">{t('全部启用的邮箱', 'All active mailboxes')} · {accounts.length}</option>
          <option value="custom">{t('指定邮箱（可多选）', 'Selected mailboxes')} · {selected.length}</option>
          <option value="off">{t('关闭', 'Off')}</option>
        </select>
      </label>
      {v.remote && v.accountIds !== 'all' && <div className="im-mailboxes">
        {accounts.map(a => <label key={a.id}>
          <input type="checkbox" checked={selected.includes(a.id)}
            onChange={e => patch({ accountId: '', accountIds: e.target.checked ? [...selected, a.id] : selected.filter(id => id !== a.id) })} />
          {a.email}
        </label>)}
        {!selected.length && <small role="alert">{t('请选择可用邮箱', 'Select an available mailbox')}</small>}
      </div>}
      {v.remote && <label>
        {t('AI 私聊 · 使用已配置模型','AI chat · configured model')}
        <select value={v.assistant ? '1' : '0'} onChange={e => patch({ assistant: e.target.value === '1' })}>
          <option value="0">{t('仅邮件指令','Mail commands only')}</option>
          <option value="1">{t('开启连续对话','Enable AI conversation')}</option>
        </select>
      </label>}
    </>}
    <div className="im-format">
      <div role="group" aria-label={t('推送内容','Notification content')}>
        <b>{t('推送内容','Notification content')}</b>
        {[false,true].map(summary => <button key={String(summary)} type="button" aria-pressed={v.summary===summary}
          onClick={()=>patch({summary})}>{summary ? t('标题和摘要','Title & summary') : t('仅标题','Title only')}</button>)}
      </div>
      <article className="notification-sample" data-channel={v.kind}>
        <div><b>{v.kind !== 'webhook' && <img width="17" height="17" alt="" src={v.kind==='qq' ? qq : v.kind.startsWith('wecom') ? wecom : feishu}/>}{v.name || 'onemail'}</b><span>{t('推送示例','Example')}</span></div>
        <h2>{t('项目周报与下周计划','Weekly report and next steps')}</h2>
        {v.summary && <p>{t('本周的进度表已更新，请在周五前确认下周的交付安排。','The progress report is ready. Please confirm next week’s delivery by Friday.')}</p>}
      </article>
      {v.summary && <small>{t('摘要可能包含邮件原文片段，请确认接收范围。','Summaries can include email excerpts. Check the recipients.')}</small>}
    </div>
    {v.private && v.remote && <small>
      {t('请核实接收人是本人。私聊可查询所选邮箱，发送邮件前需确认。', 'Verify your ID. Private chat can search these mailboxes. Sending requires confirmation.')}
      {v.accountIds === 'all' && t('全部邮箱包含以后新增的可见邮箱。', 'All includes future active, visible mailboxes.')}
      {v.assistant && t('对话和相关邮件会交给已配置的模型处理。', 'Chat and relevant email are shared with your configured model.')}
    </small>}
  </div>
}

export function IMSettings() {
  const { i18n } = useTranslation()
  const t = (cn: string, en: string) => (i18n.language.startsWith('zh') ? cn : en)
  const api = window.onemail.automation
  const accounts = useApp((s) => s.accounts)
  const visible = accounts.filter(a => a.enabled && !a.hidden)
  const activeIds = visible.map(a => a.id)
  const [revision, refresh] = useState(0)
  const { routes = [] } = useTaskState(true, revision)
  const [v, set] = useState<Route>(),
    [secret, key] = useState(''),
    [focus, expand] = useState<string>()
  const [loading, busy] = useState(false),
    [notice, say] = useState('')
  const [manual, setManual] = useState(false)
  const kinds = {
    feishu: t('飞书', 'Feishu'),
    wecom: t('企业微信', 'WeCom'),
    qq: 'QQ',
    feishuHook: t('飞书群 Webhook', 'Feishu webhook'),
    wecomHook: t('企微群 Webhook', 'WeCom webhook'),
    webhook: t('通用 Webhook', 'Custom webhook')
  }
  const statuses: Record<string, string> = {
    ok: t('已连接', 'Connected'),
    connecting: t('连接中', 'Connecting'),
    disconnected: t('已断开', 'Disconnected'),
    offline: t('重连中', 'Reconnecting'),
    error: t('检查连接', 'Check connection'),
    untested: t('待测试', 'Untested'),
    off: t('已停用', 'Disabled')
  }
  const app = v?.kind === 'feishu' || v?.kind === 'wecom' || v?.kind === 'qq'
  const edit = (r?: Route) => {
    key('')
    say('')
    setManual(!!r?.id)
    set(r)
  }
  const start = (kind: Route['kind']) =>
    edit({
      id: '',
      kind,
      name: kinds[kind],
      appId: '',
      target: '',
      accountId: '',
      enabled: true,
      ...(['feishu', 'wecom', 'qq'].includes(kind)
        ? { private: true, ...privateDefaults }
        : { private: false, remote: false, summary: true })
    })
  const patch = (p: Partial<Route>) => set(current => current && { ...current, ...p })
  async function run(work: () => Promise<unknown>, msg: string) {
    busy(true)
    say('')
    try {
      await work()
      refresh(n => n + 1)
      say(msg)
    } catch (e) {
      say(String(e))
    } finally {
      busy(false)
    }
  }
  const logo = (k: Route['kind']) =>
    k.startsWith('feishu') ? (
      <img width="31" src={feishu} />
    ) : k === 'qq' ? (
      <img src={qq} alt="" width="30" />
    ) : k.startsWith('wecom') ? (
      <img src={wecom} alt="" width="30" />
    ) : (
      <Webhook size={25} />
    )
  return (
    <div className="im-page">
      {!v && <header className="channels-heading">
        <div><h2>{t('消息通道','Messaging channels')}</h2>
          <span><Radio size={14}/>{routes.filter(r=>r.enabled).length} {t('个已启用','enabled')}</span>
        </div>
        <button type="button" onClick={() => {
          const target = document.getElementById('im-platforms')
          target?.focus()
          target?.scrollIntoView({behavior:'smooth',block:'nearest'})
        }}><Plus size={15}/>{t('添加通道','Add channel')}</button>
      </header>}
      {notice && <p role="status">{notice}</p>}
      {v ? (
        <div className="im-box im-editor">
          <div className="at-line">
            {logo(v.kind)}
            <b>{kinds[v.kind]}</b>
            <span className="aw-space" />
            <button className="au-link" onClick={() => edit()}>
              {t('取消', 'Cancel')}
            </button>
          </div>
          {!v.id && (
            <label>
              {t('通道类型', 'Channel')}
              <select value={v.kind} onChange={(e) => start(e.target.value as Route['kind'])}>
                {Object.entries(kinds).map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t('显示名称', 'Display name')}
            <input
              value={v.name}
              onChange={(e) => patch({ name: e.target.value })}
              placeholder={t('如 飞书 · 研发群', 'e.g. Feishu · Dev')}
            />
          </label>
          {app && !v.id && (
            <div className="im-mode">
              <button aria-pressed={!manual} onClick={() => setManual(false)}>
                <QrCode size={16} />
                {t('扫码连接', 'Scan QR')}
              </button>
              <button aria-pressed={manual} onClick={() => setManual(true)}>
                {t('手动配置', 'Manual setup')}
              </button>
            </div>
          )}
          {app && !manual && !v.id ? (
            <>
              <PairPanel
                key={v.kind}
                kind={v.kind as BotKind}
                platform={kinds[v.kind]}
                name={v.name}
                route={v}
                patch={patch}
                onSaved={(id) => {
                  refresh(n => n + 1)
                  expand(id)
                  edit()
                  say(t('已保存，可发送测试消息', 'Saved. Ready to test.'))
                }}
              />
              <p>
                {t(
                  '扫码连接本人私聊。群聊和已有应用可选手动配置。',
                  'Scan for private chat. Use manual setup for groups or existing bots.'
                )}
              </p>
            </>
          ) : (
            <>
              <details className="im-credentials" open={!v.id}>
                <summary><LockKeyhole size={14}/>{t('连接凭据与接收会话','Credentials and recipient')}
                  <span>{v.private ? t('本人私聊','Private') : t('仅推送','Push only')}</span>
                  <ChevronDown size={15}/>
                </summary>
              {app && (
                <label>
                  {v.kind === 'wecom' ? 'Bot ID' : 'App ID'}
                  <input value={v.appId} onChange={(e) => patch({ appId: e.target.value })} />
                </label>
              )}
              <label>
                {app ? 'Secret' : 'Webhook URL'}
                <input
                  type="password"
                  autoComplete="new-password"
                  value={secret}
                  onChange={(e) => key(e.target.value)}
                  placeholder={v.id ? t('不修改请留空', 'Leave blank to keep') : app ? 'Secret' : 'https://…'}
                />
              </label>
              {app && (
                <>
                  <label>
                    {t('接收会话', 'Recipient')}
                    <select
                      value={+v.private}
                      onChange={(e) => patch({ private: !!+e.target.value, target: '', accountId: '',
                        ...(+e.target.value ? privateDefaults : { remote: false, assistant: false, summary: true, accountIds: undefined }) })}
                    >
                      <option value="0">{t('群聊 · 仅推送', 'Group · outgoing only')}</option>
                      <option value="1">{t('本人私聊', 'My private chat')}</option>
                    </select>
                  </label>
                  <label>
                    {v.kind === 'qq'
                      ? v.private
                        ? 'User OpenID'
                        : 'Group OpenID'
                      : v.private
                        ? v.kind === 'feishu'
                          ? 'Open ID'
                          : 'User ID'
                        : 'Chat ID'}
                    <input
                      value={v.target}
                      placeholder={
                        v.kind === 'feishu' ? (v.private ? 'ou_…' : 'oc_…') : t('接收会话 ID', 'Recipient ID')
                      }
                      onChange={(e) => patch({ target: e.target.value })}
                    />
                  </label>
                </>
              )}
                <p>
                {app
                  ? v.kind === 'feishu'
                    ? t(
                        '开启机器人与消息权限，选择长连接，订阅 im.message.receive_v1 和 card.action.trigger，发布应用。',
                        'Enable your bot, grant messaging, subscribe via WebSocket to im.message.receive_v1 and card.action.trigger, and publish.'
                      )
                    : v.kind === 'qq'
                      ? t(
                          '填写 QQ 开放平台的机器人凭据和会话 OpenID，请勿填写个人 QQ 号。',
                          'Use QQ bot credentials and a chat OpenID, not a personal QQ number.'
                        )
                      : t(
                          '选择智能机器人 API 模式，使用长连接。',
                          'Use an AI bot in API mode with a persistent connection.'
                        )
                  : t('仅支持 HTTPS。此通道仅用于推送。', 'HTTPS only · one-way notifications.')}
                </p>
              </details>
              <ChannelOptions route={v} patch={patch} />
              <label>
                {t('启用通道', 'Enabled')}
                <input className="im-active-toggle" type="checkbox" checked={v.enabled} onChange={(e) => patch({ enabled: e.target.checked })} />
              </label>

              <div className="au-flex">
                {v.id && (
                  <button
                    disabled={loading}
                    onClick={() =>
                      void confirmAction(t('删除通道及本机对话记录？', 'Delete channel?'), true).then(
                        (ok) =>
                          ok &&
                          void run(async () => {
                            await api.removeRoute(v.id)
                            edit()
                          }, '')
                      )
                    }
                  >
                    {t('删除通道', 'Delete')}
                  </button>
                )}
                <span className="aw-space" />
                <button
                  className="au-btn primary"
                  type="button"
                  disabled={loading || !v.name || (!v.id && !secret) || (v.remote && v.accountIds !== 'all' && !routeAccounts(v, activeIds).length)}
                  onClick={() =>
                    void run(
                      async () => {
                        expand(await api.saveRoute(v, secret))
                        edit()
                      },
                      t('已保存，可发送测试消息', 'Saved. Ready to test.')
                    )
                  }
                >
                  <Check size={15}/>{t('保存通道', 'Save channel')}
                </button>
              </div>
            </>
          )}
          {v.kind === 'qq' && (
            <p>
              {t(
                '建议先给机器人发一条私聊。主动推送受 QQ 平台权限和额度限制。',
                'Message the bot first. QQ may limit proactive messages.'
              )}
            </p>
          )}
        </div>
      ) : (
        <>
          {!!routes.length && <div className="im-connected">
          {routes.map((r) => {
            const open = focus === r.id
            const selected = routeAccounts(r, activeIds)
            const missing = r.private && r.remote && !selected.length
            return (
              <div className="im-box" key={r.id}>
                <div className="im-row">
                <button className="au-flex im-head" aria-expanded={open} onClick={() => expand(open ? '' : r.id)}>
                  <span className="im-mark">{logo(r.kind)}</span>
                  <span>
                    <b>{r.name}</b>
                    <small>
                      {r.name !== kinds[r.kind] && kinds[r.kind] + ' · '}{r.private ? t('本人私聊', 'Private') : t('仅推送', 'Push only')} · {r.summary ? t('标题和摘要','Title & summary') : t('仅标题','Title only')}
                    </small>
                  </span>
                  <span className="aw-space" />
                  <small className={'im-state im-' + (r.enabled ? r.state : 'off')}>● {statuses[r.enabled ? r.state || 'untested' : 'off']}</small>
                  {open ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                </button>
                {r.private && <button className="au-btn" onClick={() => {
                  useApp.setState({ settingsTab: null, assistantChannelRequest: r.id, assistantMailRequest: null })
                  useApp.getState().setView('assistant')
                }}><MessagesSquare size={15}/>{t('对话','Chat')}</button>}
                <button className="au-btn" onClick={()=>edit(r)}><Pencil size={15}/>{t('编辑','Edit')}</button>
                <button className="au-btn im-remove" aria-label={t('删除','Delete')+' '+r.name} title={t('删除','Delete')} disabled={loading} onClick={async()=>{
                  if(await confirmAction(t('删除通道及本机对话记录？','Delete channel and local chat history?'),true))
                    void run(()=>api.removeRoute(r.id),t('通道已删除','Channel deleted'))
                }}><Trash2 size={15}/></button>
                </div>
                {missing && <div className="im-binding-error" role="alert">
                  {t('绑定的邮箱不可用，请重新选择。', 'Mailbox unavailable. Update the selection.')}
                  {!!activeIds.length && <button className="au-link" disabled={loading} onClick={() =>
                    void run(() => api.saveRoute({ ...r, accountId: '', accountIds: 'all' }, ''), t('已切换到全部启用的邮箱', 'All active mailboxes selected'))}>
                    {t('使用全部启用的邮箱', 'Use all active mailboxes')} · {activeIds.length}
                  </button>}
                </div>}
                {open && (
                  <>
                    {r.kind === 'qq' && ['error', 'disconnected'].includes(r.state || '') && (
                      <p role="alert">{t('QQ 连接异常，请检查网络、机器人凭据和私聊权限。', 'Check network, bot credentials and private chat permissions.')}</p>
                    )}
                    <div className="im-details">
                      <div className="at-line">
                        {t('接收会话', 'Recipient')}
                        <span>{r.target || kinds[r.kind]}</span>
                      </div>
                      <div className="at-line">
                        {t('允许远程操作', 'Remote access')}
                        <span>{!r.remote ? t('关闭', 'Off') : r.accountIds === 'all' ? t('全部启用的邮箱', 'All active mailboxes') + ' · ' + selected.length :
                          visible.filter(a => selected.includes(a.id)).map(a => a.email).join(', ') || t('不可用','Unavailable')}</span>
                      </div>
                      <div className="at-line">
                        {t('推送内容', 'Content')}
                        <span>{r.summary ? t('标题和摘要', 'Title & summary') : t('仅标题', 'Title only')}</span>
                      </div>
                      <div className="at-line">
                        {t('外发邮件', 'Outgoing email')}
                        <span className="au-flex">
                          <LockKeyhole size={14} />
                          {t('发送前确认', 'Confirmation required')}
                        </span>
                      </div>
                    </div>
                    <div className="au-flex">
                      <span className="aw-space" />
                      {r.kind === 'qq' && r.enabled && ['offline', 'error', 'disconnected'].includes(r.state || '') && (
                        <button className="au-btn" disabled={loading}
                          onClick={() => void run(() => api.reconnectQQ(r.id), t('已请求重新连接 QQ', 'QQ reconnect requested'))}>
                          <RefreshCw size={14} />{t('重新连接', 'Reconnect')}
                        </button>
                      )}

                      <button
                        className="au-btn au-link"
                        disabled={loading || !r.enabled}
                        onClick={() => void run(() => api.testRoute(r.id), t('测试消息已发送', 'Test message sent'))}
                      >
                        {t('发送测试消息', 'Test')}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )
          })}
          </div>}
          <div id="im-platforms" tabIndex={-1}>
            <h3>{t('可添加的通道', 'Available channels')}</h3>
            <p>{t('选择平台扫码连接，或使用 Webhook 接收邮件提醒。', 'Scan a QR code to connect or receive alerts via webhook.')}</p>
            {([['feishu', 'wecom', 'qq', 'feishuHook', 'wecomHook', 'webhook']] as const).map((group) => (
              <div className="im-catalog" key={group[0]}>
                {group.map(k => (
                  <button key={k} className="au-flex im-head" onClick={() => start(k)}>
                    <span className="im-mark">{logo(k)}</span>
                    <span><b>{kinds[k]}</b>
                      <small className="au-flex">{['qq','feishu','wecom'].includes(k)
                        ? <><QrCode size={13} />{t('扫码连接', 'Scan QR')}</>
                        : t('仅推送', 'Push only')}</small>
                    </span>
                    <Plus size={16} />
                  </button>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
      <p className="au-flex">
        <Monitor size={15} />
        {t(
          '连接信息保存在本机。锁定或退出 onemail 后，自动化暂停。',
          'Connections stay on this device. Automation pauses when locked or closed.'
        )}
      </p>
    </div>
  )
}
