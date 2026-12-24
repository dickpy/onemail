import { DateField } from './FieldPicker'
import { createRoot } from 'react-dom/client'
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
        ) : inputType === 'date' ? (
          <DateField className="input" type="date" value={value} onValue={setValue} autoFocus />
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


// The top layer keeps focus inside the prompt even over a composer or settings sheet.
function showDialog<T>(cancelled: T, render: (finish: (value: T) => void) => React.ReactNode) {
  return new Promise<T>((resolve) => {
    const host = document.createElement('dialog')
    host.className = 'app-dialog'
    const parent = document.querySelector('.app-shell') ?? document.body
    parent.append(host)
    const root = createRoot(host)
    const finish = (value: T) => {
      host.close()
      root.unmount()
      host.remove()
      resolve(value)
    }
    host.oncancel = event => {
      event.preventDefault()
      finish(cancelled)
    }
    host.showModal()
    root.render(render(finish))
  })
}

export function confirmAction(message: string, danger = false) {
  const [title, ...details] = message.split('\n')
  return showDialog(false, finish => (
    <ConfirmDialog title={title} description={details.join('\n')} danger={danger}
      onCancel={() => finish(false)} onConfirm={() => finish(true)} />
  ))
}

export function promptValue(title: string, initialValue: string) {
  return showDialog<string | null>(null, finish => (
    <PromptDialog title={title} initialValue={initialValue} onCancel={() => finish(null)} onSubmit={finish} />
  ))
}
