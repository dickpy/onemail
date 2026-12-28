import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Mail, Paperclip, X } from 'lucide-react'
import type { AgentSource, Attachment, AttachmentPreview, MessageDetail } from '../../../shared/types'
import { useApp } from '../store'
import { formatBytes } from '../utils'
import { AttachmentPreviewContent } from './ui/AttachmentPreviewContent'

function addressLine(address: { name?: string; email?: string }): string {
  if (!address) return ''
  return address.name ? `${address.name} <${address.email ?? ''}>` : (address.email ?? '')
}

export function AgentMailPane({ source, quote, onClose, controls, footer }: {
  controls?: React.ReactNode
  footer?: React.ReactNode
  source: AgentSource
  quote?: string
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const toast = useApp(state => state.toast)
  const [message, setMessage] = useState<MessageDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<{ attachment: Attachment; data: AttachmentPreview } | null>(null)
  const [previewLoading, setPreviewLoading] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    setPreview(null)
    void window.onemail.getMessage(source.id).then((detail) => {
      if (!cancelled) setMessage(detail)
    }).catch((reason) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason))
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [source.id])

  async function openAttachment(attachment: Attachment) {
    if (!message) return
    setPreviewLoading(attachment.id)
    try {
      const data = await window.onemail.previewAttachment(message.id, attachment.id)
      setPreview({ attachment, data })
    } catch (reason) {
      toast('error', reason instanceof Error ? reason.message : String(reason))
    } finally {
      setPreviewLoading('')
    }
  }

  const body = message?.text || ''
  const quoteIndex = quote ? body.toLowerCase().indexOf(quote.toLowerCase()) : -1
  const files = (message?.attachments ?? []).filter((item) => !item.inline)

  return <section className="aw-letter aw-mail-pane">
    <div className="aw-letter-head">
      <Mail size={16} />
      <b>{t('workspace.agent.mailPreview')}</b>
      <span className="aw-space" />{controls}
      <button className="agent-icon" title={t('workspace.common.close')} onClick={onClose}><X size={17} /></button>
    </div>
    <div className="aw-mail-doc">
      <div className="aw-mail-subject">{message?.subject || source.subject}</div>
      <div className="aw-mail-meta">
        <div><span>{t('workspace.agent.from')}</span><b>{addressLine(message?.from ?? { name: source.sender, email: '' })}</b></div>
        {message?.to?.length ? <div><span>{t('workspace.agent.to')}</span><b>{message.to.map(addressLine).join(', ')}</b></div> : null}
        <div><span>{t('workspace.agent.received')}</span><b>{message || source.date ? new Date(message?.date ?? source.date).toLocaleString(i18n.language) : ''}</b></div>
      </div>
      {quote ? <blockquote className="aw-mail-quote">{quote}</blockquote> : null}
      {preview ? <div className="aw-mail-preview">
        <div className="aw-mail-preview-head">
          <Paperclip size={13} />
          <b>{preview.attachment.filename}</b>
          <span className="aw-space" />
          <button className="agent-icon" onClick={() => setPreview(null)} aria-label={t('workspace.common.close')}><X size={14} /></button>
        </div>
        <div className="aw-mail-preview-body">
          <AttachmentPreviewContent preview={preview.data} title={preview.attachment.filename} />
        </div>
      </div> : null}
      {loading ? <div className="aw-mail-state">{t('workspace.agent.loadingMail')}</div>
        : error ? <div className="aw-mail-state error">{error}</div>
          : <div className="aw-mail-body">
            {quote && quoteIndex >= 0 ? <>
              {body.slice(0, quoteIndex)}
              <mark>{body.slice(quoteIndex, quoteIndex + quote.length)}</mark>
              {body.slice(quoteIndex + quote.length)}
            </> : body}
          </div>}
      {!loading && !error && files.length ? <div className="aw-mail-attachments">
        <div className="aw-mail-attachments-head"><Paperclip size={13} /><b>{t('workspace.agent.attachments', { count: files.length })}</b></div>
        {files.map((file) => (
          <button key={file.id} className="aw-mail-attachment" disabled={previewLoading === file.id}
            onClick={() => void openAttachment(file)}>
            <Paperclip size={15} />
            <span><b>{file.filename}</b><small>{formatBytes(file.size)}</small></span>
          </button>
        ))}
      </div> : null}
    </div>
    {footer}
  </section>
}
