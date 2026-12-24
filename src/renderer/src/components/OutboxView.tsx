import { DateField } from './FieldPicker'
import { confirmAction } from './PromptDialog'
import { Clock3, MailOpen, RefreshCw, Send, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MessageSummary, ScheduledSend } from '../../../shared/types'
import { mailRange, useApp, visibleAccounts } from '../store'
import { cn, formatFullDate, formatMessageDate } from '../utils'
import { report } from '../mailActions'

export function OutboxView() {
  const { t, i18n } = useTranslation()
  const state = useApp()
  const [tab, setTab] = useState<'queued' | 'sent'>('queued')
  const [scheduled, setScheduled] = useState<ScheduledSend[]>([])
  const [sent, setSent] = useState<MessageSummary[]>([])
  const [busy, setBusy] = useState(false)
  const [editing,setEditing]=useState('')
  const [time,setTime]=useState('')
  const [pending,setPending]=useState('')
  const generation=useRef(0)
  const [limit,setLimit]=useState(100)
  const active=visibleAccounts(state)
  const queue=scheduled.filter(item=>active.some(account=>account.id===item.request.accountId))
  const reschedule=async (item:ScheduledSend,at:number)=>{
    if (item.status==='uncertain' && !await confirmAction(t('work.verify'))) return
    setPending(item.id)
    try {
      await window.onemail.rescheduleMail(item.id,at,item.status==='uncertain')
      setEditing('')
      await load()
    } catch (error) {report(error)} finally {setPending('')}
  }

  const load = async () => {
    const version=++generation.current
    setBusy(true)
    try {
      const [queue, messages] = await Promise.all([
        window.onemail.listScheduled(),
        window.onemail.listMessages({ ...mailRange(state), unified: 'sent', limit: -1, newestFirst: true })
      ])
      if (version!==generation.current) return
      setScheduled(queue)
      setSent(messages)
    } catch (error) {
      state.toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      if (version===generation.current) setBusy(false)
    }
  }

  useEffect(() => {
    void load()
    let active=true
    const timer=window.setInterval(()=>{
      void window.onemail.listScheduled().then(next=>{if (active) setScheduled(next)}).catch(report)
    },1200)
    const off=window.onemail.onEvent(event=>{if (event.type==='mail-changed') void load()})
    return ()=>{active=false;generation.current++;window.clearInterval(timer);off()}
  }, [state.accountFilter])

  const openSent = async (message: MessageSummary) => {
    useApp.getState().setScope({kind:'unified',unified:'sent'})
    await useApp.getState().openMessage(message.id)
  }

  return (
    <div className="outbox-view">
      <header className="today-header">
        <span className="today-sun"><Send size={20} /></span>
        <div><h1>{t('mail.outbox.title')}</h1><p>{t('work.localQueue')}</p></div>
        <button className="btn" disabled={busy} onClick={() => void load()}><RefreshCw size={14} className={busy ? 'spin' : ''} /></button>
      </header>
      <nav className="today-tabs" aria-label={t('mail.outbox.title')}>
        <button className={cn(tab === 'queued' && 'active')} onClick={() => setTab('queued')}>
          {t('mail.outbox.queued')}<span>{queue.length}</span>
        </button>
        <button className={cn(tab === 'sent' && 'active')} onClick={() => setTab('sent')}>
          {t('mail.outbox.sent')}<span>{sent.length}</span>
        </button>
      </nav>
      <div className="outbox-list">
        {tab === 'queued' && !queue.length ? <div className="today-empty"><Send size={28} /><b>{t('mail.outbox.emptyQueued')}</b></div> : null}
        {tab === 'sent' && !sent.length ? <div className="today-empty"><MailOpen size={28} /><b>{t('mail.outbox.emptySent')}</b></div> : null}
        {tab === 'queued' ? queue.map((item) => {
          const sending = item.status==='sending'
          const sender=item.request.from || active.find(account=>account.id===item.request.accountId)?.email
          return <article className="outbox-row" key={item.id}>
            <span className="outbox-status"><Clock3 size={17} /></span>
            <div className="outbox-main">
              <b>{item.subject || t('mail.common.noSubject')}</b>
              <span>{sender} → {item.to.map(address=>address.email).join(', ')}</span>
              <small>{sending ? t('mail.outbox.sending') : item.status==='uncertain'?t('work.unknown'):item.status==='failed'?t('work.failed'):
                `${t('mail.outbox.scheduledFor')} ${new Date(item.sendAt).toLocaleString(i18n.language)}`}</small>
              {item.lastError ? <em title={item.lastError}>{item.lastError}</em> : null}
            </div>
            {item.attempts ? <span className="outbox-attempts">{t('mail.outbox.retry', { count: item.attempts })}</span> : null}
            <div className="outbox-actions">
              {!sending && (editing===item.id ? <>
                <DateField type="datetime-local" value={time} aria-label={t('work.change')} onValue={nextValue =>setTime(nextValue)}/>
                <button className="btn primary" disabled={!!pending || !(Date.parse(time)>Date.now())} onClick={()=>void reschedule(item,Date.parse(time))}>{t('work.save')}</button>
                <button className="btn" onClick={()=>setEditing('')}>{t('mail.common.cancel')}</button></>:<>
                <button className="btn" disabled={!!pending} onClick={()=>{
                  const date=new Date(item.sendAt)
                  setTime(new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16))
                  setEditing(item.id)
                }}>{t('work.change')}</button>
                <button className="btn" disabled={!!pending} onClick={()=>void reschedule(item,Date.now())}>{item.lastError?t('work.retry'):t('mail.outbox.sendNow')}</button>
              </>)}
              <button className="btn" disabled={sending || !!pending} title={t('mail.outbox.cancel')} onClick={async () => {
                try {
                  setPending(item.id)
                  await window.onemail.cancelScheduled(item.id)
                  setScheduled((current) => current.filter((row) => row.id !== item.id))
                  state.toast('success', t('work.recovered'))
                } catch (error) {
                  report(error)
                } finally {setPending('')}
              }}><Undo2 size={14}/>{t('mail.outbox.cancel')}</button>
            </div>
          </article>
        }) : sent.slice(0,limit).map((item) => (
          <button className="outbox-row sent" key={item.id} onClick={() => void openSent(item)}>
            <span className="outbox-status"><MailOpen size={17} /></span>
            <span className="outbox-main">
              <b>{item.subject || t('mail.common.noSubject')}</b>
              <span>{t('mail.outbox.to')}　{item.to?.map((address) => address.email).join(', ') || item.snippet}</span>
              <small>{formatFullDate(item.date)}</small>
            </span>
            <span className="outbox-date">{formatMessageDate(item.date)}</span>
          </button>
        ))}
        {tab==='sent' && sent.length>limit && <button className="btn" onClick={()=>setLimit(limit+100)}>{t('work.moreResults')}</button>}
      </div>
    </div>
  )
}
