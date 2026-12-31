import { PostScene } from '../PostScene'
import { adjustments } from '../Studio'
import gemini from '../assets/ai/gemini.svg'
import { Archive, Clock3, Copy, ListFilter, MailOpen, MoreHorizontal, Paperclip, PanelLeftClose, PanelLeftOpen, Pin, RefreshCw, Search, Star, Trash2, X, TriangleAlert, Inbox, ChevronDown } from 'lucide-react'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MailCategory, MessageSummary } from '../../../shared/types'
import i18n from '../i18n'
import { openMessageAttachment } from '../attachmentActions'
import { isSidebarCollapsed, useApp, positionKey, visibleAccounts } from '../store'
import { changeFlags, changePinned, copyOut, dragType, moveOut, report, visibleRows, replyDraft } from '../mailActions'
import { Avatar } from './Avatar'
import { MailContextMenu, type MailContextAction } from './MailContextMenu'
import { SenderContextMenu, type SenderMenuTarget } from './SenderContextMenu'
import { Composer } from './Composer'
import { confirmAction } from './PromptDialog'
import type { Draft } from '../../../shared/types'
import { Reader } from './Reader'
import { SearchFilters } from './SearchFilters'
import { addressLine, cn, displayCategory, displayLabel, formatFullDate, formatMessageDate } from '../utils'
import { coreInfo, displayAmount } from '../../../shared/mailInfo'
import { redactCodes } from '../../../shared/mailTasks'
import { startOfDay, startOfWeek, startOfMonth, subDays, subMonths, subWeeks } from 'date-fns'

type DateGroupKey = 'today' | 'yesterday' | 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth' | 'earlier'
function dateGroupKey(timestamp: number): DateGroupKey {
  const now = new Date()
  const date = startOfDay(new Date(timestamp))
  if (date.getTime() >= startOfDay(now).getTime()) return 'today'
  if (date.getTime() >= startOfDay(subDays(now, 1)).getTime()) return 'yesterday'
  if (date.getTime() >= startOfWeek(now, { weekStartsOn: 1 }).getTime()) return 'thisWeek'
  if (date.getTime() >= startOfWeek(subWeeks(now, 1), { weekStartsOn: 1 }).getTime()) return 'lastWeek'
  if (date.getTime() >= startOfMonth(now).getTime()) return 'thisMonth'
  if (date.getTime() >= startOfMonth(subMonths(now, 1)).getTime()) return 'lastMonth'
  return 'earlier'
}

function Highlight({ text, query }: { text: string; query?: string }) {
  const needle = query?.replace(/\b(?:from|to|subject|label|has|is|after|before):("[^"]+"|\S+)/gi, '').trim()
  if (!needle) return <>{text}</>
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = text.split(new RegExp(`(${escaped})`, 'ig'))
  return <>{parts.map((part, index) => part.toLowerCase() === needle.toLowerCase()
    ? <mark key={index}>{part}</mark>
    : part)}</>
}

function titleForScope(): string {
  const { scope, accountFilter } = useApp.getState()
  if (scope.kind === 'unified') {
    const variant = accountFilter ? 'base' : 'all'
    return i18n.t(`mail.list.scope.${variant}.${scope.unified}`)
  }
  if (scope.kind === 'account') {
    const account = useApp.getState().accounts.find((item) => item.id === scope.accountId)
    return account?.email ?? i18n.t('mail.list.scope.account')
  }
  if (scope.kind === 'folder') return scope.name
  if (scope.kind === 'label') return displayLabel(scope.label)
  if (scope.kind === 'category') return displayCategory(scope.category)
  if (scope.kind === 'starred') return i18n.t('mail.list.scope.starred')
  if (scope.kind === 'needsReply') return i18n.t('mail.list.scope.needsReply')
  if (scope.kind === 'action') return i18n.t('mail.list.scope.action')
  if (scope.kind === 'waiting') return i18n.t('mail.list.scope.waiting')
  if (scope.kind === 'snoozed') return i18n.t('mail.list.scope.snoozed')
  if (scope.kind === 'important') return i18n.t('mail.list.scope.important')
  if (scope.kind === 'vip') return i18n.t('mail.list.scope.vip')
  return scope.kind === 'search'
    ? i18n.t('mail.list.scope.search', { text: scope.text })
    : i18n.t('mail.list.scope.mail')
}
export function MailView() {
  const { t } = useTranslation()
  const state = useApp()
  const sidebarCollapsed = isSidebarCollapsed(state)
  const {scope,accounts,messages,selectedMessage,loadingMessages,loadingMore,hasMore,loadingMessage,
    selectedIds,settings,openMessage,loadMoreMail,closeMessage,syncAll,openComposer,openAccountForm,
    toggleSelected,setSelectedIds,toast,category,onlyUnread,counts,activeTabId} = state
  const [context,setContext] = useState<{x:number;y:number;id:string}|null>(null)
  const [senderContext,setSenderContext] = useState<SenderMenuTarget|null>(null)
  const [toolbarMenu,setToolbarMenu] = useState(false)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const [remoteBusy,setRemoteBusy] = useState(false)
  const [collapsedGroups,setCollapsedGroups] = useState<Set<DateGroupKey>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem('onemail.collapsedGroups') || '[]') as DateGroupKey[]) } catch { return new Set() }
  })
  const [listWidth,setListWidth] = useState(settings?.appearance.listWidth ?? 320)
  const [scrollTop,setScrollTop] = useState(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const scrollSaveTimer = useRef<number | undefined>(undefined)
  const pendingScroll = useRef<{ tabId: string; top: number } | undefined>(undefined)
  const autoSelectedKey = useRef('')
  const key = positionKey(state)
  const rows = useMemo(visibleRows,[messages,state.hiddenIds,settings?.reading.conversationView])
  const title = titleForScope()
  const activeDraft = scope.kind === 'unified' && scope.unified === 'drafts'
  const [inlineDraft,setInlineDraft] = useState<Draft>()
  const [draftMenu,setDraftMenu] = useState<{item:MessageSummary;x:number;y:number}>()
  const request = useRef(0)
  const discarding = useRef(new Set<string>()).current
  useLayoutEffect(()=>{
    setInlineDraft(undefined)
    setDraftMenu(undefined)
    return ()=>{request.current++}
  },[key,activeTabId])
  const openRow = async (item:MessageSummary) => {
    const ticket = ++request.current
    if (!item.localDraftId) {
      setInlineDraft(undefined)
      return openMessage(item.id)
    }
    const draft = (await window.onemail.listDrafts()).find(d=>d.id===item.localDraftId)
    if (ticket!==request.current || !draft || discarding.has(item.localDraftId)) return
    closeMessage()
    setInlineDraft(draft)
  }
  const removeDrafts = async (ids:string[]) => {
    if (!await confirmAction(t('compose.draft.discardConfirm')+' ('+ids.length+')')) return
    request.current++
    const local = ids.filter(id=>id.startsWith('draft:')).map(id=>id.slice(6))
    const remote = ids.filter(id=>!id.startsWith('draft:'))
    local.forEach(id=>discarding.add(id))
    try {
      for (const id of local) {
        await window.onemail.deleteDraft(id)
        setInlineDraft(current=>current?.id===id ? undefined : current)
      }
      if (remote.length) moveOut(remote,'delete')
    } finally {
      setSelectedIds([])
      await useApp.getState().loadMail()
      local.forEach(id=>discarding.delete(id))
    }
  }
  const index = rows.findIndex(item => inlineDraft ? item.localDraftId===inlineDraft.id : item.id === selectedMessage?.id)
  const visible = visibleAccounts(state)
  const failingAccount = visible.find(account => account.lastError)
  const density = settings?.appearance.density
  const studio = adjustments(settings?.appearance)
  const singleMode = studio?.rows ? studio.rows === 'line' : settings?.appearance.messageList === 'single'
  const rowHeight = singleMode ? 46 : studio?.rows ? (studio.rows === 'cards' ? 96 : 84) : density === 'compact' ? 60 : density === 'comfortable' ? 98 : 78
  const readingPane = inlineDraft ? "right" : studio?.pane ?? settings?.appearance.readingPane
  const bulkIds = selectedIds.length ? selectedIds : selectedMessage ? [selectedMessage.id] : []
  useEffect(() => { setListWidth(settings?.appearance.listWidth || 320) },[settings?.appearance.listWidth])
  useEffect(() => {
    if (!toolbarMenu) return
    const focusTimer = window.setTimeout(() => toolbarRef.current?.querySelector<HTMLButtonElement>('button')?.focus(), 0)
    const close = () => setToolbarMenu(false)
    window.addEventListener('click',close)
    return () => { window.clearTimeout(focusTimer); window.removeEventListener('click',close) }
  },[toolbarMenu])
  useLayoutEffect(() => {
    autoSelectedKey.current = ''
    setContext(null)
  },[key, activeTabId])
  useLayoutEffect(() => {
    const node = scrollRef.current
    if (!node || !rows.length) return
    const saved = useApp.getState().tabs.find(tab => tab.id === activeTabId)?.listScrollTop ?? 0
    const max = Math.max(0, node.scrollHeight - node.clientHeight)
    const next = Math.min(saved, max)
    node.scrollTop = next
    setScrollTop(next)
  }, [key, activeTabId, rows.length > 0])
  useEffect(() => () => {
    if (scrollSaveTimer.current) window.clearTimeout(scrollSaveTimer.current)
    const pending = pendingScroll.current
    if (pending) useApp.getState().updateTab(pending.tabId, { listScrollTop: pending.top })
  }, [])
  useEffect(() => {
    if (selectedMessage || loadingMessage || loadingMessages || !rows.length || autoSelectedKey.current === key ||
        readingPane === 'off' || window.innerWidth < 840 || (scope.kind === 'unified' && scope.unified === 'drafts')) return
    autoSelectedKey.current = key
    const saved = scope.kind === 'search' ? null : localStorage.getItem(key)
    const first = saved ? rows.find(mail => mail.id === saved) : undefined
    void openMessage(first?.id ?? rows[0].id,true)
  },[rows,key,loadingMessages,loadingMessage,readingPane,selectedMessage,scope,openMessage])
  const persistAppearance = (patch: Partial<NonNullable<typeof settings>['appearance']>) => {
    const current = useApp.getState().settings
    if (!current) return
    const next = { ...current, appearance: { ...current.appearance, ...patch } }
    useApp.getState().setSettings(next)
    void window.onemail.saveSettings(next)
  }

  const startColumnResize = (event: React.PointerEvent, kind: 'sidebar' | 'list') => {
    event.preventDefault()
    const startX = event.clientX
    const sidebar = document.querySelector('.sidebar') as HTMLElement | null
    const startWidth = kind === 'sidebar'
      ? sidebar?.getBoundingClientRect().width ?? 252
      : listWidth
    let width = startWidth
    document.body.classList.add('resizing-columns')
    const move = (moveEvent: PointerEvent) => {
      width = kind === 'sidebar'
        ? Math.min(440, Math.max(200, startWidth + moveEvent.clientX - startX))
        : Math.min(620, Math.max(230, startWidth + moveEvent.clientX - startX))
      if (kind === 'sidebar') {
        document.documentElement.style.setProperty('--sidebar-width', `${width}px`)
      } else {
        setListWidth(width)
      }
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      document.body.classList.remove('resizing-columns')
      persistAppearance(kind === 'sidebar' ? { sidebarWidth: Math.round(width) } : { listWidth: Math.round(width) })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up, { once: true })
  }

  const toggleDateGroup = (group: DateGroupKey) => {
    setCollapsedGroups(current => {
      const next = new Set(current)
      if (next.has(group)) next.delete(group)
      else next.add(group)
      localStorage.setItem('onemail.collapsedGroups', JSON.stringify([...next]))
      return next
    })
  }

  const searchServers = async () => {
    if (scope.kind !== 'search' || !scope.text.trim() || remoteBusy) return
    setRemoteBusy(true)
    const results = await Promise.allSettled(visible.map(account => window.onemail.searchRemote(account.id, scope.text)))
    const incoming = results.flatMap(result => result.status === 'fulfilled' ? result.value : [])
    const failed = results.filter((result, index) => result.status === 'rejected' || visible[index]?.lastError).length
    const merged = [...new Map([...messages, ...incoming].map(item => [item.id, item])).values()]
      .sort((a, b) => Number(state.newestFirst ? b.date - a.date : a.date - b.date))
    useApp.setState({ messages: merged, hasMore: false })
    setRemoteBusy(false)
    toast(incoming.length ? 'success' : 'info', t('mail.list.serverSearch.result', { count: incoming.length, failed }))
  }

  const handleContextAction = async (action: MailContextAction) => {
    if (!context) return
    const message = messages.find((item) => item.id === context.id) ?? selectedMessage
    if (!message) return
    const ids = selectedIds.includes(message.id) ? selectedIds : [message.id]
    if (action.type === 'copy' && typeof action.value === 'string') {
      await copyOut(ids, action.value)
      return
    } else if (action.type === 'archive' || action.type === 'delete' || action.type === 'spam' || action.type === 'move') {
      moveOut(ids,action.type,action.value)
      return
    } else if (action.type === 'unread' || action.type === 'read') {
      return await changeFlags(ids,{seen:action.type === 'read'})
    } else if (action.type === 'star') {
      return await changeFlags(ids,{flagged:!message.starred})
    } else if (action.type === 'pin') {
      await changePinned(ids,!message.pinned)
    } else if (action.type === 'label' && typeof action.value === 'string') {
      const has = message.labels.includes(action.value)
      const next = has
        ? message.labels.filter((label) => label !== action.value)
        : [...message.labels, action.value]
      await window.onemail.setLabels(ids, [action.value], !has)
      useApp.setState((state) => ({
        selectedMessage: state.selectedMessage?.id === message.id
          ? { ...state.selectedMessage, labels: next }
          : state.selectedMessage,
        messages: state.messages.map((item) => item.id === message.id ? { ...item, labels: next } : item)
      }))
      state.toast('info', t('common.action.updated', { count: ids.length }), () => {
        void window.onemail.setLabels(ids, [action.value as string], has).then(() => useApp.getState().loadMail()).catch(report)
      })
    } else if (action.type === 'category' && typeof action.value === 'string') {
      await window.onemail.setMessageCategory(ids, action.value as MailCategory)
      toast('success', t('mail.toast.categoryUpdated'))
    } else if (action.type === 'snooze' && typeof action.value === 'number') {
      moveOut(ids,'snooze',Date.now()+action.value)
      return
    } else if (action.type === 'vip') {
      const contacts = await window.onemail.listContacts()
      if (!contacts.some((contact) => contact.email.toLowerCase() === message.from.email.toLowerCase())) {
        await window.onemail.saveContact({
          id: crypto.randomUUID(),
          name: message.from.name,
          email: message.from.email,
          vip: true,
          blocked: false,
          messageCount: 1
        })
        toast('success', t('mail.toast.vipMarked'))
      }
    } else if (action.type === 'block') {
      const contacts = await window.onemail.listContacts()
      const existing = contacts.find((contact) => contact.email.toLowerCase() === message.from.email.toLowerCase())
      await window.onemail.saveContact({
        id: existing?.id ?? crypto.randomUUID(),
        name: message.from.name,
        email: message.from.email,
        vip: false,
        blocked: true,
        messageCount: existing?.messageCount ?? 1
      })
      await window.onemail.spamMessages(ids)
      closeMessage()
      toast('success', t('mail.toast.blocked'))
    } else if (action.type === 'copyMarkdown') {
      const detail = await window.onemail.getMessage(message.id)
      const markdown = `# ${detail.subject || t('mail.common.noSubject')}\n\n${t('mail.list.markdown.from')} ${addressLine(detail.from)}  \n${t('mail.list.markdown.to')} ${detail.to.map(addressLine).join(', ')}  \n${t('mail.list.markdown.date')} ${formatFullDate(detail.date)}\n\n${detail.text}`
      await navigator.clipboard.writeText(markdown)
      toast('success', t('mail.toast.copiedMarkdown'))
      return
    } else if (action.type === 'eml') {
      try {
        const file = await window.onemail.saveEml(message.id)
        if (file) toast('success', t('mail.toast.exported', { file }))
      } catch (error) {
        toast('error', error instanceof Error ? error.message : String(error))
      }
      return
    } else if (action.type === 'forwardAttachment') {
      try {
        const attachments = await window.onemail.forwardAsAttachments(ids)
        openComposer({
          mode: 'new', accountId: message.accountId, from: accounts.find(item => item.id === message.accountId)?.email,
          subject: `Fwd: ${message.subject}`.slice(0, 180), text: '', html: '',
          attachments
        })
      } catch (error) {
        toast('error', error instanceof Error ? error.message : String(error))
      }
      return
    } else if (action.type === 'ruleFrom') {
      localStorage.setItem('onemail.pendingRule', JSON.stringify({
        accountId: message.accountId,
        from: message.from.email,
        subject: message.subject,
        label: message.labels[0]
      }))
      state.openSettings('rules')
      return
    } else if (action.type === 'createEvent') {
      const detail = await window.onemail.getMessage(message.id).catch(() => undefined)
      const start = new Date(message.date + 60 * 60 * 1000)
      start.setMinutes(0, 0, 0)
      start.setHours(Math.max(9, start.getHours()))
      if (start.getTime() <= Date.now()) {
        start.setDate(start.getDate() + 1)
        start.setHours(9, 0, 0, 0)
      }
      const event = await window.onemail.saveEvent({
        id: crypto.randomUUID(), accountId: message.accountId, calendarName: t('workspace.calendar.defaultCalendar'),
        color: accounts.find(item => item.id === message.accountId)?.color || '#4b6bfb', title: message.subject || t('mail.common.noSubject'),
        notes: detail?.text?.slice(0, 4000) || message.snippet,
        start: start.getTime(), end: start.getTime() + 3600000, allDay: false,
        attendees: [message.from, ...message.to].filter((person, index, all) =>
          person.email && all.findIndex(other => other.email.toLowerCase() === person.email.toLowerCase()) === index),
        organizer: message.from, invitationMessageId: message.id, status: 'confirmed'
      })
      toast('success', t('mail.list.eventCreated', { title: event.title }))
      return
    } else if (action.type === 'newTab') {
      await state.openInNewTab(message.id, true)
      return
    } else if (action.type === 'unsubscribe') {
      const result = await window.onemail.unsubscribe(message.id)
      toast(result.ok ? 'success' : 'error', result.message)
      return
    } else if (action.type === 'reply' || action.type === 'replyAll') {
      const detail = await window.onemail.getMessage(message.id)
      openComposer(replyDraft(detail,action.type))
      return
    }
    await useApp.getState().loadMail()
  }

  const inboxLike = (scope.kind === 'unified' && scope.unified === 'inbox')
    || scope.kind === 'account'
    || (scope.kind === 'folder' && (scope.name === '收件箱' || scope.name.toLowerCase() === 'inbox'))

  const contextMessage = messages.find(item => item.id === context?.id) ?? selectedMessage
  const busy = state.syncStatus.some(item => ['connecting','syncing'].includes(item.state))
  const selected = new Set(selectedIds)
  const multiAccount = new Set(messages.filter(item => selected.has(item.id)).map(item => item.accountId)).size > 1
  const openContext = (id:string,x:number,y:number) => {
    if (!selected.has(id)) setSelectedIds([])
    setSenderContext(null)
    setContext({id,x,y})
  }
  const openSenderContext = (target: { name: string; email: string }, accountId: string, x: number, y: number) => {
    setContext(null)
    setSenderContext({ name: target.name, email: target.email, accountId, x, y })
  }
  const selectRow = (event:React.MouseEvent,mail:MessageSummary,rowIndex:number) => {
    if (event.ctrlKey || event.metaKey) return toggleSelected(mail.id,true)
    if (event.shiftKey && index >= 0) {
      setSelectedIds(rows.slice(Math.min(rowIndex,index),Math.max(rowIndex,index)+1).map(item => item.id))
      return
    }
    void openRow(mail).catch(report)
  }
  const autoReplyAccounts = visible.filter(account => {
    const status = settings?.autoReplies?.[account.id]?.status
    return status === 'alwaysEnabled' || status === 'scheduled'
  })
  const groupedRows = useMemo(() => {
    if (scope.kind === 'search') return [{ key: '' as const, items: rows }]
    const groups = new Map<DateGroupKey, MessageSummary[]>()
    for (const item of rows) {
      const group = dateGroupKey(item.date)
      const bucket = groups.get(group)
      if (bucket) bucket.push(item)
      else groups.set(group, [item])
    }
    return [...groups].map(([group, items]) => ({ key: group, items }))
  }, [rows, scope.kind])
  const flowItems = useMemo(() => {
    let offset = 0
    const output: ({ type: 'header'; key: string; groupKey: DateGroupKey; count: number; offset: number; height: 28 } |
      { type: 'mail'; key: string; item: MessageSummary; offset: number; height: number })[] = []
    for (const group of groupedRows) {
      if (group.key) {
        output.push({ type: 'header', key: `group:${group.key}`, groupKey: group.key as DateGroupKey, count: group.items.length, offset, height: 28 })
        offset += 28
      }
      if (group.key && collapsedGroups.has(group.key as DateGroupKey)) continue
      for (const item of group.items) {
        output.push({ type: 'mail', key: item.id, item, offset, height: rowHeight })
        offset += rowHeight
      }
    }
    const mails = output.filter(entry => entry.type === 'mail')
    return { output, total: offset, mails, positions: new Map(mails.map((entry,i) => [entry.key,i])) }
  }, [groupedRows, collapsedGroups, rowHeight])
  const pendingFocus = useRef<string | null>(null)
  const reveal = (entry: typeof flowItems.mails[number]) => {
    const node = scrollRef.current
    if (!node) return
    const bottom = entry.offset + entry.height
    if (entry.offset < node.scrollTop) node.scrollTop = entry.offset
    else if (bottom > node.scrollTop + node.clientHeight) node.scrollTop = bottom - node.clientHeight
    setScrollTop(node.scrollTop)
  }
  useLayoutEffect(() => {
    const pos = selectedMessage && flowItems.positions.get(selectedMessage.id)
    if (pos != null) reveal(flowItems.mails[pos])
  }, [selectedMessage?.id, rowHeight])
  useLayoutEffect(() => {
    const id = pendingFocus.current
    if (!id) return
    pendingFocus.current = null
    scrollRef.current?.querySelector<HTMLElement>(`[data-mail="${CSS.escape(id)}"]`)?.focus({preventScroll:true})
  })
  const visibleFlow = flowItems.output.filter(entry =>
    entry.offset + entry.height >= scrollTop - 300 && entry.offset <= scrollTop + window.innerHeight + 500)
  const flowStart = visibleFlow[0]?.offset ?? 0
  const flowEnd = visibleFlow.length ? visibleFlow[visibleFlow.length - 1].offset + visibleFlow[visibleFlow.length - 1].height : 0
  return <div className="content mail-content">
    {!sidebarCollapsed && <div className="column-resizer sidebar-resizer" onPointerDown={event => startColumnResize(event,'sidebar')}/>}
    <div className={cn('mail-body',!inlineDraft && !selectedMessage && 'no-reader',state.aiOpen && 'agent-collapsed',`pane-${readingPane}`)}
      style={{'--list-width':`${listWidth}px`,'--mail-height':`${rowHeight}px`} as React.CSSProperties}>
      <section className="list-pane">
        <div className="list-header">
          <button className="icon-button sidebar-toggle" title={sidebarCollapsed ? t('common.titlebar.showSidebar') : t('common.titlebar.hideSidebar')}
            aria-pressed={!sidebarCollapsed} onClick={state.toggleSidebar}>
            {sidebarCollapsed ? <PanelLeftOpen size={17}/> : <PanelLeftClose size={17}/>}
          </button>
          <div className="list-search-box">
            <button className="global-search" onClick={() => state.openPalette(true)} title={t('common.titlebar.searchPlaceholder')}>
              <Search size={16} /><span>{scope.kind === 'search' && scope.text ? scope.text : t('common.titlebar.searchMail')}</span>
              <kbd>{state.settings?.shortcuts.search}</kbd>
            </button>
            <button className={cn('icon-button list-filter-button',onlyUnread && 'active')} title={t('mail.list.toolbar.onlyUnread')} aria-pressed={onlyUnread}
              onClick={() => state.filter(category,!onlyUnread)}><ListFilter size={15}/></button>
          </div>
          <button className="icon-button" title={t('mail.list.toolbar.sync')} disabled={busy} onClick={() => void syncAll(state.accountFilter || undefined)}>
            <RefreshCw size={15} className={busy ? 'spin':''}/>
          </button>
          <button className="icon-button" title={t('mail.list.toolbar.moreActions')} onClick={event => {event.stopPropagation(); setToolbarMenu(!toolbarMenu)}}><MoreHorizontal size={17}/></button>
          <h2 className="sr-only" title={title}>{title}</h2>
          {toolbarMenu && <div className="toolbar-menu" ref={toolbarRef} role="menu" onKeyDown={event => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Escape'].includes(event.key)) return
            event.preventDefault()
            event.stopPropagation()
            if (event.key === 'Escape') { setToolbarMenu(false); return }
            const options = [...(toolbarRef.current?.querySelectorAll<HTMLButtonElement>('button') || [])]
            if (!options.length) return
            const index = options.indexOf(document.activeElement as HTMLButtonElement)
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
              : event.key === 'ArrowDown' ? (index + 1 + options.length) % options.length : (index - 1 + options.length) % options.length
            options[next]?.focus()
          }}>
            <button onClick={() => { state.setNewestFirst(!state.newestFirst); setToolbarMenu(false) }}>
              {state.newestFirst ? t('mail.list.toolbar.oldestFirst') : t('mail.list.toolbar.newestFirst')}
            </button>
            <button onClick={() => setSelectedIds(rows.map(item => item.id))}>{t('mail.list.toolbar.selectLoaded')}</button>
            <button onClick={() => void changeFlags(rows.filter(item => item.unread).map(item => item.id),{seen:true}).catch(report)}>{t('mail.list.toolbar.markLoadedRead')}</button>
            <button onClick={() => void syncAll()}>{t('mail.list.toolbar.syncAllAccounts')}</button>
            <button onClick={() => state.openSettings('appearance')}>{t('mail.list.toolbar.listReadingSettings')}</button>
          </div>}
        </div>
        {!selectedIds.length ? autoReplyAccounts.map(account => <div className="auto-reply-strip" key={account.id}>
          <Clock3 size={13}/><b>{t('mail.list.autoReplyOn', { account: account.email })}</b>
          <button onClick={() => {
            const current = settings?.autoReplies?.[account.id]
            if (!current) return
            void window.onemail.setAutoReply(account.id, { ...current, status: 'disabled' }).catch(report)
          }}>{t('mail.list.autoReplyOff')}</button>
        </div>) : null}
        {selectedIds.length ? <div className="bulk-actions">
          <button className="icon-button" title={t('mail.list.toolbar.clearSelection')} onClick={() => setSelectedIds([])}><X size={15}/></button>
          <b>{t('mail.list.bulk.count', { count: selectedIds.length })}</b>
          {!activeDraft && <><button className="icon-button" title={t('mail.list.toolbar.bulkArchive')} onClick={() => moveOut(bulkIds,'archive')}><Archive size={16}/></button>
          <button className="icon-button" title={t('mail.list.toolbar.markRead')} onClick={() => void changeFlags(bulkIds,{seen:true}).catch(report)}><MailOpen size={16}/></button>
          <button className="icon-button" title={t('mail.list.toolbar.snoozeHour')} onClick={() => moveOut(bulkIds,'snooze',Date.now()+3600000)}><Clock3 size={16}/></button></>}
          <button className="icon-button" title={t('mail.list.toolbar.bulkDelete')} onClick={() => activeDraft ? void removeDrafts(bulkIds).catch(report) : moveOut(bulkIds,'delete')}><Trash2 size={16}/></button>
          <button className="icon-button assistant-toolbar-mark" title={t('mail.list.toolbar.askAssistant')} onClick={() => state.setAiOpen(true)}><img src={gemini} alt="" draggable={false}/></button>
        </div> : inboxLike && settings?.smartInbox.enabled ? <div className="inbox-tabs">
          {['','Primary','Updates','Promotions','Social'].filter(key => !key || settings.smartInbox.categories.includes(key.toLowerCase())).map(item =>
            <button key={item} className={cn('category-tab',category === item && 'active')} onClick={() => state.filter(item,onlyUnread)}>
              {item ? displayCategory(item) : t('mail.common.all')}{(counts[item || 'all'] || 0) > 0 && <small>{counts[item || 'all']}</small>}
            </button>)}
        </div> : null}
        {scope.kind==='search' && scope.query && !selectedIds.length && <SearchFilters query={scope.query} original={scope.text}/>}
        {loadingMessages && <div className="loading-bar"/>}
        {busy && !!rows.length && <span className="inline-refresh" title={t('mail.list.toolbar.refreshHint')} />}
        <div className="list-scroll" ref={scrollRef} tabIndex={-1} onScroll={event => {
          const node = event.currentTarget
          setScrollTop(node.scrollTop)
          const tabId = activeTabId
          pendingScroll.current = { tabId, top: node.scrollTop }
          if (scrollSaveTimer.current) window.clearTimeout(scrollSaveTimer.current)
          scrollSaveTimer.current = window.setTimeout(() => {
            const pending = pendingScroll.current
            pendingScroll.current = undefined
            if (pending) useApp.getState().updateTab(pending.tabId, { listScrollTop: pending.top })
          }, 160)
          if (node.scrollHeight - node.scrollTop - node.clientHeight < 450) void loadMoreMail()
        }}>
          {loadingMessages && !rows.length ? <div className="list-skeleton" aria-label={t('mail.list.row.loadingMore')}>
            {Array.from({ length: 6 }, (_, index) => <div className="skeleton-row" key={index}>
              <span className="skeleton-dot" /><span className="skeleton-lines"><i className="skeleton-line"/><i className="skeleton-line"/><i className="skeleton-line"/></span>
            </div>)}
          </div> : null}
          {!rows.length && !loadingMessages && <div className="empty-state"><div className="inner">
            {failingAccount ? <TriangleAlert size={26}/> : <Inbox size={26}/>}
            <h3>{!visible.length ? t('mail.list.empty.noAccount') : failingAccount ? t('mail.list.empty.syncFailed') : onlyUnread ? t('mail.list.empty.noUnread') : scope.kind === 'search' ? t('mail.list.empty.noMatches') : t('mail.list.empty.noUnread')}</h3>
            {scope.kind==='search' && visible.filter(account=>!scope.query?.accountIds || scope.query.accountIds.includes(account.id))
              .filter(account=>!scope.query?.accountId || account.id===scope.query.accountId)
              .map(account=><p key={account.id}>{account.email} · {account.syncSince?t('work.historyFrom',{date:new Date(account.syncSince).toLocaleDateString()}):t('work.noRemote')}</p>)}
            {!visible.length && <button className="btn primary" onClick={() => openAccountForm('add')}>{t('mail.list.empty.addAccount')}</button>}
            {failingAccount && <><p>{failingAccount.lastError}</p><button className="btn" onClick={() => openAccountForm('edit',failingAccount.id)}>{t('mail.list.empty.editAccount')}</button>
              <button className="btn" onClick={() => void syncAll(failingAccount.id)}>{t('mail.list.empty.retrySync')}</button></>}
          </div></div>}
          {flowStart > 0 ? <div style={{ height: flowStart }} /> : null}
          {visibleFlow.map(entry => {
              if (entry.type === 'header') return <button key={entry.key} className="date-group-header" aria-expanded={!collapsedGroups.has(entry.groupKey)}
                onClick={() => toggleDateGroup(entry.groupKey)}>
                <ChevronDown size={12} style={{ transform: collapsedGroups.has(entry.groupKey) ? undefined : 'rotate(180deg)' }} />
                <span>{t(`mail.list.group.${entry.groupKey}`)}</span><small>{entry.count}</small>
              </button>
              const item = entry.item
              const rowIndex = rows.indexOf(item)
              const account = accounts.find(account => account.id === item.accountId)
              const checked = selected.has(item.id)
              const active = (selectedIds.length ? checked : inlineDraft ? inlineDraft.id === item.localDraftId : selectedMessage?.id === item.id)
              const later = item.snoozedUntil && item.snoozedUntil > Date.now()
              const due = item.deadline && item.task !== 'other' && !item.answered && (!item.cardPreference || item.cardPreference==='request')
              const detected = coreInfo(item)
              const copyable = detected?.kind==='otp' ? detected : undefined
              const core = detected?.kind==='otp' && !settings?.reading.hiddenCards?.includes('otp') &&
                !settings?.reading.cardDisabledAccounts?.includes(item.accountId) ? detected:undefined
              const target = scope.kind==='waiting' || scope.kind==='unified' && scope.unified==='sent' ? item.to[0] : item.from
              const subject = redactCodes(item.subject)
              const dueText = item.dueAt ? `${item.dueAt<Date.now()?t('work.overdue')+' ':''}${new Date(item.dueAt).toLocaleString(i18n.language,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})}`:item.deadline
              const firstFile = item.firstAttachment
              const attachmentTotal = item.attachmentTotal ?? (item.hasAttachments ? 1 : 0)
              const attachmentLabel = t('mail.attachments.count', { count: Math.max(1, attachmentTotal) })
              const accountLabel = account?.displayName || account?.email?.split('@')[0] || ''
              const labelItems = (item.labels || []).map(name => ({ name, color: state.labels.find(label => label.accountId === item.accountId && label.name === name)?.color || '#4b6bfb' }))
              return <div key={item.id} className={cn('message-row',active && 'selected',item.unread && 'unread',selectedIds.length > 0 && 'bulk',
                !settings?.appearance.showAvatars && 'no-avatar', settings?.appearance.accountColorInList && 'account-tinted', singleMode && 'single')}
                style={{ '--account-color': account?.color || '#4b6bfb' } as React.CSSProperties}
                role="option" aria-selected={active} tabIndex={0} draggable={!item.localDraftId} data-mail={item.id}
                onClick={event => selectRow(event,item,rowIndex)}
                onKeyDown={event => {
                  if (event.target !== event.currentTarget) return
                  if (event.key === 'Enter') { event.preventDefault(); void openRow(item).catch(report); return }
                  if (event.key === ' ') { event.preventDefault(); toggleSelected(item.id, true); return }
                  const current = flowItems.positions.get(item.id)
                  if (current == null) return
                  const last = flowItems.mails.length - 1
                  const step = Math.max(1, Math.floor((scrollRef.current?.clientHeight || rowHeight) / rowHeight))
                  const next = event.key === 'ArrowDown' ? current + 1 : event.key === 'ArrowUp' ? current - 1
                    : event.key === 'PageDown' ? current + step : event.key === 'PageUp' ? current - step
                    : event.key === 'Home' ? 0 : event.key === 'End' ? last : undefined
                  if (next == null) return
                  event.preventDefault()
                  const dest = flowItems.mails[Math.min(last, Math.max(0,next))]
                  const mounted = scrollRef.current?.querySelector<HTMLElement>(`[data-mail="${CSS.escape(dest.key)}"]`)
                  if (mounted) mounted.focus({preventScroll:true})
                  else pendingFocus.current = dest.key
                  reveal(dest)
                }}
                onDragStart={event => {
                  event.dataTransfer.effectAllowed = 'copyMove'
                  event.dataTransfer.setData(dragType,JSON.stringify(checked ? selectedIds : [item.id]))
                }}
                onContextMenu={event => {event.preventDefault(); if (activeDraft) setDraftMenu({item,x:event.clientX,y:event.clientY}); else openContext(item.id,event.clientX,event.clientY)}}
                onAuxClick={event => { if (event.button === 1 && !item.localDraftId) { event.preventDefault(); void state.openInNewTab(item.id, false) } }}>
                <div className="row-check">
                  {settings?.appearance.showAvatars && <Avatar name={item.from.name} email={item.from.email} unread={item.unread}
                    color={settings.appearance.accountColorInList ? account?.color : undefined}/>}
                  <input type="checkbox" checked={checked} aria-label={t('mail.list.row.selectAria', { subject: item.subject || t('mail.common.noSubject') })}
                    onClick={event => event.stopPropagation()} onChange={() => toggleSelected(item.id,true)}/>
                </div>
                <div className="message-main">
                  <div className="message-line1">
                    <span className="message-from" title={`${target?.email || item.from.email} · ${account?.email}`}
                      onContextMenu={event => {
                        if (activeDraft) return
                        event.preventDefault()
                        event.stopPropagation()
                        openSenderContext(target ?? item.from, item.accountId, event.clientX, event.clientY)
                      }}>{target?.name || target?.email || item.from.email}</span>
                    {visible.length > 1 && <span className="message-account" title={account?.email}>{accountLabel}</span>}
                    {item.starred && <Star className="starred" size={13} fill="currentColor"/>}
                    <span className="message-time">{formatMessageDate(item.date)}</span>
                  </div>
                  <div className="message-subject" title={subject}>
                    {item.pinned && <Pin size={12}/>}<span className="message-subject-text"><Highlight text={subject || t('mail.common.noSubject')} query={scope.kind === 'search' ? scope.query?.text || scope.text : ''} /></span>
                    {!!item.threadCount && item.threadCount > 1 && <small>{item.threadCount}</small>}
                    {item.hasAttachments ? firstFile
                      ? <button type="button" className="message-attachment-indicator" title={attachmentLabel} aria-label={attachmentLabel}
                          onClick={event => { event.stopPropagation(); void openMessageAttachment(item.id, firstFile.id).catch(report) }}><Paperclip size={13} strokeWidth={1.9}/></button>
                      : <span className="message-attachment-indicator" title={attachmentLabel} aria-label={attachmentLabel}><Paperclip size={13} strokeWidth={1.9}/></span>
                      : null}
                  </div>
                  <div className={cn('message-snippet',(due || !!later) && 'deadline')}>
                    {later ? t('mail.list.row.reminder', { date: formatFullDate(item.snoozedUntil!) }) : due ? (item.task === 'reply' ? t('mail.list.row.deadlineReply', { date: dueText }) : t('mail.list.row.deadlineAction', { date: dueText })) :
                      core && core.kind!=='request' && core.kind!=='foreign' && core.kind!=='digest' ? <span className="message-core-preview">
                        <b>{t(`mail.core.values.${core.kind}`)}</b>
                        <span>{core.kind === 'otp' ? '••• •••' : (core.value && core.value!==item.subject ? (core.kind==='invoice'?displayAmount(core.value):core.value) : redactCodes(item.snippet))}</span>
                      </span> : labelItems.length ? <span className="message-label-preview">
                        {labelItems.slice(0, 2).map(label => <span className="message-label-chip" key={label.name} style={{ '--label-color': label.color } as React.CSSProperties}>{displayLabel(label.name)}</span>)}
                        {labelItems.length > 2 && <small>+{labelItems.length - 2}</small>}
                      </span> : <Highlight text={redactCodes(item.snippet) || account?.email || ''} query={scope.kind === 'search' ? scope.query?.text || scope.text : ''} />}
                  </div>
                </div>
                {activeDraft && <div className="hover-actions" onClick={e=>e.stopPropagation()}>
                  <button className="icon-button" title={t('compose.draft.discard')} onClick={()=>void removeDrafts([item.id]).catch(report)}><Trash2 size={15}/></button>
                </div>}
                {!activeDraft && <div className="hover-actions"  onClick={event => event.stopPropagation()}>
                  {core?.kind === 'otp' && copyable?.copyValue && (!copyable.expiresAt || copyable.expiresAt>Date.now()) ? <button className="icon-button" title={t('mail.core.copyCode')} onClick={() => {
                    void navigator.clipboard.writeText(copyable.copyValue || '').then(()=>toast('success', t('mail.core.copied'))).catch(report)
                  }}><Copy size={14}/></button> : null}
                  <button className={cn('icon-button', item.starred && 'starred')} aria-pressed={item.starred}
                    title={item.starred ? t('mail.list.row.unstar'):t('mail.list.row.star')}
                    onClick={() => void changeFlags([item.id],{flagged:!item.starred}).catch(report)}>
                    <Star size={15} fill={item.starred ? 'currentColor' : 'none'}/>
                  </button>
                  <button className="icon-button" title={t('mail.list.row.archive')} onClick={() => moveOut([item.id],'archive')}><Archive size={15}/></button>
                  <button className="icon-button" title={later ? t('mail.list.row.cancelReminder'):t('mail.list.row.snoozeHour')} onClick={() => moveOut([item.id],'snooze',later ? 0 : Date.now()+3600000)}><Clock3 size={15}/></button>
                </div>}
              </div>
            })}
          <div style={{ height: Math.max(0, flowItems.total - flowEnd) }} />
          {hasMore && <div className="list-more"><button disabled={loadingMore} onClick={() => void loadMoreMail()}>{loadingMore?t('mail.list.row.loadingMore'):t('mail.list.row.loadMore')}</button></div>}
          {scope.kind === 'search' && !!scope.text.trim() && <div className="list-more server-search">
            <button disabled={remoteBusy} onClick={() => void searchServers()}>
              {remoteBusy ? t('mail.list.row.loadingMore') : t('mail.list.serverSearch.action', { count: visible.length })}
            </button>
          </div>}
        </div>
      </section>
      <div className="column-resizer list-resizer" onPointerDown={event => startColumnResize(event,'list')}/>
      {inlineDraft ? <Composer key={inlineDraft.id} embedded={inlineDraft} discarding={discarding} onExit={()=>setInlineDraft(undefined)}/> : selectedMessage ? <Reader
        key={selectedMessage.id} message={selectedMessage} loading={loadingMessage}
        onClose={() => {autoSelectedKey.current = key; closeMessage()}}
        onArchive={() => moveOut([selectedMessage.id],'archive')} onDelete={() => moveOut([selectedMessage.id],'delete')}
        onCompose={openComposer} toast={toast} onMore={(x,y) => openContext(selectedMessage.id,x,y)}
        onPrev={index > 0 ? () => void openRow(rows[index-1]).catch(report) : undefined}
        onNext={index >= 0 && index+1 < rows.length ? () => void openRow(rows[index+1]).catch(report) : undefined}/> : <div className="reader-placeholder">
          <PostScene id={settings?.appearance.themePluginId} slot="empty" />
          <MailOpen size={34} strokeWidth={1.5}/><span>{loadingMessage ? t('mail.list.row.opening') : activeDraft ? t('mail.list.row.selectDraft') : t('mail.list.row.selectMessage')}</span>
        </div>}
    </div>
    {draftMenu && <div className="draft-mask" onMouseDown={()=>setDraftMenu(undefined)} onContextMenu={e=>{e.preventDefault();setDraftMenu(undefined)}}>
      <div className="draft-menu" onMouseDown={e=>e.stopPropagation()} onClick={()=>setDraftMenu(undefined)}
        style={{left:Math.min(draftMenu.x,innerWidth-180),top:Math.min(draftMenu.y,innerHeight-140)}}>
        <button onClick={()=>void openRow(draftMenu.item).catch(report)}>{t('mail.list.row.selectDraft')}</button>
        <button onClick={()=>setSelectedIds(rows.map(row=>row.id))}>{t('mail.list.toolbar.selectLoaded')}</button>
        <button onClick={()=>void removeDrafts(selected.has(draftMenu.item.id)?selectedIds:[draftMenu.item.id]).catch(report)}>{t('compose.draft.discard')} ({selected.has(draftMenu.item.id)?selectedIds.length:1})</button>
      </div>
    </div>}
    {context && contextMessage && <MailContextMenu x={context.x} y={context.y}
      folders={multiAccount ? [] : state.folders.filter(item => item.accountId === contextMessage.accountId && item.path !== contextMessage.folderPath)}
      labels={multiAccount ? [] : state.labels.filter(item => item.accountId === contextMessage.accountId)}
      appliedLabels={contextMessage.labels}
      category={contextMessage.category}
      unread={contextMessage.unread}
      starred={contextMessage.starred} pinned={!!contextMessage.pinned}
      onAction={action => void handleContextAction(action).catch(report)} onClose={() => setContext(null)}/>}
    {senderContext && <SenderContextMenu target={senderContext} onClose={() => setSenderContext(null)}/>}
  </div>
}
