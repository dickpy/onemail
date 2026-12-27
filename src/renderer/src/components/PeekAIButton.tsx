import { useTranslation } from 'react-i18next'
import gemini from '../assets/ai/gemini.svg'
import { useApp } from '../store'

export function PeekAIButton({ id, title, accountId }: { id: string; title?: string; accountId?: string }) {
  const { t } = useTranslation()
  const openAssistantWithMail = useApp(state => state.openAssistantWithMail)
  return <button className="btn peek-ai" onClick={() => openAssistantWithMail(id, title, accountId)}>
    <img src={gemini} alt="" draggable={false} />
    {t('mail.reader.aiAssistant')}
  </button>
}
