import { Check, Clock3, MailOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { FlowItem } from '../../../shared/types'
import { useApp } from '../store'
import { PeekCard, usePeekMessage } from './PeekCard'
import { PeekAIButton } from './PeekAIButton'

interface PeekProps {
  item: FlowItem
  index: number
  total: number
  dueLabel: string
  onPrev(): void
  onNext(): void
  onClose(): void
  onComplete(): void
  onSnooze(): void
  onOpenFull(): void
  onOpenTask(): void
}

export function TaskPeek({ item, index, total, dueLabel, onPrev, onNext, onClose, onComplete, onSnooze, onOpenFull, onOpenTask }: PeekProps) {
  const { t } = useTranslation()
  const account = useApp(state => state.accounts.find(entry => entry.id === item.accountId))
  const { message, loading, failed } = usePeekMessage(item.messageId)

  return (
    <PeekCard
      index={index}
      total={total}
      messageId={item.messageId}
      message={message}
      loading={loading}
      failed={failed}
      onPrev={onPrev}
      onNext={onNext}
      onClose={onClose}
      footer={<>
        <button className="btn peek-primary" onClick={onComplete}><Check size={14} />{t('mail.today.complete')}</button>
        <button className="btn" onClick={onSnooze}><Clock3 size={14} />{t('mail.today.snooze')}</button>
        {item.messageId ? <button className="btn" onClick={onOpenFull}><MailOpen size={14} />{t('mail.today.openMail')}</button> : null}
        {item.messageId ? <PeekAIButton id={item.messageId} title={item.title} accountId={item.accountId} /> : null}
        <button className="peek-link" onClick={onOpenTask}>{t('mail.today.peekDetails')}</button>
      </>}
    >
      <h3>{item.title || t('mail.common.noSubject')}</h3>
      <p className="peek-meta">
        <span>{item.counterpart || account?.displayName || account?.email}</span>
        {dueLabel ? <em>{dueLabel}</em> : null}
      </p>
      {item.description ? <p className="peek-desc">{item.description}</p> : null}
    </PeekCard>
  )
}
