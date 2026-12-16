import { useState } from 'react'
import { useTranslation } from 'react-i18next'

export function PromptDialog({
  title,
  description,
  placeholder,
  initialValue = '',
  submitLabel,
  multiline = false,
  inputType = 'text',
  validate,
  onSubmit,
  onCancel
}: {
  title: string
  description?: string
  placeholder?: string
  initialValue?: string
  submitLabel?: string
  multiline?: boolean
  inputType?: string
  validate?: (value: string) => string | undefined
  onSubmit: (value: string) => void | Promise<void>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [value, setValue] = useState(initialValue)
  const [error, setError] = useState('')

  return (
    <div className="mini-modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onCancel()
    }}>
      <form className="mini-modal" onSubmit={(event) => {
        event.preventDefault()
        const message = validate?.(value)
        if (message) {
          setError(message)
          return
        }
        void onSubmit(value)
      }}>
        <h3>{title}</h3>
        {description ? <p className="settings-sub">{description}</p> : null}
        {multiline ? (
          <textarea
            className="textarea"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={placeholder}
            autoFocus
          />
        ) : (
          <input
            className="input"
            type={inputType}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={placeholder}
            autoFocus
          />
        )}
        {error ? <p className="field-error">{error}</p> : null}
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn primary" type="submit">{submitLabel ?? t('common.prompt.ok')}</button>
          <button className="btn" data-cancel type="button" onClick={onCancel}>{t('common.prompt.cancel')}</button>
        </div>
      </form>
    </div>
  )
}

export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  danger = false,
  onConfirm,
  onCancel
}: {
  title: string
  description?: string
  confirmLabel?: string
  danger?: boolean
  onConfirm: () => void | Promise<void>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="mini-modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onCancel()
    }}>
      <div className="mini-modal">
        <h3>{title}</h3>
        {description ? <p className="settings-sub">{description}</p> : null}
        <div className="row" style={{ marginTop: 16 }}>
          <button className={danger ? 'btn danger-soft' : 'btn primary'} onClick={() => void onConfirm()}>{confirmLabel ?? t('common.prompt.ok')}</button>
          <button className="btn" data-cancel autoFocus onClick={onCancel}>{t('common.prompt.cancel')}</button>
        </div>
      </div>
    </div>
  )
}
