import {
  CalendarClock,
  Check,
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
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  Attachment,
  AttachmentPreview,
  CoreInfoKind,
  Draft,
  MessageDetail
} from '../../../shared/types'
import { coreInfo } from '../../../shared/mailInfo'
import { replyDraft, report } from '../mailActions'
import { useApp } from '../store'
import { cn, formatBytes } from '../utils'

const icons: Record<CoreInfoKind, typeof ShieldCheck> = {
  otp: ShieldCheck,
  invoice: ReceiptText,
  meeting: CalendarClock,
  parcel: Package,
  request: Clock3,
  contract: FileText,
  digest: Newspaper,
  foreign: Languages
}

export function CoreInfoCard({
  message,
  onCompose
}: {
  message: MessageDetail
  onCompose: (draft: Partial<Draft>) => void
}) {
  const { t, i18n } = useTranslation()
  const toast = useApp((state) => state.toast)
  const info = useMemo(() => coreInfo(message), [message])
  const [hidden, setHidden] = useState(false)
  const [translation, setTranslation] = useState('')
  const [translationBusy, setTranslationBusy] = useState(false)
  const [previewPart, setPreviewPart] = useState<Attachment>()
  const [preview, setPreview] = useState<AttachmentPreview>()
  const [calendarBusy, setCalendarBusy] = useState(false)

  useEffect(() => {
    setHidden(false)
    setTranslation('')
    setPreview(undefined)
    setPreviewPart(undefined)
  }, [message.id])

  useEffect(() => {
    if (!previewPart) return
    let active = true
    let objectUrl = ''
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewPart(undefined)
    }
    window.addEventListener('keydown', close)
    setPreview(undefined)
    void window.onemail.previewAttachment(message.id, previewPart.id).then((data) => {
      if (!active) return
      if (data.kind === 'pdf') {
        const bytes = Uint8Array.from(atob(data.content), (char) => char.charCodeAt(0))
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
        data = { ...data, content: objectUrl }
      }
      setPreview(data)
    }).catch((error) => {
      if (!active) return
      setPreviewPart(undefined)
      report(error)
    })
    return () => {
      active = false
      window.removeEventListener('keydown', close)
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [message.id, previewPart])

  if (!info) return null
  if (hidden) {
    return (
      <div className="core-info-collapsed">
        <button className="pill-button" onClick={() => setHidden(false)}>
          {ReactIcon(info.kind, 14)}
          {t('mail.core.show')}
        </button>
      </div>
    )
  }

  const Icon = icons[info.kind]
  const attachments = (message.attachments ?? []).filter((item) => info.attachmentIds.includes(item.id))
  const primaryAttachment = attachments[0]
  const value = info.value || t(`mail.core.values.${info.kind}`)
  const sendRsvp = (accepted: boolean) => {
    const organizer = info.event?.organizer || message.replyTo[0] || message.from
    const base = replyDraft(message, 'reply', accepted
      ? (i18n.language === 'en' ? 'I accept the meeting invitation. Thank you.' : '我接受这个会议邀请，谢谢。')
      : (i18n.language === 'en' ? 'I cannot attend this meeting. Thank you for the invitation.' : '这次会议我无法参加，谢谢邀请。'))
    onCompose({
      ...base,
      to: organizer?.email ? [organizer] : base.to,
      subject: accepted
        ? `${i18n.language === 'en' ? 'Accepted' : '接受'}：${message.subject || t('mail.common.noSubject')}`
        : `${i18n.language === 'en' ? 'Declined' : '拒绝'}：${message.subject || t('mail.common.noSubject')}`
    })
  }
  const addCalendar = async () => {
    if (!info.event) return
    setCalendarBusy(true)
    try {
      const events = await window.onemail.listCalendar()
      const existing = events.find((event) => event.invitationMessageId === message.id)
      await window.onemail.saveEvent({
        id: existing?.id || `mail-invite-${message.id}`,
        accountId: message.accountId,
        calendarName: t('mail.reader.calendarInvitation'),
        color: '#6d58c7',
        title: info.event.title || message.subject || t('mail.common.noSubject'),
        start: info.event.start,
        end: info.event.end,
        allDay: false,
        attendees: message.to,
        organizer: info.event.organizer,
        location: info.event.location,
        notes: message.text.slice(0, 5000),
        invitationMessageId: message.id,
        status: existing?.status || 'tentative'
      })
      toast('success', t('mail.core.calendarAdded'))
    } catch (error) {
      report(error)
    } finally {
      setCalendarBusy(false)
    }
  }
  const download = async () => {
    if (info.attachmentIds.length) {
      await window.onemail.downloadAttachments(message.id, info.attachmentIds)
      return
    }
    if (info.links[0]) {
      await window.onemail.openExternal(info.links[0])
      return
    }
    toast('info', t('mail.core.noFile'))
  }
  const translate = async () => {
    setTranslationBusy(true)
    try {
      const result = await window.onemail.ai({
        kind: 'translate',
        messageIds: [message.id],
        language: i18n.language
      })
      setTranslation(result.text)
    } catch (error) {
      report(error)
    } finally {
      setTranslationBusy(false)
    }
  }

  return (
    <>
      <aside className="core-info-card" data-kind={info.kind} aria-label={t('mail.core.title')}>
        <div className="core-info-head">
          <span className="core-info-icon"><Icon size={16} /></span>
          <b>{t(`mail.core.values.${info.kind}`)}</b>
          <button className="icon-button core-info-hide" title={t('mail.core.hide')} aria-label={t('mail.core.hide')}
            onClick={() => setHidden(true)}><X size={14} /></button>
        </div>
        <div className="core-info-value">{value}</div>
        {info.kind === 'meeting' && info.event ? (
          <div className="core-info-time">
            {new Date(info.event.start).toLocaleString(i18n.language, {
              month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit'
            })}{info.event.timeZone ? ` · ${info.event.timeZone}` : ''}
            {info.event.cancelled ? ` · ${t('mail.core.meetingCancelled')}` : ''}
          </div>
        ) : null}
        {info.details.length ? <div className="core-info-meta">
          {info.details.slice(0, 3).map((line, index) => <span key={`${line}-${index}`}>{line}</span>)}
        </div> : null}
        {primaryAttachment ? (
          <div className="core-info-meta">
            <span>{primaryAttachment.filename}</span>
            <span>{formatBytes(primaryAttachment.size)}</span>
          </div>
        ) : info.attachmentIds.length ? (
          <div className="core-info-meta"><span>{t('mail.core.fileCount', { count: info.attachmentIds.length })}</span></div>
        ) : null}
        {translation ? <div className="core-info-translation">{translation}</div> : null}
        <div className="core-info-actions">
          {info.kind === 'otp' ? <button className="btn primary" onClick={() => {
            void navigator.clipboard.writeText(info.copyValue || info.value.replace(/\s/g, ''))
            toast('success', t('mail.core.copied'))
          }}><Copy size={14} />{t('mail.core.copyCode')}</button> : null}
          {info.kind === 'parcel' && info.copyValue ? <button className="btn primary" onClick={() => {
            void navigator.clipboard.writeText(info.copyValue || '')
            toast('success', t('mail.core.copied'))
          }}><Copy size={14} />{t('mail.core.copyCode')}</button> : null}
          {info.kind === 'invoice' ? (
            <>
              <button className="btn primary" onClick={() => void download().catch(report)}>
                {info.attachmentIds.length ? <Download size={14} /> : <ExternalLink size={14} />}
                {info.attachmentIds.length ? t('mail.core.downloadPdf') : t('mail.core.openLink')}
              </button>
              {primaryAttachment ? <button className="btn" onClick={() => setPreviewPart(primaryAttachment)}>{t('mail.core.preview')}</button> : null}
            </>
          ) : null}
          {['contract', 'request', 'otp', 'parcel'].includes(info.kind) && info.attachmentIds.length ? (
            <button className={cn('btn', info.kind === 'contract' && 'primary')} onClick={() => void download().catch(report)}>
              <Download size={14} />{t('mail.core.download')}
            </button>
          ) : null}
          {info.kind === 'contract' && primaryAttachment ? <button className="btn" onClick={() => setPreviewPart(primaryAttachment)}>{t('mail.core.preview')}</button> : null}
          {info.kind === 'meeting' && info.event && !info.event.cancelled ? (
            <>
              <button className="btn primary" onClick={() => sendRsvp(true)}><Check size={14} />{t('mail.core.replyAccept')}</button>
              <button className="btn" onClick={() => sendRsvp(false)}>{t('mail.core.replyDecline')}</button>
              <button className="btn core-info-block-action" disabled={calendarBusy} onClick={() => void addCalendar()}>
                <CalendarClock size={14} />{t('mail.core.addCalendar')}
              </button>
            </>
          ) : null}
          {info.kind === 'request' ? (
            <>
              <button className="btn primary" onClick={() => useApp.setState({ replyId: message.id, briefOpen: false })}>
                <Reply size={14} />{t('mail.core.replyDraft')}
              </button>
              <button className="btn" onClick={() => void window.onemail.snoozeMessages([message.id], Date.now() + 60 * 60_000)
                .then(() => toast('success', t('mail.core.remindHour'))).catch(report)}><Clock3 size={14} />{t('mail.core.remindHour')}</button>
            </>
          ) : null}
          {info.kind === 'foreign' ? <button className="btn primary" disabled={translationBusy} onClick={() => void translate()}>
            <Languages size={14} />{translationBusy ? t('mail.core.translating') : t('mail.core.translate')}
          </button> : null}
        </div>
      </aside>
      {previewPart ? (
        <div className="modal-backdrop file-preview core-info-preview" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setPreviewPart(undefined)
        }}>
          <div className="modal">
            <div className="modal-head"><b>{previewPart.filename}</b><span className="spacer" />
              <button className="btn" onClick={() => void download().catch(report)}><Download size={14} />{t('mail.core.download')}</button>
              <button className="icon-button" title={t('mail.core.closePreview')} onClick={() => setPreviewPart(undefined)}><X size={16} /></button>
            </div>
            {!preview ? <div className="spinner" /> : preview.kind === 'image' ? <img src={preview.content} alt={previewPart.filename} /> :
              preview.kind === 'pdf' ? <iframe src={preview.content} title={t('mail.core.pdfPreview')} /> :
              preview.kind === 'text' ? <pre>{preview.content}</pre> : <p>{t('mail.core.previewUnsupported')}</p>}
          </div>
        </div>
      ) : null}
    </>
  )
}

function ReactIcon(kind: CoreInfoKind, size: number) {
  const Icon = icons[kind]
  return <Icon size={size} />
}

export function listCorePreview(message: MessageDetail | Parameters<typeof coreInfo>[0]): string | undefined {
  const info = coreInfo(message)
  if (!info) return undefined
  if (info.kind === 'otp') return info.value
  if (info.kind === 'invoice') return info.value
  if (info.kind === 'meeting') return info.event
    ? new Date(info.event.start).toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : info.value
  if (info.kind === 'parcel') return info.value
  return info.value
}
