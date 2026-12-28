import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Image, Mail, Paperclip, X } from 'lucide-react'
import type { AgentSource, Attachment, AttachmentPreview, MessageDetail } from '../../../shared/types'
import { imageSources } from '../../../shared/inlineImages'
import { useApp } from '../store'
import { escapeHtml, formatBytes, htmlDocument } from '../utils'
import { AttachmentPreviewContent } from './ui/AttachmentPreviewContent'
import { highlightQuote } from './MailInsights'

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
  const settings = useApp(state => state.settings)
  const [message, setMessage] = useState<MessageDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<{ attachment: Attachment; data: AttachmentPreview } | null>(null)
  const [previewLoading, setPreviewLoading] = useState('')
  const [remoteImages, setRemoteImages] = useState(false)
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  const frameRef = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    const update = () => setDark(document.documentElement.dataset.theme === 'dark')
    window.addEventListener('onemail:theme', update)
    return () => window.removeEventListener('onemail:theme', update)
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    setPreview(null)
    setRemoteImages(false)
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

  const files = (message?.attachments ?? []).filter((item) => !item.inline)
  const blockImages = settings?.reading.loadRemoteImages !== 'always' && !remoteImages
  const remoteImageCount = useMemo(
    () => imageSources(message?.html || '').filter((src) => !/^(?:data:|cid:|blob:)/i.test(src)).length,
    [message?.html]
  )
  const srcDoc = useMemo(() => {
    if (!message) return ''
    return htmlDocument(message.html || `<div style="white-space:pre-wrap">${escapeHtml(message.text || '')}</div>`, {
      dark,
      blockImages,
      blockTrackers: Boolean(settings?.privacy.blockTrackers),
      fontSize: settings?.reading.textSize || 15,
      preserveColors: false,
      foldQuotes: false
    })
  }, [message, dark, blockImages, settings?.privacy.blockTrackers, settings?.reading.textSize])

  function layoutFrame() {
    const frame = frameRef.current
    const doc = frame?.contentDocument
    if (!frame || !doc?.body) return
    doc.onclick = (event) => {
      const anchor = (event.target as HTMLElement | null)?.closest('a')
      if (!anchor) return
      event.preventDefault()
      const href = anchor.getAttribute('href') || ''
      if (/^(https?:|mailto:)/i.test(href)) void window.onemail.openExternal(anchor.href)
    }
    const height = Math.max(doc.body.scrollHeight, doc.documentElement.scrollHeight, Math.ceil(doc.body.getBoundingClientRect().height))
    frame.style.height = `${Math.max(120, height) + 4}px`
    if (quote) highlightQuote(frame, quote)
  }

  useEffect(() => {
    const frame = frameRef.current
    if (!frame || !message) return
    const resize = new ResizeObserver(() => layoutFrame())
    const images = new Set<HTMLImageElement>()
    const watch = () => {
      const doc = frame.contentDocument
      if (!doc?.body) return
      resize.observe(doc.body)
      for (const img of Array.from(doc.images)) {
        if (images.has(img)) continue
        images.add(img)
        img.addEventListener('load', layoutFrame)
      }
      layoutFrame()
    }
    frame.addEventListener('load', watch)
    watch()
    return () => {
      frame.removeEventListener('load', watch)
      resize.disconnect()
      for (const img of images) img.removeEventListener('load', layoutFrame)
    }
  }, [srcDoc, message?.id, quote])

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
      {!loading && !error && blockImages && remoteImageCount > 0 ? (
        <div className="aw-mail-images-bar">
          <Image size={14} />
          <span>{t('mail.reader.remoteImagesBlocked')}</span>
          <button type="button" onClick={() => setRemoteImages(true)}>{t('mail.reader.showImages')}</button>
        </div>
      ) : null}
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
          : <div className="aw-mail-body-frame">
            <iframe ref={frameRef} className="aw-mail-frame" sandbox="allow-same-origin allow-popups"
              srcDoc={srcDoc} title={message?.subject || t('workspace.agent.mailPreview')} onLoad={layoutFrame} />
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
