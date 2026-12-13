import { Archive, Clock3, ListFilter, MailOpen, MoreHorizontal, Paperclip, Pin, RefreshCw, Star, Trash2, X, TriangleAlert, Inbox, Sparkles, ChevronDown } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MailCategory, MessageSummary } from '../../../shared/types'
import { useApp, positionKey, visibleAccounts } from '../store'
import { changeFlags, dragType, moveOut, report, visibleRows, replyDraft } from '../mailActions'
import { Avatar } from './Avatar'
import { MailContextMenu, type MailContextAction } from './MailContextMenu'
import { DailyBriefCard } from './DailyBrief'
import { Reader } from './Reader'
import { addressLine, cn, displayCategory, displayLabel, formatFullDate, formatMessageDate } from '../utils'

function titleForScope(): string {
  const { scope, accountFilter, activeWorkspaceId } = useApp.getState()
  const prefix = accountFilter || activeWorkspaceId ? '' : '所有'
  if (scope.kind === 'unified') {
    return {
      inbox: `${prefix}收件箱`,
      sent: `${prefix}已发邮件`,
      drafts: `${prefix}草稿`,
      spam: `${prefix}垃圾邮件`,
      trash: `${prefix}已删除邮件`,
      archive: `${prefix}归档`,
      all: `${prefix}邮件`
    }[scope.unified]
  }
  if (scope.kind === 'account') {
    const account = useApp.getState().accounts.find((item) => item.id === scope.accountId)
    return account?.email ?? '账户'
  }
  if (scope.kind === 'folder') return scope.name
  if (scope.kind === 'label') return displayLabel(scope.label)
  if (scope.kind === 'category') return displayCategory(scope.category)
  if (scope.kind === 'starred') return '已加星标'
  if (scope.kind === 'needsReply') return '待回复'
  if (scope.kind === 'action') return '待处理'
  if (scope.kind === 'waiting') return '等待对方'
  if (scope.kind === 'snoozed') return '稍后处理'
  if (scope.kind === 'important') return '重要邮件'
  if (scope.kind === 'vip') return '重要联系人'
  return scope.kind === 'search' ? `搜索 · ${scope.text}` : '邮件'
}
export function MailView() {
  const state = useApp()
  const {scope,accounts,messages,selectedMessage,loadingMessages,loadingMore,hasMore,loadingMessage,
    selectedIds,settings,sidebarCollapsed,openMessage,loadMoreMail,closeMessage,syncAll,openComposer,openAccountForm,
    toggleSelected,setSelectedIds,toast,category,onlyUnread,counts,briefOpen} = state
  const [context,setContext] = useState<{x:number;y:number;id:string}|null>(null)
  const [toolbarMenu,setToolbarMenu] = useState(false)
  const [listWidth,setListWidth] = useState(settings?.appearance.listWidth ?? 320)
  const [scrollTop,setScrollTop] = useState(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const autoSelectedKey = useRef('')
  const key = positionKey(state)
  const rows = useMemo(visibleRows,[messages,state.hiddenIds,settings?.reading.conversationView])
  const title = titleForScope()
  const index = rows.findIndex(item => item.id === selectedMessage?.id)
  const visible = visibleAccounts(state)
  const failingAccount = visible.find(account => account.lastError)
  const density = settings?.appearance.density
  const rowHeight = density === 'compact' ? 60 : density === 'comfortable' ? 98 : 82
  const start = Math.max(0, Math.min(rows.length-1, Math.floor(scrollTop/rowHeight)-8))
  const stop = Math.min(rows.length, start+Math.max(36,Math.ceil(window.innerHeight/rowHeight)+16))
  const readingPane = settings?.appearance.readingPane
  const bulkIds = selectedIds.length ? selectedIds : selectedMessage ? [selectedMessage.id] : []
  useEffect(() => { setListWidth(settings?.appearance.listWidth || 320) },[settings?.appearance.listWidth])
  useEffect(() => {
    if (!toolbarMenu) return
    const close = () => setToolbarMenu(false)
    window.addEventListener('click',close)
    return () => window.removeEventListener('click',close)
  },[toolbarMenu])
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0
    setScrollTop(0)
    autoSelectedKey.current = ''
    setContext(null)
  },[key])
  useEffect(() => {
    if (selectedMessage || loadingMessage || loadingMessages || !rows.length || briefOpen || autoSelectedKey.current === key ||
        readingPane === 'off' || window.innerWidth < 840 || (scope.kind === 'unified' && scope.unified === 'drafts')) return
    autoSelectedKey.current = key
    const saved = scope.kind === 'search' ? null : localStorage.getItem(key)
    const first = saved ? rows.find(mail => mail.id === saved) : undefined
    void openMessage(first?.id ?? rows[0].id,true)
  },[rows,key,loadingMessages,loadingMessage,briefOpen,readingPane,selectedMessage,scope,openMessage])
  useEffect(() => {
    const node = scrollRef.current
    if (!node || index < 0) return
    const top = index * rowHeight
    if (top < node.scrollTop || top + rowHeight > node.scrollTop + node.clientHeight) node.scrollTop = Math.max(0,top - rowHeight)
  },[index,rowHeight,selectedMessage?.id])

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

  const handleContextAction = async (action: MailContextAction) => {
    if (!context) return
    const message = messages.find((item) => item.id === context.id) ?? selectedMessage
    if (!message) return
    const ids = selectedIds.includes(message.id) ? selectedIds : [message.id]
    if (action.type === 'archive' || action.type === 'delete' || action.type === 'spam' || action.type === 'move') {
      moveOut(ids,action.type,action.value)
      return
    } else if (action.type === 'unread' || action.type === 'read') {
      return await changeFlags(ids,{seen:action.type === 'read'})
    } else if (action.type === 'star') {
      return await changeFlags(ids,{flagged:!message.starred})
    } else if (action.type === 'pin') {
      await window.onemail.pinMessages(ids,!message.pinned)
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
    } else if (action.type === 'category' && typeof action.value === 'string') {
      await window.onemail.setMessageCategory(ids, action.value as MailCategory)
      toast('success', '已更新分类')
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
        toast('success', '已标为重要联系人')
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
      toast('success', '已屏蔽并移到垃圾邮件')
    } else if (action.type === 'copyMarkdown') {
      const detail = await window.onemail.getMessage(message.id)
      const markdown = `# ${detail.subject || '（无主题）'}\n\n**From:** ${addressLine(detail.from)}  \n**To:** ${detail.to.map(addressLine).join(', ')}  \n**Date:** ${formatFullDate(detail.date)}\n\n${detail.text}`
      await navigator.clipboard.writeText(markdown)
      toast('success', '已复制为 Markdown')
      return
    } else if (action.type === 'eml') {
      try {
        const file = await window.onemail.saveEml(message.id)
        if (file) toast('success', `已导出：${file}`)
      } catch (error) {
        toast('error', error instanceof Error ? error.message : String(error))
      }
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
    setContext({id,x,y})
  }
  const selectRow = (event:React.MouseEvent,mail:MessageSummary,rowIndex:number) => {
    if (mail.localDraftId) return void openMessage(mail.id)
    if (event.ctrlKey || event.metaKey) return toggleSelected(mail.id,true)
    if (event.shiftKey && index >= 0) {
      setSelectedIds(rows.slice(Math.min(rowIndex,index),Math.max(rowIndex,index)+1).map(item => item.id))
      return
    }
    void openMessage(mail.id)
  }
  const activeDraft = scope.kind === 'unified' && scope.unified === 'drafts'
  return <div className="content mail-content">
    {!sidebarCollapsed && <div className="column-resizer sidebar-resizer" onPointerDown={event => startColumnResize(event,'sidebar')}/>}
    <div className={cn('mail-body',!selectedMessage && !briefOpen && 'no-reader',`pane-${readingPane}`)}
      style={{'--list-width':`${listWidth}px`,'--mail-height':`${rowHeight}px`} as React.CSSProperties}>
      <section className="list-pane">
        <div className="list-header">
          <h2 title={title}>{title}</h2>
          <button className={cn('icon-button',onlyUnread && 'active')} title="只看未读" aria-pressed={onlyUnread}
            onClick={() => state.filter(category,!onlyUnread)}><ListFilter size={16}/></button>
          <button className="icon-button" title="同步" disabled={busy} onClick={() => void syncAll(state.accountFilter || undefined)}>
            <RefreshCw size={15} className={busy ? 'spin':''}/>
          </button>
          <button className="icon-button" title="更多操作" onClick={event => {event.stopPropagation(); setToolbarMenu(!toolbarMenu)}}><MoreHorizontal size={17}/></button>
          {toolbarMenu && <div className="toolbar-menu">
            <button onClick={() => setSelectedIds(rows.filter(item => !item.localDraftId).map(item => item.id))}>选择已加载邮件</button>
            <button onClick={() => void changeFlags(rows.filter(item => item.unread).map(item => item.id),{seen:true}).catch(report)}>已加载邮件标为已读</button>
            <button onClick={() => void syncAll()}>同步全部账户</button>
            <button onClick={() => state.openSettings('appearance')}>列表与阅读设置</button>
          </div>}
        </div>
        {selectedIds.length ? <div className="bulk-actions">
          <button className="icon-button" title="清除选择" onClick={() => setSelectedIds([])}><X size={15}/></button>
          <b>{selectedIds.length} 封</b>
          <button className="icon-button" title="批量归档" onClick={() => moveOut(bulkIds,'archive')}><Archive size={16}/></button>
          <button className="icon-button" title="标为已读" onClick={() => void changeFlags(bulkIds,{seen:true}).catch(report)}><MailOpen size={16}/></button>
          <button className="icon-button" title="延后 1 小时" onClick={() => moveOut(bulkIds,'snooze',Date.now()+3600000)}><Clock3 size={16}/></button>
          <button className="icon-button" title="批量删除" onClick={() => moveOut(bulkIds,'delete')}><Trash2 size={16}/></button>
          <button className="icon-button" title="用助手处理所选邮件" onClick={() => state.setAiOpen(true)}><Sparkles size={16}/></button>
        </div> : inboxLike && settings?.smartInbox.enabled ? <div className="inbox-tabs">
          {['','Primary','Updates','Promotions','Social'].filter(key => !key || settings.smartInbox.categories.includes(key.toLowerCase())).map(item =>
            <button key={item} className={cn('category-tab',category === item && 'active')} onClick={() => state.filter(item,onlyUnread)}>
              {item ? displayCategory(item) : '全部'}{(counts[item || 'all'] || 0) > 0 && <small>{counts[item || 'all']}</small>}
            </button>)}
        </div> : null}
        {inboxLike && settings?.ai.dailyBrief.enabled && !selectedIds.length && <button
          className={cn('brief-button',briefOpen && 'active')} onClick={() => useApp.setState({briefOpen:!briefOpen})}>
          <Sparkles size={15}/><b>今日简报</b><span className="spacer"/><span>{counts.needsReply ? `${counts.needsReply} 封待回复` : '查看要点'}</span>
          <ChevronDown size={14}/>
        </button>}
        {loadingMessages && <div className="loading-bar"/>}
        <div className="list-scroll" ref={scrollRef} onScroll={event => {
          const node = event.currentTarget
          setScrollTop(node.scrollTop)
          if (node.scrollHeight - node.scrollTop - node.clientHeight < 450) void loadMoreMail()
        }}>
          {!rows.length && !loadingMessages && <div className="empty-state"><div className="inner">
            {failingAccount ? <TriangleAlert size={26}/> : <Inbox size={26}/>}
            <h3>{!visible.length ? '当前范围没有可用账户' : failingAccount ? '账户同步失败' : onlyUnread ? '没有未读邮件' : scope.kind === 'search' ? '没有匹配的邮件' : '这里还没有邮件'}</h3>
            {!visible.length && <button className="btn primary" onClick={() => openAccountForm('add')}>添加账户</button>}
            {failingAccount && <><p>{failingAccount.lastError}</p><button className="btn" onClick={() => openAccountForm('edit',failingAccount.id)}>编辑账户</button>
              <button className="btn" onClick={() => void syncAll(failingAccount.id)}>重试同步</button></>}
          </div></div>}
          <div style={{height:start*rowHeight}}/>
          {rows.slice(start,stop).map((item,offset) => {
            const account = accounts.find(account => account.id === item.accountId)
            const checked = selected.has(item.id)
            const active = !briefOpen && (selectedIds.length ? checked : selectedMessage?.id === item.id)
            const later = item.snoozedUntil && item.snoozedUntil > Date.now()
            const due = item.deadline && item.task !== 'other' && !item.answered
            return <div key={item.id} className={cn('message-row',active && 'selected',item.unread && 'unread',!settings?.appearance.showAvatars && 'no-avatar')}
              role="option" aria-selected={active} tabIndex={0} draggable={!item.localDraftId} data-mail={item.id}
              onClick={event => selectRow(event,item,start+offset)}
              onKeyDown={event => { if (event.key === 'Enter') void openMessage(item.id) }}
              onDragStart={event => {
                event.dataTransfer.effectAllowed = 'copyMove'
                event.dataTransfer.setData(dragType,JSON.stringify(checked ? selectedIds : [item.id]))
              }}
              onContextMenu={event => {event.preventDefault(); if (!item.localDraftId) openContext(item.id,event.clientX,event.clientY)}}>
              <div className="row-check">
                {settings?.appearance.showAvatars && <Avatar name={item.from.name} email={item.from.email} unread={item.unread}
                  color={settings.appearance.accountColorInList ? account?.color : undefined}/>}
                {!item.localDraftId && <input type="checkbox" checked={checked} aria-label={`选择 ${item.subject}`}
                  onClick={event => event.stopPropagation()} onChange={() => toggleSelected(item.id,true)}/>}
              </div>
              <div className="message-main">
                <div className="message-line1">
                  <span className="message-from" title={`${item.from.email} · ${account?.email}`}>{item.from.name || item.from.email}</span>
                  {item.starred && <Star className="starred" size={13} fill="currentColor"/>}
                  <span className="message-time">{formatMessageDate(item.date)}</span>
                </div>
                <div className="message-subject" title={item.subject}>
                  {item.pinned && <Pin size={12}/>}<span>{item.subject || '（无主题）'}</span>
                  {item.hasAttachments && <Paperclip size={13}/>}
                  {!!item.threadCount && item.threadCount > 1 && <small>{item.threadCount}</small>}
                </div>
                <div className={cn('message-snippet',(due || !!later) && 'deadline')}>
                  {later ? `提醒 · ${formatFullDate(item.snoozedUntil!)}` : due ? `${item.deadline} · ${item.task === 'reply' ? '待回复' : '待处理'}` :
                    item.snippet || account?.email}
                </div>
              </div>
              {!item.localDraftId && <div className="hover-actions" onClick={event => event.stopPropagation()}>
                <button className="icon-button" title={item.starred ? '取消星标':'加星标'} onClick={() => void changeFlags([item.id],{flagged:!item.starred}).catch(report)}><Star size={15}/></button>
                <button className="icon-button" title="归档" onClick={() => moveOut([item.id],'archive')}><Archive size={15}/></button>
                <button className="icon-button" title={later ? '取消提醒':'延后 1 小时'} onClick={() => moveOut([item.id],'snooze',later ? 0 : Date.now()+3600000)}><Clock3 size={15}/></button>
              </div>}
            </div>
          })}
          <div style={{height:Math.max(0,rows.length-stop)*rowHeight}}/>
          {hasMore && <div className="list-more"><button disabled={loadingMore} onClick={() => void loadMoreMail()}>{loadingMore?'正在加载…':'加载更多邮件'}</button></div>}
        </div>
      </section>
      <div className="column-resizer list-resizer" onPointerDown={event => startColumnResize(event,'list')}/>
      {briefOpen ? <DailyBriefCard key={key}/> : selectedMessage ? <Reader
        key={selectedMessage.id} message={selectedMessage} loading={loadingMessage}
        onClose={() => {autoSelectedKey.current = key; closeMessage()}}
        onArchive={() => moveOut([selectedMessage.id],'archive')} onDelete={() => moveOut([selectedMessage.id],'delete')}
        onCompose={openComposer} toast={toast} onMore={(x,y) => openContext(selectedMessage.id,x,y)}
        onPrev={index > 0 ? () => void openMessage(rows[index-1].id) : undefined}
        onNext={index >= 0 && index+1 < rows.length ? () => void openMessage(rows[index+1].id) : undefined}
        threadMessages={selectedMessage.threadId ? messages.filter(item => item.accountId === selectedMessage.accountId && item.threadId === selectedMessage.threadId) : []}
        onOpenThread={id => void openMessage(id)}/> : <div className="reader-placeholder">
          <Inbox size={30}/><span>{loadingMessage ? '正在打开邮件…' : activeDraft ? '选择草稿继续编辑' : '选择邮件查看内容'}</span>
        </div>}
    </div>
    {context && contextMessage && <MailContextMenu x={context.x} y={context.y}
      folders={multiAccount ? [] : state.folders.filter(item => item.accountId === contextMessage.accountId)}
      labels={multiAccount ? [] : state.labels.filter(item => item.accountId === contextMessage.accountId)}
      starred={contextMessage.starred} pinned={!!contextMessage.pinned}
      onAction={action => void handleContextAction(action).catch(report)} onClose={() => setContext(null)}/>}
  </div>
}
