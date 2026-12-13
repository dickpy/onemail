import { Clock3, MailOpen, RefreshCw, Send, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MessageSummary, ScheduledSend } from '../../../shared/types'
import { mailRange, useApp } from '../store'
import { cn, formatFullDate, formatMessageDate } from '../utils'
import { report } from '../mailActions'

export function OutboxView() {
  const { t, i18n } = useTranslation()
  const state = useApp()
  const [tab, setTab] = useState<'queued' | 'sent'>('queued')
  const [scheduled, setScheduled] = useState<ScheduledSend[]>([])
  const [sent, setSent] = useState<MessageSummary[]>([])
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setBusy(true)
    try {
      const [queue, messages] = await Promise.all([
        window.onemail.listScheduled(),
        window.onemail.listMessages({ ...mailRange(state), unified: 'sent', limit: 300, newestFirst: true })
      ])
      setScheduled(queue)
      setSent(messages)
    } catch (error) {
      state.toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    void load()
  }, [state.activeWorkspaceId, state.accountFilter])

  const openSent = async (message: MessageSummary) => {
    useApp.getState().setAccountFilter(message.accountId)
    useApp.getState().setView('mail')
    await useApp.getState().openMessage(message.id)
  }

  return (
    <div className="outbox-view">
      <header className="today-header">
        <span className="today-sun"><Send size={20} /></span>
        <div><h1>{t('mail.outbox.title')}</h1><p>{t('mail.outbox.subtitle')}</p></div>
        <button className="btn" disabled={busy} onClick={() => void load()}><RefreshCw size={14} className={busy ? 'spin' : ''} /></button>
      </header>
      <nav className="today-tabs" aria-label={t('mail.outbox.title')}>
        <button className={cn(tab === 'queued' && 'active')} onClick={() => setTab('queued')}>
          {t('mail.outbox.queued')}<span>{scheduled.length}</span>
        </button>
        <button className={cn(tab === 'sent' && 'active')} onClick={() => setTab('sent')}>
          {t('mail.outbox.sent')}<span>{sent.length}</span>
        </button>
      </nav>
      <div className="outbox-list">
        {tab === 'queued' && !scheduled.length ? <div className="today-empty"><Send size={28} /><b>{t('mail.outbox.emptyQueued')}</b></div> : null}
        {tab === 'sent' && !sent.length ? <div className="today-empty"><MailOpen size={28} /><b>{t('mail.outbox.emptySent')}</b></div> : null}
        {tab === 'queued' ? scheduled.map((item) => {
          const sending = item.sendAt <= Date.now() + 1_000
          return <article className="outbox-row" key={item.id}>
            <span className="outbox-status"><Clock3 size={17} /></span>
            <div className="outbox-main">
              <b>{item.subject || t('mail.common.noSubject')}</b>
              <span>{t('mail.outbox.to')}　{item.to.map((address) => address.email).join(', ')}</span>
              <small>{sending ? t('mail.outbox.sending') : `${t('mail.outbox.scheduledFor')} ${new Date(item.sendAt).toLocaleString(i18n.language)}`}</small>
              {item.lastError ? <em title={item.lastError}>{item.lastError}</em> : null}
            </div>
            {item.attempts ? <span className="outbox-attempts">{t('mail.outbox.retry', { count: item.attempts })}</span> : null}
            <div className="outbox-actions">
              {!sending ? <button className="btn" onClick={async () => {
                try {
                  await window.onemail.cancelScheduled(item.id)
                  await window.onemail.scheduleMail({ ...item.request, sendAt: Date.now() })
                  await load()
                } catch (error) {
                  report(error)
                }
              }}>{t('mail.outbox.sendNow')}</button> : null}
              <button className="icon-button" title={t('mail.outbox.cancel')} onClick={async () => {
                try {
                  await window.onemail.cancelScheduled(item.id)
                  setScheduled((current) => current.filter((row) => row.id !== item.id))
                  state.toast('success', t('mail.outbox.cancelled'))
                } catch (error) {
                  report(error)
                }
              }}><Trash2 size={15} /></button>
            </div>
          </article>
        }) : sent.map((item) => (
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
      </div>
    </div>
  )
}
