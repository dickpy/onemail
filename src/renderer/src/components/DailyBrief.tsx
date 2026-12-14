import { useEffect, useRef, useState } from 'react'
import { CalendarPlus, Clock3, RefreshCw, Reply, Sparkles, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { BriefItem, DailyBrief } from '../../../shared/types'
import i18n from '../i18n'
import { mailRange, useApp, visibleAccounts } from '../store'
import { formatMessageDate } from '../utils'
import { moveOut, report } from '../mailActions'

const sectionKeys = {
  reply: 'mail.brief.sectionReply',
  action: 'mail.brief.sectionAction',
  other: 'mail.brief.sectionOther'
} as const
const dateTime = (date:number) => new Date(date).toLocaleString(i18n.language === 'en' ? 'en-US' : 'zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})

export function DailyBriefCard() {
  const { t } = useTranslation()
  const [brief,setBrief] = useState<DailyBrief>()
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [date,setDate] = useState('')
  const [calendar,setCalendar] = useState<BriefItem>()
  const request = useRef('')
  const state = useApp()
  const scope = state.workspaces.find(item => item.id === state.activeWorkspaceId)?.name ||
    (state.accountFilter ? visibleAccounts(state)[0]?.email : t('mail.brief.allAccounts'))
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
      id:crypto.randomUUID(),accountId:item.accountId,calendarName:t('mail.brief.calendarName'),title:item.subject,
      color:'#1669e3',start,end:start+30*60_000,allDay:false,attendees:[],notes:item.text,invitationMessageId:item.messageId
    })
    setCalendar(undefined)
    state.toast('success',t('mail.toast.addedToCalendar'))
  }
  return <section className="reader-pane brief-view">
    <div className="brief-heading"><Sparkles size={20}/><h2>{t('mail.brief.title')}</h2><span className="spacer"/>
      <button className="btn" onClick={() => busy ? cancel() : void load(true)}><RefreshCw size={14}/>{busy?t('mail.brief.stop'):t('mail.brief.regenerate')}</button>
      <button className="icon-button" title={t('mail.brief.backToMail')} onClick={() => useApp.setState({briefOpen:false})}><X size={17}/></button>
    </div>
    <div className="brief-meta">{scope} · {t('mail.brief.accounts', { count: visibleAccounts(state).length })} · {t('mail.brief.past24h')}</div>
    {error && <div className="banner">{error}<button onClick={() => void load(true)}>{t('mail.brief.retry')}</button></div>}
    {busy && <div className="loading-bar"/>}
    {brief && <>
      <div className="brief-meta">{t('mail.brief.range', { start: dateTime(brief.start), end: dateTime(brief.end) })} · {brief.truncated?t('mail.brief.latest'):''}{t('mail.brief.messageCount', { count: brief.total })} · {t('mail.brief.unreadCount', { count: brief.unread })} · {brief.provider} · {t('mail.brief.updated', { time: formatMessageDate(brief.generatedAt) })}</div>
      <button className="link-button" onClick={()=>state.setView('today')}>{t('work.openAll')}</button>
      {!brief.total && <p>{t('mail.brief.empty')}</p>}
      {(Object.keys(sectionKeys) as (keyof typeof sectionKeys)[]).map(section => {
        const items = brief.items.filter(item => item.section === section)
        if (!items.length) return null
        return <div key={section}><h3>{t(sectionKeys[section])} · {items.length}</h3>
          {items.map(item => <div key={item.messageId} className="brief-line">
            <button className="brief-source" title={item.quote || item.subject} onClick={() => void open(item)}>
              <b>{item.text}</b><span>{item.sender} · {formatMessageDate(item.date)} · {state.accounts.find(account => account.id === item.accountId)?.email}</span>
            </button>
            <button className="icon-button" title={t('mail.brief.reply')} onClick={() => void open(item,true)}><Reply size={16}/></button>
            <button className="icon-button" title={t('mail.brief.addToCalendar')} onClick={() => {setCalendar(item);setDate('')}}><CalendarPlus size={16}/></button>
            <button className="icon-button" title={t('mail.brief.remindHour')} onClick={() => {
              moveOut([item.messageId],'snooze',Date.now()+3600000)
              setBrief({...brief,items:brief.items.filter(row => row.messageId !== item.messageId),total:brief.total-1})
            }}><Clock3 size={16}/></button>
            {calendar === item && <div className="brief-calendar">
              <input className="input" type="datetime-local" value={date} onChange={event => setDate(event.target.value)}/>
              <button className="btn primary" disabled={!date} onClick={() => void addEvent(item).catch(report)}>{t('mail.brief.addEvent')}</button>
              <button className="btn" onClick={() => setCalendar(undefined)}>{t('mail.common.cancel')}</button>
            </div>}
          </div>)}
        </div>
      })}
    </>}
  </section>
}
