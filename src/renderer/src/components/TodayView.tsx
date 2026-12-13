import {
  Check,
  Clock3,
  Hourglass,
  MailOpen,
  RefreshCw,
  Reply,
  RotateCcw,
  Sun,
  TimerReset
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FlowItem, FlowItemStatus, FlowList } from '../../../shared/types'
import { mailRange, useApp } from '../store'
import { cn, formatFullDate } from '../utils'

const empty: FlowList = { items: [], counts: { open: 0, snoozed: 0, done: 0 } }

export function TodayView() {
  const { t, i18n } = useTranslation()
  const state = useApp()
  const [data, setData] = useState<FlowList>(empty)
  const [tab, setTab] = useState<FlowItemStatus>('open')
  const [selectedId, setSelectedId] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setBusy(true)
    try {
      setData(await window.onemail.listFlow(mailRange(state)))
    } catch (error) {
      state.toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    void load()
  }, [state.activeWorkspaceId, state.accountFilter])

  const visible = useMemo(() => data.items.filter((item) => item.status === tab), [data.items, tab])
  const selected = visible.find((item) => item.id === selectedId) ?? visible[0]

  useEffect(() => {
    if (selected && selected.id !== selectedId) setSelectedId(selected.id)
  }, [selected?.id, selectedId])

  const setStatus = async (item: FlowItem, status: FlowItemStatus, until?: number) => {
    await window.onemail.setFlowStatus(item.id, status, until)
    setData((current) => {
      const items = current.items.map((row) => row.id === item.id ? {
        ...row,
        status,
        snoozedUntil: status === 'snoozed' ? until : undefined
      } : row)
      const counts: FlowList['counts'] = { open: 0, snoozed: 0, done: 0 }
      for (const row of items) counts[row.status] += 1
      return { items, counts }
    })
  }

  const openMail = async (item: FlowItem) => {
    if (!item.messageId) return
    if (item.accountId) useApp.getState().setAccountFilter(item.accountId)
    useApp.getState().setView('mail')
    await useApp.getState().openMessage(item.messageId)
  }

  return (
    <div className="today-view">
      <header className="today-header">
        <span className="today-sun"><Sun size={20} /></span>
        <div>
          <h1>{t('mail.today.title')}</h1>
          <p>{new Date().toLocaleDateString(i18n.language, { month: 'long', day: 'numeric', weekday: 'long' })} · {t('mail.today.subtitle')}</p>
        </div>
        <button className="btn" disabled={busy} onClick={() => void load()}>
          <RefreshCw size={14} className={busy ? 'spin' : undefined} />{t('mail.today.refresh')}
        </button>
      </header>
      <nav className="today-tabs" aria-label={t('mail.today.title')}>
        {(['open', 'snoozed', 'done'] as const).map((key) => (
          <button key={key} className={cn(tab === key && 'active')} onClick={() => {
            setTab(key)
            setSelectedId('')
          }}>
            {t(`mail.today.${key}`)}
            <span>{data.counts[key]}</span>
          </button>
        ))}
      </nav>
      <div className="today-body">
        <section className="today-list" aria-label={t(`mail.today.${tab}`)}>
          {!visible.length ? <div className="today-empty">
            <TimerReset size={28} />
            <b>{t(tab === 'open' ? 'mail.today.emptyOpen' : tab === 'snoozed' ? 'mail.today.emptySnoozed' : 'mail.today.emptyDone')}</b>
          </div> : visible.map((item) => (
            <button key={item.id} className={cn('today-item', selected?.id === item.id && 'active')}
              onClick={() => setSelectedId(item.id)}>
              <span className="today-item-icon">{item.kind === 'waiting' ? <Hourglass size={16} /> : item.kind === 'promise' ? <Clock3 size={16} /> : <Reply size={16} />}</span>
              <span className="today-item-main">
                <b>{item.title || t('mail.common.noSubject')}</b>
                <span>{t(`mail.today.${item.kind}`)}{item.counterpart ? ` · ${item.counterpart}` : ''}</span>
              </span>
              <span className="today-item-meta">
                {item.dueAt && item.status !== 'done' ? <em>{t('mail.today.due', { date: new Date(item.dueAt).toLocaleDateString(i18n.language, { month: 'numeric', day: 'numeric' }) })}</em> : null}
                <small>{formatFullDate(item.createdAt)}</small>
              </span>
            </button>
          ))}
        </section>
        <section className="today-detail">
          {!selected ? <div className="today-placeholder"><TimerReset size={30} /><span>{t('mail.today.choose')}</span></div> : <>
            <span className="today-kind">{t(`mail.today.${selected.kind}`)}</span>
            <h2>{selected.title || t('mail.common.noSubject')}</h2>
            <p>{selected.description || t('mail.today.choose')}</p>
            <div className="today-meta">
              <span>{selected.counterpart || t('mail.today.manual')}</span>
              <span>{formatFullDate(selected.createdAt)}</span>
            </div>
            <div className="today-actions">
              {selected.status === 'open' ? <>
                <button className="btn primary" onClick={() => void setStatus(selected, 'done')}><Check size={15} />{t('mail.today.complete')}</button>
                <button className="btn" onClick={() => void setStatus(selected, 'snoozed', Date.now() + 60 * 60_000)}><Clock3 size={15} />{t('mail.today.snooze')}</button>
              </> : (
                <button className="btn primary" onClick={() => void setStatus(selected, 'open')}><RotateCcw size={15} />{t('mail.today.restore')}</button>
              )}
              {selected.messageId ? <button className="btn" onClick={() => void openMail(selected)}><MailOpen size={15} />{t('mail.today.openMail')}</button> : null}
            </div>
          </>}
        </section>
      </div>
    </div>
  )
}
