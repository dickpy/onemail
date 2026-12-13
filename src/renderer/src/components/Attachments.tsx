import { useEffect, useState } from 'react'
import { Download, ExternalLink, FileText, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Attachment, AttachmentPreview, MessageDetail } from '../../../shared/types'
import { formatBytes } from '../utils'
import { report } from '../mailActions'
import { useApp } from '../store'

export function Attachments({message}:{message:MessageDetail}) {
  const { t } = useTranslation()
  const files = message.attachments ?? []
  const [part,setPart] = useState<Attachment>()
  const [preview,setPreview] = useState<AttachmentPreview>()
  const toast = useApp(state => state.toast)
  useEffect(() => {
    if (!part) return
    let active = true
    let objectUrl = ''
    const close = (event:KeyboardEvent) => { if (event.key === 'Escape') setPart(undefined) }
    window.addEventListener('keydown',close)
    setPreview(undefined)
    void window.onemail.previewAttachment(message.id,part.id).then(data => {
      if (!active) return
      if (data.kind === 'pdf') {
        const bytes = Uint8Array.from(atob(data.content),char => char.charCodeAt(0))
        objectUrl = URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}))
        data.content = objectUrl
      }
      setPreview(data)
    }).catch(error => { if (active) { setPart(undefined); report(error) } })
    return () => {
      active = false
      window.removeEventListener('keydown',close)
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  },[part,message.id])
  const save = async (ids:string[]) => {
    const count = await window.onemail.downloadAttachments(message.id,ids)
    if (count) toast('success',t('mail.toast.attachmentsSaved', { count }))
  }
  if (!files.length) return null
  return <div className="reader-attachments">
    <div className="file-head">{t('mail.attachments.count', { count: files.length })}<span className="spacer"/>
      <button className="btn" onClick={() => void save(files.map(item => item.id)).catch(report)}><Download size={14}/>{t('mail.attachments.downloadAll')}</button>
    </div>
    <div className="attachment-grid">{files.map(file =>
      <button className="attachment-chip" key={file.id} draggable onDragStart={event => {
        event.preventDefault()
        window.onemail.dragAttachment(message.id,file.id)
      }} onPointerEnter={() => { if (!file.path) void window.onemail.saveAttachment(message.id,file.id).catch(() => {}) }}
        onClick={() => setPart(file)} title={t('mail.attachments.previewOrDrag', { filename: file.filename })}>
        <FileText size={18}/><span style={{minWidth:0}}><span className="name">{file.filename}</span><span className="size">{formatBytes(file.size)}</span></span>
      </button>)}</div>
    {part && <div className="modal-backdrop file-preview" onMouseDown={event => { if (event.target === event.currentTarget) setPart(undefined) }}>
      <div className="modal">
        <div className="modal-head"><b>{part.filename}</b><span className="spacer"/>
          <button className="btn" onClick={() => void save([part.id]).catch(report)}><Download size={14}/>{t('mail.attachments.download')}</button>
          <button className="btn" onClick={() => void window.onemail.saveAttachment(message.id,part.id)
            .then(file => file ? window.onemail.openPath(file) : undefined).catch(report)}><ExternalLink size={14}/>{t('mail.attachments.open')}</button>
          <button className="icon-button" title={t('mail.attachments.closePreview')} onClick={() => setPart(undefined)}><X size={16}/></button>
        </div>
        {!preview ? <div className="spinner"/> : preview.kind === 'image' ? <img src={preview.content} alt={part.filename}/> :
          preview.kind === 'pdf' ? <iframe src={preview.content} title={t('mail.attachments.pdfPreview')}/> :
          preview.kind === 'text' ? <pre>{preview.content}</pre> : <p>{t('mail.attachments.unsupported')}</p>}
      </div>
    </div>}
  </div>
}
