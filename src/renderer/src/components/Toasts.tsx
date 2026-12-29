import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../store'
import { cn } from '../utils'

export function Toasts() {
  const { t } = useTranslation()
  const toasts = useApp((state) => state.toasts)
  const dismiss = useApp((state) => state.dismissToast)
  return (
    <div className="toast-stack">
      {toasts.map((toast) => (
        <div className={cn('toast', toast.kind)} key={toast.id}>
          <span className="bar" />
          {toast.kind === 'error' ? <AlertCircle size={16} style={{ color: 'var(--red)', flex: '0 0 auto' }} />
            : toast.kind === 'success' ? <CheckCircle2 size={16} style={{ color: 'var(--green)', flex: '0 0 auto' }} />
              : <Info size={16} style={{ color: 'var(--accent)', flex: '0 0 auto' }} />}
          <span style={{ flex: 1, whiteSpace: 'pre-wrap' }}>{toast.text}</span>
          {toast.undo ? <button className="undo-action" onClick={() => { toast.undo?.(); dismiss(toast.id) }}>{toast.actionLabel || t('common.toast.undo')}</button> : null}
          <button onClick={() => dismiss(toast.id)}><X size={13} /></button>
        </div>
      ))}
    </div>
  )
}
