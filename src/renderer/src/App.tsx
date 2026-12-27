import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from './store'
import { BrandMark } from './components/Brand'
import { TitleBar } from './components/TitleBar'
import { adjustments, studioProps } from './Studio'
import { ThemeLayer, applyThemeDocument, useThemePackage } from './themeEngine'
import { changeFlags, changePinned, moveOut, navigate, replyDraft, report } from './mailActions'
import { isSidebarCollapsed, visibleAccounts } from './store'
import { Sidebar } from './components/Sidebar'
import { AccountRail } from './components/AccountRail'
import { MailView } from './components/MailView'
import { Reader } from './components/Reader'
import { SettingsModal } from './components/Settings'
import { AddAccount } from './components/AddAccount'
import { CommandPalette } from './components/CommandPalette'
import { Composer } from './components/Composer'
import { Toasts } from './components/Toasts'
import { CalendarView } from './components/CalendarView'
import { AgentPanel } from './components/AgentPanel'
import { LockScreen } from './components/LockScreen'
import { McpApprovalModal } from './components/McpApprovalModal'
import { ContactsView } from './components/ContactsView'
import { PluginMarketView } from './components/PluginMarketView'
import { PluginHostView } from './components/PluginHostView'
import { TodayView } from './components/TodayView'
import { AttachmentCenterView } from './components/AttachmentCenterView'
import { OutboxView } from './components/OutboxView'
import { CleanupView } from './components/CleanupView'
import { cn, matchesShortcut } from './utils'
import type { DraftAttachment } from '../../shared/types'

export default function App() {
  const standaloneId = new URLSearchParams(window.location.search).get('conversation')
  const { t } = useTranslation()
  const ready = useApp((state) => state.ready)
  const view = useApp((state) => state.view)
  const settings = useApp((state) => state.settings)
  const composer = useApp((state) => state.composer)
  const init = useApp((state) => state.init)
  const setView = useApp((state) => state.setView)
  const openComposer = useApp((state) => state.openComposer)
  const openSettings = useApp((state) => state.openSettings)
  const settingsTab = useApp((state) => state.settingsTab)
  const openPalette = useApp((state) => state.openPalette)
  const selectedMessage = useApp((state) => state.selectedMessage)
  const selectedIds = useApp((state) => state.selectedIds)
  const sidebarCollapsed = useApp(isSidebarCollapsed)
  const assistantScope = useApp(state => state.assistantScope)
  const enabledIds = useApp(state => JSON.stringify(state.accounts.filter(a => a.enabled && !a.hidden).map(a => a.id)))
  const agentOpen = useApp((state) => state.aiOpen)
  const closeMessage = useApp((state) => state.closeMessage)
  const [locked, setLocked] = useState(false)
  const [systemDark, setSystemDark] = useState(window.matchMedia('(prefers-color-scheme: dark)').matches)
  const themePkg = useThemePackage(settings?.appearance.themePluginId)
  const themeMode: 'light' | 'dark' = settings
    ? (settings.appearance.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.appearance.theme)
    : 'light'
  useEffect(() => {
    applyThemeDocument(themePkg, Boolean(settings?.appearance.backgroundImage))
  }, [themePkg, settings?.appearance.backgroundImage])
  const contextKey = useApp(state => JSON.stringify([state.accountFilter,visibleAccounts(state).map(item => item.id)]))
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => setSystemDark(media.matches)
    media.addEventListener('change',update)
    return () => media.removeEventListener('change',update)
  }, [])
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
    const offPalette = window.onemail.onPalette(() => {
      if (!useApp.getState().settingsTab) openPalette(true)
    })
    const offAttach = window.onemail.onAttachFiles((attachments) => {
      const current=useApp.getState()
      if (current.composer) {
        if (attachments.length) window.dispatchEvent(new CustomEvent('onemail:append-files',{detail:attachments}))
      } else if (!visibleAccounts(current).length) current.openAccountForm('add')
      else openComposer({mode:'new',attachments})
    })
    const offAction=window.onemail.onMailAction(async (id,accountId,action)=>{
      const current=useApp.getState()
      if (current.composer || current.replyId && current.replyId!==id) {
        current.toast('info',t('work.draftOpen'))
        return
      }
      if (!visibleAccounts(current).some(account=>account.id===accountId)) current.setAccountFilter(accountId)
      if (action==='archive') return moveOut([id],'archive')
      if (action==='later') return moveOut([id],'snooze',Date.now()+3600000)
      await current.openMessage(id)
      if (action==='reply' && useApp.getState().selectedMessage?.id===id) useApp.setState({replyId:id})
    })
    return () => {
      offMessage()
      offSync()
      offPalette()
      offAttach()
      offAction()
    }
  }, [openPalette,openComposer,t])

  useEffect(() => {
    let clearTimer: number | undefined
    const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files')
    const scheduleClear = () => {
      window.clearTimeout(clearTimer)
      clearTimer = window.setTimeout(() => setDragOver(false), 900)
    }
    const drag = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      if (useApp.getState().settingsTab) return
      setDragOver(true)
      scheduleClear()
    }
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      window.clearTimeout(clearTimer)
      setDragOver(false)
      if (useApp.getState().settingsTab) return
      const files = [...(event.dataTransfer?.files ?? [])]
      const attachments: DraftAttachment[] = files.map((file) => {
        const path = window.onemail.filePath(file)
        return {
          id: crypto.randomUUID(),
          filename: file.name,
          contentType: file.type || 'application/octet-stream',
          size: file.size,
          path: path ?? ''
        }
      }).filter((attachment) => attachment.path)
      if (!attachments.length) return
      if (useApp.getState().composer) window.dispatchEvent(new CustomEvent('onemail:append-files',{detail:attachments}))
      else openComposer({ mode: 'new', attachments })
    }
    const leave = (event: DragEvent) => {
      if (event.relatedTarget) return
      window.clearTimeout(clearTimer)
      setDragOver(false)
    }
    const clear = () => {
      window.clearTimeout(clearTimer)
      setDragOver(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clear()
    }
    window.addEventListener('dragover', drag)
    window.addEventListener('drop', drop)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragend', clear)
    window.addEventListener('blur', clear)
    window.addEventListener('mouseup', clear)
    window.addEventListener('keydown', escape)
    return () => {
      window.clearTimeout(clearTimer)
      window.removeEventListener('dragover', drag)
      window.removeEventListener('drop', drop)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragend', clear)
      window.removeEventListener('blur', clear)
      window.removeEventListener('mouseup', clear)
      window.removeEventListener('keydown', escape)
    }
  }, [openComposer])

  useEffect(() => {
    if (!settings) return
    const effective = settings.appearance.theme === 'system'
      ? (systemDark ? 'dark' : 'light')
      : settings.appearance.theme
    document.documentElement.dataset.theme = effective
    document.documentElement.dataset.style = settings.appearance.themePluginId ? 'mist' : settings.appearance.desktopStyle ?? 'mist'
    document.documentElement.style.setProperty('--accent', settings.appearance.accent)
    document.documentElement.style.setProperty('--reading-size', `${settings.reading.textSize}px`)
    document.documentElement.style.setProperty('--sidebar-width', `${settings.appearance.sidebarWidth}px`)
    document.documentElement.style.setProperty('--ui-scale', `${(settings.appearance.fontScale ?? 100) / 100}`)
    document.documentElement.style.setProperty('--corner-base', `${settings.appearance.corners ?? 10}px`)
    document.documentElement.dataset.motion = settings.appearance.reducedMotion ? 'reduced' : 'full'
    document.documentElement.dataset.listmode = adjustments(settings.appearance)?.rows ? (adjustments(settings.appearance)?.rows === 'line' ? 'single' : 'comfortable') : settings.appearance.messageList || 'comfortable'
    document.documentElement.dataset.density = adjustments(settings.appearance)?.rows ? 'standard' : settings.appearance.density
    document.documentElement.style.colorScheme = effective
    window.dispatchEvent(new Event('onemail:theme'))
  }, [settings,systemDark])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || locked) return
      const target = event.target as HTMLElement | null
      const state = useApp.getState()
      const shortcuts = settings?.shortcuts
      if (state.mcpApproval || state.composer || document.querySelector('.context-menu,.prompt-dialog,.file-preview,dialog[open],:popover-open,.task-peek')) return
      if (state.paletteOpen || state.settingsTab || state.view === 'add-account') return
      if (event.key === 'Escape') {
        if (state.view === 'assistant') { void state.activateTab(state.activeTabId); return }
        if (state.replyId) useApp.setState({replyId:''})
        else if (state.aiOpen) state.setAiOpen(false)
        else if (state.selectedIds.length) state.setSelectedIds([])
        else if (state.view === 'mail') closeMessage()
        else setView('mail')
        return
      }
      if (matchesShortcut(event,shortcuts?.search)) {
        event.preventDefault()
        openPalette(true)
        return
      }
      if (event.ctrlKey || event.metaKey) {
        if (event.key.toLowerCase() === 't') {
          event.preventDefault()
          if (event.shiftKey) state.reopenTab()
          else state.newTab()
          return
        }
        if (event.key.toLowerCase() === 'w') {
          event.preventDefault()
          if (state.view === 'assistant') state.closeAssistant()
          else state.closeTab(state.activeTabId)
          return
        }
        if (event.key === 'Tab') {
          event.preventDefault()
          const end = state.tabs[event.shiftKey ? 0 : state.tabs.length - 1]
          if (state.view === 'assistant') void state.activateTab(state.tabs[event.shiftKey ? state.tabs.length - 1 : 0].id)
          else if (state.assistantScope !== null && state.activeTabId === end?.id) state.setView('assistant')
          else state.cycleTab(event.shiftKey ? -1 : 1)
          return
        }
        if (/^[1-9]$/.test(event.key) && state.tabs.length) {
          event.preventDefault()
          const index = event.key === '9' ? state.tabs.length - 1 : Math.min(state.tabs.length - 1, Number(event.key) - 1)
          void state.activateTab(state.tabs[index].id)
          return
        }
      }
      if (event.key === 'F6') {
        event.preventDefault()
        const regions = [...document.querySelectorAll<HTMLElement>('.inbox-nav,.list-scroll,.reader-scroll')]
        const current = regions.findIndex(region => region.contains(document.activeElement))
        const next = regions[(current + (event.shiftKey ? -1 : 1) + regions.length) % regions.length] || regions[0]
        next?.focus()
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !target?.matches('input,textarea,select,[contenteditable=true]')) {
        if (state.lastUndo) {
          event.preventDefault()
          state.undoLast()
        }
        return
      }
      if (target?.matches('input,textarea,select') || target?.isContentEditable) return
      const matches = (command:string) => matchesShortcut(event,shortcuts?.[command])
      const ids = selectedIds.length ? selectedIds : selectedMessage ? [selectedMessage.id] : []
      if (matches('compose')) openComposer({mode:'new'})
      else if (matches('settings')) openSettings('general')
      else if (matches('sync')) void state.syncAll()
      else if (state.view !== 'mail') return
      else if (matches('archive') && ids.length) moveOut(ids,'archive')
      else if (matches('delete') && ids.length) moveOut(ids,'delete')
      else if (matches('spam') && ids.length) moveOut(ids,'spam')
      else if (matches('star') && ids.length) void changeFlags(ids,{flagged:!selectedMessage?.starred}).catch(report)
      else if (matches('unread') && ids.length) void changeFlags(ids,{seen:false}).catch(report)
      else if (matches('pin') && ids.length) void changePinned(ids,!selectedMessage?.pinned).catch(report)
      else if (matches('reply') && selectedMessage) useApp.getState().startReply(selectedMessage.id)
      else if (matches('replyAll') && selectedMessage) openComposer(replyDraft(selectedMessage,'replyAll'))
      else if (matches('forward') && selectedMessage) openComposer(replyDraft(selectedMessage,'forward'))
      else if (!event.ctrlKey && !event.altKey && ['j','k'].includes(event.key)) navigate(event.key === 'j' ? 1 : -1)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [openComposer, openSettings, openPalette, composer, selectedMessage, selectedIds, closeMessage, settings?.shortcuts, locked, setView])

  if (!ready) {
    return (
      <div className="app-shell" {...studioProps(settings?.appearance,themeMode)}>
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

  if (standaloneId) return <StandaloneConversation messageId={standaloneId} />

  const railApp = ['assistant', 'calendar', 'plugins', 'plugin'].includes(view)

  return (
    <div className="app-shell" {...studioProps(settings?.appearance,themeMode)}>
      <ThemeLayer pkg={themePkg} mode={themeMode} backgroundImage={themePkg ? undefined : settings?.appearance.backgroundImage} />
      <TitleBar />
      {dragOver ? <div className="drop-overlay"><div><b>{t('common.app.dropTitle')}</b><span>{t('common.app.dropHint')}</span></div></div> : null}
      {locked ? <LockScreen onUnlock={() => setLocked(false)} /> : null}
      {view === 'add-account' ? (
        <AddAccount />
      ) : (
        <div className={cn(
          'workspace',
          sidebarCollapsed && 'sidebar-collapsed',
          railApp && 'app-content-mode'
        )}>
          <AccountRail />
          {!railApp ? <Sidebar /> : null}
          {view === 'mail' ? <MailView /> : null}
          {view === 'today' ? <TodayView /> : null}
          {view === 'attachments' ? <AttachmentCenterView /> : null}
          {view === 'outbox' ? <OutboxView /> : null}
          {view === 'cleanup' ? <CleanupView /> : null}
          {view === 'contacts' ? <ContactsView /> : null}
          {assistantScope !== null && <AgentPanel key={JSON.stringify([assistantScope,enabledIds])} workspaceScope={assistantScope} />}
          {view === 'calendar' ? <CalendarView /> : null}
          {view === 'plugins' ? <PluginMarketView /> : null}
          {view === 'plugin' ? <PluginHostView /> : null}
        </div>
      )}
      {agentOpen ? <AgentPanel key={contextKey} /> : null}
      {settingsTab ? <SettingsModal tab={settingsTab} /> : null}
      {composer ? <Composer key={composer.id} /> : null}
      <CommandPalette />
      <McpApprovalModal />
      <Toasts />
    </div>
  )
}

function StandaloneConversation({ messageId }: { messageId: string }) {
  const { t } = useTranslation()
  const ready = useApp(state => state.ready)
  const message = useApp(state => state.selectedMessage)
  const loading = useApp(state => state.loadingMessage)
  const composer = useApp(state => state.composer)
  useEffect(() => {
    if (!ready) return
    const state = useApp.getState()
    if (state.selectedMessage?.id !== messageId) void state.openMessage(messageId)
  }, [ready, messageId])
  return <div className="app-shell standalone-shell">
    <TitleBar />
    <div className="standalone-content">
      {!ready || loading || !message || message.id !== messageId ? <div className="reader-placeholder"><span className="spinner"/><span>{t('mail.list.row.opening')}</span></div>
        : <Reader message={message} loading={false}
          onClose={() => window.onemail.close()}
          onArchive={() => moveOut([message.id], 'archive')}
          onDelete={() => moveOut([message.id], 'delete')}
          onCompose={draft => useApp.getState().openComposer(draft)}
          toast={(kind, text) => useApp.getState().toast(kind, text)}
          onMore={(x, y) => document.dispatchEvent(new CustomEvent('onemail:standalone-more', { detail: { x, y } }))}
          onPrev={() => navigate(-1)} onNext={() => navigate(1)}
        />}
    </div>
    {composer ? <Composer key={composer.id} /> : null}
    <CommandPalette />
    <McpApprovalModal />
    <Toasts />
  </div>
}
