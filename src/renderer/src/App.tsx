import { useEffect, useState } from 'react'
import { useApp } from './store'
import { BrandMark } from './components/Brand'
import { TitleBar } from './components/TitleBar'
import { Rail } from './components/Rail'
import { Sidebar } from './components/Sidebar'
import { MailView } from './components/MailView'
import { SettingsModal } from './components/Settings'
import { AddAccount } from './components/AddAccount'
import { CommandPalette } from './components/CommandPalette'
import { Composer } from './components/Composer'
import { Toasts } from './components/Toasts'
import { CalendarView } from './components/CalendarView'
import { NotesView } from './components/NotesView'
import { AIPanel } from './components/AIPanel'
import { LockScreen } from './components/LockScreen'
import { McpApprovalModal } from './components/McpApprovalModal'
import { ContactsView } from './components/ContactsView'
import { AIMonitorView } from './components/AIMonitorView'
import { cn, matchesShortcut } from './utils'
import type { DraftAttachment } from '../../shared/types'

export default function App() {
  const ready = useApp((state) => state.ready)
  const view = useApp((state) => state.view)
  const settings = useApp((state) => state.settings)
  const composer = useApp((state) => state.composer)
  const init = useApp((state) => state.init)
  const setView = useApp((state) => state.setView)
  const openComposer = useApp((state) => state.openComposer)
  const openSettings = useApp((state) => state.openSettings)
  const openPalette = useApp((state) => state.openPalette)
  const setSearchText = useApp((state) => state.setSearchText)
  const selectedMessage = useApp((state) => state.selectedMessage)
  const selectedIds = useApp((state) => state.selectedIds)
  const sidebarCollapsed = useApp((state) => state.sidebarCollapsed)
  const closeMessage = useApp((state) => state.closeMessage)
  const [locked, setLocked] = useState(false)
  const [dragOver, setDragOver] = useState(false)

  useEffect(() => {
    void init()
  }, [init])

  useEffect(() => {
    void window.onemail.securityStatus().then((status) => setLocked(status.locked))
  }, [])

  useEffect(() => {
    const offMessage = window.onemail.onOpenMessage((id) => void useApp.getState().openMessage(id))
    const offSync = window.onemail.onSyncAll(() => void useApp.getState().syncAll())
    const offPalette = window.onemail.onPalette(() => openPalette(true))
    const offAttach = window.onemail.onAttachFiles((attachments) => openComposer({ mode: 'new', attachments }))
    return () => {
      offMessage()
      offSync()
      offPalette()
      offAttach()
    }
  }, [openPalette])

  useEffect(() => {
    const drag = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) {
        event.preventDefault()
        setDragOver(true)
      }
    }
    const drop = (event: DragEvent) => {
      event.preventDefault()
      setDragOver(false)
      const files = [...(event.dataTransfer?.files ?? [])]
      const attachments: DraftAttachment[] = files.map((file) => {
        const path = (file as File & { path?: string }).path
        return {
          id: crypto.randomUUID(),
          filename: file.name,
          contentType: file.type || 'application/octet-stream',
          size: file.size,
          path: path ?? ''
        }
      }).filter((attachment) => attachment.path)
      if (attachments.length) openComposer({ mode: 'new', attachments })
    }
    const leave = () => setDragOver(false)
    window.addEventListener('dragover', drag)
    window.addEventListener('drop', drop)
    window.addEventListener('dragleave', leave)
    return () => {
      window.removeEventListener('dragover', drag)
      window.removeEventListener('drop', drop)
      window.removeEventListener('dragleave', leave)
    }
  }, [openComposer])

  useEffect(() => {
    if (!settings) return
    const effective = settings.appearance.theme === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : settings.appearance.theme
    document.documentElement.dataset.theme = effective
    document.documentElement.style.setProperty('--accent', settings.appearance.accent)
    document.documentElement.style.setProperty('--reading-size', `${settings.reading.textSize}px`)
    document.documentElement.style.setProperty('--sidebar-width', `${settings.appearance.sidebarWidth}px`)
  }, [settings])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const editable = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable
      const ctrl = event.ctrlKey || event.metaKey
      const shortcuts = settings?.shortcuts
      if (matchesShortcut(event, shortcuts?.compose) || (ctrl && event.key.toLowerCase() === 'n')) {
        event.preventDefault()
        openComposer({ mode: 'new' })
        return
      }
      if (matchesShortcut(event, shortcuts?.search) || (ctrl && event.key.toLowerCase() === 'k')) {
        event.preventDefault()
        if (event.shiftKey) openPalette(true)
        else openPalette(true)
        return
      }
      if (matchesShortcut(event, shortcuts?.settings) || (ctrl && event.key === ',')) {
        event.preventDefault()
        openSettings('general')
        return
      }
      if (matchesShortcut(event, shortcuts?.sync) || event.key === 'F5') {
        event.preventDefault()
        void useApp.getState().syncAll()
        return
      }
      if (event.key === 'Escape') {
        if (useApp.getState().paletteOpen) {
          openPalette(false)
          return
        }
        if (composer) {
          useApp.getState().closeComposer()
          return
        }
        if (selectedMessage) closeMessage()
        return
      }
      if (editable) return
      const selectedForAction = selectedIds.length ? selectedIds : selectedMessage ? [selectedMessage.id] : []
      if (matchesShortcut(event, shortcuts?.archive) && selectedForAction.length) {
        event.preventDefault()
        void window.onemail.archiveMessages(selectedForAction).then(() => {
          closeMessage()
          void useApp.getState().loadMail()
        })
        return
      }
      if (matchesShortcut(event, shortcuts?.delete) && selectedForAction.length) {
        event.preventDefault()
        void window.onemail.deleteMessages(selectedForAction).then(() => {
          closeMessage()
          void useApp.getState().loadMail()
        })
        return
      }
      if (matchesShortcut(event, shortcuts?.star) && selectedForAction.length) {
        event.preventDefault()
        void window.onemail.setFlags(selectedForAction, { flagged: !selectedMessage?.starred }).then(() => void useApp.getState().loadMail())
        return
      }
      if (matchesShortcut(event, shortcuts?.unread) && selectedForAction.length) {
        event.preventDefault()
        void window.onemail.setFlags(selectedForAction, { seen: false }).then(() => void useApp.getState().loadMail())
        return
      }
      if (matchesShortcut(event, shortcuts?.reply) && selectedMessage) {
        event.preventDefault()
        void window.onemail.getMessage(selectedMessage.id).then((detail) => {
          openComposer({
            mode: 'reply',
            accountId: detail.accountId,
            to: [detail.from],
            subject: detail.subject.startsWith('Re:') ? detail.subject : `Re: ${detail.subject}`,
            text: `\n\n${detail.text.slice(0, 4000)}`,
            html: `<div><br></div><blockquote type="cite">${detail.text.slice(0, 4000).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')}</blockquote>`,
            inReplyTo: detail.messageId,
            references: [...detail.references, detail.messageId].filter(Boolean)
          })
        })
        return
      }
      if (matchesShortcut(event, shortcuts?.pin) && selectedForAction.length) {
        event.preventDefault()
        void window.onemail.pinMessages(selectedForAction, !selectedMessage?.pinned).then(() => void useApp.getState().loadMail())
        return
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        const ids = selectedIds.length ? selectedIds : selectedMessage ? [selectedMessage.id] : []
        if (ids.length) {
          event.preventDefault()
          void window.onemail.deleteMessages(ids).then(() => {
            closeMessage()
            void useApp.getState().loadMail()
          })
        }
      }
      if (event.key === 'j' || event.key === 'k') {
        const messages = useApp.getState().messages
        if (!messages.length) return
        const index = selectedMessage ? messages.findIndex((item) => item.id === selectedMessage.id) : -1
        const next = event.key === 'j' ? Math.min(messages.length - 1, index + 1) : Math.max(0, index - 1)
        if (messages[next]) void useApp.getState().openMessage(messages[next].id)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [openComposer, openSettings, openPalette, composer, selectedMessage, selectedIds, closeMessage, settings?.shortcuts])

  if (!ready) {
    return (
      <div className="app-shell">
        <TitleBar />
        <div style={{ flex: 1, display: 'grid', placeItems: 'center' }}>
          <div style={{ textAlign: 'center' }}>
            <div className="onboarding-logo"><BrandMark size={64} /></div>
            <div className="spinner" style={{ margin: '0 auto' }} />
          </div>
        </div>
      </div>
    )
  }

  const underlying = view === 'settings' ? 'mail' : view

  return (
    <div className="app-shell">
      <TitleBar overlay={view === 'mail'} />
      {dragOver ? <div className="drop-overlay"><div><b>松开以撰写邮件</b><span>文件会作为附件加入新邮件</span></div></div> : null}
      {locked ? <LockScreen onUnlock={() => setLocked(false)} /> : null}
      {view === 'add-account' ? (
        <AddAccount />
      ) : (
        <div className={cn('workspace', underlying !== 'mail' && 'no-sidebar', underlying === 'mail' && sidebarCollapsed && 'sidebar-collapsed')}>
          <Rail />
          {underlying === 'mail' && !sidebarCollapsed ? <Sidebar /> : null}
          {underlying === 'mail' ? <MailView /> : null}
          {underlying === 'contacts' ? <ContactsView /> : null}
          {underlying === 'calendar' ? <CalendarView /> : null}
          {underlying === 'notes' ? <NotesView /> : null}
          {underlying === 'ai-monitor' ? <AIMonitorView /> : null}
        </div>
      )}
      {view === 'settings' ? <SettingsModal /> : null}
      {composer ? <Composer /> : null}
      <CommandPalette />
      <AIPanel />
      <McpApprovalModal />
      <Toasts />
    </div>
  )
}
