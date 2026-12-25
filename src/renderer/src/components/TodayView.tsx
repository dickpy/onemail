import { DateField } from './FieldPicker'
import { ArrowLeft, Check, Clock3, Hourglass, MailOpen, Plus, RefreshCw, Reply, RotateCcw, Sun, TimerReset } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FlowItem, FlowItemStatus, FlowList } from '../../../shared/types'
import { mailRange, useApp, visibleAccounts } from '../store'
import { cn, formatFullDate, formatMessageDate } from '../utils'
import { replyDraft, report } from '../mailActions'
import { flowTab } from '../../../shared/mailTasks'
import { PromptDialog } from './PromptDialog'
import { TodayHome } from './TodayHome'

const empty: FlowList = { items: [], counts: { open: 0, snoozed: 0, done: 0 } }

export function TodayView() {
  const { t, i18n } = useTranslation()
  const state = useApp()
  const [data, setData] = useState<FlowList>(empty)
  const { todayTab } = state
  const overview = todayTab === 'overview'
  const tab = overview ? 'open' : todayTab
  const [selectedId, setSelectedId] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef(0)
  const [when, setWhen] = useState('')
  const [editing, setEditing] = useState(false)
  const [now, setNow] = useState(Date.now)
  const [adding, setAdding] = useState(false)
  const scope = state.accountFilter ? visibleAccounts(state)[0]?.displayName : t('work.scope')

  const load = async () => {
    const version = ++request.current
    setBusy(true)
    try {
      const next = await window.onemail.listFlow(mailRange(useApp.getState()))
      if (request.current === version) {
        setNow(Date.now())
        setData(next)
      }
    } catch (error) {
      state.toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      if (version === request.current) setBusy(false)
    }
  }

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), 60000)
    const off = window.onemail.onEvent((event) => {
      if (
        event.type === 'mail-changed' ||
        event.type === 'new-mail' ||
        (event.type === 'sync' && event.payload.state === 'idle')
      )
        void load()
    })
    return () => {
      request.current++
      off()
      window.clearInterval(timer)
    }
  }, [state.accountFilter, state.accounts])

  const groups = useMemo(() => {
    const result: Record<typeof tab, FlowItem[]> = { open: [], waiting: [], snoozed: [], done: [] }
    for (const item of data.items) {
      result[flowTab(item, now)].push(item)
    }
    return result
  }, [data.items, now])
  const visible = groups[tab]
  const selected = visible.find((item) => item.id === selectedId) ?? visible[0]

  useEffect(() => {
    setEditing(false)
    setWhen('')
    if (selected && selected.id !== selectedId) setSelectedId(selected.id)
  }, [selected?.id, selectedId])

  const setStatus = async (item: FlowItem, status: FlowItemStatus, until?: number) => {
    try {
      await window.onemail.setFlowStatus(item.id, status, until)
      await load()
      state.toast(
        'success',
        t(status === 'done' ? 'work.done' : status === 'open' ? 'work.restore' : 'work.snoozed'),
        () => {
          void window.onemail.setFlowStatus(item.id, item.status, item.snoozedUntil).catch(report)
        }
      )
    } catch (error) {
      report(error)
    }
  }

  const openMail = async (item: FlowItem) => {
    if (!item.messageId) return
    await useApp.getState().openMessage(item.messageId)
  }

  const addTask = async (value: string) => {
    const title = value.trim()
    if (!title) return
    const accounts = visibleAccounts(useApp.getState())
    const accountId = (!overview && selected?.accountId) || accounts[0]?.id
    if (!accountId) return
    try {
      const item = await window.onemail.createFlowTask(accountId, title)
      setAdding(false)
      if (!overview) useApp.setState({ todayTab: 'open' })
      await load()
      setSelectedId(item.id)
    } catch (error) {
      report(error)
    }
  }

  const follow = async (item: FlowItem) => {
    const source = item.messageId && (await window.onemail.getMessage(item.messageId))
    if (!visibleAccounts(useApp.getState()).some((account) => account.id === item.accountId)) return
    const draft = source
      ? replyDraft(source, 'reply')
      : { accountId: item.accountId, mode: 'new' as const, subject: `Re: ${item.title}` }
    if (item.kind === 'waiting' && item.recipients?.length) {
      draft.to = item.recipients.filter((person) => item.pendingRecipients?.includes(person.email))
      draft.inReplyTo = item.sentId || draft.inReplyTo
    }
    state.openComposer(draft)
  }
  const dueLabel = (item: FlowItem) => {
    const at = item.snoozedUntil || item.dueAt
    if (!at)
      return item.kind === 'waiting'
        ? t('work.waitingSince', { count: Math.floor((now - item.createdAt) / 86400000) })
        : ''
    const date = new Date(at)
    const time = date.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    const day =
      date.toDateString() === new Date().toDateString()
        ? t('work.today')
        : date.toLocaleDateString(i18n.language, { month: 'short', day: 'numeric' })
    return `${at < now ? t('work.overdue') + ' ' : ''}${day} ${time}`
  }

  return (
    <div className="today-view">
      {overview ? (
        <TodayHome
          tasks={groups.open}
          now={now}
          busy={busy}
          refresh={() => { void load(); void state.loadMail() }}
          add={() => setAdding(true)}
          complete={item => void setStatus(item, 'done')}
          snooze={item => void setStatus(item, 'snoozed', Date.now() + 3600000)}
          dueLabel={dueLabel}
          showTasks={item => {
            setSelectedId(item?.id ?? '')
            useApp.setState({ todayTab: 'open' })
          }}
        />
      ) : <>
      <header className="today-header">
        <button className="icon-button" title={t('mail.today.home')} onClick={() => useApp.setState({ todayTab: 'overview' })}>
          <ArrowLeft size={17} />
        </button>
        <span className="today-sun">
          <Sun size={20} />
        </span>
        <div>
          <h1>{t('mail.today.title')}</h1>
          <p>
            {new Date().toLocaleDateString(i18n.language, { month: 'long', day: 'numeric', weekday: 'long' })} · {scope}
          </p>
        </div>
        <button className="btn" onClick={() => setAdding(true)}>
          <Plus size={14} />
          {t('work.addTask')}
        </button>
        <button className="btn" disabled={busy} onClick={() => void load()}>
          <RefreshCw size={14} className={busy ? 'spin' : undefined} />
          {t('mail.today.refresh')}
        </button>
      </header>
      <nav className="today-tabs" aria-label={t('mail.today.title')}>
        {(['open', 'waiting', 'snoozed', 'done'] as const).map((key) => (
          <button
            key={key}
            className={cn(tab === key && 'active')}
            onClick={() => {
              useApp.setState({ todayTab: key })
              setSelectedId('')
            }}
          >
            {t(`mail.today.${key}`)}
            <span>{groups[key].length}</span>
          </button>
        ))}
      </nav>
      <div className="today-body">
        <section className="today-list" aria-label={t(`mail.today.${tab}`)}>
          {!visible.length ? (
            <div className="today-empty">
              <TimerReset size={28} />
              <b>
                {t(
                  tab === 'open'
                    ? 'mail.today.emptyOpen'
                    : tab === 'waiting'
                      ? 'work.emptyWaiting'
                      : tab === 'snoozed'
                        ? 'mail.today.emptySnoozed'
                        : 'mail.today.emptyDone'
                )}
              </b>
            </div>
          ) : (
            visible.map((item) => (
              <button
                key={item.id}
                className={cn('today-item', selected?.id === item.id && 'active')}
                onClick={() => setSelectedId(item.id)}
              >
                <span className="today-item-icon">
                  {item.kind === 'waiting' ? (
                    <Hourglass size={16} />
                  ) : item.kind === 'promise' ? (
                    <Clock3 size={16} />
                  ) : (
                    <Reply size={16} />
                  )}
                </span>
                <span className="today-item-main">
                  <b>{item.title || t('mail.common.noSubject')}</b>
                  <span>
                    {item.counterpart || state.accounts.find((account) => account.id === item.accountId)?.displayName} ·{' '}
                    {t(`mail.today.${item.kind}`)}
                  </span>
                </span>
                <span className="today-item-meta">
                  {item.status !== 'done' && dueLabel(item) ? (
                    <em>{dueLabel(item)}</em>
                  ) : (
                    <small>{formatMessageDate(item.createdAt)}</small>
                  )}
                </span>
              </button>
            ))
          )}
        </section>
        <section className="today-detail">
          {!selected ? (
            <div className="today-placeholder">
              <TimerReset size={30} />
              <span>{t('mail.today.choose')}</span>
            </div>
          ) : (
            <>
              <div className="today-meta">
                <span>{state.accounts.find((account) => account.id === selected.accountId)?.email}</span>
                {selected.status !== 'done' && <span className="deadline">{dueLabel(selected)}</span>}
              </div>
              <h2>{selected.title || t('mail.common.noSubject')}</h2>
              {selected.pendingRecipients?.length ? (
                <p>{t('work.pending', { people: selected.pendingRecipients.join(', ') })}</p>
              ) : null}
              <div className="today-quote">
                <div className="today-meta">
                  {selected.counterpart} · {formatFullDate(selected.createdAt)}
                </div>
                {!!selected.description && <p>{selected.description}</p>}
                {selected.messageId && (
                  <button className="link-button" onClick={() => void openMail(selected)}>
                    <MailOpen size={14} />
                    {t('mail.today.openMail')}
                  </button>
                )}
              </div>
              {editing && (
                <div className="today-remind">
                  <button className="btn" onClick={() => void setStatus(selected, 'snoozed', Date.now() + 3600000)}>
                    {t('mail.today.snooze')}
                  </button>
                  <button
                    className="btn"
                    onClick={() => {
                      const date = new Date()
                      date.setDate(date.getDate() + 1)
                      date.setHours(9, 0, 0, 0)
                      void setStatus(selected, 'snoozed', date.getTime())
                    }}
                  >
                    {t('work.tomorrow')}
                  </button>
                  <DateField
                    aria-label={t('work.reminder')}
                    type="datetime-local"
                    value={when}
                    onValue={nextValue => setWhen(nextValue)}
                  />
                  <button
                    className="btn"
                    disabled={!(Date.parse(when) > Date.now())}
                    onClick={() => void setStatus(selected, 'snoozed', Date.parse(when))}
                  >
                    {t('work.save')}
                  </button>
                </div>
              )}
              <div className="today-actions">
                {selected.status === 'open' ? (
                  <>
                    {['waiting', 'reply'].includes(selected.kind) && (
                      <button className="btn primary" onClick={() => void follow(selected).catch(report)}>
                        <Reply size={15} />
                        {t(selected.kind === 'waiting' ? 'work.follow' : 'work.reply')}
                      </button>
                    )}
                    <button className="btn" onClick={() => setEditing((value) => !value)}>
                      <Clock3 size={15} />
                      {t('work.later')}
                    </button>
                    <button
                      className={cn('btn', !['waiting', 'reply'].includes(selected.kind) && 'primary')}
                      onClick={() => void setStatus(selected, 'done')}
                    >
                      <Check size={15} />
                      {t('mail.today.complete')}
                    </button>
                  </>
                ) : (
                  <button className="btn primary" onClick={() => void setStatus(selected, 'open')}>
                    <RotateCcw size={15} />
                    {t('mail.today.restore')}
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      </div>
      </>}
      {adding && (
        <PromptDialog
          title={t('work.addTask')}
          description={t('work.addTaskHelp')}
          placeholder={t('work.taskTitle')}
          submitLabel={t('work.addTask')}
          validate={(value) => (value.trim() ? undefined : t('work.taskTitle'))}
          onCancel={() => setAdding(false)}
          onSubmit={(value) => void addTask(value)}
        />
      )}
    </div>
  )
}
