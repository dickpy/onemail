import { ChevronRight, Download, File, FileArchive, FileImage, FileSpreadsheet, FileText, Presentation } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Attachment, MessageDetail } from '../../../shared/types'
import { openMessageAttachment } from '../attachmentActions'
import { formatBytes } from '../utils'
import { report } from '../mailActions'
import { useApp } from '../store'

const attachmentIcons = {
  word: FileText,
  excel: FileSpreadsheet,
  powerpoint: Presentation,
  pdf: FileText,
  image: FileImage,
  archive: FileArchive,
  text: FileText,
  file: File
}

function attachmentKind(file: Attachment): keyof typeof attachmentIcons {
  const extension = file.filename.split('.').pop()?.toLowerCase() || ''
  const type = file.contentType.toLowerCase()
  if (/^(docx?|docm|dotx|odt|rtf)$/.test(extension) || /msword|wordprocessingml|opendocument\.text/.test(type)) return 'word'
  if (/^(xlsx?|xlsm|xltx|ods|csv)$/.test(extension) || /ms-excel|spreadsheetml|opendocument\.spreadsheet/.test(type)) return 'excel'
  if (/^(pptx?|pptm|potx|odp)$/.test(extension) || /ms-powerpoint|presentationml|opendocument\.presentation/.test(type)) return 'powerpoint'
  if (extension === 'pdf' || type === 'application/pdf') return 'pdf'
  if (/^(png|jpe?g|gif|webp|bmp|svg)$/.test(extension) || type.startsWith('image/')) return 'image'
  if (/^(zip|7z|rar|tar|gz|tgz|bz2|xz)$/.test(extension) || type.includes('zip') || type.includes('compressed')) return 'archive'
  if (/^(txt|md|log|json|xml|html?|ics)$/.test(extension) || type.startsWith('text/')) return 'text'
  return 'file'
}

export function Attachments({message,covered=[]}:{
  message:MessageDetail
  covered?:string[]
}) {
  const { t } = useTranslation()
  const allFiles = (message.attachments ?? []).filter(file=>!file.inline)
  const files = allFiles.filter(file=>!covered.includes(file.id))
  const toast = useApp(state => state.toast)
  const save = async (ids:string[]) => {
    const count = await window.onemail.downloadAttachments(message.id,ids)
    if (count) toast('success',t('mail.toast.attachmentsSaved', { count }))
  }
  if (!files.length) return null
  return <div className="reader-attachments">
    {!!files.length && <div className="file-head">{t('mail.attachments.count', { count: allFiles.length })}<span className="spacer"/>
      <button className="attachment-download-all" onClick={() => void save(allFiles.map(item => item.id)).catch(report)}><Download size={13}/>{t('mail.attachments.downloadAll')}</button>
    </div>}
    <div className="attachment-grid">{files.map(file => {
      const kind = attachmentKind(file)
      const Icon = attachmentIcons[kind]
      return (
      <button className="attachment-chip" key={file.id} draggable onDragStart={event => {
        event.preventDefault()
        window.onemail.dragAttachment(message.id,file.id)
      }} onPointerEnter={() => { if (!file.path) void window.onemail.saveAttachment(message.id,file.id).catch(() => {}) }}
        onClick={() => void openMessageAttachment(message.id,file.id).catch(report)}
        title={t('mail.attachments.openOrDrag', { filename: file.filename })}>
        <span className={`attachment-type attachment-type-${kind}`} aria-hidden="true"><Icon size={19} strokeWidth={1.8}/></span>
        <span className="attachment-copy"><span className="name">{file.filename}</span><span className="size">{formatBytes(file.size)}</span></span>
        <ChevronRight className="attachment-open-hint" size={15} aria-hidden="true"/>
      </button>
      )
    })}</div>
  </div>
}
