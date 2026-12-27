import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bell, CalendarDays, ChevronRight, Clock3, Ellipsis, FilePenLine, History, Mail, MessageSquare,
  Monitor, Pencil, Play, Plus, ReceiptText, ShieldCheck, Sunrise, Trash2, X } from 'lucide-react'
import type { Account, AgentMessage, AgentModelOption } from '../../../shared/types'
import { nextRun, type AgentRun, type AgentTask, type AgentTaskInput, type TaskState } from '../../../shared/agentSchedule'
import { useApp } from '../store'
import { confirmAction } from './PromptDialog'
import { parsePreview } from './AgentDraft'
import { AgentAnswer } from './AgentAnswer'

const weekdays = [1,2,3,4,5]
const everyDay = [...weekdays,6,0]
const presets = [everyDay,weekdays,[5],[]]
const templates = [
  ['晨间邮件简报','汇总过去 24 小时的重要邮件，按截止时间列出需要回复的事项，并附上原邮件。','Morning briefing','Summarize important mail from the last 24 hours. List replies by deadline and cite the emails.','08:30'],
  ['客户回信追踪','检查过去三天发给客户但还没收到回复的邮件。按客户列出待确认事项，并起草一封跟进邮件。','Client follow-up','Check client emails sent in the last three days with no reply. List open issues and draft a follow-up.','09:00'],
  ['项目周报草稿','整理本周项目邮件，按进展、风险和下周计划起草一封周报，附上来源。','Weekly report','Draft a weekly report with progress, risks and next steps. Cite the source emails.','17:30']
]
function report(error: unknown) { useApp.getState().toast('error', String(error)) }
const preset = (days: number[]) => presets.findIndex(p => p.length === days.length && p.every(d => days.includes(d)))
const dateTime = (time: number) => new Date(time).toLocaleString(undefined, {
  month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
})

function TaskIcon({ name }: { name: string }) {
  const Icon = /简报|早报|morning/i.test(name) ? Sunrise : /周报|报告|report/i.test(name) ? FilePenLine :
    /报销|发票|invoice/i.test(name) ? ReceiptText : /会议|meeting/i.test(name) ? CalendarDays : MessageSquare
  return <span className="at-icon"><Icon size={20}/></span>
}

export function useTaskState(active: boolean) {
  const [data, setData] = useState<TaskState>({ tasks: [], runs: [] })
  useEffect(() => {
    if (!active) return
    let seq = 0
    const load = async () => {
      const version = ++seq
      try {
        const value = await window.onemail.taskState()
        if (version === seq) setData(value)
      } catch (error) { if (seq === version) report(error) }
    }
    void load()
    const off = window.onemail.onEvent(event => { if (event.type === 'agent-tasks') void load() })
    return () => { seq++; off() }
  }, [active])
  return data
}

export function AgentTasks({ data, accounts, scope, initialRun, busy, continueChat, close }: {
  data: TaskState; accounts: Account[]; scope: string; initialRun?: string; busy: boolean
  continueChat: (run: AgentRun) => void; close: () => void
}) {
  const { i18n } = useTranslation()
  const zh = i18n.language.startsWith('zh')
  const tr = (cn: string, en: string) => zh ? cn : en
  const [filter,setFilter] = useState(0)
  const [menu,setMenu] = useState('')
  const [showAll,setShowAll] = useState(false)
  const [form,setForm] = useState<AgentTaskInput>()
  const [custom,setCustom] = useState(false)
  const [selected,setSelected] = useState(initialRun)
  const [message,setMessage] = useState<AgentMessage>()
  const [loading,setLoading] = useState(false)
  const [saving,setSaving] = useState(false)
  const [models,setModels] = useState<AgentModelOption[]>([])
  const {tasks,runs} = data
  const run = runs.find(item=>item.id===selected)
  const status = {running:tr('运行中','Running'),done:tr('已完成','Done'),draft:tr('草稿待核对','Review draft'),
    failed:tr('失败','Failed'),interrupted:tr('已中断','Interrupted')}
  const account = (id:string) => !id ? tr('全部邮箱','All accounts') :
    accounts.find(a=>a.id===id)?.email || tr('邮箱不可用','Unavailable')
  const freq = [tr('每天','Daily'),tr('工作日','Weekdays'),tr('每周五','Fridays'),tr('每月 1 日','Monthly on the 1st'),tr('自定义','Custom')]
  const days = zh ? [...'日一二三四五六'] : ['Su','Mo','Tu','We','Th','Fr','Sa']
  const frequency = (d:number[]) => freq[preset(d)] ?? (zh?'每周':'')+everyDay.filter(n=>d.includes(n)).map(n=>days[n]).join(' ')
  useEffect(()=>{ void window.onemail.agentModels('builtin').then(r=>setModels(r.models)).catch(report) },[])
  useEffect(()=>{
    let ignore=false
    setMessage(undefined)
    setLoading(false)
    if (run && (run.status==='done'||run.status==='draft')) {
      setLoading(true)
      void window.onemail.agentHistory(run.id,1000,run.accountId ? {accountIds:[run.accountId]} : {})
        .then(rows=>{ if(!ignore)setMessage(rows.find(row=>row.role==='assistant')) })
        .catch(report).finally(()=>{if(!ignore)setLoading(false)})
    }
    return ()=>{ignore=true}
  },[run?.id,run?.status])
  const dismiss = () => { setForm(undefined); setSelected(undefined); setMenu('') }
  useEffect(()=>{
    const key = (e:KeyboardEvent) => {
      if (e.key!=='Escape' || e.isComposing || document.querySelector('dialog[open],.prompt-dialog')) return
      e.preventDefault()
      e.stopPropagation()
      if (form || selected || menu) dismiss()
      else close()
    }
    document.addEventListener('keydown',key)
    return ()=>document.removeEventListener('keydown',key)
  },[form,selected,menu,close])
  const start = (idx:number) => {
    const template = templates[idx]
    setCustom(false)
    setForm({ name:template[zh?0:2], prompt:template[zh?1:3], days:idx===2?[5]:weekdays,
      time:template[4], accountId:scope, enabled:true, notify:true })
  }
  const patch = (value:Partial<AgentTaskInput>) => setForm(prev=>prev && {...prev,...value})
  const edit = (task:AgentTask) => { setForm(task);setCustom(preset(task.days)===-1);setSelected(undefined) }
  const remove = async (task:AgentTask) => {
    if (await confirmAction(tr('删除这个任务和运行记录？已经创建的会话将保留。','Delete task and run history? Chats will be kept.'),true)) {
      await window.onemail.taskDelete(task.id)
    }
  }
  const save = async () => {
    if (!form || saving) return
    setSaving(true)
    try { await window.onemail.taskSave(form);setFilter(0);dismiss() }
    catch(error){report(error)}
    finally{setSaving(false)}
  }
  const groups = [tasks,tasks.filter(item=>item.enabled),tasks.filter(item=>!item.enabled)]
  const missingModel = form?.model && !models.some(m=>m.id===form.model && m.channelId===form.channelId)
  const valid = form && !missingModel && form.name.trim() && form.prompt.trim() && form.time && (!custom || form.days.length) &&
    accounts.length && (!form.accountId || accounts.some(a=>a.id===form.accountId))
  const preview = message ? parsePreview(message.content) : undefined
  const selectedTask = tasks.find(t=>t.id===run?.taskId)
  return <div className="at-page" onClick={()=>setMenu('')}>
    <div className="at-inner">
      <div className="at-line"><div><h1>{tr('定时任务','Scheduled tasks')}</h1>
        <p>{tr('让助手按时查阅和整理邮件，把结果送到这里。','Automate recurring mail reviews and follow up here.')}</p></div>
        <button className="aw-review" onClick={()=>start(0)}><Plus size={16}/>{tr('新建任务','New task')}</button>
      </div>
      <div className="at-tabs">
        {[tr('全部任务','All'),tr('已启用','Active'),tr('已暂停','Paused')].map((label,i)=>
          <button key={label} aria-pressed={filter===i} onClick={()=>setFilter(i)}>{label}<span>{groups[i].length}</span></button>)}
        <span className="aw-space"/><small><Monitor size={14}/>{tr('本机运行','On device')} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
      </div>
      {tasks.length>0 ? <>
        <div className="at-row at-label"><span>{tr('任务名称','Task')}</span><span>{tr('执行时间','Schedule')}</span>
          <span>{tr('最近执行','Last run')}</span><span>{tr('启用','On')}</span></div>
        {groups[filter].map(task=>{
          const last=runs.find(item=>item.taskId===task.id)
          const active=last?.status==='running'
          return <div key={task.id} className="at-row">
            <button className="at-name" disabled={active} onClick={()=>edit(task)}><TaskIcon name={task.name}/>
              <span><b>{task.name}</b><small>{account(task.accountId)}</small></span></button>
            <div>{frequency(task.days)} {task.time}<small>{task.next ? tr('下次 ','Next ')+dateTime(task.next) : tr('已暂停','Paused')}</small></div>
            {last ? <button className={'at-status '+last.status} onClick={()=>setSelected(last.id)}>
              {status[last.status]}<small>{dateTime(last.started)}</small></button> : <small>{tr('尚未运行','Not run yet')}</small>}
            <button className="at-switch" role="switch" aria-checked={task.enabled} aria-label={task.name} disabled={active}
              onClick={()=>void window.onemail.taskSave({...task,enabled:!task.enabled}).catch(report)}/>
            <div className="at-actions">
              <button className="agent-icon" aria-label={tr('任务操作','Task options')} onClick={e=>{e.stopPropagation();setMenu(menu===task.id?'':task.id)}}><Ellipsis size={17}/></button>
              {menu===task.id && <div className="at-menu">
                <button disabled={active} onClick={()=>void window.onemail.taskRun(task.id).catch(report)}><Play size={15}/>{tr('立即运行','Run now')}</button>
                <button disabled={active} onClick={()=>edit(task)}><Pencil size={15}/>{tr('编辑任务','Edit')}</button>
                <button disabled={active} onClick={()=>void remove(task).catch(report)}><Trash2 size={15}/>{tr('删除任务','Delete')}</button>
              </div>}
            </div>
          </div>
        })}
        {!groups[filter].length && <p>{tr('此分类暂无任务','No matching tasks')}</p>}
      </> : <div className="at-start">
        <h2>{tr('从常用任务开始','Start from a template')}</h2>
        {templates.map((item,i)=><button key={item[0]} onClick={()=>start(i)}><TaskIcon name={item[0]}/>
          <span><b>{item[zh?0:2]}</b><small>{item[zh?1:3]}</small></span><ChevronRight size={17}/></button>)}
      </div>}
      {runs.length>0 && <>
        <div className="at-line at-logs"><h2>{tr('最近运行','Recent runs')}</h2>
          {runs.length>3 && <button className="aw-link" onClick={()=>setShowAll(!showAll)}>{showAll?tr('收起','Less'):tr('全部记录','View all')}</button>}
        </div>
        <div className="at-list">{runs.slice(0,showAll?200:3).map(item=>
          <button key={item.id} onClick={()=>setSelected(item.id)}><small>{dateTime(item.started)}</small><TaskIcon name={item.name}/>
            <b>{item.name}</b><span>{status[item.status]}</span><span className="aw-space"/><ChevronRight size={16}/></button>)}</div>
      </>}
    </div>
    {(form || run) && <div className="at-mask" onMouseDown={e=>{if(e.target===e.currentTarget)dismiss()}}>
      <section className="at-drawer" role="dialog" aria-modal="true" aria-label={tr('定时任务','Scheduled tasks')}>
        <div className="at-line at-header">{form?<Clock3 size={20}/>:<History size={20}/>}
          <h2>{form?(form.id?tr('编辑定时任务','Edit task'):tr('新建定时任务','New task')):tr('运行结果','Run result')}</h2>
          <span className="aw-space"/><button className="agent-icon" onClick={dismiss} aria-label={tr('关闭','Close')}><X size={17}/></button></div>
        {form ? <><div className="at-body">
          <label>{tr('任务名称','Name')}<input autoFocus maxLength={80} value={form.name} onChange={e=>patch({name:e.target.value})}/></label>
          <label>{tr('让助手做什么','Instructions')}<textarea maxLength={8000} value={form.prompt} onChange={e=>patch({prompt:e.target.value})}/></label>
          <div className="at-pair"><label>{tr('重复周期','Repeat')}
            <select value={custom?4:preset(form.days)} onChange={e=>{
              const i=Number(e.target.value); setCustom(i===4);patch({days:presets[i]??weekdays})
            }}>{freq.map((value,i)=><option key={value} value={i}>{value}</option>)}</select>
          </label>
          <label>{tr('执行时间','Time')}<input type="time" value={form.time} onChange={e=>patch({time:e.target.value})}/></label></div>
          {(custom || form.days.length>0) && <div className="at-week">{everyDay.map(n=>
            <button key={n} aria-pressed={form.days.includes(n)} onClick={()=>{
              setCustom(true);patch({days:form.days.includes(n)?form.days.filter(day=>day!==n):[...form.days,n]})
            }}>{days[n]}</button>)}</div>}
          <small className="at-next"><CalendarDays size={14}/>{valid && form.enabled
            ? tr('下次执行 ','Next run ')+dateTime(nextRun(form))+' · '+Intl.DateTimeFormat().resolvedOptions().timeZone
            : !form.enabled?tr('任务已暂停','Paused'):tr('请补全任务信息','Complete the required fields')}</small>
          <div className="at-pair"><label>{tr('邮箱范围','Accounts')}
            <select value={form.accountId} onChange={e=>patch({accountId:e.target.value})}>
              {form.accountId && !accounts.some(a=>a.id===form.accountId) && <option value={form.accountId} disabled>{account(form.accountId)}</option>}
              <option value="">{account('')}</option>{accounts.map(item=><option key={item.id} value={item.id}>{item.email}</option>)}
            </select></label>
            <label>{tr('执行模型','Model')}
              <select value={form.model?String(models.findIndex(m=>m.id===form.model && m.channelId===form.channelId)):''}
                onChange={e=>{const model=e.target.value?models[Number(e.target.value)]:undefined;patch({model:model?.id,channelId:model?.channelId})}}>
                {missingModel && <option value="-1" disabled>{tr('请重新选择模型','Select another model')}</option>}
                <option value="">{tr('内置助手默认模型','Default built-in model')}</option>
                {models.map((m,i)=><option key={i} value={i}>{m.label} · {m.channel}</option>)}
              </select>
            </label></div>
          <div className="at-line at-notify"><Bell size={17}/><span>{tr('完成后通知我','Notify me when finished')}</span>
            <span className="aw-space"/><button role="switch" className="at-switch" aria-label={tr('桌面通知','Notifications')} aria-checked={form.notify} onClick={()=>patch({notify:!form.notify})}/></div>
          <p className="at-note"><ShieldCheck size={17}/>{tr('后台只查阅和起草。发送、删除或批量修改需在会话中确认。','Background runs only read and draft. Confirm any changes in chat.')}</p>
        </div><div className="at-footer"><small>{tr('本机运行，错过时下次解锁补跑一次','Runs locally. Missed runs resume once after unlock.')}</small>
          <span className="aw-space"/><button className="aw-link" onClick={dismiss}>{tr('取消','Cancel')}</button>
          <button className="aw-review" disabled={!valid||saving} onClick={()=>void save()}>{form.id?tr('保存修改','Save'):tr('创建任务','Create')}</button></div></> :
          run && <><div className="at-body">
            <h2>{run.name}</h2><small>{account(run.accountId)} · {dateTime(run.started)} · {status[run.status]}</small>
            <p>{run.error || (loading?'…':'')}</p>
            {message && preview ? <><AgentAnswer text={preview.prose} sources={message.sources} complete/>
              {preview.preview && <div className="at-preview"><b>{preview.preview.subject}</b><p>{preview.preview.text}</p></div>}</> :
              !loading && ['done','draft'].includes(run.status) && <p>{tr('原会话已删除或邮箱范围已变化。','The conversation was deleted or its scope changed.')}</p>}
          </div><div className="at-footer">
            {selectedTask && <button className="aw-link" disabled={run.status==='running'} onClick={()=>edit(selectedTask)}>{tr('编辑任务','Edit task')}</button>}
            <span className="aw-space"/>
            {message && <button className="aw-review" disabled={busy} onClick={()=>continueChat(run)}>
              <Mail size={15}/>{tr('继续对话','Continue in chat')}</button>}
            {selectedTask && ['failed','interrupted'].includes(run.status) && <button className="aw-review" onClick={()=>{
              void window.onemail.taskRun(run.taskId).then(dismiss).catch(report)
            }}>{tr('重试','Retry')}</button>}
          </div></>}
      </section>
    </div>}
  </div>
}
