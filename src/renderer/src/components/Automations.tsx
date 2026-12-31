import { useEffect, useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Monitor, Webhook, ArrowRight, GitBranch, Bell,
  Mail,
  Send,
  Search,
  Plus,
  Ellipsis,
  Play,
  Pencil,
  Trash2,
  Sunrise,
  Timer,
  Inbox,
  TrendingUp,
  Filter,
  CheckCircle2,
  CircleAlert,
  MinusCircle
} from 'lucide-react'
import type { AgentTask, AgentTaskInput, AgentRun, TaskState } from '../../../shared/agentSchedule'
import type { Account, FlowItem } from '../../../shared/types'
import { pending, type Route, type Hit, type Watch } from '../../../shared/automation'
import { useApp } from '../store'

import qq from '../assets/qq.svg'
import wecom from '../assets/wecom.svg'
import feishu from '../assets/mail/feishu.png'
import '../automation.css'

const api = window.onemail.automation
const app = () => useApp.getState()
const fail = (e: unknown) => app().toast('error', String(e))
function useTr() {
  const { i18n } = useTranslation()
  return (cn: string, en: string) => (i18n.language.startsWith('zh') ? cn : en)
}
const date = (n: number) =>
  new Date(n).toLocaleString(undefined, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
const local = (n: number) => new Date(n - new Date(n).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
function Destination({ route }: { route?: Route }) {
  const tr = useTr()
  return (
    <span className="au-flex">
      {!route ? <Monitor size={17}/> : route.kind === 'webhook' ? <Webhook size={17}/> :
        <img alt="" src={route.kind === 'qq' ? qq : route.kind.startsWith('wecom') ? wecom : feishu}
          style={{ width:19, height:19, objectFit:'contain', flexShrink:0 }}/>}
      <span>{route?.name || tr('本机', 'On device')}</span>
    </span>
  )
}
export function RoutePicker({
  routes,
  id,
  pick,
  privateOnly = false
}: {
  routes: Route[]
  id?: string
  pick: (s: string) => void
  privateOnly?: boolean
}) {
  const tr = useTr()
  const items = routes.filter((r) => !privateOnly || r.private)
  return (
    <div className="rule-destinations">
      <div role="group" aria-label={tr('推送到','Destination')}>
        {[undefined, ...items].map(route => (
          <button key={route?.id || 'local'} type="button" disabled={route && !route.enabled}
            aria-pressed={(route?.id || '') === (id || '')} onClick={() => pick(route?.id || '')}>
            <Destination route={route}/>
            <small>{!route ? tr('仅本机提醒','Local only') : !route.enabled ? tr('已停用','Disabled') :
              route.summary ? tr('标题和摘要','Title & summary') : tr('仅标题','Title only')}</small>
            <Check size={15} aria-hidden/>
          </button>
        ))}
      </div>
      {id && !items.some(r => r.id === id) && <small role="alert">{tr('原通道不可用，请重新选择','Destination unavailable. Select another.')}</small>}
      <button className="au-link" type="button" onClick={() => app().openSettings('im')}>
        {tr('管理通道', 'Channels')} ↗
      </button>
    </div>
  )
}
type Props = {
  data: TaskState
  accounts: Account[]
  scope: string
  seed?: string
  edit: (t: AgentTask) => void
  remove: (t: AgentTask) => Promise<void>
  schedule: (prompt?: string, name?: string, time?: string, routeId?: string, days?: number[]) => void
  show: (s: string) => void
  onEditing: (v: boolean) => void
}
export function Automations({ data, accounts, scope, edit, remove, schedule, show, seed, onEditing }: Props) {
  const tr = useTr(),
    { tasks, runs, routes = [] } = data
  const [tab, setTab] = useState(0),
    [filter, setFilter] = useState(0),
    [search, setSearch] = useState(''),
    [menu, setMenu] = useState('')
  const [prompt, setPrompt] = useState(seed || ''),
    [busy, setBusy] = useState(false),
    [editor, setEditor] = useState<AgentTaskInput>()
  const [flow, setFlow] = useState<FlowItem[]>([])
  const [lastId, focusRun] = useState('')
  const [method, setMethod] = useState('')
  const [enabled, setEnabled] = useState('')
  const labels = [tr('全部', 'All'), tr('监控', 'Watch'), tr('定时', 'Scheduled'), tr('跟进', 'Follow-up')]
  const account = (id: string) =>
    !id ? tr('全部邮箱', 'All accounts') : accounts.find((a) => a.id === id)?.email || tr('不可用', 'Unavailable')
  const kind = (t: AgentTask) => (!t.watch ? 2 : t.watch.kind === 'follow' ? 3 : 1)
  const filtered = tasks.filter(
    (t) =>
      (!filter || kind(t) === filter) &&
      (!enabled || t.enabled === (enabled === 'on')) &&
      (t.name + ' ' + account(t.accountId)).toLowerCase().includes(search.toLowerCase())
  )
  const load = () =>
    window.onemail
      .listFlow(scope ? { accountIds: [scope] } : {})
      .then((r) =>
        setFlow(
          r.items.filter((i) => i.status !== 'done' && ['promise', 'waiting', 'manual', 'reply'].includes(i.kind))
        )
      )
      .catch(fail)
  useEffect(() => {
    void load()
    return window.onemail.onEvent((e) => {
      if (e.type === 'mail-changed') void load()
    })
  }, [scope, tab])
  useEffect(() => {
    onEditing(!!editor)
    return () => onEditing(false)
  }, [!!editor])
  const make = (name: string, w: Watch, p: string, time = '09:00', routeId?:string) => {
    setEditor({
      name,
      accountId: scope,
      prompt: p || name,
      time,
      routeId,
      days: w.weekdaysOnly || (w.kind==='missing'&&!/每天|daily/i.test(p)) ? [1,2,3,4,5] : [0,1,2,3,4,5,6],
      enabled: true,
      notify: true,
      watch: { ...w, due: w.kind === 'follow' ? Date.now() + 86400000 : undefined }
    })
  }
  const create = (follow = false) => {
    setMethod('')
    make(
      follow ? tr('供应商报价跟进', 'Supplier follow-up') : tr('新邮件提醒', 'Mail alert'),
      {
        kind: follow ? 'follow' : 'mail',
        from: '',
        contains: follow ? tr('报价', 'Quote') : '',
        exclude: '',
        dedup: 'message',
        goals: follow ? [tr('报价', 'Quote'), tr('交期', 'Delivery')] : []
      },
      ''
    )
  }
  const parse = async (p: string) => {
    if (!p.trim()) {
      create()
      return
    }
    setBusy(true)
    try {
      const r = await api.parse(p)
      const target=p.match(/(?:推送|发到|发送|转发|通知|提醒)(?:消息)?(?:到|至|给)?\s*(飞书|企微|企业微信|qq|feishu|wecom)/i)?.[1]?.toLowerCase()
      const platform=target&&(/飞书|feishu/.test(target)?'feishu':target==='qq'?'qq':'wecom')
      const options=routes.filter(x=>x.enabled&&(!r.scheduled||x.private)&&x.kind===platform)
      const named=options.filter(x=>p.includes(x.name))
      const candidates=named.length===1?named:options
      const routeId=candidates.length===1?candidates[0].id:undefined
      if(platform&&!routeId)app().toast('error',tr('请手动确认推送通道，当前只会在本机提醒','Choose a destination manually'))
      if (r.scheduled) {
        setEditor(undefined)
        schedule(p,r.name,r.time,routeId,r.watch.weekdaysOnly?[1,2,3,4,5]:[0,1,2,3,4,5,6])
        return
      }
      setMethod(
        r.ai ? tr('AI 已生成，请核对', 'AI draft · verify') : tr('本地解析，请核对条件', 'Local draft · verify filters')
      )
      make(r.name, r.watch, p, r.time, routeId)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }
  const seeded = useRef(false)
  useEffect(() => {
    if (seed && !seeded.current) {
      seeded.current = true
      void parse(seed)
    }
  }, [seed])
  const openLog = (id: string) => {
    focusRun(id)
    setTab(2)
  }
  const follow = tasks.filter((t) => t.watch?.kind === 'follow' && (!scope || scope === t.accountId || !t.accountId))
  if (editor)
    return (
      <WatchEditor
        initial={editor}
        key={JSON.stringify(editor)}
        routes={routes}
        accounts={accounts}
        method={method}
        parse={parse}
        busy={busy}
        back={() => setEditor(undefined)}
        saved={() => {
          setEditor(undefined)
          setTab(0)
          setPrompt('')
          setFilter(0)
          setSearch('')
        }}
      />
    )
  return (
    <div className="at-inner au" onClick={() => setMenu('')}>
      <div className="at-line">
        <h1>{tr('自动化', 'Automation')}</h1>
        <span className="aw-space" />
        <small className="au-online" title={tr('退出或锁定应用后暂停', 'Paused when locked or closed')}>
          {tr('本机运行中', 'Running locally')}
        </small>
        <button className="aw-review" disabled={busy} onClick={() => create()}>
          <Plus size={16} />
          {tr('手动新建', 'Create manually')}
        </button>
      </div>
      <div className="at-tabs">
        {[tr('我的自动化', 'My automations'), tr('跟进事项', 'Follow-ups'), tr('运行记录', 'Activity')].map((s, i) => (
          <button
            key={i}
            aria-pressed={tab === i}
            onClick={() => {
              focusRun('')
              setTab(i)
            }}
          >
            {s}
            {i === 1 && <span>{flow.length + follow.filter((t) => !t.track?.done).length}</span>}
          </button>
        ))}
      </div>
      {tab === 0 ? (
        <>
          <div className="au-prompt">
            <div className="rule-sketch" aria-hidden="true">
              <span><Mail size={21}/></span><i/><span><Filter size={19}/></span><i/>
              <div>{[feishu,qq,wecom].map(src=><span key={src}><img src={src} alt=""/></span>)}</div>
            </div>
            <strong>{tr('用一句话创建规则','Describe your automation')}</strong>
            <input
              aria-label={tr('自动化需求','Describe your automation')}
              placeholder={tr('例如，收到报价邮件时，把摘要推送到飞书', 'What should onemail watch for?')}
              value={prompt}
              maxLength={2000}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !busy && !e.nativeEvent.isComposing) void parse(prompt)
              }}
            />
            <div className="au-flex">
              <button onClick={() => create()}><Inbox size={14}/>{tr('监控新邮件', 'Watch mail')}</button>
              <button onClick={() => create(true)}><Timer size={14}/>{tr('等不到回复时提醒', 'Follow up')}</button>
              <button className="au-schedule" onClick={() => schedule()}><Sunrise size={14}/>
                {tr('定时发简报', 'Schedule digest')}
              </button>
            </div>
            <button
              className="au-go"
              aria-label={tr('生成规则', 'Generate rule')}
              disabled={busy}
              onClick={() => void parse(prompt)}
            >
              {busy ? tr('生成中…','Working…') : tr('生成规则','Generate rule')} <ArrowUp size={15}/>
            </button>
          </div>
          <div className="au-flex au-tabs">
            {labels.map((s, i) => (
              <button key={i} aria-pressed={filter === i} onClick={() => setFilter(i)}>
                {s}
                {!i ? '  ' + tasks.length : ''}
              </button>
            ))}
            <span className="aw-space" />
            <label className="au-flex">
              <Search size={15} />
              <input
                value={search}
                placeholder={tr('搜索自动化', 'Search')}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <label className="au-flex">
              <Filter size={15} />
              <select aria-label={tr('筛选', 'Filter')} value={enabled} onChange={(e) => setEnabled(e.target.value)}>
                <option value="">{tr('全部状态', 'All')}</option>
                <option value="on">{tr('启用', 'On')}</option>
                <option value="off">{tr('暂停', 'Off')}</option>
              </select>
            </label>
          </div>
          <div className="at-row at-label">
            {[
              tr('名称', 'Name'),
              tr('触发条件', 'Trigger'),
              tr('发送至', 'Destination'),
              tr('最近运行', 'Last run'),
              tr('启用', 'On')
            ].map((s) => (
              <span key={s}>{s}</span>
            ))}
          </div>
          {filtered.map((t) => {
            const last = runs.find((r) => r.taskId === t.id),
              active = last?.status === 'running'
            const open = () => {
              setMethod('')
              t.watch ? setEditor(t) : edit(t)
            }
            const w = t.watch
            const Icon = !w
              ? Sunrise
              : w.kind === 'follow'
                ? Timer
                : w.kind === 'change'
                  ? TrendingUp
                  : w.kind === 'missing'
                    ? Clock3
                    : Inbox
            const days =
              t.days.length === 7
                ? tr('每天', 'Daily')
                : t.days.join() === '1,2,3,4,5'
                  ? tr('工作日', 'Weekdays')
                  : t.days.length
                    ? t.days
                        .map((d) =>
                          tr('周' + '日一二三四五六'[d], ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d])
                        )
                        .join(' ')
                    : tr('每月 1 日', 'Monthly')
            const trigger = !w
              ? days + ' ' + t.time
              : w.kind === 'follow'
                ? t.track?.done
                  ? tr('已完成', 'Done')
                  : date(w.due!)
                : w.kind === 'missing'
                  ? days + ' ' + t.time + tr(' 未收到', ' missing')
                  : w.kind === 'change'
                    ? tr('金额变化', 'Amount change')
                    : w.dedup === 'issue'
                      ? tr('收到新 Issue', 'New Issue')
                      : tr('收到新邮件', 'New mail')
            return (
              <div className="at-row" key={t.id}>
                <button className="at-name" onClick={open} disabled={active}>
                  <span className={'at-icon au-' + (w?.kind || 'time')}>
                    <Icon size={20} />
                  </span>
                  <span>
                    <b title={t.name}>{t.name}</b>
                    <small>{account(t.accountId)}</small>
                  </span>
                </button>
                <div>{trigger}</div>
                <Destination route={routes.find((r) => r.id === t.routeId)} />
                <button
                  className={
                    last
                      ? 'at-status ' + (last.delivery?.error ? 'failed' : last.skipped ? 'skipped' : last.status)
                      : ''
                  }
                  onClick={() => last && (last.hit || last.delivery?.error ? openLog(last.id) : show(last.id))}
                  disabled={!last}
                >
                  {last
                    ? (last.delivery?.error || last.status === 'failed' ? tr('失败 · ', 'Failed · ') : '') +
                      date(last.started)
                    : tr('尚未运行', 'Not run yet')}
                </button>
                <button
                  role="switch"
                  aria-label={t.name}
                  className="at-switch"
                  aria-checked={t.enabled}
                  disabled={active}
                  onClick={() => void window.onemail.taskSave({ ...t, enabled: !t.enabled }).catch(fail)}
                />
                <div className="at-actions">
                  <button
                    className="agent-icon"
                    aria-label={tr('任务操作', 'Task options')}
                    onClick={(e) => {
                      e.stopPropagation()
                      setMenu(menu === t.id ? '' : t.id)
                    }}
                  >
                    <Ellipsis size={17} />
                  </button>
                  {menu === t.id && (
                    <div className="at-menu">
                      <button
                        disabled={active || (!!w && !t.enabled)}
                        onClick={() => void window.onemail.taskRun(t.id).catch(fail)}
                      >
                        <Play size={15} />
                        {w ? tr('检查新邮件', 'Check now') : tr('立即运行', 'Run now')}
                      </button>
                      <button disabled={active} onClick={open}>
                        <Pencil size={15} />
                        {tr('编辑任务', 'Edit')}
                      </button>
                      <button disabled={active} onClick={() => void remove(t).catch(fail)}>
                        <Trash2 size={15} />
                        {tr('删除任务', 'Delete')}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
          {!filtered.length && (
            <div className="au-empty">
              {tasks.length
                ? tr('暂无符合条件的任务', 'No matches')
                : tr(
                    '试试输入「关注 dsh-imagegen 的新 Issue，合并重复通知」',
                    'Try “Watch new GitHub issues in my repository”'
                  )}
            </div>
          )}
        </>
      ) : tab === 1 ? (
        <Follow tasks={follow} flow={flow} reload={load} create={() => create(true)} />
      ) : (
        <Activity initial={lastId} data={data} show={show} />
      )}
    </div>
  )
}
function WatchEditor({
  initial,
  routes,
  accounts,
  back,
  saved,
  method,
  busy,
  parse
}: {
  initial: AgentTaskInput
  routes: Route[]
  accounts: Account[]
  back: () => void
  saved: () => void
  method: string
  busy: boolean
  parse: (s: string) => Promise<void>
}) {
  const tr = useTr(),
    [v, set] = useState(initial),
    [days, setDays] = useState(30),
    [index, page] = useState(0)
  const [result, preview] = useState<Awaited<ReturnType<typeof api.preview>>>(),
    [loading, wait] = useState(false)
  const [error, setError] = useState('')
  const w = v.watch!,
    route = routes.find((r) => r.id === v.routeId)
  const patch = (p: Partial<AgentTaskInput>) => set({ ...v, ...p })
  const change = (p: Partial<Watch>) => patch({ watch: { ...w, ...p } })
  const valid = !!(
    v.name.trim() &&
    v.prompt.trim() &&
    (w.from || w.contains || w.subject || w.filters?.length || (w.attachment && w.attachment!=='any')) && !w.filters?.some(f=>!f.value.trim()) &&
    v.time &&
    (w.kind !== 'follow' || (w.due && w.goals.length && w.goals.every((x) => x.trim()))) &&
    (!v.routeId || route?.enabled)
  )
  const [round, reload] = useState(0)
  useEffect(() => {
    let cancelled = false
    setError('')
    preview(undefined)
    page(0)
    if (!valid) return
    const timer = setTimeout(
      () =>
        void api
          .preview(v, days)
          .then((r) => {
            if (!cancelled) preview(r)
          })
          .catch((e) => {
            if (!cancelled) setError(String(e))
          }),
      300
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [v, days, round, valid])
  const hit = result?.hits[index]
  const triggers = [
    {kind:'mail', label:tr('收到新邮件','New mail'), Icon:Inbox},
    {kind:'missing', label:tr('到点未收到','Missing mail'), Icon:Timer},
    {kind:'change', label:tr('金额变化','Amount change'), Icon:TrendingUp},
    {kind:'follow', label:tr('跟进交付','Track delivery'), Icon:CheckCircle2}
  ] as const
  const currentTrigger = triggers.find(item => item.kind === w.kind)
  const mailbox = v.accountId ? accounts.find(a=>a.id===v.accountId)?.email || tr('邮箱不可用','Unavailable') : tr('全部邮箱','All mailboxes')
  const filters = [w.from, w.subject, w.contains, w.exclude && tr('排除 ','Exclude ') + w.exclude,
    w.attachment === 'yes' && tr('有附件','Has attachment'), w.attachment === 'no' && tr('无附件','No attachments'),
    ...(w.filters ?? []).map(f => f.value)].filter(Boolean).join(' · ')
  return (
    <div className="at-inner au au-editor">
      <button className="au-flex" onClick={back}>
        <ArrowLeft size={16} />
        {tr('自动化', 'Automation')}　/　<b>{v.id ? tr('编辑自动化', 'Edit') : tr('新建自动化', 'New automation')}</b>
      </button>
      <div className="au-flex au-title">
        <input aria-label={tr('规则名称','Rule name')} placeholder={tr('填写规则名称','Rule name')} value={v.name} maxLength={80} onChange={(e) => patch({ name: e.target.value })} />
        <Pencil size={16} />
      </div>
      <div className="au-flex au-sentence">
        <GitBranch size={16} />
        <input
          readOnly={!!v.id}
          value={v.prompt}
          maxLength={2000}
          onChange={(e) => patch({ prompt: e.target.value })}
        />
        {!v.id && (
          <button className="au-btn" disabled={busy || !v.prompt} onClick={() => void parse(v.prompt)}>
            {busy ? '…' : tr('重新生成', 'Regenerate')}
          </button>
        )}
      </div>
      <div className="au-grid">
        <section>
          {method && <small>{method}</small>}
          <div className="au-step">
            <b><span><Clock3 size={16}/></span>{tr('何时触发', 'When to run')}</b>
            <div className="trigger-choices" role="group" aria-label={tr('触发方式','Trigger')}>
              {triggers.map(({kind,label,Icon}) => <button type="button" key={kind} aria-pressed={w.kind===kind}
                onClick={()=>{ if(w.kind!==kind) change({kind, due:w.due || Date.now()+86400000, goals:[], dedup:'message'}) }}>
                <Icon size={16}/>{label}
              </button>)}
            </div>
            {w.kind === 'mail' && (
              <>
                <select aria-label={tr('重复邮件处理','Deduplication')} value={w.dedup} onChange={(e) => change({ dedup: e.target.value as Watch['dedup'] })}>
                  <option value="message">{tr('按邮件 ID 去重', 'By message ID')}</option>
                  <option value="subject">{tr('按主题合并', 'By subject')}</option>
                  <option value="issue">
                    {tr('GitHub · 仅新 Issue，按仓库和编号合并', 'GitHub · new issues only')}
                  </option>
                </select>
                <label className="au-flex">
                  <input
                    type="checkbox"
                    checked={!!w.analyze}
                    onChange={(e) => change({ analyze: e.target.checked })}
                  />
                  {tr('允许时用 AI 摘要代替邮件片段', 'Use AI summaries when permitted')}
                </label>
              </>
            )}
            {w.kind!=='missing' && <label className="au-field">{tr('生效时间','Active days')}
              <select value={w.weekdaysOnly?'work':'all'} onChange={e=>change({weekdaysOnly:e.target.value==='work'})}>
                <option value="all">{tr('每天','Daily')}</option><option value="work">{tr('周一至周五','Weekdays')}</option>
              </select></label>}
            {w.kind === 'missing' && (
              <div className="au-flex">
                <select
                  value={v.days.length}
                  onChange={(e) => patch({watch:{...w,weekdaysOnly:false}, days: e.target.value === '5' ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6] })}
                >
                  <option value="5">{tr('工作日', 'Weekdays')}</option>
                  <option value="7">{tr('每天', 'Daily')}</option>
                </select>
                <input type="time" value={v.time} onChange={(e) => patch({ time: e.target.value })} />
              </div>
            )}
            {w.kind === 'follow' && (
              <>
                <label className="au-field">
                  {tr('交付项', 'Goals')}
                  <input
                    placeholder={tr('交付项，用 | 分隔，如 报价|交期', 'Deliverables, separated by |')}
                    value={w.goals.join('|')}
                    onChange={(e) => change({ goals: e.target.value ? e.target.value.split('|') : [] })}
                  />
                </label>
                <label className="au-field">
                  {tr('截止时间', 'Due')}
                  <input
                    type="datetime-local"
                    value={w.due ? local(w.due) : ''}
                    onChange={(e) =>
                      change({ due: e.target.valueAsNumber ? new Date(e.target.value).getTime() : undefined })
                    }
                  />
                </label>
              </>
            )}
            {w.kind === 'change' && (
              <small>
                {tr(
                  '首次匹配作为基准。请限定同一账单来源和币种。',
                  'First match sets the baseline. Restrict to one vendor and currency.'
                )}
              </small>
            )}
          </div>
          <div className="au-step">
            <b><span><Filter size={16}/></span>{tr('筛选哪些邮件', 'Which emails match?')}</b>
            <select aria-label={tr('邮箱范围','Mailboxes')} value={v.accountId} onChange={(e) => patch({ accountId: e.target.value })}>
              <option value="">{tr('全部邮箱', 'All accounts')}</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.email}
                </option>
              ))}
            </select>
            <label className="au-field">
              {tr('发件人', 'From')}
              <input
                value={w.from}
                placeholder={tr('发件地址或 @域名', 'Sender or @domain')}
                onChange={(e) => change({ from: e.target.value })}
              />
            </label>
            <label className="au-field">
              <select value={w.all?'all':'any'} onChange={e=>change({all:e.target.value==='all'})}>
                <option value="any">{tr('包含任一词','Any keyword')}</option><option value="all">{tr('包含全部词','All keywords')}</option>
              </select>
              <input
                value={w.contains}
                placeholder={tr('主题或摘要包含…', 'Subject or snippet contains…')}
                onChange={(e) => change({ contains: e.target.value })}
              />
            </label>
            <details className="rule-more" open={!!(w.subject || w.exclude || w.filters?.length || (w.attachment && w.attachment !== 'any'))}>
              <summary>{tr('更多筛选条件', 'More filters · subject, attachments, exclusions')}</summary>
            <label className="au-field">
              {tr('主题', 'Subject · any (|)')}
              <input value={w.subject || ''} onChange={e=>change({subject:e.target.value})}/>
            </label>
            <label className="au-field">
              {tr('附件', 'Attachments')}
              <select value={w.attachment || 'any'} onChange={e=>change({attachment:e.target.value as Watch['attachment']})}>
                <option value="any">{tr('不限','Any')}</option><option value="yes">{tr('有附件','With attachments')}</option><option value="no">{tr('无附件','Without attachments')}</option>
              </select>
            </label>
            <label className="au-field">
              {tr('排除', 'Exclude')}
              <input
                value={w.exclude}
                placeholder={tr('排除关键词（可选）', 'Exclude (optional)')}
                onChange={(e) => change({ exclude: e.target.value })}
              />
            </label>
            <small>
              {tr(
                '同栏多个词用 | 分隔。组合条件与其他筛选项同时生效。',
                'Separate keywords with |. Other filters always apply.'
              )}
            </small>
            <div className="om-conditions">
              {!!w.filters?.length && <select value={w.anyFilter?'or':'and'} onChange={e=>change({anyFilter:e.target.value==='or'})}>
                <option value="and">{tr('匹配以下全部条件','Match all')}</option><option value="or">{tr('匹配以下任一条件','Match any')}</option>
              </select>}
              {w.filters?.map((f,j)=>{
                const update=(p:Partial<typeof f>)=>change({filters:w.filters?.map((item,k)=>k===j?{...item,...p}:item)})
                return <div key={j}>
                  <select value={f.field} onChange={e=>update({field:e.target.value as typeof f.field})}>
                    <option value="subject">{tr('主题','Subject')}</option><option value="sender">{tr('发件地址','From')}</option><option value="snippet">{tr('摘要','Snippet')}</option><option value="content">{tr('主题和摘要','Both')}</option>
                  </select>
                  <select value={f.op} onChange={e=>update({op:e.target.value as typeof f.op})}>
                    <option value="contains">{tr('包含','Contains')}</option><option value="exclude">{tr('不包含','Excludes')}</option><option value="equals">{tr('等于','Equals')}</option><option value="starts">{tr('开头是','Starts with')}</option>
                  </select>
                  <input value={f.value} maxLength={160} placeholder={tr('关键词','Keyword')} onChange={e=>update({value:e.target.value})}/>
                  <button title={tr('移除条件','Remove')} onClick={()=>change({filters:w.filters?.filter((_,k)=>k!==j)})}>×</button>
                </div>
              })}
              <button className="au-link" disabled={(w.filters?.length||0)>=12} onClick={()=>change({filters:[...w.filters||[],{field:'subject',op:'contains',value:''}]})}>＋ {tr('添加条件','Add condition')}</button>
            </div>
            </details>
          </div>
          <div className="au-step">
            <b><span><Send size={16}/></span>{tr('推送到哪里', 'Where to notify')}</b>
            <RoutePicker routes={routes} id={v.routeId} pick={(routeId) => patch({ routeId, notify: !routeId })} />
          </div>
        </section>
        <section className="au-paper">
          <div className="rule-overview">
            <strong>{tr('规则概览','Rule overview')}</strong>
            <div className="rule-path">
              <span><Mail size={17}/>{mailbox}</span><ArrowRight size={15}/>
              {v.routeId && !route ? tr('通道不可用','Unavailable') : <Destination route={route}/>}
            </div>
            <div className="rule-criteria"><span>{currentTrigger?.label}</span>{filters && <span>{filters}</span>}</div>
          </div>
          <div className="at-line">
            <h2>{tr('命中预览', 'Match preview')}</h2>
            <select value={days} onChange={(e) => setDays(+e.target.value)}>
              {[7, 14, 30].map((d) => (
                <option key={d} value={d}>
                  {tr('近 ' + d + ' 天', d + ' days')}
                </option>
              ))}
            </select>
          </div>
          {result ? (
            <>
              <div className="rule-metrics">
                <div><strong>{result.count}</strong><span>{tr('匹配邮件','Matches')}</span></div>
                <div><strong>{result.hits.length}</strong><span>{tr('预计提醒','Alerts')}</span></div>
              </div>
              <small className="au-ok"><CheckCircle2 size={14}/>{tr('仅试运行，不会发送通知', 'Preview only. Nothing sent.')}</small>
              {result.hits.length>1 && <div className="om-hits">
                {result.hits.slice(0,4).map((h,j)=><button key={j} aria-pressed={j===index} onClick={()=>page(j)}>
                  <b>{h.subject}</b><small>{h.sender} · {new Date(h.date).toLocaleDateString()}</small>
                </button>)}
              </div>}
              {result.truncated && <p>{tr('仅检查最近 5000 封', 'Latest 5,000 only')}</p>}
              {hit && (
                <>
                  <div className="at-line au-pager">
                    <b><Bell size={14}/>{tr('消息预览', 'Preview')}</b>
                    <span className="aw-space" />
                    <button disabled={!index} onClick={() => page(index - 1)}>
                      <ChevronLeft size={16} />
                    </button>
                    {index + 1} / {result.hits.length}
                    <button disabled={index === result.hits.length - 1} onClick={() => page(index + 1)}>
                      <ChevronRight size={16} />
                    </button>
                  </div>
                  <article className="notification-sample" data-channel={route?.kind}>
                    <div><Destination route={route} /><time>{new Date(hit.date).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</time></div>
                    <h2>{hit.subject}</h2>
                    {(!route || route.summary) && <p>{hit.snippet}</p>}
                  </article>
                  <small>
                    {date(hit.date)} · {hit.sender}
                  </small>
                  {hit.id && (
                    <button className="au-link" onClick={() => void app().openInNewTab(hit.id)}>
                      {tr('查看匹配邮件', 'View message')} ↗
                    </button>
                  )}
                </>
              )}
              {w.kind === 'follow' && (
                <p>
                  {tr('交付项只标注线索，完成状态由你确认。', 'Confirm completion after reviewing delivery evidence.')}
                </p>
              )}
              <p>
                {tr(
                  '使用本地收件箱和邮件片段估算，启用后从新邮件开始。',
                  'Based on cached inbox snippets. Starts with new arrivals.'
                )}
              </p>
            </>
          ) : (
            <p>{error || (!valid ? (!v.name.trim() || !v.prompt.trim() ? tr('请填写名称和需求描述','Enter a name and description') :
              v.routeId && !route?.enabled ? tr('请重新选择可用通道','Select an available channel') :
              w.kind === 'follow' ? tr('请检查截止时间、交付项和筛选条件','Check deadline, deliverables and filters') :
              tr('请填写发件人、关键词或其他筛选条件','Add a sender, keyword or filter')) : tr('正在匹配邮件…','Checking matches…'))}</p>
          )}
        </section>
      </div>
      <div className="at-line au-foot">
        <small>{tr('本机解锁时运行', 'Runs locally while unlocked')}</small>
        <span className="aw-space" />
        <button onClick={back}>{tr('取消', 'Cancel')}</button>
        <button className="au-btn" disabled={!valid} onClick={() => reload(round + 1)}>
          {tr('重新试运行', 'Test again')}
        </button>
        <button
          className="aw-review"
          disabled={!valid || !result || busy || loading}
          onClick={() => {
            wait(true)
            void window.onemail
              .taskSave(v)
              .then(saved)
              .catch(fail)
              .finally(() => wait(false))
          }}
        >
          {v.id ? tr('保存修改', 'Save') : tr('确认启用', 'Enable')}
        </button>
      </div>
    </div>
  )
}
function Follow({
  tasks,
  flow,
  reload,
  create
}: {
  tasks: AgentTask[]
  flow: FlowItem[]
  reload: () => void
  create: () => void
}) {
  const tr = useTr(),
    [id, select] = useState(''),
    [query, search] = useState(''),
    [done, toggle] = useState(false)
  const list = [
    ...tasks
      .filter((t) => !!t.track?.done === done)
      .map((t) => ({
        id: t.id,
        title: t.name,
        hint: t.enabled ? tr('等对方', 'Waiting') : tr('已暂停', 'Paused'),
        due: t.watch?.due
      })),
    ...(!done
      ? flow.map((f) => ({
          id: f.id,
          title: f.title,
          hint:
            f.status === 'snoozed'
              ? tr('已延后', 'Later')
              : f.kind === 'promise'
                ? tr('我的承诺', 'My promise')
                : f.kind === 'waiting'
                  ? tr('等对方', 'Waiting')
                  : tr('待处理', 'Action'),
          due: f.dueAt
        }))
      : [])
  ].filter((x) => x.title.toLowerCase().includes(query.toLowerCase()))
  const item = list.find((x) => x.id === id) || list[0],
    task = tasks.find((t) => t.id === item?.id),
    f = flow.find((x) => x.id === item?.id)
  const history = task?.track?.history || [],
    w = task?.watch,
    latest = history.at(-1),
    missing = w && task?.track ? pending(w, task.track) : []
  function action(a: 'later' | 'done' | 'open') {
    if (task) void api.follow(task.id, a).catch(fail)
    else if (f)
      void window.onemail
        .setFlowStatus(f.id, a === 'later' ? 'snoozed' : 'done', Date.now() + 3600000)
        .then(reload)
        .catch(fail)
  }
  return (
    <div className="au-grid au-detail">
      <section>
        <div className="au-flex">
          <select value={+done} onChange={(e) => toggle(!!+e.target.value)}>
            <option value="0">{tr('进行中', 'Open')}</option>
            <option value="1">{tr('已完成的监控', 'Completed watches')}</option>
          </select>
          <input placeholder={tr('搜索事项', 'Search')} value={query} onChange={(e) => search(e.target.value)} />
        </div>
        {list.map((x) => (
          <button key={x.id} className="au-item" aria-pressed={item === x} onClick={() => select(x.id)}>
            <b>{x.title}</b>
            <small>
              {x.hint} {x.due ? ' · ' + date(x.due) : ''}
            </small>
          </button>
        ))}
        <button className="au-link" onClick={create}>
          ＋ {tr('新建跟进', 'New follow-up')}
        </button>
      </section>
      <section>
        {item ? (
          <>
            <div className="au-flex">
              <h2>{item.title}</h2>
              {w && !done && history.length > 0 && (
                <span className="au-tag">
                  {!missing.length
                    ? tr('待确认', 'Review')
                    : missing.length < w.goals.length
                      ? tr('部分完成', 'Partial')
                      : tr('等待交付', 'Waiting')}
                </span>
              )}
            </div>
            <p>
              {item.hint} {item.due ? date(item.due) : ''}
            </p>
            {w && (
              <>
                <h3>{tr('还在等什么', 'Deliverables')}</h3>
                {w.goals.map((g) => (
                  <div key={g} className="au-flex au-goal">
                    {missing.includes(g) ? <span>○</span> : <CheckCircle2 className="au-ok" size={18} />}
                    {g}
                    <small>
                      {!missing.includes(g)
                        ? tr('已找到线索，请核对', 'Evidence found · review')
                        : !done && item.due! < Date.now()
                          ? tr('已逾期', 'Overdue')
                          : tr('等待中', 'Waiting')}
                    </small>
                  </div>
                ))}
              </>
            )}
            {f && (
              <p>
                {f.counterpart}　{f.description}
              </p>
            )}
            <h3>{tr('跟进时间线', 'Timeline')}</h3>
            {!!task?.track?.reminded && (
              <p>
                {date(task.track.reminded)} · {tr('已检查交付情况', 'Checked delivery')}
              </p>
            )}
            {history
              .slice()
              .reverse()
              .map((h) => (
                <button className="au-event" key={h.id} onClick={() => void app().openInNewTab(h.id)}>
                  <small>
                    {date(h.date)} · {h.sender}
                  </small>
                  {h.subject} ↗<p>{h.snippet}</p>
                </button>
              ))}
            <p>
              {date(task?.track?.since || f?.createdAt || Date.now())} · {tr('开始跟进', 'Started')}
            </p>
            <div className="au-flex au-foot">
              {done ? (
                <button className="au-btn" onClick={() => action('open')}>
                  {tr('重新打开', 'Reopen')}
                </button>
              ) : (
                <>
                  {latest && (
                    <button
                      className="aw-review"
                      onClick={() =>
                        app().openComposer({
                          accountId: latest.accountId,
                          mode: 'new',
                          to: [{ name: '', email: latest.sender }],
                          subject: 'Re: ' + latest.subject,
                          text: tr(
                            '您好！感谢您的回复。烦请帮忙确认' + (missing.join('、') || '以上事项') + '，谢谢！',
                            'Thank you for your reply. Could you please confirm ' +
                              (missing.join(', ') || 'the details') +
                              '?'
                          )
                        })
                      }
                    >
                      {tr('起草催办邮件', 'Draft follow-up')}
                    </button>
                  )}
                  {f?.messageId && (
                    <button className="au-btn" onClick={() => void app().openInNewTab(f.messageId!)}>
                      {tr('查看原信', 'Open mail')}
                    </button>
                  )}
                  <button className="au-btn" onClick={() => action('later')}>
                    {tr('1 小时后提醒', 'In 1 hour')}
                  </button>
                  <button onClick={() => action('done')}>✓ {tr('标记完成', 'Complete')}</button>
                </>
              )}
            </div>
          </>
        ) : (
          <p>{tr('暂无跟进事项', 'No follow-ups')}</p>
        )}
      </section>
    </div>
  )
}
function Activity({ data, show, initial }: { initial: string; data: TaskState; show: (id: string) => void }) {
  const tr = useTr(),
    [id, select] = useState(initial),
    [query, search] = useState(''),
    [state, set] = useState(''),
    [days, period] = useState(initial ? 90 : 7)
  const status = (r: AgentRun) =>
    r.skipped
      ? 'skip'
      : r.delivery?.error || r.status === 'failed' || r.status === 'interrupted'
        ? 'fail'
        : r.status === 'running'
          ? 'running'
          : 'ok'
  const labels = {
    skip: tr('已跳过', 'Skipped'),
    fail: tr('失败', 'Failed'),
    running: tr('运行中', 'Running'),
    ok: tr('已完成', 'Done')
  }
  const rows = data.runs.filter(
    (r) =>
      Date.now() - r.started < days * 86400000 &&
      (!state || status(r) === state) &&
      r.name.toLowerCase().includes(query.toLowerCase())
  )
  const r = rows.find((x) => x.id === id) || rows[0],
    d = r?.delivery,
    h = r?.hit
  return (
    <>
      <div className="au-flex au-filters">
        <select value={days} onChange={(e) => period(+e.target.value)}>
          {[7, 30, 90].map((n) => (
            <option key={n} value={n}>
              {tr('最近 ' + n + ' 天', n + ' days')}
            </option>
          ))}
        </select>
        <select value={state} onChange={(e) => set(e.target.value)}>
          <option value="">{tr('全部状态', 'All states')}</option>
          {Object.entries(labels).map(([k, v]) => (
            <option value={k} key={k}>
              {v}
            </option>
          ))}
        </select>
        <input placeholder={tr('搜索自动化', 'Search')} value={query} onChange={(e) => search(e.target.value)} />
      </div>
      <div className="au-grid au-detail">
        <section>
          {rows.map((x) => {
            const Icon = { skip: MinusCircle, ok: CheckCircle2, fail: CircleAlert, running: Clock3 }[status(x)]
            return (
              <button key={x.id} className="au-item" aria-pressed={x === r} onClick={() => select(x.id)}>
                <b className="au-flex">
                  <Icon className={'au-' + status(x)} size={17} />
                  {x.name}
                </b>
                <small>
                  {date(x.started)} · {x.skipped || labels[status(x)]}
                </small>
              </button>
            )
          })}
        </section>
        <section>
          {r ? (
            <>
              <h2>{r.name}</h2>
              <p>
                {date(r.started)} · {labels[status(r)]}
              </p>
              <h3>{tr('执行过程', 'Execution')}</h3>
              {h ? (
                <>
                  <button className="au-event" disabled={!h.id} onClick={() => void app().openInNewTab(h.id)}>
                    {h.subject} {h.id ? '↗' : ''}
                  </button>
                  <p>{h.snippet}</p>
                  <p>{r.skipped || tr('规则匹配', 'Rule matched')}</p>
                </>
              ) : (
                <button className="au-link" onClick={() => show(r.id)}>
                  {tr('查看助手结果', 'View result')} ↗
                </button>
              )}
              {d && (
                <div className="au-event">
                  <Destination route={data.routes?.find((t) => t.id === d.routeId)} />
                  <p>{d.ok ? tr('已推送', 'Sent') : d.error || tr('未确认送达', 'Delivery unconfirmed')}</p>
                  {!d.ok && r.status !== 'running' && (
                    <div className="au-flex au-foot">
                      <button className="aw-review" onClick={() => app().openSettings('im')}>
                        {tr('检查通道', 'Channels')}
                      </button>
                      <button className="au-btn" onClick={() => void api.retry(r.id).catch(fail)}>
                        {tr('仅重试推送', 'Retry delivery')}
                      </button>
                    </div>
                  )}
                </div>
              )}
              {r.error && <p>{r.error}</p>}
            </>
          ) : (
            <p>{tr('暂无运行记录', 'No activity')}</p>
          )}
        </section>
      </div>
    </>
  )
}
