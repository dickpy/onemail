import { Check, Sparkles, Square, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export function ComposerAIResult({
  title,
  kind,
  text,
  original,
  busy,
  error,
  applyLabel,
  onApply,
  onDiscard,
  onStop
}: {
  title: string
  kind: string
  text: string
  original?: string
  busy: boolean
  error?: string
  applyLabel: string
  onApply: () => void
  onDiscard: () => void
  onStop: () => void
}) {
  const { t } = useTranslation()
  const hasText = Boolean(text.trim())
  return (
    <section className="composer-ai-result" aria-label={title} aria-busy={busy}>
      <div className="composer-ai-progress" data-running={busy}>
        <i />
      </div>
      <header className="composer-ai-result-head">
        <span className="composer-ai-orb"><Sparkles size={15} /></span>
        <span className="composer-ai-heading">
          <b>{title}</b>
          <small>{busy ? t('compose.ai.streaming') : error ? t('compose.ai.failed') : t('compose.ai.finished')}</small>
        </span>
        <span className="composer-ai-kind">{kind}</span>
        {busy ? (
          <button type="button" className="composer-ai-stop" onClick={onStop} title={t('compose.ai.stop')}>
            <Square size={10} fill="currentColor" />{t('compose.ai.stop')}
          </button>
        ) : (
          <button type="button" className="icon-button composer-ai-close" onClick={onDiscard} title={t('compose.ai.discard')}>
            <X size={15} />
          </button>
        )}
      </header>
      {error && !hasText ? (
        <div className="composer-ai-error">{error}</div>
      ) : busy && !hasText ? (
        <div className="composer-ai-skeleton" aria-hidden="true">
          <i /><i /><i />
        </div>
      ) : (
        <div className="composer-ai-copy" tabIndex={0}>
          {text}<span className="composer-ai-caret" data-running={busy} aria-hidden="true" />
        </div>
      )}
      {original && !busy && hasText ? (
        <details className="composer-ai-source">
          <summary>{t('compose.ai.showOriginal')}</summary>
          <p>{original}</p>
        </details>
      ) : null}
      <footer className="composer-ai-result-foot">
        <span>{hasText ? t('compose.ai.characterCount', { count: text.length }) : busy ? t('compose.ai.waiting') : ''}</span>
        <span className="spacer" />
        <button type="button" className="btn" onClick={onDiscard}>{t('compose.ai.discard')}</button>
        <button type="button" className="btn primary" disabled={busy || !hasText || Boolean(error)} onClick={onApply}>
          <Check size={14} />{applyLabel}
        </button>
      </footer>
    </section>
  )
}
