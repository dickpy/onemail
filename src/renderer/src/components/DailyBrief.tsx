import { useEffect, useRef, useState } from 'react'
import { CalendarPlus, Clock3, RefreshCw, Reply, Sparkles, X } from 'lucide-react'
import type { BriefItem, DailyBrief } from '../../../shared/types'
import { mailRange, useApp, visibleAccounts } from '../store'
import { formatMessageDate } from '../utils'
import { moveOut, report } from '../mailActions'

const sections = {reply:'待回复',action:'待处理',other:'其他邮件'} as const
const dateTime = (date:number) => new Date(date).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})

export function DailyBriefCard() {
  const [brief,setBrief] = useState<DailyBrief>()
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [date,setDate] = useState('')
  const [calendar,setCalendar] = useState<BriefItem>()
  const request = useRef('')
  const state = useApp()
  const scope = state.workspaces.find(item => item.id === state.activeWorkspaceId)?.name ||
    (state.accountFilter ? visibleAccounts(state)[0]?.email : '所有账户')
  const cancel = () => {
    if (request.current) window.onemail.cancelAI(request.current)
    request.current = ''
    setBusy(false)
  }
  async function load(force:boolean) {
    cancel()
    const id = crypto.randomUUID()
    request.current = id
    setBusy(true)
    setError('')
    try {
      const result = await window.onemail.getDailyBrief(force,mailRange(state),id)
      if (id === request.current) setBrief(result)
    } catch (error) {
      if (id === request.current) setError(error instanceof Error ? error.message.split('Error: ').pop()! : String(error))
    } finally {
      if (id === request.current) setBusy(false)
    }
  }
  useEffect(() => {
    void load(false)
    return () => {
      if (request.current) window.onemail.cancelAI(request.current)
      request.current = ''
    }
  },[])
  async function open(item:BriefItem,reply=false) {
    await state.openMessage(item.messageId)
    if (useApp.getState().selectedMessage?.id === item.messageId) {
      useApp.setState({sourceQuote:item.quote || '', replyId:reply ? item.messageId : ''})
    }
  }
  async function addEvent(item:BriefItem) {
    const start = new Date(date).getTime()
    if (!Number.isFinite(start)) return
    await window.onemail.saveEvent({
      id:crypto.randomUUID(),accountId:item.accountId,calendarName:'邮件提醒',title:item.subject,
      color:'#1669e3',start,end:start+30*60_000,allDay:false,attendees:[],notes:item.text,invitationMessageId:item.messageId
    })
    setCalendar(undefined)
    state.toast('success','已添加到日历')
  }
  return <section className="reader-pane brief-view">
    <div className="brief-heading"><Sparkles size={20}/><h2>今日简报</h2><span className="spacer"/>
      <button className="btn" onClick={() => busy ? cancel() : void load(true)}><RefreshCw size={14}/>{busy?'停止':'重新生成'}</button>
      <button className="icon-button" title="返回邮件" onClick={() => useApp.setState({briefOpen:false})}><X size={17}/></button>
    </div>
    <div className="brief-meta">{scope} · {visibleAccounts(state).length} 个账户 · 过去 24 小时</div>
    {error && <div className="banner">{error}<button onClick={() => void load(true)}>重试</button></div>}
    {busy && <div className="loading-bar"/>}
    {brief && <>
      <div className="brief-meta">{dateTime(brief.start)} 至 {dateTime(brief.end)} · {brief.truncated?'最近 ':''}{brief.total} 封 · {brief.unread} 未读 · {brief.provider} · {formatMessageDate(brief.generatedAt)} 更新</div>
      {!brief.total && <p>过去 24 小时没有新邮件。</p>}
      {(Object.keys(sections) as (keyof typeof sections)[]).map(section => {
        const items = brief.items.filter(item => item.section === section)
        if (!items.length) return null
        return <div key={section}><h3>{sections[section]} · {items.length}</h3>
          {items.map(item => <div key={item.messageId} className="brief-line">
            <button className="brief-source" title={item.quote || item.subject} onClick={() => void open(item)}>
              <b>{item.text}</b><span>{item.sender} · {formatMessageDate(item.date)} · {state.accounts.find(account => account.id === item.accountId)?.email}</span>
            </button>
            <button className="icon-button" title="回复这封邮件" onClick={() => void open(item,true)}><Reply size={16}/></button>
            <button className="icon-button" title="添加到日历" onClick={() => {setCalendar(item);setDate('')}}><CalendarPlus size={16}/></button>
            <button className="icon-button" title="1 小时后提醒" onClick={() => {
              moveOut([item.messageId],'snooze',Date.now()+3600000)
              setBrief({...brief,items:brief.items.filter(row => row.messageId !== item.messageId),total:brief.total-1})
            }}><Clock3 size={16}/></button>
            {calendar === item && <div className="brief-calendar">
              <input className="input" type="datetime-local" value={date} onChange={event => setDate(event.target.value)}/>
              <button className="btn primary" disabled={!date} onClick={() => void addEvent(item).catch(report)}>添加日程</button>
              <button className="btn" onClick={() => setCalendar(undefined)}>取消</button>
            </div>}
          </div>)}
        </div>
      })}
    </>}
  </section>
}
