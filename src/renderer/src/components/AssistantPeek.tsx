import { useTranslation } from 'react-i18next'
import { useApp } from '../store'

export function AssistantPeek() {
  const { t } = useTranslation()
  const open = useApp(state => state.aiOpen)
  const setOpen = useApp(state => state.setAiOpen)
  if (open) return null
  return <button type="button" className="assistant-peek" aria-label={t('common.titlebar.assistant')}
    title={t('common.titlebar.assistant')} onClick={() => setOpen(true)}>
    <span className="assistant-peek-bubble">{t('workspace.agent.peekBubble')}</span>
    <span className="assistant-peek-body" aria-hidden="true">
      <svg viewBox="0 0 92 76" width="78" height="64">
        <g className="assistant-peek-mail">
          <rect x="9" y="18" width="68" height="48" rx="10" fill="#fff6e8" stroke="#2f3038" strokeWidth="2.4"/>
          <path d="M11 24 L43 43 L75 24" fill="none" stroke="#2f3038" strokeWidth="2.2" strokeLinejoin="round"/>
          <circle className="peek-eye" cx="35" cy="46" r="2.6" fill="#2f3038"/>
          <circle className="peek-eye" cx="51" cy="46" r="2.6" fill="#2f3038"/>
          <path d="M39 52 Q43 56 47 52" stroke="#2f3038" strokeWidth="1.9" fill="none" strokeLinecap="round"/>
          <circle cx="28" cy="52" r="3.4" fill="#ffd6cf"/>
          <circle cx="58" cy="52" r="3.4" fill="#ffd6cf"/>
          <rect x="61" y="28" width="10" height="13" rx="2" fill="#e0483f" transform="rotate(8 66 34)"/>
        </g>
      </svg>
    </span>
  </button>
}
