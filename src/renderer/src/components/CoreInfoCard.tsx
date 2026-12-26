import { DateField } from './FieldPicker'
import { confirmAction } from './PromptDialog'
import {
  CalendarClock,
  Check,
  ChevronDown,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Languages,
  Newspaper,
  Package,
  ReceiptText,
  Reply,
  ShieldCheck,
  X
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  CalendarReply,
  CoreInfoData,
  CoreInfoKind,
  MailInsight,
  MessageDetail,
  OnemailAPI
} from '../../../shared/types'
import { moveOut, replyDraft, report } from '../mailActions'
import { openMessageAttachment } from '../attachmentActions'
import { useApp } from '../store'
import { formatBytes } from '../utils'
import { parseMailDate } from '../../../shared/mailTasks'
import { displayAmount } from '../../../shared/mailInfo'

const icons = {
  otp: ShieldCheck,
  invoice: ReceiptText,
  meeting: CalendarClock,
  parcel: Package,
  request: Clock3,
  contract: FileText,
  digest: Newspaper,
  foreign: Languages
}
const answers = { ACCEPTED: 'accept', TENTATIVE: 'maybe', DECLINED: 'decline' } as const

export function CoreInfoCard({
  message,
  info,
  alternatives,
  choose,
  hide,
  locate,
  translate,
  translating,
  insight
}: {
  message: MessageDetail
  info: CoreInfoData
  alternatives: CoreInfoKind[]
  choose: (kind?: CoreInfoKind | 'none') => Promise<void>
  hide: () => void
  locate: (quote: string) => void
  translate: () => void
  translating: boolean
  insight: MailInsight | null
}) {
  const { t, i18n } = useTranslation()
  const { openComposer, toast, setScope, settings, openSettings } = useApp()
  const account = useApp((state) => state.accounts.find((item) => item.id === message.accountId))
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [reminding, setReminding] = useState(false)
  const [remindAt, setRemindAt] = useState('')
  const [selected, setSelected] = useState('')
  const [now, setNow] = useState(Date.now)
  const [calendar, setCalendar] = useState<Awaited<ReturnType<OnemailAPI['inviteStatus']>>>()
  const [weekly, setWeekly] = useState<number>()
  const { event, kind } = info
  const Icon = icons[kind]
  const files = (message.attachments || []).filter((item) => info.attachmentIds.includes(item.id))
  const file = files.length === 1 ? files[0] : files.find((item) => item.id === selected)
  const code = info.copyValue || selected
  const expired = !!info.expiresAt && info.expiresAt <= now
  const startOfWeek = new Date(now)
  startOfWeek.setDate(startOfWeek.getDate() - ((startOfWeek.getDay() + 6) % 7))
  startOfWeek.setHours(0, 0, 0, 0)
  const digestQuery = { accountId: message.accountId, from: message.from.email, after: startOfWeek.getTime(), text: '' }
  const capable = !!settings?.ai.allowMailContent && !!settings.ai.channels.length
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])
  useEffect(() => {
    if (!info.expiresAt) return
    const remaining = info.expiresAt - Date.now()
    if (remaining <= 0) return
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(60000, remaining))
    return () => window.clearTimeout(timer)
  }, [info.expiresAt, now])
  useEffect(() => {
    let active = true
    const load = () => {
      if (event)
        void window.onemail
          .inviteStatus(message.id)
          .then((value) => {
            if (active) setCalendar(value)
          })
          .catch(report)
      else if (kind === 'meeting')
        void window.onemail
          .listCalendar()
          .then((rows) => {
            if (active) setCalendar({ added: rows.some((row) => row.id === `local:${message.id}`), stale: false })
          })
          .catch(report)
      if (kind === 'digest')
        void window.onemail
          .searchMessages({ ...digestQuery, limit: -1 })
          .then((rows) => {
            if (active) setWeekly(rows.length)
          })
          .catch(report)
    }
    load()
    const off = window.onemail.onEvent((change) => {
      if (change.type === 'mail-changed') load()
    })
    return () => {
      active = false
      off()
    }
  }, [message.id, kind])

  const act = async (action: () => Promise<void>) => {
    setBusy(true)
    try {
      await action()
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }
  const copy = async () => {
    if (!code || (info.expiresAt && info.expiresAt <= Date.now())) {
      setNow(Date.now())
      return
    }
    await navigator.clipboard.writeText(code)
    setCopied(true)
  }
  const download = async () => {
    if (!file) return
    const count = await window.onemail.downloadAttachments(message.id, [file.id])
    if (count) toast('success', t('work.fileSaved', { count }))
  }
  const addCalendar = async () => {
    if (event) {
      await window.onemail.addInvitation(message.id)
      setCalendar(await window.onemail.inviteStatus(message.id))
    } else {
      const start = parseMailDate(info.value, message.date)
      if (
        !start ||
        !await confirmAction(`${message.subject}\n${new Date(start).toLocaleString(i18n.language)}\n${t('work.chooseTime')}`)
      )
        return
      await window.onemail.saveEvent({
        id: `local:${message.id}`,
        accountId: message.accountId,
        calendarName: t('mail.reader.calendarInvitation'),
        title: message.subject,
        color: '#705bc4',
        start,
        end: start + 3600000,
        location: info.details[0],
        allDay: false,
        attendees: [message.from],
        invitationMessageId: message.id
      })
      setCalendar({ added: true, stale: false })
    }
    toast('success', t('mail.core.calendarAdded'))
  }
  const attendee =
    account && [account.email, ...account.aliases].find((address) => event?.invitees.includes(address.toLowerCase()))
  const canRespond = event?.method === 'REQUEST' && event.invitationId && attendee
  const respond = (response: CalendarReply['response']) => {
    const label = t(`work.${answers[response]}`)
    const draft = replyDraft(message, 'reply', `${label} · ${event?.title || message.subject}`)
    openComposer({
      ...draft,
      from: attendee || draft.from,
      subject: `${label} · ${message.subject}`,
      to: event?.organizer?.email ? [event.organizer] : draft.to,
      calendarReply: canRespond ? { messageId: message.id, response } : undefined
    })
  }
  const clock = (stamp: number) =>
    new Date(stamp).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const date = (stamp: number) =>
    new Date(stamp).toLocaleDateString(i18n.language, { weekday: 'short', month: 'short', day: 'numeric' })
  let value = info.value
  const details = [...info.details]
  if (kind === 'otp') {
    value = code ? code.replace(/^(\d{3})(\d{3})$/, '$1 $2') : t('work.codeChoice')
    if (info.expiresAt)
      details.push(
        expired ? t('work.expired') : t('work.minutesLeft', { count: Math.ceil((info.expiresAt - now) / 60000) })
      )
  }
  if (kind === 'contract') value = file?.filename || t('work.fileChoice', { count: files.length })
  if (kind === 'invoice') {
    value = displayAmount(value)
    if (!value)
      value = info.invoiceNumber
        ? t('work.invoiceNumber', { number: info.invoiceNumber })
        : file?.filename || t('mail.core.values.invoice')
    if (info.invoiceNumber && info.value) details.push(t('work.invoiceNumber', { number: info.invoiceNumber }))
  }
  if (kind === 'meeting' && !event) {
    const start = parseMailDate(info.value, message.date)
    if (start) value = `${date(start)} ${clock(start)}`
  }
  if (file) details.push(`${file.filename.split('.').pop()?.toUpperCase()} · ${formatBytes(file.size)}`)
  if (event) {
    if (calendar?.stale) value = t('work.updated')
    else if (event.cancelled) value = t('work.cancelled')
    else if (event.uncertain) value = t('mail.reader.calendarReadError')
    else {
      const end = event.allDay ? event.end - 1 : event.end
      const crossDay = date(event.start) !== date(end)
      if (event.allDay) value = crossDay ? `${date(event.start)} – ${date(end)}` : date(event.start)
      else {
        value = crossDay
          ? `${date(event.start)} ${clock(event.start)} – ${date(end)} ${clock(end)}`
          : `${clock(event.start)} – ${clock(end)}`
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
        details.push(crossDay ? zone : `${date(event.start)} · ${zone}`)
      }
      if (event.title && !message.subject.includes(event.title)) details.push(event.title)
      if (event.location && !event.location.startsWith('http')) details.push(event.location)
      if (calendar?.conflict) details.push(t('work.conflict', { title: calendar.conflict }))
      if (calendar?.response) details.push(t('work.replyStatus', { choice: t(`work.${answers[calendar.response]}`) }))
    }
  }
  if (kind === 'request' && message.dueAt) {
    value = `${date(message.dueAt)} ${clock(message.dueAt)}`
    if (message.dueAt < now) details.unshift(t('work.overdue'))
  }
  if (kind === 'digest' && weekly) value = t('work.weekly', { count: weekly })
  if (kind === 'foreign' && insight && !insight.local) value = insight.summary
  if (kind === 'request' && insight && !insight.local && insight.summary) {
    if (message.dueAt) details.splice(details.length - info.details.length, info.details.length, insight.summary)
    else value = insight.summary
  }
  const quote = insight?.points.find((point) => /时间|日期|date|time/i.test(point.label))?.quote || info.quote
  const link = info.links.length === 1 ? info.links[0] : undefined
  const currentMeeting = kind === 'meeting' && !event?.cancelled && !event?.uncertain && !calendar?.stale
  const heading = t(kind === 'request' && message.task === 'reply' ? 'mail.today.reply' : `mail.core.values.${kind}`)
  return (
    <aside className="core-info-card" data-kind={kind} aria-label={t('mail.core.title')}>
      <div className="core-info-head">
        <span className="core-info-icon">
          <Icon size={16} />
        </span>
        {kind==='otp' ? <b>{heading}</b> : <details
          className="card-choice"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              event.currentTarget.open = false
            }
          }}
        >
          <summary title={t('work.chooseCard')}>
            <b>{heading}</b>
            <ChevronDown size={13} />
          </summary>
          <div className="card-options">
            {[...alternatives, 'none' as const].map((option) => (
              <button
                key={option}
                onClick={(event) => {
                  event.currentTarget.closest('details')!.open = false
                  void choose(option)
                }}
              >
                {t(option === 'none' ? 'work.ordinary' : `mail.core.values.${option}`)}
                {kind === option && <Check size={13} />}
              </button>
            ))}
            {message.cardPreference && <button onClick={() => void choose()}>{t('work.detectAutomatically')}</button>}
          </div>
        </details>}
        <button className="icon-button core-info-hide" title={t('mail.core.hide')} onClick={hide}>
          <X size={14} />
        </button>
      </div>
      <div className="core-info-body">
        {quote ? (
          <div className="insight-points">
            <button className="core-info-value source" title={t('work.original')} onClick={() => locate(quote)}>
              {value}
            </button>
          </div>
        ) : (
          <div className="core-info-value">{value}</div>
        )}
        {details.length > 0 && (
          <div className="core-info-meta">
            {details.map((line, index) => (
              <span key={index}>{line}</span>
            ))}
          </div>
        )}
        {files.length > 1 && (
          <select
            className="select"
            aria-label={t('work.missingFile')}
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
          >
            <option value="">{t('work.fileChoice', { count: files.length })}</option>
            {files.map((item) => (
              <option key={item.id} value={item.id}>
                {item.filename} · {formatBytes(item.size)}
              </option>
            ))}
          </select>
        )}
        {info.codes && info.codes.length > 1 && (
          <select
            className="select"
            aria-label={t('work.codeChoice')}
            value={selected}
            onChange={(event) => {
              setSelected(event.target.value)
              setCopied(false)
            }}
          >
            <option value="">{t('work.codeChoice')}</option>
            {info.codes.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        )}
      </div>
      <div className="core-info-actions">
        {(kind === 'otp' || info.copyValue) && (
          <button className="btn primary" disabled={!code || expired || busy} onClick={() => void act(copy)}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {t(copied ? 'mail.core.copied' : kind === 'otp' ? 'mail.core.copyCode' : 'work.pickup')}
          </button>
        )}
        {file && (
          <>
            <button className="btn primary" disabled={busy} onClick={() => void act(download)}>
              <Download size={14} />
              {t(/\.pdf$/i.test(file.filename) ? 'mail.core.downloadPdf' : 'mail.core.download')}
            </button>
            <button
              className="btn"
              draggable
              title={t('mail.attachments.openOrDrag', { filename: file.filename })}
              onDragStart={(event) => {
                event.preventDefault()
                window.onemail.dragAttachment(message.id, file.id)
              }}
              onClick={() => void openMessageAttachment(message.id, file.id).catch(report)}
            >
              <ExternalLink size={14} />
              {t('mail.attachments.open')}
            </button>
          </>
        )}
        {((kind === 'invoice' && !files.length) || currentMeeting) && link && (
          <button
            className="btn core-info-block-action"
            title={link}
            onClick={() => void window.onemail.openExternal(link).catch(report)}
          >
            <ExternalLink size={13} />
            {t(kind === 'invoice' ? 'mail.core.openLink' : 'work.join')} · {new URL(link).hostname}
          </button>
        )}
        {currentMeeting && (
          <>
            {Object.entries(answers).map(([key, label]) => {
              if ((!canRespond && key === 'TENTATIVE') || calendar?.response === key) return null
              return (
                <button
                  key={key}
                  className={`btn ${key === 'ACCEPTED' ? 'primary' : ''}`}
                  disabled={busy || !calendar}
                  onClick={() => respond(key as CalendarReply['response'])}
                >
                  {canRespond
                    ? t(`work.${label}`)
                    : t(key === 'ACCEPTED' ? 'mail.core.replyAccept' : 'mail.core.replyDecline')}
                </button>
              )
            })}
            <button
              className="btn core-info-block-action"
              disabled={busy || !calendar || calendar.added}
              onClick={() => void act(addCalendar)}
            >
              <CalendarClock size={14} />
              {t(calendar?.added ? 'work.added' : 'mail.core.addCalendar')}
            </button>
          </>
        )}
        {kind === 'request' && (
          <>
            <button className="btn primary" onClick={() => useApp.getState().startReply(message.id)}>
              <Reply size={14} />
              {t('work.reply')}
            </button>
            <button className="btn" aria-expanded={reminding} onClick={() => setReminding(!reminding)}>
              <Clock3 size={14} />
              {t('work.later')}
            </button>
            {reminding && (
              <div className="card-reminder">
                <button className="btn" onClick={() => moveOut([message.id], 'snooze', Date.now() + 3600000)}>
                  {t('mail.today.snooze')}
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    const tomorrow = new Date()
                    tomorrow.setDate(tomorrow.getDate() + 1)
                    tomorrow.setHours(9, 0, 0, 0)
                    moveOut([message.id], 'snooze', tomorrow.getTime())
                  }}
                >
                  {t('work.tomorrow')}
                </button>
                <DateField
                  type="datetime-local"
                  aria-label={t('work.reminder')}
                  value={remindAt}
                  onValue={nextValue => setRemindAt(nextValue)}
                />
                <button
                  className="btn primary"
                  disabled={!(Date.parse(remindAt) > Date.now())}
                  onClick={() => moveOut([message.id], 'snooze', Date.parse(remindAt))}
                >
                  {t('work.save')}
                </button>
              </div>
            )}
          </>
        )}
        {kind === 'digest' && (
          <button
            className="btn primary"
            onClick={() => setScope({ kind: 'search', text: message.from.email, query: digestQuery })}
          >
            {t('work.openGroup')}
          </button>
        )}
        {kind === 'foreign' && (
          <button
            className="btn primary"
            disabled={translating}
            onClick={() => (capable ? translate() : openSettings('ai'))}
          >
            <Languages size={14} />
            {t(!capable ? 'work.enableAI' : translating ? 'mail.core.translating' : 'work.translate')}
          </button>
        )}
      </div>
    </aside>
  )
}
