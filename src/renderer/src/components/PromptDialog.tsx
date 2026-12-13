import { useState } from 'react'

export function PromptDialog({
  title,
  description,
  placeholder,
  initialValue = '',
  submitLabel = '确定',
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
          <button className="btn primary" type="submit">{submitLabel}</button>
          <button className="btn" type="button" onClick={onCancel}>取消</button>
        </div>
      </form>
    </div>
  )
}

export function ConfirmDialog({
  title,
  description,
  confirmLabel = '确定',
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
  return (
    <div className="mini-modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onCancel()
    }}>
      <div className="mini-modal">
        <h3>{title}</h3>
        {description ? <p className="settings-sub">{description}</p> : null}
        <div className="row" style={{ marginTop: 16 }}>
          <button className={danger ? 'btn danger-soft' : 'btn primary'} onClick={() => void onConfirm()}>{confirmLabel}</button>
          <button className="btn" onClick={onCancel}>取消</button>
        </div>
      </div>
    </div>
  )
}
