import { Sparkles, Square } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export function ComposerAIWritingStatus({
  label,
  onStop
}: {
  label: string
  onStop: () => void
}) {
  const { t } = useTranslation()
  return <div className="composer-ai-writing-status" role="status" aria-live="polite">
    <span className="composer-ai-writing-orb"><Sparkles size={12} /></span>
    <span className="composer-ai-writing-copy">
      <b>{label}</b>
      <span className="composer-ai-writing-wave" aria-hidden="true"><i /><i /><i /></span>
    </span>
    <button type="button" onClick={onStop}>{t('compose.ai.stop')}<Square size={8} fill="currentColor" /></button>
  </div>
}
