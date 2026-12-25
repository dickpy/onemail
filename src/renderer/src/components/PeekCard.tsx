import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { MessageDetail } from '../../../shared/types'
import { useApp } from '../store'
import { escapeHtml, formatFullDate, htmlDocument } from '../utils'
import './peek.css'

const SIZE_KEY = 'onemail.peek.size'
const MIN_WIDTH = 420
const MIN_HEIGHT = 300

export interface PeekSize {
  width: number
  height: number
}

function readSize(): PeekSize | null {
  try {
    const raw = localStorage.getItem(SIZE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw)
    if (typeof value?.width !== 'number' || typeof value?.height !== 'number') return null
    return { width: value.width, height: value.height }
  } catch {
    return null
  }
}

export function usePeekMessage(messageId?: string) {
  const [message, setMessage] = useState<MessageDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setMessage(null)
    setFailed(false)
    if (!messageId) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    window.onemail.getMessage(messageId).then(detail => {
      if (cancelled) return
      setMessage(detail)
      setLoading(false)
    }).catch(() => {
      if (cancelled) return
      setFailed(true)
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [messageId])

  return { message, loading, failed }
}

interface CardProps {
  index: number
  total: number
  children: ReactNode
  footer: ReactNode
  messageId?: string
  message: MessageDetail | null
  loading: boolean
  failed: boolean
  mailHeader?: boolean
  onPrev(): void
  onNext(): void
  onClose(): void
}

export function PeekCard({ index, total, children, footer, messageId, message, loading, failed, mailHeader = true, onPrev, onNext, onClose }: CardProps) {
  const { t } = useTranslation()
  const settings = useApp(state => state.settings)
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  const [size, setSize] = useState<PeekSize | null>(readSize)
  const [resizing, setResizing] = useState(false)
  const cardRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const update = () => setDark(document.documentElement.dataset.theme === 'dark')
    window.addEventListener('onemail:theme', update)
    return () => window.removeEventListener('onemail:theme', update)
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      } else if (event.key === 'ArrowUp' || event.key === 'k') {
        event.preventDefault()
        onPrev()
      } else if (event.key === 'ArrowDown' || event.key === 'j') {
        event.preventDefault()
        onNext()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, onPrev, onNext])

  const blockImages = settings?.reading.loadRemoteImages !== 'always'
  const srcDoc = useMemo(() => {
    if (!message) return ''
    return htmlDocument(message.html || `<div style="white-space:pre-wrap">${escapeHtml(message.text || '')}</div>`, {
      dark,
      blockImages,
      blockTrackers: Boolean(settings?.privacy.blockTrackers),
      fontSize: Math.max(13, Math.min(settings?.reading.textSize || 15, 16)),
      preserveColors: false
    })
  }, [message, dark, blockImages, settings?.privacy.blockTrackers, settings?.reading.textSize])

  const clampSize = (value: PeekSize) => ({
    width: Math.round(Math.min(Math.max(MIN_WIDTH, value.width), Math.max(MIN_WIDTH, window.innerWidth - 48))),
    height: Math.round(Math.min(Math.max(MIN_HEIGHT, value.height), Math.max(MIN_HEIGHT, window.innerHeight - 48)))
  })

  function startResize(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    const card = cardRef.current
    if (!card) return
    event.preventDefault()
    event.stopPropagation()
    const rect = card.getBoundingClientRect()
    const origin = { x: event.clientX, y: event.clientY, width: rect.width, height: rect.height }
    let latest: PeekSize = { width: Math.round(rect.width), height: Math.round(rect.height) }
    setResizing(true)
    const move = (moveEvent: PointerEvent) => {
      latest = clampSize({
        width: origin.width - (moveEvent.clientX - origin.x),
        height: origin.height - (moveEvent.clientY - origin.y)
      })
      setSize(latest)
    }
    const finish = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      setResizing(false)
      localStorage.setItem(SIZE_KEY, JSON.stringify(latest))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish, { once: true })
    window.addEventListener('pointercancel', finish, { once: true })
  }

  function resetSize() {
    localStorage.removeItem(SIZE_KEY)
    setSize(null)
  }

  function handleGripKeys(event: ReactKeyboardEvent<HTMLDivElement>) {
    const card = cardRef.current
    if (!card) return
    const rect = card.getBoundingClientRect()
    const next = { width: Math.round(rect.width), height: Math.round(rect.height) }
    if (event.key === 'ArrowLeft') next.width += 24
    else if (event.key === 'ArrowRight') next.width -= 24
    else if (event.key === 'ArrowUp') next.height += 24
    else if (event.key === 'ArrowDown') next.height -= 24
    else return
    event.preventDefault()
    const clamped = clampSize(next)
    setSize(clamped)
    localStorage.setItem(SIZE_KEY, JSON.stringify(clamped))
  }

  const style = size ? { width: size.width, height: size.height } as CSSProperties : undefined

  return (
    <aside ref={cardRef} className={'task-peek' + (messageId ? ' has-mail' : '') + (resizing ? ' resizing' : '')} style={style}
      role="dialog" aria-label={t('mail.today.peekTitle')}>
      <div
        className="peek-grip"
        role="separator"
        aria-label={t('mail.today.peekResize')}
        aria-valuemin={MIN_WIDTH}
        aria-valuenow={size?.width ?? undefined}
        tabIndex={0}
        title={t('mail.today.peekResize')}
        onPointerDown={startResize}
        onDoubleClick={resetSize}
        onKeyDown={handleGripKeys}
      />
      <header className="peek-head">
        <div className="peek-nav">
          <button className="icon-button" title={t('mail.today.peekPrev')} aria-label={t('mail.today.peekPrev')}
            disabled={index <= 0} onClick={onPrev}>
            <ChevronUp size={16} />
          </button>
          <button className="icon-button" title={t('mail.today.peekNext')} aria-label={t('mail.today.peekNext')}
            disabled={index >= total - 1} onClick={onNext}>
            <ChevronDown size={16} />
          </button>
          <span>{index + 1} / {total}</span>
        </div>
        <button className="icon-button" title={t('mail.today.peekClose')} aria-label={t('mail.today.peekClose')} onClick={onClose}>
          <X size={16} />
        </button>
      </header>
      <div className="peek-task">{children}</div>
      {messageId ? (
        <div className="peek-mail">
          {loading ? <p className="peek-state">{t('mail.today.peekLoading')}</p> : null}
          {failed ? <p className="peek-state">{t('mail.today.peekLoadFailed')}</p> : null}
          {message ? (
            <>
              {mailHeader ? (
                <div className="peek-mail-head">
                  <strong>{message.from.name || message.from.email}</strong>
                  <time>{formatFullDate(message.date)}</time>
                  <span>{message.subject || t('mail.common.noSubject')}</span>
                </div>
              ) : null}
              <iframe className="peek-frame" sandbox="allow-same-origin allow-popups" srcDoc={srcDoc}
                title={t('mail.reader.bodyFrameTitle')} />
            </>
          ) : null}
        </div>
      ) : (
        <p className="peek-state">{t('mail.today.peekNoMail')}</p>
      )}
      <footer className="peek-actions">{footer}</footer>
    </aside>
  )
}
