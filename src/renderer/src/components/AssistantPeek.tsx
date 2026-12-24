import { Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../store'

export function AssistantPeek() {
  const { t } = useTranslation()
  const open = useApp(state => state.aiOpen)
  const setOpen = useApp(state => state.setAiOpen)
  if (open) return null
  return <button type="button" className="assistant-peek" aria-label={t('common.titlebar.assistant')}
    aria-describedby="assistant-peek-label" onClick={() => setOpen(true)}>
    <Sparkles size={18} strokeWidth={1.8}/>
    <span id="assistant-peek-label" role="tooltip">{t('common.titlebar.assistant')}</span>
  </button>
}
