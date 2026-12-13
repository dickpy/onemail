import {
  Archive,
  Download,
  ExternalLink,
  FileText,
  Image,
  Inbox,
  ReceiptText,
  Search
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  AttachmentPreview,
  MailAttachmentItem,
  AttachmentQuery
} from '../../../shared/types'
import { mailRange, useApp } from '../store'
import { cn, formatBytes, formatFullDate } from '../utils'
import { report } from '../mailActions'

type Kind = NonNullable<AttachmentQuery['kind']>

export function AttachmentCenterView() {
  const { t, i18n } = useTranslation()
  const state = useApp()
  const [items, setItems] = useState<MailAttachmentItem[]>([])
  const [kind, setKind] = useState<Kind>('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<MailAttachmentItem>()
  const [preview, setPreview] = useState<AttachmentPreview>()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      setBusy(true)
      void window.onemail.listAttachmentItems({
        ...mailRange(state),
        kind,
        text: query,
        limit: 1_000
      }).then((next) => {
        if (!active) return
        setItems(next)
        setSelected((current) => current && next.find((item) => item.messageId === current.messageId && item.attachment.id === current.attachment.id)
          ? current
          : next[0])
      }).catch(report).finally(() => {
        if (active) setBusy(false)
      })
    }, 160)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [kind, query, state.activeWorkspaceId, state.accountFilter])

  useEffect(() => {
    if (!selected) {
      setPreview(undefined)
      return
    }
    let active = true
    let objectUrl = ''
    setPreview(undefined)
    void window.onemail.previewAttachment(selected.messageId, selected.attachment.id).then((data) => {
      if (!active) return
      if (data.kind === 'pdf') {
        const bytes = Uint8Array.from(atob(data.content), (char) => char.charCodeAt(0))
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
        data = { ...data, content: objectUrl }
      }
      setPreview(data)
    }).catch(() => {
      if (active) setPreview({ kind: 'other', content: '' })
    })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [selected?.messageId, selected?.attachment.id])

  const filters = useMemo(() => [
    ['all', t('mail.attachmentCenter.all')],
    ['invoice', t('mail.attachmentCenter.invoice')],
    ['document', t('mail.attachmentCenter.document')],
    ['image', t('mail.attachmentCenter.image')],
    ['archive', t('mail.attachmentCenter.archive')],
    ['other', t('mail.attachmentCenter.other')]
  ] as const, [t])

  const openMail = async (item: MailAttachmentItem) => {
    useApp.getState().setAccountFilter(item.accountId)
    useApp.getState().setView('mail')
    await useApp.getState().openMessage(item.messageId)
  }

  return (
    <div className="attachment-center">
      <header className="attachment-center-head">
        <div>
          <h1>{t('mail.attachmentCenter.title')}</h1>
          <p>{t('mail.attachmentCenter.subtitle')} · {t('mail.attachmentCenter.count', { count: items.length })}</p>
        </div>
        <button className="btn" disabled={!items.length} onClick={() => void window.onemail.exportAttachmentCsv({
          ...mailRange(state), kind, text: query, limit: 2_000
        }).then((file) => {
          if (file) state.toast('success', file)
        }).catch(report)}>
          <Download size={14} />{t('mail.attachmentCenter.exportCsv')}
        </button>
        <label className="attachment-search">
          <Search size={15} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('mail.attachmentCenter.search')} />
        </label>
      </header>
      <nav className="attachment-kinds" aria-label={t('mail.attachmentCenter.title')}>
        {filters.map(([key, label]) => (
          <button key={key} className={cn(kind === key && 'active')} onClick={() => setKind(key)}>{label}</button>
        ))}
      </nav>
      <div className="attachment-center-body">
        <section className="attachment-center-list">
          {busy && <div className="loading-bar" />}
          {!items.length && !busy ? <div className="today-empty"><Inbox size={28} /><b>{t('mail.attachmentCenter.empty')}</b></div> : null}
          {items.map((item) => (
            <button key={`${item.messageId}:${item.attachment.id}`}
              className={cn('attachment-center-row', selected?.messageId === item.messageId && selected.attachment.id === item.attachment.id && 'active')}
              onClick={() => setSelected(item)}>
              <span className="attachment-file-icon">{attachmentIcon(kindFor(item), 17)}</span>
              <span className="attachment-row-main">
                <b>{item.attachment.filename}</b>
                <span>{item.subject || t('mail.common.noSubject')}</span>
                <small>{item.sender.name || item.sender.email} · {formatFullDate(item.date)}</small>
              </span>
              <span className="attachment-row-size">{formatBytes(item.attachment.size)}</span>
            </button>
          ))}
        </section>
        <section className="attachment-detail">
          {!selected ? <div className="today-placeholder"><FileText size={30} /><span>{t('mail.attachmentCenter.select')}</span></div> : <>
            <div className="attachment-detail-head">
              <span className="attachment-file-icon">{attachmentIcon(kindFor(selected), 23)}</span>
              <div>
                <h2>{selected.attachment.filename}</h2>
                <p>{formatBytes(selected.attachment.size)} · {selected.attachment.contentType} · {
                  selected.contentIndexed ? t('mail.attachmentCenter.indexed') : t('mail.attachmentCenter.metadataOnly')
                }</p>
              </div>
            </div>
            {selected.invoice?.amount ? <div className="attachment-invoice-amount">{selected.invoice.amount}</div> : null}
            <dl className="attachment-facts">
              <div><dt>{t('mail.attachmentCenter.source')}</dt><dd>{selected.subject || t('mail.common.noSubject')}</dd></div>
              <div><dt>{t('mail.attachmentCenter.sender')}</dt><dd>{selected.sender.name || selected.sender.email}</dd></div>
              <div><dt>{t('mail.attachmentCenter.account')}</dt><dd>{selected.accountEmail}</dd></div>
              <div><dt>{t('mail.attachmentCenter.date')}</dt><dd>{formatFullDate(selected.date)}</dd></div>
            </dl>
            <div className="attachment-preview-area">
              {!preview ? <div className="spinner" /> : preview.kind === 'image' ? <img src={preview.content} alt={selected.attachment.filename} /> :
                preview.kind === 'pdf' ? <iframe src={preview.content} title={selected.attachment.filename} /> :
                preview.kind === 'text' ? <pre>{preview.content}</pre> :
                <div className="today-placeholder"><FileText size={25} /><span>{t('mail.attachments.unsupported')}</span></div>}
            </div>
            <div className="attachment-actions">
              <button className="btn primary" onClick={() => void window.onemail.downloadAttachments(selected.messageId, [selected.attachment.id]).catch(report)}>
                <Download size={15} />{t('mail.attachmentCenter.save')}
              </button>
              <button className="btn" onClick={() => void openMail(selected)}><ExternalLink size={15} />{t('mail.attachmentCenter.openMail')}</button>
            </div>
          </>}
        </section>
      </div>
    </div>
  )
}

function kindFor(item: MailAttachmentItem): Kind {
  const filename = item.attachment.filename.toLowerCase()
  if (item.invoice || /\.(pdf|ofd|xml)$/.test(filename) && /invoice|receipt|发票|收据/i.test(`${item.subject} ${filename}`)) return 'invoice'
  if (/\.(pdf|docx?|xlsx?|pptx?|odt|ods|txt|csv|rtf)$/.test(filename)) return 'document'
  if (/\.(png|jpe?g|gif|webp|bmp|svg)$/.test(filename)) return 'image'
  if (/\.(zip|7z|rar|tar|gz)$/.test(filename)) return 'archive'
  return 'other'
}

function attachmentIcon(kind: Kind, size: number) {
  if (kind === 'invoice') return <ReceiptText size={size} />
  if (kind === 'image') return <Image size={size} />
  if (kind === 'archive') return <Archive size={size} />
  return <FileText size={size} />
}
