import {
  Archive,
  Clock3,
  Download,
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
import type { Folder, Label, MailCategory } from '../../../shared/types'
import { WhenPicker } from './WhenPicker'

export interface MailContextAction {
  type: 'reply' | 'replyAll' | 'archive' | 'delete' | 'spam' | 'unread' | 'read' | 'star' | 'pin' | 'move' | 'label' | 'category' | 'snooze' | 'unsubscribe' | 'vip' | 'block' | 'copyMarkdown' | 'eml' | 'ruleFrom' | 'forwardAttachment' | 'createEvent' | 'newTab'
  value?: string | number
}

export function MailContextMenu({
  x,
  y,
  folders,
  labels,
  starred,
  pinned,
  onAction,
  onClose
}: {
  x: number
  y: number
  folders: Folder[]
  labels: Label[]
  starred: boolean
  pinned: boolean
  onAction: (action: MailContextAction) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const [customSnooze, setCustomSnooze] = useState(false)
  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return
      const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('.context-item') || [])]
      if (!items.length) return
      event.preventDefault()
      const current = items.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? (current + 1 + items.length) % items.length
        : (current - 1 + items.length) % items.length
      items[next]?.focus()
    }
    setTimeout(() => document.addEventListener('mousedown', handler), 0)
    window.addEventListener('keydown', escape)
    ref.current?.querySelector<HTMLButtonElement>('.context-item')?.focus()
    return () => {
      document.removeEventListener('mousedown', handler)
      window.removeEventListener('keydown', escape)
    }
  }, [onClose])

  const item = (label: string, icon: React.ReactNode, action: MailContextAction, danger = false) => (
    <button className={danger ? 'context-item danger' : 'context-item'} onClick={() => { onAction(action); onClose() }}>
      {icon}<span>{label}</span>
    </button>
  )

  return (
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
      <button className="context-item" onClick={() => setCustomSnooze(value => !value)}><Clock3 size={14} /><span>{t('compose.contextMenu.snoozeCustom')}</span></button>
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
          <button className="context-item" key={value} onClick={() => { onAction({ type: 'category', value }); onClose() }}>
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
      <div className="context-sep" />
      <div className="context-heading"><FolderInput size={12} /> {t('compose.contextMenu.moveToFolder')}</div>
      <div className="context-scroll">
        {folders.slice(0, 12).map((folder) => (
          <button className="context-item" key={folder.path} onClick={() => { onAction({ type: 'move', value: folder.path }); onClose() }}>
            <span className="faint">·</span><span>{folder.name}</span>
          </button>
        ))}
      </div>
      {labels.length ? (
        <>
          <div className="context-heading"><Tag size={12} /> {t('compose.contextMenu.labels')}</div>
          <div className="context-scroll">
            {labels.map((label) => (
              <button className="context-item" key={label.id} onClick={() => { onAction({ type: 'label', value: label.name }); onClose() }}>
                <span className="label-dot" style={{ color: label.color, width: 10, height: 10, flexBasis: 10 }} />
                <span>{label.name}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}
