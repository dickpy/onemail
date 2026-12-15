import { Archive, Download, ExternalLink, FileText, Image, Inbox, ReceiptText, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AttachmentPreview, MailAttachmentItem, AttachmentQuery } from '../../../shared/types'
import { mailRange, useApp, visibleAccounts } from '../store'
import { cn, formatBytes, formatFullDate } from '../utils'
import { report } from '../mailActions'
import { displayAmount } from '../../../shared/mailInfo'
import { AttachmentPreviewContent } from './ui/AttachmentPreviewContent'

type Kind = NonNullable<AttachmentQuery['kind']>
const fileKey = (item: MailAttachmentItem) => JSON.stringify([item.messageId, item.attachment.id])

export function AttachmentCenterView() {
  const { t } = useTranslation()
  const state = useApp()
  const [items, setItems] = useState<MailAttachmentItem[]>([])
  const [kind, setKind] = useState<Kind>('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<MailAttachmentItem>()
  const [preview, setPreview] = useState<AttachmentPreview>()
  const [busy, setBusy] = useState(false)
  const [limit, setLimit] = useState(100)
  const [more, setMore] = useState(false)
  const [checked, setChecked] = useState<string[]>([])
  const [retry, setRetry] = useState(false)
  const [saving, setSaving] = useState(false)
  const [accountId, setAccountId] = useState('')
  const [month, setMonth] = useState('')
  const [sender, setSender] = useState('')
  const [reviewOnly, setReviewOnly] = useState(false)
  const searchFiles = state.settings?.sync.searchCachedAttachments !== false
  const accounts = visibleAccounts(state)
  const currentAccount = accounts.some((account) => account.id === accountId) ? accountId : ''
  const date = month ? new Date(`${month}-01T00:00:00`) : undefined
  const filtersForList: AttachmentQuery = {
    ...mailRange(state),
    accountId: currentAccount || undefined,
    kind,
    text: query.trim(),
    after: date?.getTime(),
    sender: sender.trim(),
    reviewOnly: kind === 'invoice' && reviewOnly,
    before: date ? new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime() : undefined
  }
  const searchKey = JSON.stringify([filtersForList, searchFiles])
  const revision = useRef(0)
  const [refresh, setRefresh] = useState(0)
  const versions = useMemo(
    () =>
      selected
        ? items.filter(
            (item) =>
              item.accountId === selected.accountId &&
              ((selected.digest && item.digest === selected.digest) ||
                item.attachment.filename.toLowerCase() === selected.attachment.filename.toLowerCase())
          )
        : [],
    [selected, items]
  )
  useEffect(() => {
    const navigate = (event: KeyboardEvent) => {
      if (!selected || !['ArrowDown', 'ArrowUp'].includes(event.key)) return
      if ((event.target as HTMLElement)?.closest('input,textarea,select,[contenteditable=true]')) return
      const index = items.findIndex(item => fileKey(item) === fileKey(selected))
      const next = items[index + (event.key === 'ArrowDown' ? 1 : -1)]
      if (next) { event.preventDefault(); setSelected(next) }
    }
    window.addEventListener('keydown', navigate)
    return () => window.removeEventListener('keydown', navigate)
  }, [items, selected])

  useEffect(() => {
    revision.current++
    setChecked([])
    setSelected(undefined)
    setItems([])
    setLimit(100)
    setRetry(false)
    setMore(false)
    setBusy(true)
  }, [searchKey])

  useEffect(() => {
    let active = true
    const searchId = crypto.randomUUID()
    const timer = window.setTimeout(() => {
      setBusy(true)
      void window.onemail
        .listAttachmentItems({
          ...filtersForList,
          limit: limit + 1,
          searchId
        })
        .then((next) => {
          if (!active) return
          setMore(next.length > limit)
          const page = next.slice(0, limit)
          setItems(page)
          const keys = new Set(page.map(fileKey))
          setChecked((current) => current.filter((key) => keys.has(key)))
          setSelected((current) => (current && page.find((item) => fileKey(item) === fileKey(current))) || page[0])
        })
        .catch(report)
        .finally(() => {
          if (active) setBusy(false)
        })
    }, 160)
    return () => {
      active = false
      window.clearTimeout(timer)
      window.onemail.cancelAttachmentSearch(searchId)
    }
  }, [searchKey, limit, refresh])

  useEffect(() => {
    if (!selected) {
      setPreview(undefined)
      return
    }
    let active = true
    let objectUrl = ''
    setPreview(undefined)
    void window.onemail
      .previewAttachment(selected.messageId, selected.attachment.id)
      .then((data) => {
        if (!active) return
        if (data.kind === 'pdf') {
          const bytes = Uint8Array.from(atob(data.content), (char) => char.charCodeAt(0))
          objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
          data = { ...data, content: objectUrl + (selected.match?.page ? `#page=${selected.match.page}` : '') }
        }
        setPreview(data)
      })
      .catch(() => {
        if (active) setPreview({ kind: 'other', content: '' })
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [selected?.messageId, selected?.attachment.id, selected?.match?.page])

  const filters = useMemo(
    () =>
      [
        ['all', t('mail.attachmentCenter.all')],
        ['invoice', t('mail.attachmentCenter.invoice')],
        ['document', t('mail.attachmentCenter.document')],
        ['image', t('mail.attachmentCenter.image')],
        ['archive', t('mail.attachmentCenter.archive')],
        ['other', t('mail.attachmentCenter.other')]
      ] as const,
    [t]
  )

  const openMail = async (item: MailAttachmentItem) => {
    await useApp.getState().openMessage(item.messageId)
  }
  const saveSelected = async (files: MailAttachmentItem[], batch = false) => {
    if (saving) return
    setSaving(true)
    try {
      const version = revision.current
      const unique = new Map(
        files.map((item) => [item.digest ? `${item.accountId}|${item.digest}` : fileKey(item), item])
      )
      const result = await window.onemail.saveAttachmentBatch(
        [...unique.values()].map((item) => ({ messageId: item.messageId, part: item.attachment.id }))
      )
      if (result.cancelled) return
      if (version === revision.current && (batch || result.failed.length)) {
        setChecked(result.failed)
        setRetry(result.failed.length > 0)
      }
      state.toast(
        result.failed.length ? 'error' : 'success',
        `${t('work.fileSaved', { count: result.count })}${result.failed.length ? ' · ' + t('work.retryFailed') : ''}`
      )
    } catch (error) {
      report(error)
    } finally {
      setSaving(false)
    }
  }
  const markInvoice = async (file: MailAttachmentItem) => {
    if (!file.invoice || saving) return
    setSaving(true)
    try {
      const settled = !file.invoice.settled
      const version = revision.current
      await window.onemail.markInvoice(file.messageId, file.attachment.id, settled)
      if (version === revision.current) setRefresh((current) => current + 1)
    } catch (error) {
      report(error)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="attachment-center">
      <header className="attachment-center-head">
        <div>
          <h1>{t('mail.attachmentCenter.title')}</h1>
          <p>
            {t('mail.attachmentCenter.count', { count: items.length })}
            {more ? ' +' : ''}
          </p>
        </div>
        <button
          className="btn"
          disabled={!items.length}
          onClick={() =>
            void window.onemail
              .exportAttachmentCsv({
                ...filtersForList
              })
              .then((file) => {
                if (file) state.toast('success', t('mail.toast.exported', { file: file.split(/[\\/]/).pop() }))
              })
              .catch(report)
          }
        >
          <Download size={14} />
          {t('mail.attachmentCenter.exportCsv')}
        </button>
        <label className="attachment-search">
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('mail.attachmentCenter.search')}
          />
        </label>
      </header>
      <nav className="attachment-kinds" aria-label={t('mail.attachmentCenter.title')}>
        {filters.map(([key, label]) => (
          <button key={key} className={cn(kind === key && 'active')} onClick={() => setKind(key)}>
            {label}
          </button>
        ))}
        {kind === 'invoice' && (
          <label className="review-invoices">
            <input type="checkbox" checked={reviewOnly} onChange={(event) => setReviewOnly(event.target.checked)} />
            {t('work.reviewOnly')}
          </label>
        )}
        <span className="spacer" />
        <input
          type="search"
          placeholder={t('mail.attachmentCenter.sender')}
          aria-label={t('mail.attachmentCenter.sender')}
          value={sender}
          onChange={(event) => setSender(event.target.value)}
        />
        {accounts.length > 1 && (
          <select
            value={currentAccount}
            aria-label={t('mail.attachmentCenter.account')}
            onChange={(event) => setAccountId(event.target.value)}
          >
            <option value="">{t('work.scope')}</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.email}
              </option>
            ))}
          </select>
        )}
        <input
          type="month"
          value={month}
          aria-label={t('mail.attachmentCenter.date')}
          onChange={(event) => setMonth(event.target.value)}
        />
      </nav>
      <div className="attachment-center-body">
        <section className="attachment-center-list">
          {items.length > 0 && (
            <div className="attachment-selection">
              <label>
                <input
                  type="checkbox"
                  checked={checked.length === items.length}
                  onChange={(event) => {
                    setRetry(false)
                    setChecked(event.target.checked ? items.map(fileKey) : [])
                  }}
                />
                {t(checked.length ? 'work.selected' : 'mail.cleanup.selectAll', { count: checked.length })}
              </label>
              {!!checked.length && (
                <button
                  className="btn"
                  disabled={saving}
                  onClick={() =>
                    void saveSelected(
                      items.filter((item) => checked.includes(fileKey(item))),
                      true
                    )
                  }
                >
                  <Download size={14} />
                  {t(retry ? 'work.retryFailed' : 'work.downloadSelected')}
                </button>
              )}
            </div>
          )}
          {busy && <div className="loading-bar" />}
          {!items.length && !busy ? (
            <div className="today-empty">
              <Inbox size={28} />
              <b>{t('mail.attachmentCenter.empty')}</b>
            </div>
          ) : null}
          {items.map((item) => (
            <div key={fileKey(item)} className="attachment-entry">
              <input
                type="checkbox"
                aria-label={item.attachment.filename}
                checked={checked.includes(fileKey(item))}
                onChange={(event) => {
                  setRetry(false)
                  setChecked(
                    event.target.checked ? [...checked, fileKey(item)] : checked.filter((key) => key !== fileKey(item))
                  )
                }}
              />
              <button
                className={cn(
                  'attachment-center-row',
                  selected?.messageId === item.messageId && selected.attachment.id === item.attachment.id && 'active'
                )}
                onClick={() => setSelected(item)}
              >
                <span className="attachment-file-icon">{attachmentIcon(kindFor(item), 17)}</span>
                <span className="attachment-row-main">
                  <b>{item.attachment.filename}</b>
                  <span>{item.match?.excerpt || item.subject || t('mail.common.noSubject')}</span>
                  <small>
                    {item.sender.name || item.sender.email} · {formatFullDate(item.date)}
                  </small>
                </span>
                <span className="attachment-row-size">
                  {item.invoice
                    ? t(item.invoice.settled ? 'work.paid' : 'work.unpaid')
                    : formatBytes(item.attachment.size)}
                </span>
              </button>
            </div>
          ))}
          {more && (
            <button className="btn" disabled={busy} onClick={() => setLimit(limit + 100)}>
              {t('work.moreResults')}
            </button>
          )}
        </section>
        <section className="attachment-detail">
          {!selected ? (
            <div className="today-placeholder">
              <FileText size={30} />
              <span>{t('mail.attachmentCenter.select')}</span>
            </div>
          ) : (
            <>
              <div className="attachment-detail-head">
                <span className="attachment-file-icon">{attachmentIcon(kindFor(selected), 23)}</span>
                <div>
                  <h2>{selected.attachment.filename}</h2>
                  <p>
                    {formatBytes(selected.attachment.size)} · {selected.attachment.contentType} ·{' '}
                    {selected.contentIndexed
                      ? t('mail.attachmentCenter.indexed')
                      : t('mail.attachmentCenter.metadataOnly')}
                  </p>
                </div>
              </div>
              {selected.invoice && (
                <div className="invoice-details">
                  <div>
                    <b>{displayAmount(selected.invoice.amount || '') || t('work.check')}</b>
                    <span>{selected.invoice.issuer}</span>
                  </div>
                  <button
                    className="btn"
                    disabled={saving}
                    title={t('work.togglePaid')}
                    onClick={() => void markInvoice(selected)}
                  >
                    {t(selected.invoice.settled ? 'work.markUnpaid' : 'work.markPaid')}
                  </button>
                </div>
              )}
              {versions.length > 1 && (
                <label className="field">
                  {t(
                    versions.every((item) => item.digest && item.digest === selected.digest)
                      ? 'work.duplicates'
                      : 'work.versions',
                    { count: versions.length }
                  )}
                  <select
                    className="select"
                    value={fileKey(selected)}
                    onChange={(event) => setSelected(versions.find((item) => fileKey(item) === event.target.value))}
                  >
                    {versions.map((item) => (
                      <option key={fileKey(item)} value={fileKey(item)}>
                        {formatFullDate(item.date)} · {item.sender.name || item.sender.email} · {item.subject}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <dl className="attachment-facts">
                {selected.invoice && (
                  <>
                    <div>
                      <dt>{t('work.invoice')}</dt>
                      <dd>{selected.invoice.invoiceNumber || t('work.check')}</dd>
                    </div>
                    <div>
                      <dt>{t('work.invoiceDate')}</dt>
                      <dd>{selected.invoice.date || t('work.check')}</dd>
                    </div>
                  </>
                )}
                <div>
                  <dt>{t('mail.attachmentCenter.source')}</dt>
                  <dd>{selected.subject || t('mail.common.noSubject')}</dd>
                </div>
                <div>
                  <dt>{t('mail.attachmentCenter.sender')}</dt>
                  <dd>{selected.sender.name || selected.sender.email}</dd>
                </div>
                <div>
                  <dt>{t('mail.attachmentCenter.account')}</dt>
                  <dd>{selected.accountEmail}</dd>
                </div>
                <div>
                  <dt>{t('mail.attachmentCenter.date')}</dt>
                  <dd>{formatFullDate(selected.date)}</dd>
                </div>
              </dl>
              {selected.match && (
                <div className="attachment-match">
                  <b>
                    {selected.match.page ? t('work.matchPage', { page: selected.match.page }) : t('work.matchText')}
                  </b>
                  <span>{selected.match.excerpt}</span>
                </div>
              )}
              <div className="attachment-preview-area">
                {!preview ? (
                  <div className="spinner" />
                ) : (
                  <AttachmentPreviewContent preview={preview} title={selected.attachment.filename} />
                )}
              </div>
              <div className="attachment-actions">
                <button className="btn primary" disabled={saving} onClick={() => void saveSelected([selected])}>
                  <Download size={15} />
                  {t('mail.attachmentCenter.save')}
                </button>
                <button className="btn" onClick={() => void openMail(selected)}>
                  <ExternalLink size={15} />
                  {t('mail.attachmentCenter.openMail')}
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}

function kindFor(item: MailAttachmentItem): Kind {
  const filename = item.attachment.filename.toLowerCase()
  if (
    item.invoice ||
    (/\.(pdf|ofd|xml)$/.test(filename) && /invoice|receipt|发票|收据/i.test(`${item.subject} ${filename}`))
  )
    return 'invoice'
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
