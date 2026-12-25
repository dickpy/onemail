import { ChevronRight, MailOpen, Plus, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FlowItem, MessageSummary } from '../../../shared/types'
import { useApp, visibleAccounts } from '../store'
import { formatMessageDate } from '../utils'
import { report } from '../mailActions'
import { Avatar } from './Avatar'
import { ProviderLogo } from './ProviderLogo'
import './today.css'

interface HomeProps {
  tasks: FlowItem[]
  now: number
  busy: boolean
  refresh(): void
  add(): void
  complete(item: FlowItem): void
  showTasks(item?: FlowItem): void
  dueLabel(item: FlowItem): string
}

function timeOfDay(hour: number) {
  if (hour < 5 || hour >= 22) return 'night'
  if (hour < 11) return 'morning'
  if (hour < 14) return 'noon'
  if (hour < 18) return 'afternoon'
  return 'evening'
}

const metrics = ['inbox', 'needsReply', 'receivedToday'] as const
const pageSize = 5

export function TodayHome({ tasks, now, busy, refresh, add, complete, showTasks, dueLabel }: HomeProps) {
  const { t, i18n } = useTranslation()
  const state = useApp()
  const accounts = visibleAccounts(state)
  const [filter, setFilter] = useState('')
  const [metric, setMetric] = useState<(typeof metrics)[number]>('inbox')
  const [limit, setLimit] = useState(pageSize)
  const [messages, setMessages] = useState<MessageSummary[]>()
  const accountId = accounts.find(account => account.id === filter)?.id
  const date = new Date(now)
  const period = timeOfDay(date.getHours())
  const dayStart = new Date(now).setHours(0, 0, 0, 0)
  const dayEnd = new Date(now).setHours(24, 0, 0, 0)

  useEffect(() => {
    const timer = window.setTimeout(() => void useApp.getState().loadMail(), Math.max(0, dayEnd - Date.now()))
    return () => window.clearTimeout(timer)
  }, [dayEnd])

  const unread = state.counts.inbox ?? 0
  const accountScope = accountId || state.accountFilter

  useEffect(() => {
    let cancelled = false
    window.onemail.listMessages({
      unified: 'inbox',
      accountIds: accountScope ? [accountScope] : undefined,
      newestFirst: true,
      limit: limit + 1,
      unread: metric === 'inbox' ? true : undefined,
      task: metric === 'needsReply' ? 'needsReply' : undefined,
      ...(metric === 'receivedToday' && { after: dayStart, before: dayEnd })
    }).then(rows => {
      if (!cancelled) setMessages(rows)
    }).catch(error => {
      if (!cancelled) report(error)
    })
    return () => { cancelled = true }
  }, [accountScope, metric, limit, dayStart, dayEnd, state.unreadByAccount, now])

  function openInbox(id?: string) {
    if (accountId) state.setAccountFilter(accountId)
    else state.setScope({ kind: 'unified', unified: 'inbox' })
    if (id) void state.openMessage(id)
  }

  function chooseAccount(id: string) {
    if (id === (accountId ?? '')) return
    setMessages(undefined)
    setFilter(id)
    setLimit(pageSize)
  }

  return <main className="today-home">
    <div className="today-column">
      <header className={'daybreak ' + period}>
        <div className="day-art" aria-hidden="true">
          <i />
          <svg viewBox="0 0 640 155" preserveAspectRatio="none" fill="none" stroke="currentColor">
            {Array.from({ length: 30 }, (_, i) => (
              <path key={i} strokeWidth=".9" opacity={0.65 - i * 0.018}
                d={`M0 ${105+i} Q75 ${70+i} 138 ${91+i} T310 ${78+i*1.5} T460 ${68+i} Q530 ${54+i*2} 570 ${32+i*2} T650 ${32+i*2}`} />
            ))}
            {Array.from({ length: 18 }, (_, i) => (
              <path key={i} strokeWidth=".8" opacity={0.42-i*0.02}
                d={`M90 ${145+i} C220 ${130+i} 235 ${32+i*2} 340 ${61+i*2} S480 ${144+i} 660 ${54+i*2}`} />
            ))}
            <path strokeWidth="1.5" d="M145 44q5 -2 9 3q3 -6 9 -5 M180 27q5 -2 9 3q3 -6 9 -5 M207 48q4 -2 7 2q3 -5 7 -4"/>
          </svg>
        </div>
        <time>{date.toLocaleDateString(i18n.language, { month:'long', day:'numeric', weekday:'long' })}</time>
        <h1>{t(`mail.today.${period}`)}</h1>
        <p>{t('mail.today.summary', { unread: unread.toLocaleString(i18n.language), tasks: tasks.length })}</p>
      </header>
      <section className="day-metrics">
        <strong><MailOpen size={21}/>{t('mail.today.overview')}</strong>
        {metrics.map(key => <button key={key} aria-pressed={metric === key} onClick={() => {
          if (metric === key) return
          setMetric(key)
          setMessages(undefined)
          setFilter('')
          setLimit(pageSize)
        }}>
          <b>{(state.counts[key] ?? 0).toLocaleString(i18n.language)}</b>{t(`mail.today.${key}`)}
        </button>)}
        <button className="icon-button" title={t('mail.today.reload')} onClick={refresh} disabled={busy}>
          <RefreshCw size={17} className={busy ? 'spin' : ''}/>
        </button>
      </section>
      <section>
        <div className="day-heading">
          <h2>{metric === 'inbox' ? t('common.nav.inbox') : t(`mail.today.${metric}`)}</h2>
          <button onClick={() => openInbox()}>{t('mail.today.viewInbox')}<ChevronRight size={15}/></button>
        </div>
        {accounts.length > 1 && <div className="day-accounts">
          <button aria-pressed={!accountId} onClick={() => chooseAccount('')}>
            {t('mail.today.all')}{metric === 'inbox' && <span>{unread.toLocaleString(i18n.language)}</span>}
          </button>
          {accounts.map(account => <button key={account.id} title={account.email}
            aria-pressed={accountId === account.id} onClick={() => chooseAccount(account.id)}>
            <ProviderLogo email={account.email} provider={account.provider} size={16}/>
            <span>{account.displayName || account.email}</span>
            {metric === 'inbox' && <small>{(state.unreadByAccount[account.id] ?? 0).toLocaleString(i18n.language)}</small>}
          </button>)}
        </div>}
        {messages?.slice(0, limit).map(mail => <button key={mail.id} className="day-mail" onClick={() => openInbox(mail.id)}>
          <i className={mail.unread ? 'unseen' : ''}/>
          {state.settings?.appearance.showAvatars ? <Avatar name={Array.from((mail.from.name || mail.from.email).trim())[0] || '?'} email={mail.from.email} size="small"/> : null}
          <strong>{mail.from.name || mail.from.email}</strong>
          <span>{mail.subject || t('mail.common.noSubject')}</span>
          <time>{formatMessageDate(mail.date)}</time>
        </button>)}
        {messages?.length === 0 && <p className="day-empty">{t(`mail.today.empty_${metric}`)}</p>}
        {messages && messages.length > limit && <button className="day-more" onClick={() => setLimit(limit + pageSize)}>
          {t('mail.today.more')}
        </button>}
      </section>
      <section>
        <div className="day-heading">
          <h2>{t('mail.today.tasks')} <small>{tasks.length}</small></h2>
          <button className="day-all-tasks" onClick={() => showTasks()}>{t('work.openAll')}<ChevronRight size={14}/></button>
          <button className="day-add" onClick={add} disabled={!accounts.length}><Plus size={15}/>{t('mail.today.add')}</button>
        </div>
        {!tasks.length && <p className="day-empty">{t('mail.today.emptyOpen')}</p>}
        {tasks.slice(0, 5).map(item => <div className="day-task" key={item.id}>
          <button className="day-check" aria-label={t('mail.today.complete') + ' ' + item.title} onClick={() => complete(item)}/>
          <button onClick={() => showTasks(item)}>
            <span>{item.title || t('mail.common.noSubject')}</span>
            <time>{dueLabel(item)}</time>
          </button>
        </div>)}
      </section>
    </div>
  </main>
}
