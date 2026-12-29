import { FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AttachmentPreview } from '../../../../shared/types'
import { MarkdownContent, isMarkdownName } from './MarkdownContent'

export function AttachmentPreviewContent({
  preview,
  title
}: {
  preview: AttachmentPreview
  title: string
}) {
  const { t } = useTranslation()
  if (preview.kind === 'image') return <img src={preview.content} alt={title} />
  if (preview.kind === 'pdf') {
    return <iframe className="pdf-preview-frame" src={preview.content} title={t('mail.attachments.pdfPreview')} />
  }
  if (preview.kind === 'document') {
    return <iframe className="document-preview-frame" sandbox="" srcDoc={preview.content} title={t('mail.attachments.documentPreview', { filename: title })} />
  }
  if (preview.kind === 'text') {
    return isMarkdownName(title)
      ? <div className="attachment-md-preview"><MarkdownContent text={preview.content} /></div>
      : <pre className="text-preview">{preview.content}</pre>
  }
  return (
    <div className="preview-unsupported">
      <FileText size={25} />
      <span>{t('mail.attachments.unsupported')}</span>
    </div>
  )
}
