import { MailOpen, Reply } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { MessageSummary } from '../../../shared/types'
import { replyDraft } from '../mailActions'
import { useApp } from '../store'
import { formatFullDate } from '../utils'
import { PeekCard, usePeekMessage } from './PeekCard'
import { PeekAIButton } from './PeekAIButton'

interface MailPeekProps {
  mail: MessageSummary
  index: number
  total: number
  onPrev(): void
  onNext(): void
  onClose(): void
  onOpenFull(): void
}

export function MailPeek({ mail, index, total, onPrev, onNext, onClose, onOpenFull }: MailPeekProps) {
  const { t } = useTranslation()
  const state = useApp()
  const { message, loading, failed } = usePeekMessage(mail.id)

  function reply() {
    if (!message) return
    state.openComposer(replyDraft(message, 'reply'))
  }

  return (
    <PeekCard
      index={index}
      total={total}
      messageId={mail.id}
      message={message}
      loading={loading}
      failed={failed}
      mailHeader={false}
      onPrev={onPrev}
      onNext={onNext}
      onClose={onClose}
      footer={<>
        <button className="btn peek-primary" disabled={!message} onClick={reply}><Reply size={14} />{t('mail.today.peekReply')}</button>
        <PeekAIButton id={mail.id} title={mail.subject} accountId={mail.accountId} />
        <button className="btn" onClick={onOpenFull}><MailOpen size={14} />{t('mail.today.openMail')}</button>
      </>}
    >
      <h3>{mail.subject || t('mail.common.noSubject')}</h3>
      <p className="peek-meta">
        <span>{mail.from.name || mail.from.email}</span>
        <time>{formatFullDate(mail.date)}</time>
      </p>
    </PeekCard>
  )
}
