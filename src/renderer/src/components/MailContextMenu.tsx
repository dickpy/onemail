import {
  Archive,
  Check,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  Folder,
  FolderInput,
  MailOpen,
  Pin,
  Reply,
  ReplyAll,
  ShieldAlert,
  Star,
  Tag,
  Trash2
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Folder as MailFolder, Label, MailCategory } from '../../../shared/types'
import { WhenPicker } from './WhenPicker'

export interface MailContextAction {
  type: 'reply' | 'replyAll' | 'archive' | 'delete' | 'spam' | 'unread' | 'read' | 'star' | 'pin' | 'copy' | 'move' | 'label' | 'category' | 'snooze' | 'unsubscribe' | 'vip' | 'block' | 'copyMarkdown' | 'eml' | 'ruleFrom' | 'forwardAttachment' | 'createEvent' | 'newTab'
  value?: string | number
}

type SubmenuKind = 'copy' | 'move' | 'labels'
interface SubmenuState {
  kind: SubmenuKind
  left: number
  top: number
  seq: number
  focus: boolean
}

export function MailContextMenu({
  x,
  y,
  folders,
  labels,
  appliedLabels,
  starred,
  pinned,
  onAction,
  onClose
}: {
  x: number
  y: number
  folders: MailFolder[]
  labels: Label[]
  appliedLabels?: string[]
  starred: boolean
  pinned: boolean
  onAction: (action: MailContextAction) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const submenuRef = useRef<HTMLDivElement>(null)
  const [customSnooze, setCustomSnooze] = useState(false)
  const [submenu, setSubmenu] = useState<SubmenuState | null>(null)
  const timers = useRef<{ open?: number; close?: number }>({})
  const triggers = useRef<Partial<Record<SubmenuKind, HTMLButtonElement | null>>>({})

  const clearTimers = () => {
    if (timers.current.open) window.clearTimeout(timers.current.open)
    if (timers.current.close) window.clearTimeout(timers.current.close)
    timers.current = {}
  }

  const closeSubmenu = () => {
    clearTimers()
    setSubmenu(null)
  }

  const openSubmenu = (kind: SubmenuKind, anchor: HTMLElement, focus = false) => {
    clearTimers()
    const rect = anchor.getBoundingClientRect()
    const count = kind === 'labels' ? labels.length : folders.length
    const height = Math.min(360, 40 + count * 31 + 12)
    const rightSpace = window.innerWidth - rect.right
    const left = rightSpace >= 248 ? rect.right + 4 : Math.max(8, rect.left - 240)
    const top = Math.max(8, Math.min(rect.top - 6, window.innerHeight - height - 10))
    setSubmenu({ kind, left, top, seq: Date.now(), focus })
  }

  const scheduleOpen = (kind: SubmenuKind, anchor: HTMLElement) => {
    clearTimers()
    timers.current.open = window.setTimeout(() => openSubmenu(kind, anchor), 70)
  }

  const scheduleClose = () => {
    if (timers.current.open) window.clearTimeout(timers.current.open)
    if (timers.current.close) window.clearTimeout(timers.current.close)
    timers.current = { close: window.setTimeout(() => setSubmenu(null), 180) }
  }

  useEffect(() => {
    const handler = (event: MouseEvent) => {
      const target = event.target as Node
      if (ref.current?.contains(target) || submenuRef.current?.contains(target)) return
      onClose()
    }
    setTimeout(() => document.addEventListener('mousedown', handler), 0)
    ref.current?.querySelector<HTMLButtonElement>('.context-item')?.focus()
    return () => document.removeEventListener('mousedown', handler)
  }, [onClose])

  useEffect(() => () => clearTimers(), [])

  useEffect(() => {
    if (!submenu) return
    if (submenu.focus) submenuRef.current?.querySelector<HTMLButtonElement>('.context-item')?.focus()
    const hide = () => setSubmenu(null)
    window.addEventListener('resize', hide)
    ref.current?.addEventListener('scroll', hide)
    return () => {
      window.removeEventListener('resize', hide)
      ref.current?.removeEventListener('scroll', hide)
    }
  }, [submenu])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (submenu) {
          const kind = submenu.kind
          closeSubmenu()
          triggers.current[kind]?.focus()
        } else onClose()
        return
      }
      const active = document.activeElement as HTMLElement | null
      if (event.key === 'ArrowRight' && active && ref.current?.contains(active)) {
        const kind = active.getAttribute('data-submenu') as SubmenuKind | null
        if (kind) {
          event.preventDefault()
          openSubmenu(kind, active, true)
        }
        return
      }
      if (event.key === 'ArrowLeft' && submenu && active && submenuRef.current?.contains(active)) {
        event.preventDefault()
        const kind = submenu.kind
        closeSubmenu()
        triggers.current[kind]?.focus()
        return
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return
      const inSubmenu = Boolean(submenu && active && submenuRef.current?.contains(active))
      const container = inSubmenu ? submenuRef.current : ref.current
      if (!container) return
      const items = [...container.querySelectorAll<HTMLButtonElement>('.context-item')]
      if (!items.length) return
      event.preventDefault()
      const current = items.indexOf(active as HTMLButtonElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? (current + 1 + items.length) % items.length
        : (current - 1 + items.length) % items.length
      items[next]?.focus()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [submenu, onClose])

  const item = (label: string, icon: React.ReactNode, action: MailContextAction, danger = false) => (
    <button type="button" className={danger ? 'context-item danger' : 'context-item'} onClick={() => { onAction(action); onClose() }}>
      {icon}<span>{label}</span>
    </button>
  )

  const submenuTrigger = (label: string, icon: React.ReactNode, kind: SubmenuKind) => (
    <button type="button"
      className={submenu?.kind === kind ? 'context-item has-submenu open' : 'context-item has-submenu'}
      data-submenu={kind} aria-haspopup="menu" aria-expanded={submenu?.kind === kind}
      ref={element => { triggers.current[kind] = element }}
      onMouseEnter={event => scheduleOpen(kind, event.currentTarget)}
      onMouseLeave={scheduleClose}
      onClick={event => {
        if (submenu?.kind === kind) closeSubmenu()
        else openSubmenu(kind, event.currentTarget)
      }}>
      {icon}<span>{label}</span><ChevronRight size={14} className="context-item-chevron" />
    </button>
  )

  return <>
    <div className="context-menu" ref={ref} style={{ left: Math.min(x, window.innerWidth - 270), top: Math.min(y, window.innerHeight - 520) }}>
      {item(t('compose.contextMenu.reply'), <Reply size={14} />, { type: 'reply' })}
      {item(t('compose.tabs.openNew'), <Reply size={14} />, { type: 'newTab' })}
      {item(t('compose.contextMenu.replyAll'), <ReplyAll size={14} />, { type: 'replyAll' })}
      <div className="context-sep" />
      {item(t('compose.contextMenu.archive'), <Archive size={14} />, { type: 'archive' })}
      {item(t('compose.contextMenu.spam'), <ShieldAlert size={14} />, { type: 'spam' })}
      {item(t('compose.contextMenu.delete'), <Trash2 size={14} />, { type: 'delete' }, true)}
      <div className="context-sep" />
      {item(t('compose.contextMenu.markUnread'), <MailOpen size={14} />, { type: 'unread' })}
      {item(starred ? t('compose.contextMenu.unstar') : t('compose.contextMenu.star'), <Star size={14} />, { type: 'star' })}
      {item(pinned ? t('compose.contextMenu.unpin') : t('compose.contextMenu.pin'), <Pin size={14} />, { type: 'pin' })}
      {item(t('compose.contextMenu.snoozeOneHour'), <Clock3 size={14} />, { type: 'snooze', value: 60 * 60 * 1000 })}
      <button type="button" className="context-item" onClick={() => setCustomSnooze(value => !value)}><Clock3 size={14} /><span>{t('compose.contextMenu.snoozeCustom')}</span></button>
      {customSnooze ? <WhenPicker kind="snooze" onPick={at => { onAction({ type: 'snooze', value: at - Date.now() }); onClose() }} /> : null}
      <div className="context-heading"><Tag size={12} /> {t('compose.contextMenu.categorize')}</div>
      <div className="context-scroll">
        {([
          ['Primary', 'primary'],
          ['Updates', 'updates'],
          ['Promotions', 'promotions'],
          ['Social', 'social'],
          ['Newsletters', 'newsletters'],
          ['Receipts', 'receipts'],
          ['Forums', 'forums']
        ] as [MailCategory, string][]).map(([value, key]) => (
          <button type="button" className="context-item" key={value} onClick={() => { onAction({ type: 'category', value }); onClose() }}>
            <span className="faint">·</span><span>{t(`compose.contextMenu.category.${key}`)}</span>
          </button>
        ))}
      </div>
      {item(t('compose.contextMenu.markVip'), <Star size={14} />, { type: 'vip' })}
      {item(t('compose.contextMenu.block'), <ShieldAlert size={14} />, { type: 'block' }, true)}
      {item(t('compose.contextMenu.copyMarkdown'), <Tag size={14} />, { type: 'copyMarkdown' })}
      {item(t('compose.contextMenu.exportEml'), <Download size={14} />, { type: 'eml' })}
      {item(t('compose.contextMenu.forwardAttachment'), <FolderInput size={14} />, { type: 'forwardAttachment' })}
      {item(t('compose.contextMenu.ruleFrom'), <Tag size={14} />, { type: 'ruleFrom' })}
      {item(t('compose.contextMenu.createEvent'), <Clock3 size={14} />, { type: 'createEvent' })}
      {folders.length || labels.length ? (
        <>
          <div className="context-sep" />
          {folders.length ? submenuTrigger(t('compose.contextMenu.copyToFolder'), <Copy size={14} />, 'copy') : null}
          {folders.length ? submenuTrigger(t('compose.contextMenu.moveToFolder'), <FolderInput size={14} />, 'move') : null}
          {labels.length ? submenuTrigger(t('compose.contextMenu.labels'), <Tag size={14} />, 'labels') : null}
        </>
      ) : null}
    </div>
    {submenu ? (
      <div className="context-submenu" ref={submenuRef} role="menu" style={{ left: submenu.left, top: submenu.top }}
        onMouseEnter={() => { if (timers.current.close) window.clearTimeout(timers.current.close) }}
        onMouseLeave={scheduleClose}>
        {submenu.kind === 'labels' ? (
          <>
            <div className="context-heading"><Tag size={12} /> {t('compose.contextMenu.labels')}</div>
            {labels.map(label => {
              const applied = appliedLabels?.includes(label.name)
              return (
                <button type="button" className="context-item" key={label.id} role="menuitemcheckbox" aria-checked={!!applied}
                  onClick={() => { onAction({ type: 'label', value: label.name }); onClose() }}>
                  <span className="label-dot" style={{ color: label.color, width: 10, height: 10, flexBasis: 10 }} />
                  <span>{label.name}</span>
                  {applied ? <Check size={14} className="context-item-check" /> : null}
                </button>
              )
            })}
          </>
        ) : (
          <>
            <div className="context-heading"><FolderInput size={12} /> {t(submenu.kind === 'copy' ? 'compose.contextMenu.copyToFolder' : 'compose.contextMenu.moveToFolder')}</div>
            {folders.map(folder => (
              <button type="button" className="context-item" key={folder.path} role="menuitem"
                onClick={() => { onAction({ type: submenu.kind === 'copy' ? 'copy' : 'move', value: folder.path }); onClose() }}>
                <Folder size={14} /><span>{folder.name || folder.path}</span>
              </button>
            ))}
          </>
        )}
      </div>
    ) : null}
  </>
}
