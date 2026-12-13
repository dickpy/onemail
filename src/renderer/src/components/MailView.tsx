import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Bell,
  Briefcase,
  Check,
  Cloud,
  ChevronDown,
  Download,
  FileText,
  Folder,
  Languages,
  MailOpen,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Pin,
  Plus,
  RefreshCw,
  Reply,
  ReplyAll,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Star,
  Tag,
  Trash2,
  TriangleAlert,
  UserRound,
  Users,
  X
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { MessageDetail, MessageSummary } from '../../../shared/types'
import { useApp } from '../store'
import { Avatar } from './Avatar'
import { MailContextMenu, type MailContextAction } from './MailContextMenu'
import { ProviderLogo } from './ProviderLogo'
import { PromptDialog } from './PromptDialog'
import {
  addressLine,
  cn,
  colorFor,
  displayCategory,
  displayLabel,
  escapeHtml,
  formatBytes,
  formatFullDate,
  formatMessageDate,
  htmlDocument,
  parseAddresses,
  parseIcs,
  needsReply
} from '../utils'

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
  if (scope.kind === 'needsReply') return '需要回复'
  if (scope.kind === 'vip') return '重要联系人'
  return `搜索：${scope.text}`
}

export function MailView() {
  const scope = useApp((state) => state.scope)
  const accounts = useApp((state) => state.accounts)
  const accountFilter = useApp((state) => state.accountFilter)
  const messages = useApp((state) => state.messages)
  const selectedMessage = useApp((state) => state.selectedMessage)
  const loadingMessages = useApp((state) => state.loadingMessages)
  const loadingMore = useApp((state) => state.loadingMore)
  const hasMore = useApp((state) => state.hasMore)
  const loadingMessage = useApp((state) => state.loadingMessage)
  const searchText = useApp((state) => state.searchText)
  const selectedIds = useApp((state) => state.selectedIds)
  const settings = useApp((state) => state.settings)
  const workspaces = useApp((state) => state.workspaces)
  const activeWorkspaceId = useApp((state) => state.activeWorkspaceId)
  const sidebarCollapsed = useApp((state) => state.sidebarCollapsed)
  const toggleSidebar = useApp((state) => state.toggleSidebar)
  const setActiveWorkspace = useApp((state) => state.setActiveWorkspace)
  const openMessage = useApp((state) => state.openMessage)
  const loadMoreMail = useApp((state) => state.loadMoreMail)
  const closeMessage = useApp((state) => state.closeMessage)
  const setSearchText = useApp((state) => state.setSearchText)
  const syncAll = useApp((state) => state.syncAll)
  const openComposer = useApp((state) => state.openComposer)
  const openAccountForm = useApp((state) => state.openAccountForm)
  const openSettings = useApp((state) => state.openSettings)
  const toggleSelected = useApp((state) => state.toggleSelected)
  const setSelectedIds = useApp((state) => state.setSelectedIds)
  const setAccountFilter = useApp((state) => state.setAccountFilter)
  const toast = useApp((state) => state.toast)
  const [searchFocused, setSearchFocused] = useState(false)
  const [remoteImages, setRemoteImages] = useState(false)
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [context, setContext] = useState<{ x: number; y: number; id: string } | null>(null)
  const [remoteBusy, setRemoteBusy] = useState(false)
  const [vipEmails, setVipEmails] = useState<string[]>([])
  const [toolbarMenu, setToolbarMenu] = useState(false)
  const [listWidth, setListWidth] = useState(settings?.appearance.listWidth ?? 320)
  const searchRef = useRef<HTMLInputElement>(null)
  const autoSelectedKey = useRef('')

  useEffect(() => {
    setListWidth(settings?.appearance.listWidth ?? 320)
  }, [settings?.appearance.listWidth])

  const title = useMemo(() => titleForScope(), [scope, accounts, accountFilter, activeWorkspaceId])
  const currentAccount = useMemo(() => {
    const id = accountFilter
      || (scope.kind === 'account' || scope.kind === 'folder' ? scope.accountId : undefined)
      || (scope.kind === 'label' ? scope.accountId : undefined)
    return id ? accounts.find((account) => account.id === id) : undefined
  }, [accounts, accountFilter, scope])
  const failingAccount = currentAccount?.lastError
    ? currentAccount
    : accounts.find((account) => account.enabled && !account.hidden && account.lastError)
  useEffect(() => {
    setCategoryFilter('All')
  }, [scope])

  useEffect(() => {
    if (scope.kind !== 'vip') return
    void window.onemail.listContacts().then((contacts) => {
      setVipEmails(contacts.filter((contact) => contact.vip).map((contact) => contact.email.toLowerCase()))
    })
  }, [scope])

  useEffect(() => {
    if (!toolbarMenu) return
    const close = () => setToolbarMenu(false)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [toolbarMenu])

  const scopedMessages = useMemo(() => {
    const workspace = workspaces.find((item) => item.id === activeWorkspaceId)
    let list = workspace ? messages.filter((message) => workspace.accountIds.includes(message.accountId)) : messages
    const lockedAccount = accountFilter
      || (scope.kind === 'account' || scope.kind === 'folder' ? scope.accountId : undefined)
      || (scope.kind === 'label' ? scope.accountId : undefined)
    if (lockedAccount) list = list.filter((message) => message.accountId === lockedAccount)
    if (scope.kind === 'needsReply') list = list.filter((message) => needsReply(message))
    if (scope.kind === 'vip') list = list.filter((message) => vipEmails.includes(message.from.email.toLowerCase()))
    return list
  }, [messages, workspaces, activeWorkspaceId, accountFilter, scope, vipEmails])

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const message of scopedMessages) {
      if (!message.category) continue
      counts[message.category] = (counts[message.category] ?? 0) + 1
    }
    return counts
  }, [scopedMessages])

  const visibleMessages = useMemo(() => {
    let list = scopedMessages
    if (categoryFilter !== 'All') list = list.filter((message) => message.category === categoryFilter)
    if (settings?.reading.conversationView) {
      const groups = new Map<string, MessageSummary>()
      for (const message of list) {
        const key = message.threadId || message.messageId || message.id
        const existing = groups.get(key)
        if (!existing) {
          groups.set(key, { ...message, threadCount: 1 })
        } else {
          existing.threadCount = (existing.threadCount ?? 1) + 1
          if (message.date > existing.date) {
            message.threadCount = existing.threadCount
            groups.set(key, message)
          }
        }
      }
      list = [...groups.values()].sort((a, b) => b.date - a.date)
    }
    return list
  }, [scopedMessages, categoryFilter, settings?.reading.conversationView])

  useEffect(() => {
    if (selectedMessage || loadingMessages || !visibleMessages.length) return
    const key = `${accountFilter}|${activeWorkspaceId}|${scope.kind}|${JSON.stringify(scope)}|${categoryFilter}`
    if (autoSelectedKey.current === key) return
    autoSelectedKey.current = key
    void (async () => {
      for (const message of visibleMessages.slice(0, 8)) {
        await openMessage(message.id, true)
        if (useApp.getState().selectedMessage) return
      }
      toast('error', '无法打开当前列表中的邮件')
    })()
  }, [visibleMessages, selectedMessage, loadingMessages, accountFilter, activeWorkspaceId, scope, categoryFilter, openMessage])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchRef.current?.focus()
      }
      if (event.key === 'Escape' && searchFocused) {
        searchRef.current?.blur()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [searchFocused])

  const bulkIds = selectedIds.length ? selectedIds : selectedMessage ? [selectedMessage.id] : []
  const readerIndex = selectedMessage ? visibleMessages.findIndex((item) => item.id === selectedMessage.id) : -1
  const accountLabel = (accountId: string) => {
    const workspace = workspaces.find((item) => item.id === activeWorkspaceId)
      ?? workspaces.find((item) => item.accountIds.includes(accountId))
    return workspace?.name
  }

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

  const archive = async () => {
    if (!bulkIds.length) return
    await window.onemail.archiveMessages(bulkIds)
    setSelectedIds([])
    await useApp.getState().loadMail()
    closeMessage()
    toast('success', '已归档')
  }
  const remove = async () => {
    if (!bulkIds.length) return
    await window.onemail.deleteMessages(bulkIds)
    setSelectedIds([])
    await useApp.getState().loadMail()
    closeMessage()
    toast('success', '已删除')
  }
  const spam = async () => {
    if (!bulkIds.length) return
    await window.onemail.spamMessages(bulkIds)
    setSelectedIds([])
    await useApp.getState().loadMail()
    closeMessage()
    toast('success', '已移到垃圾邮件')
  }

  const handleContextAction = async (action: MailContextAction) => {
    if (!context) return
    const message = messages.find((item) => item.id === context.id) ?? selectedMessage
    if (!message) return
    const ids = selectedIds.length ? selectedIds : [message.id]
    if (action.type === 'archive') {
      await window.onemail.archiveMessages(ids)
      closeMessage()
    } else if (action.type === 'delete') {
      await window.onemail.deleteMessages(ids)
      closeMessage()
    } else if (action.type === 'spam') {
      await window.onemail.spamMessages(ids)
      closeMessage()
    } else if (action.type === 'unread') {
      await window.onemail.setFlags(ids, { seen: false })
    } else if (action.type === 'star') {
      await window.onemail.setFlags(ids, { flagged: !message.starred })
    } else if (action.type === 'pin') {
      await window.onemail.pinMessages(ids, !message.pinned)
    } else if (action.type === 'move' && typeof action.value === 'string') {
      await window.onemail.moveMessages(ids, action.value)
      closeMessage()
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
    } else if (action.type === 'snooze' && typeof action.value === 'number') {
      await window.onemail.snoozeMessages(ids, Date.now() + action.value)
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
      openComposer({
        mode: action.type,
        accountId: detail.accountId,
        to: [detail.from],
        cc: action.type === 'replyAll' ? [...detail.to, ...detail.cc].filter((item) => item.email !== detail.from.email) : [],
        subject: detail.subject.startsWith('Re:') ? detail.subject : `Re: ${detail.subject}`,
        text: `\n\n${detail.text.slice(0, 4000)}`,
        html: `<div><br></div><blockquote type="cite">${escapeHtml(detail.text.slice(0, 4000)).replace(/\n/g, '<br>')}</blockquote>`,
        inReplyTo: detail.messageId,
        references: [...detail.references, detail.messageId].filter(Boolean)
      })
      return
    }
    await useApp.getState().loadMail()
  }

  return (
    <div className="content">
      {!sidebarCollapsed ? (
        <div className="column-resizer sidebar-resizer" onPointerDown={(event) => startColumnResize(event, 'sidebar')} />
      ) : null}
      <div className="account-strip">
        <div className="account-strip-tabs">
          <button
            className="icon-button sidebar-toggle"
            title={sidebarCollapsed ? '展开侧边栏' : '收起侧边栏'}
            onClick={toggleSidebar}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
          <button
            className={cn('account-chip', !activeWorkspaceId && 'active')}
            onClick={() => {
              setActiveWorkspace('')
              setAccountFilter('')
            }}
          >
            <Users size={15} />
            <span>所有账户</span>
          </button>
          {workspaces.length
            ? workspaces.map((workspace) => (
                <button
                  key={workspace.id}
                  className={cn('account-chip workspace-chip', !accountFilter && activeWorkspaceId === workspace.id && 'active')}
                  onClick={() => {
                    setAccountFilter('')
                    setActiveWorkspace(workspace.id)
                  }}
                  title={workspace.name}
                >
                  {workspace.name.includes('个人') || /personal|private/i.test(workspace.name)
                    ? <UserRound size={14} style={{ color: workspace.color }} />
                    : <Briefcase size={14} style={{ color: workspace.color }} />}
                  <span>{workspace.name}</span>
                </button>
              ))
            : accounts.filter((account) => account.enabled && !account.hidden).map((account) => (
                <button
                  key={account.id}
                  className={cn('account-chip', accountFilter === account.id && 'active')}
                  onClick={() => setAccountFilter(account.id)}
                  title={account.email}
                >
                  <ProviderLogo email={account.email} provider={account.provider} size={17} />
                  <span>{account.displayName || account.email}</span>
                  {account.lastError ? <span className="account-error-dot" title={account.lastError} /> : null}
                </button>
              ))}
        </div>
        <div className="account-strip-actions">
          <div className="top-search">
            <Search size={15} />
            <input
              ref={searchRef}
              value={searchText}
              placeholder="搜索"
              onChange={(event) => void setSearchText(event.target.value)}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
            />
            {searchText.trim().length > 2 ? (
              <button className="icon-button" style={{ width: 24, height: 24 }} title="在服务器搜索" disabled={remoteBusy} onClick={async () => {
                const account = accountFilter
                  ? accounts.find((item) => item.id === accountFilter)
                  : scope.kind === 'account' || scope.kind === 'folder'
                    ? accounts.find((item) => item.id === scope.accountId)
                    : accounts.find((item) => item.sync === 'graph' || item.sync === 'gmail')
                if (!account || (account.sync !== 'gmail' && account.sync !== 'graph')) {
                  toast('info', '当前没有可服务器搜索的 Gmail / Graph 账户')
                  return
                }
                setRemoteBusy(true)
                try {
                  const results = await window.onemail.searchRemote(account.id, searchText.trim())
                  useApp.setState({ messages: results, scope: { kind: 'search', text: searchText.trim() } })
                } catch (error) {
                  toast('error', error instanceof Error ? error.message : String(error))
                } finally {
                  setRemoteBusy(false)
                }
              }}>
                {remoteBusy ? <span className="spinner" style={{ width: 12, height: 12 }} /> : <Cloud size={13} />}
              </button>
            ) : null}
            <kbd>Ctrl K</kbd>
          </div>
          <button className="icon-button" title="通知" onClick={() => openSettings('notifications')}>
            <Bell size={16} />
          </button>
        </div>
      </div>
      <div
        className={cn('mail-body', !selectedMessage && 'no-reader')}
        style={{ ['--list-width' as string]: `${listWidth}px` }}
      >
        <div className="list-pane">
          <div className="mail-toolbar list-toolbar">
        <div className="mail-title">
          <span>{title}</span>
          <span className="mail-subtitle">刚刚更新</span>
        </div>
        <div className="toolbar-actions">
          <button className="icon-button" title="同步" onClick={() => void syncAll()}>
            <RefreshCw size={17} />
          </button>
          <button className="icon-button" title="新建邮件" onClick={() => openComposer({ mode: 'new', accountId: accountFilter || accounts[0]?.id })}>
            <Send size={17} />
          </button>
          <button className={cn('icon-button', toolbarMenu && 'active')} title="更多" onClick={(event) => {
            event.stopPropagation()
            setToolbarMenu((value) => !value)
          }}>
            <MoreHorizontal size={17} />
          </button>
          {toolbarMenu ? (
            <div className="toolbar-menu" onClick={(event) => event.stopPropagation()}>
              <button onClick={async () => {
                const unread = visibleMessages.filter((message) => message.unread).map((message) => message.id)
                setToolbarMenu(false)
                if (!unread.length) return
                await window.onemail.setFlags(unread, { seen: true })
                await useApp.getState().loadMail()
              }}>全部标为已读</button>
              <button onClick={() => {
                setSelectedIds(visibleMessages.map((message) => message.id))
                setToolbarMenu(false)
              }}>全选当前列表</button>
              <button onClick={() => {
                setSelectedIds([])
                setToolbarMenu(false)
              }}>清除选择</button>
              <button onClick={() => {
                setToolbarMenu(false)
                void syncAll()
              }}>同步全部账户</button>
            </div>
          ) : null}
        </div>
      </div>
      {(scope.kind === 'unified' && scope.unified === 'inbox')
        || scope.kind === 'account'
        || (scope.kind === 'folder' && (scope.name === '收件箱' || scope.name.toLowerCase() === 'inbox')) ? (
        <div className="category-tabs">
          {[
            ['All', '主要', scopedMessages.length],
            ['Updates', '动态', categoryCounts.Updates ?? 0],
            ['Promotions', '推广', categoryCounts.Promotions ?? 0],
            ['Social', '社交', categoryCounts.Social ?? 0]
          ].map(([id, label, count]) => (
            <button
              key={id}
              className={cn('category-tab', categoryFilter === id && 'active')}
              onClick={() => setCategoryFilter(String(id))}
            >
              {label}
              {Number(count) > 0 ? <span className="category-count">{count}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      {loadingMessages ? <div className="loading-bar" /> : null}
          <div
            className="list-scroll"
            onScroll={(event) => {
              const element = event.currentTarget
              if (element.scrollHeight - element.scrollTop - element.clientHeight < 360) void loadMoreMail()
            }}
          >
          {visibleMessages.length === 0 ? (
            <div className="empty-state">
              <div className="inner">
                <div className="icon-wrap">{failingAccount ? <TriangleAlert size={28} /> : <MailOpen size={28} />}</div>
                <h3>{failingAccount ? '账户同步失败' : '这里还没有邮件'}</h3>
                <p>{failingAccount ? `${failingAccount.email}：${failingAccount.lastError}` : '同步账户后，邮件会出现在这里。'}</p>
                {failingAccount ? (
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 12 }}>
                    <button className="btn primary" onClick={() => void syncAll(failingAccount.id)}>
                      <RefreshCw size={14} /> 重试同步
                    </button>
                    <button className="btn" onClick={() => openAccountForm('edit', failingAccount.id)}>
                      编辑账户
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            visibleMessages.map((message, index) => (
              <MessageRow
                key={message.id}
                message={message}
                accountLabel={accountLabel(message.accountId)}
                selected={selectedMessage?.id === message.id || selectedIds.includes(message.id)}
                onClick={(event) => {
                  if (event.ctrlKey || event.metaKey) {
                    toggleSelected(message.id, true)
                    return
                  }
                  if (event.shiftKey && selectedMessage) {
                    const start = visibleMessages.findIndex((item) => item.id === selectedMessage.id)
                    const end = index
                    const range = visibleMessages.slice(Math.min(start, end), Math.max(start, end) + 1).map((item) => item.id)
                    setSelectedIds(range)
                    return
                  }
                  setSelectedIds([])
                  void openMessage(message.id)
                }}
                onStar={async () => {
                  await window.onemail.setFlags([message.id], { flagged: !message.starred })
                  await useApp.getState().loadMail()
                }}
                onContextMenu={(event) => {
                  event.preventDefault()
                  setSelectedIds([])
                  setContext({ x: event.clientX, y: event.clientY, id: message.id })
                }}
              />
            ))
          )}
          {loadingMore || hasMore ? (
            <div className="list-more">
              <button className="btn" disabled={loadingMore} onClick={() => void loadMoreMail()}>
                {loadingMore ? <span className="spinner" /> : null}
                {loadingMore ? '正在加载…' : '加载更多邮件'}
              </button>
            </div>
          ) : null}
          </div>
        </div>
        <div className="column-resizer list-resizer" onPointerDown={(event) => startColumnResize(event, 'list')} />
        {selectedMessage ? (
          <Reader
            message={selectedMessage}
            loading={loadingMessage}
            remoteImages={remoteImages}
            onRemoteImages={() => setRemoteImages(true)}
            onClose={closeMessage}
            onArchive={archive}
            onDelete={remove}
            onCompose={openComposer}
            toast={toast}
            onMore={(x, y) => setContext({ x, y, id: selectedMessage.id })}
            onNext={readerIndex >= 0 && readerIndex < visibleMessages.length - 1 ? () => void openMessage(visibleMessages[readerIndex + 1].id) : undefined}
            threadMessages={selectedMessage.threadId
              ? scopedMessages.filter((item) => item.threadId === selectedMessage.threadId || item.id === selectedMessage.id)
              : []}
            onOpenThread={(id) => void openMessage(id)}
          />
        ) : null}
      </div>
      {context ? (
        <MailContextMenu
          x={context.x}
          y={context.y}
          folders={useApp.getState().folders.filter((folder) => folder.accountId === (messages.find((item) => item.id === context.id)?.accountId ?? selectedMessage?.accountId))}
          labels={useApp.getState().labels.filter((label) => label.accountId === (messages.find((item) => item.id === context.id)?.accountId ?? selectedMessage?.accountId))}
          starred={Boolean(messages.find((item) => item.id === context.id)?.starred ?? selectedMessage?.starred)}
          pinned={Boolean(messages.find((item) => item.id === context.id)?.pinned ?? selectedMessage?.pinned)}
          onAction={(action) => void handleContextAction(action)}
          onClose={() => setContext(null)}
        />
      ) : null}
    </div>
  )
}

function MessageRow({
  message,
  accountLabel,
  selected,
  onClick,
  onStar,
  onContextMenu
}: {
  message: MessageSummary
  accountLabel?: string
  selected: boolean
  onClick: (event: React.MouseEvent) => void
  onStar: () => void
  onContextMenu: (event: React.MouseEvent) => void
}) {
  return (
    <div className={cn('message-row', message.unread && 'unread', selected && 'selected')} onClick={onClick} onContextMenu={onContextMenu}>
      <Avatar name={message.from.name} email={message.from.email} unread={message.unread} />
      <div className="message-main">
        <div className="message-line1">
          <span className="message-from">{message.from.name || message.from.email}</span>
          <span className="message-time">{formatMessageDate(message.date)}</span>
        </div>
        <div className="message-subject">
          {message.pinned ? <Pin size={11} /> : null}
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{message.subject || '（无主题）'}</span>
          {message.hasAttachments ? <Paperclip size={11} style={{ flex: '0 0 auto' }} /> : null}
          {message.threadCount && message.threadCount > 1 ? <span className="count-pill" style={{ height: 18, fontSize: 10 }}>{message.threadCount}</span> : null}
        </div>
        <div className="message-snippet">{message.snippet || ' '}</div>
        {accountLabel ? <div className="message-account-tag">{accountLabel}</div> : null}
      </div>
      <div className="message-flags">
        <button
          className={cn('star-button', message.starred && 'starred')}
          onClick={(event) => {
            event.stopPropagation()
            onStar()
          }}
          title={message.starred ? '取消星标' : '加星标'}
        >
          <Star size={15} fill={message.starred ? 'currentColor' : 'none'} />
        </button>
      </div>
    </div>
  )
}

function Reader({
  message,
  loading,
  remoteImages,
  onRemoteImages,
  onClose,
  onArchive,
  onDelete,
  onCompose,
  toast,
  onMore,
  threadMessages,
  onOpenThread,
  onNext
}: {
  message: MessageDetail
  loading: boolean
  remoteImages: boolean
  onRemoteImages: () => void
  onClose: () => void
  onArchive: () => void
  onDelete: () => void
  onCompose: (draft: Record<string, unknown>) => void
  toast: (kind: 'info' | 'success' | 'error', text: string) => void
  onMore?: (x: number, y: number) => void
  threadMessages?: MessageSummary[]
  onOpenThread?: (id: string) => void
  onNext?: () => void
}) {
  const settings = useApp((state) => state.settings)
  const [showDetails, setShowDetails] = useState(false)
  const [aiBusy, setAiBusy] = useState(false)
  const [translation, setTranslation] = useState<string | null>(null)
  const [translationMode, setTranslationMode] = useState<'compare' | 'translated' | 'original'>('compare')
  const [translationBusy, setTranslationBusy] = useState(false)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [quickReply, setQuickReply] = useState('')
  const [labelMenuOpen, setLabelMenuOpen] = useState(false)
  const [labelPromptOpen, setLabelPromptOpen] = useState(false)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const labelMenuRef = useRef<HTMLDivElement>(null)
  const allLabels = useApp((state) => state.labels)
  const accountLabels = useMemo(
    () => allLabels.filter((label) => label.accountId === message.accountId),
    [allLabels, message.accountId]
  )
  const dark = settings?.appearance.theme === 'dark'
  const blockImages = settings?.reading.loadRemoteImages !== 'always' && !remoteImages
  const loginCode = useMemo(() => {
    const match = `${message.subject}\n${message.text}`.match(/(?:code|验证码|verification|passcode|otp)[^\d]{0,20}(\d{4,8})/i)
      ?? `${message.text}`.match(/\b(\d{6})\b/)
    return match?.[1]
  }, [message.subject, message.text])
  const trackerCount = useMemo(() => {
    const tracker = /(\/open\.(gif|png|php|aspx|jsp)|pixel\.|mailtrack\.io|gmass\.co|lemlist\.com|mixmax\.com|sidekickopen|\/track\/open|\/tracking\/pixel|\/trk\/open)/i
    return [...message.html.matchAll(/<img\b[^>]*\bsrc\s*=\s*(["'])(.*?)\1[^>]*>/gi)]
      .filter((match) => tracker.test(match[2])).length
  }, [message.html])
  const srcDoc = useMemo(
    () => htmlDocument(message.html, {
      dark: Boolean(dark),
      blockImages,
      blockTrackers: Boolean(settings?.privacy.blockTrackers),
      fontSize: 15
    }),
    [message.html, dark, blockImages, settings?.privacy.blockTrackers]
  )

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (event.data?.type === 'onemail-link' && typeof event.data.url === 'string') {
        void window.onemail.openExternal(event.data.url)
      }
    }
    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [])

  useEffect(() => {
    setTranslation(null)
    setTranslationMode('compare')
    setSuggestions([])
    setLabelMenuOpen(false)
    setLabelPromptOpen(false)
  }, [message.id])

  useEffect(() => {
    if (!labelMenuOpen) return
    const handler = (event: MouseEvent) => {
      if (labelMenuRef.current && !labelMenuRef.current.contains(event.target as Node)) setLabelMenuOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [labelMenuOpen])

  const updateMessageLabels = (next: string[]) => {
    useApp.setState((state) => ({
      selectedMessage: state.selectedMessage?.id === message.id
        ? { ...state.selectedMessage, labels: next }
        : state.selectedMessage,
      messages: state.messages.map((item) => item.id === message.id ? { ...item, labels: next } : item)
    }))
  }

  const labelIsActive = (name: string) => message.labels.some((label) => label.toLowerCase() === name.toLowerCase())

  const applyLabelChange = async (names: string[], add: boolean) => {
    if (!names.length) return
    const previous = message.labels
    const next = new Set(previous)
    for (const name of names) {
      if (add) next.add(name)
      else {
        for (const existing of previous) {
          if (existing.toLowerCase() === name.toLowerCase()) next.delete(existing)
        }
      }
    }
    updateMessageLabels([...next])
    try {
      await window.onemail.setLabels([message.id], names, add)
    } catch (error) {
      updateMessageLabels(previous)
      toast('error', error instanceof Error ? error.message : String(error))
    }
  }

  const toggleLabel = (labelName: string) => {
    const active = message.labels.find((label) => label.toLowerCase() === labelName.toLowerCase())
    void applyLabelChange([active ?? labelName], !active)
  }

  const removeAllLabels = () => {
    void applyLabelChange([...message.labels], false)
  }

  const createAndApplyLabel = async (value: string) => {
    const name = value.trim()
    if (!name) return
    try {
      const existing = accountLabels.find((label) => label.name.toLowerCase() === name.toLowerCase())
      if (existing) {
        if (!labelIsActive(existing.name)) await applyLabelChange([existing.name], true)
      } else {
        const created = await window.onemail.createLabel(message.accountId, name, colorFor(name))
        useApp.setState((state) => ({
          labels: [...state.labels.filter((label) => label.id !== created.id), created]
        }))
        await applyLabelChange([created.name], true)
      }
      setLabelPromptOpen(false)
      setLabelMenuOpen(false)
      toast('success', existing ? `已标记「${displayLabel(name)}」` : `已新建标签「${displayLabel(name)}」并标记`)
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    }
  }

  const translateMail = async () => {
    setTranslationBusy(true)
    try {
      const result = await window.onemail.ai({
        kind: 'translate',
        messageIds: [message.id],
        language: settings?.reading.translationTarget
      })
      setTranslation(result.text.trim())
      setTranslationMode('compare')
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setTranslationBusy(false)
    }
  }

  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    const timer = window.setTimeout(() => {
      try {
        const height = frame.contentDocument?.documentElement.scrollHeight ?? 420
        frame.style.height = `${Math.max(420, height + 20)}px`
      } catch {
        // ignored
      }
    }, 80)
    return () => window.clearTimeout(timer)
  }, [translation, translationMode])

  const suggestReplies = async () => {
    setAiBusy(true)
    try {
      const result = await window.onemail.ai({
        kind: 'reply',
        messageIds: [message.id],
        instruction: 'Return exactly three short alternative replies, one per line, with no numbering and no extra commentary.'
      })
      setSuggestions(result.text.split('\n').map((line) => line.replace(/^\s*[-*\d.)]+\s*/, '').trim()).filter(Boolean).slice(0, 3))
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setAiBusy(false)
    }
  }

  const replyDraft = (mode: 'reply' | 'replyAll' | 'forward') => {
    const quoted = message.text || message.html.replace(/<[^>]+>/g, ' ').slice(0, 4000)
    const to = mode === 'forward' ? [] : [message.from]
    const cc = mode === 'replyAll' ? [...message.to, ...message.cc].filter((item) => item.email !== message.from.email) : []
    onCompose({
      mode,
      accountId: message.accountId,
      to,
      cc,
      subject: mode === 'forward' ? `Fwd: ${message.subject}` : message.subject.startsWith('Re:') ? message.subject : `Re: ${message.subject}`,
      text: `\n\n${mode === 'forward' ? '---------- 转发邮件 ----------' : ''}\n发件人：${addressLine(message.from)}\n日期：${formatFullDate(message.date)}\n主题：${message.subject}\n\n${quoted}`,
      html: `<div><br></div><div><br></div><blockquote type="cite">${escapeHtml(quoted).replace(/\n/g, '<br>')}</blockquote>`,
      inReplyTo: message.messageId,
      references: [...message.references, message.messageId].filter(Boolean),
      attachments: mode === 'forward' ? message.attachments.filter((item) => item.path).map((item) => ({ id: item.id, filename: item.filename, contentType: item.contentType, size: item.size, path: item.path! })) : []
    })
  }

  return (
    <section className="reader-pane">
      <div className="reader-head">
        <div className="reader-actions">
          <button className="icon-button" onClick={onClose} title="返回列表">
            <ArrowLeft size={17} />
          </button>
          <button className="icon-button" title="下一封" disabled={!onNext} onClick={onNext}>
            <ArrowRight size={17} />
          </button>
          <span className="toolbar-sep" />
          <button className="icon-button" onClick={onArchive} title="归档">
            <Archive size={17} />
          </button>
          <button className="icon-button" onClick={onDelete} title="删除">
            <Trash2 size={17} />
          </button>
          <button className="icon-button" onClick={() => replyDraft('reply')} title="回复">
            <Reply size={17} />
          </button>
          <button className="icon-button" onClick={() => replyDraft('replyAll')} title="回复所有人">
            <ReplyAll size={17} />
          </button>
          <button className="icon-button" onClick={() => replyDraft('forward')} title="转发">
            <ArrowRight size={17} />
          </button>
          <span className="toolbar-sep" />
          <div className="reader-label-tools" ref={labelMenuRef}>
            <Tag size={14} className="reader-label-tools-icon" />
            {message.labels.slice(0, 2).map((label) => (
              <span
                key={label}
                className="reader-label-chip"
                style={{ '--label-color': accountLabels.find((item) => item.name === label)?.color ?? colorFor(label) } as React.CSSProperties}
              >
                <span className="reader-label-swatch" />
                {displayLabel(label)}
                <button title="移除标签" onClick={() => toggleLabel(label)}>
                  <X size={10} />
                </button>
              </span>
            ))}
            {message.labels.length > 2 ? (
              <button className="reader-label-more" onClick={() => setLabelMenuOpen(true)}>
                +{message.labels.length - 2}
              </button>
            ) : null}
            <button
              className={cn('reader-label-add', labelMenuOpen && 'active')}
              title={message.labels.length ? '添加或管理标签' : '添加标签'}
              onClick={(event) => {
                event.stopPropagation()
                setLabelMenuOpen((value) => !value)
              }}
            >
              <Plus size={12} /> 标签
            </button>
            {labelMenuOpen ? (
              <div className="label-popover" onClick={(event) => event.stopPropagation()}>
                <div className="label-popover-head"><Tag size={12} /> 标签</div>
                <div className="label-popover-list">
                  {accountLabels.length ? accountLabels.map((label) => {
                    const checked = message.labels.some((item) => item.toLowerCase() === label.name.toLowerCase())
                    return (
                      <button key={label.id} className="label-popover-item" onClick={() => toggleLabel(label.name)}>
                        <span className={cn('label-checkbox', checked && 'checked')}>
                          {checked ? <Check size={11} /> : null}
                        </span>
                        <span className="label-color-square" style={{ background: label.color }} />
                        <span className="label-popover-name">{displayLabel(label.name)}</span>
                      </button>
                    )
                  }) : <div className="label-popover-empty">还没有标签</div>}
                </div>
                <div className="label-popover-sep" />
                <button
                  className="label-popover-action"
                  disabled={!message.labels.length}
                  onClick={removeAllLabels}
                >
                  取消所有标签
                </button>
                <div className="label-popover-sep" />
                <button className="label-popover-action" onClick={() => setLabelPromptOpen(true)}>
                  新建标签并标记
                </button>
                <button
                  className="label-popover-action"
                  onClick={() => {
                    setLabelMenuOpen(false)
                    useApp.getState().openSettings('labels')
                  }}
                >
                  管理标签
                </button>
              </div>
            ) : null}
          </div>
          <span className="spacer" />
          <button className="icon-button" title="移动到文件夹" onClick={(event) => onMore?.(event.clientX, event.clientY)}>
            <Folder size={16} />
          </button>
          <button className="icon-button" title="标为未读" onClick={async () => {
            await window.onemail.setFlags([message.id], { seen: false })
            await useApp.getState().loadMail()
            toast('success', '已标为未读')
          }}>
            <MailOpen size={16} />
          </button>
          <button className="icon-button" title="更多" onClick={(event) => onMore?.(event.clientX, event.clientY)}><MoreHorizontal size={17} /></button>
        </div>
        <h1 className="reader-subject">{message.subject || '（无主题）'}</h1>
        <div className="reader-sender-row">
          <Avatar name={message.from.name} email={message.from.email} />
          <div className="sender-info">
            <div className="sender-name">
              <span className="sender-name-text">{message.from.name || message.from.email}</span>
              <button className="sender-email" onClick={() => setShowDetails((value) => !value)}>
                {message.from.email}
                <ChevronDown size={11} />
              </button>
            </div>
            <div className="sender-recipient">
              收件人：{message.to.length <= 1 ? '我' : message.to.map((item) => item.name || item.email).join(', ')}
            </div>
          </div>
          <div className="reader-date">{formatFullDate(message.date)}</div>
        </div>
        {showDetails ? (
          <div className="banner" style={{ display: 'block', marginTop: 10, marginBottom: 0 }}>
            <div><b>发件人：</b>{addressLine(message.from)}</div>
            <div><b>收件人：</b>{message.to.map(addressLine).join(', ') || message.accountId}</div>
            {message.cc.length ? <div><b>抄送：</b>{message.cc.map(addressLine).join(', ')}</div> : null}
            <div className="mono" style={{ marginTop: 6, fontSize: 10.5 }}>{message.messageId}</div>
          </div>
        ) : null}
      </div>
      <div className="reader-scroll">
        {loading ? <div className="loading-bar" style={{ marginBottom: 12 }} /> : null}
        {message.calendarText ? (
          <div className="reader-ai-strip">
            <button className="pill-button" onClick={async () => {
              const parsed = parseIcs(message.calendarText ?? '')
              if (!parsed) {
                toast('error', '无法读取这个日历邀请')
                return
              }
              await window.onemail.saveEvent({
                id: crypto.randomUUID(),
                accountId: message.accountId,
                calendarName: '邀请',
                color: '#10b981',
                title: parsed.title,
                start: parsed.start,
                end: parsed.end,
                allDay: false,
                attendees: [message.from],
                location: parsed.location,
                notes: parsed.notes,
                invitationMessageId: message.id,
                status: 'confirmed'
              })
              toast('success', '已添加到日历')
            }}>添加到日历</button>
          </div>
        ) : null}
        {threadMessages && threadMessages.length > 1 ? (
          <div className="thread-strip">
            <span className="faint">对话 {threadMessages.length} 封</span>
            {threadMessages.slice(0, 8).map((item) => (
              <button
                key={item.id}
                className={cn('pill-button', item.id === message.id && 'primary')}
                onClick={() => onOpenThread?.(item.id)}
                title={item.subject}
              >
                {item.from.name || item.from.email} · {formatMessageDate(item.date)}
              </button>
            ))}
          </div>
        ) : null}
        {suggestions.length ? (
          <div className="banner" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <span style={{ width: '100%', fontWeight: 600 }}>AI 建议的回复</span>
            {suggestions.map((suggestion, index) => (
              <button
                key={index}
                className="pill-button"
                style={{ whiteSpace: 'normal', textAlign: 'left', height: 'auto', padding: '7px 10px', borderRadius: 8 }}
                onClick={() => {
                  onCompose({
                    mode: 'reply',
                    accountId: message.accountId,
                    to: [message.from],
                    subject: message.subject.startsWith('Re:') ? message.subject : `Re: ${message.subject}`,
                    text: suggestion,
                    html: `<p>${suggestion.replace(/\n/g, '<br>')}</p>`,
                    inReplyTo: message.messageId,
                    references: [...message.references, message.messageId].filter(Boolean)
                  })
                  setSuggestions([])
                }}
              >
                {suggestion}
              </button>
            ))}
            <button onClick={() => setSuggestions([])}>关闭</button>
          </div>
        ) : null}
        {(blockImages && /<img/i.test(message.html)) || message.listUnsubscribe ? (
          <div className="banner reader-status">
            <ShieldAlert size={15} />
            <span>{trackerCount ? `已阻止 ${trackerCount} 个跟踪器。` : blockImages && /<img/i.test(message.html) ? '已拦截远程图片。' : '这是一封订阅邮件。'}</span>
            <span className="spacer" />
            {blockImages && /<img/i.test(message.html) ? <button onClick={onRemoteImages}>显示图片</button> : null}
            {message.listUnsubscribe ? (
              <button onClick={async () => {
                const result = await window.onemail.unsubscribe(message.id)
                toast(result.ok ? 'success' : 'error', result.message)
              }}>取消订阅</button>
            ) : null}
          </div>
        ) : null}
        {loginCode ? (
          <div className="banner" style={{ borderColor: 'color-mix(in srgb, var(--green) 40%, var(--border))' }}>
            <span className="mono" style={{ fontSize: 18, fontWeight: 700, letterSpacing: '0.12em', color: 'var(--green)' }}>{loginCode}</span>
            <span>登录验证码</span>
            <button onClick={() => void navigator.clipboard.writeText(loginCode)}>复制</button>
          </div>
        ) : null}
        {!translation ? (
          <div className="reader-ai-strip">
            <button className="pill-button" disabled={translationBusy} onClick={() => void translateMail()}>
              {translationBusy ? <span className="spinner" style={{ width: 12, height: 12 }} /> : <Languages size={13} />}
              {translationBusy ? '翻译中…' : '翻译正文'}
            </button>
          </div>
        ) : (
          <div className="translation-toolbar">
            <span className="translation-title"><Languages size={14} /> 译文</span>
            <div className="translation-modes" role="group" aria-label="译文显示方式">
              <button className={cn(translationMode === 'compare' && 'active')} onClick={() => setTranslationMode('compare')}>对照</button>
              <button className={cn(translationMode === 'translated' && 'active')} onClick={() => setTranslationMode('translated')}>仅译文</button>
              <button className={cn(translationMode === 'original' && 'active')} onClick={() => setTranslationMode('original')}>仅原文</button>
            </div>
            <span className="spacer" />
            <button className="translation-link" disabled={translationBusy} onClick={() => void translateMail()}>
              {translationBusy ? '翻译中…' : '重新翻译'}
            </button>
            <button className="translation-link" onClick={() => { setTranslation(null); setTranslationMode('compare') }}>还原</button>
          </div>
        )}
        <div className={cn('translation-body-wrap', translation && translationMode === 'compare' && 'dual')}>
          {translationMode !== 'translated' ? (
            <div className="translation-pane">
              {translation && translationMode === 'compare' ? <div className="translation-label">原文</div> : null}
              <iframe
                ref={frameRef}
                className="html-frame"
                sandbox="allow-same-origin allow-popups"
                srcDoc={srcDoc}
                onLoad={() => {
                  const frame = frameRef.current
                  if (!frame) return
                  try {
                    const height = frame.contentDocument?.documentElement.scrollHeight ?? 420
                    frame.style.height = `${Math.max(420, height + 20)}px`
                  } catch {
                    // ignored
                  }
                }}
              />
            </div>
          ) : null}
          {translation && translationMode !== 'original' ? (
            <div className="translation-pane">
              {translationMode === 'compare' ? <div className="translation-label">译文</div> : null}
              <div className="translation-body">{translation}</div>
            </div>
          ) : null}
        </div>
        {message.attachments.length ? (
          <div className="attachment-grid">
            {message.attachments.map((attachment) => (
              <button
                key={attachment.id}
                className="attachment-chip"
                onClick={async () => {
                  const file = await window.onemail.saveAttachment(message.id, attachment.id)
                  if (file) {
                    toast('success', `已保存：${file}`)
                    void window.onemail.openPath(file)
                  }
                }}
              >
                <FileText size={18} />
                <span style={{ minWidth: 0 }}>
                  <span className="name">{attachment.filename}</span>
                  <span className="size">{formatBytes(attachment.size)}</span>
                </span>
                <Download size={14} />
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="quick-reply-bar">
        <button className="quick-reply-mark" onClick={() => void suggestReplies()} title="AI 建议回复">
          {aiBusy ? <span className="spinner" style={{ width: 13, height: 13 }} /> : <Sparkles size={15} />}
        </button>
        <input
          value={quickReply}
          onChange={(event) => setQuickReply(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && quickReply.trim()) {
              event.preventDefault()
              onCompose({
                mode: 'reply',
                accountId: message.accountId,
                to: [message.from],
                subject: message.subject.startsWith('Re:') ? message.subject : `Re: ${message.subject}`,
                text: quickReply,
                html: `<p>${escapeHtml(quickReply).replace(/\n/g, '<br>')}</p>`,
                inReplyTo: message.messageId,
                references: [...message.references, message.messageId].filter(Boolean)
              })
              setQuickReply('')
            }
          }}
          placeholder="告诉他们对你不感兴趣…"
        />
        <button
          className="quick-reply-send"
          disabled={!quickReply.trim()}
          onClick={() => {
            onCompose({
              mode: 'reply',
              accountId: message.accountId,
              to: [message.from],
              subject: message.subject.startsWith('Re:') ? message.subject : `Re: ${message.subject}`,
              text: quickReply,
              html: `<p>${escapeHtml(quickReply).replace(/\n/g, '<br>')}</p>`,
              inReplyTo: message.messageId,
              references: [...message.references, message.messageId].filter(Boolean)
            })
            setQuickReply('')
          }}
          title="回复"
        >
          <ArrowRight size={15} />
        </button>
      </div>
      {labelPromptOpen ? (
        <PromptDialog
          title="新建标签并标记"
          description={`为「${message.subject || '（无主题）'}」新建一个标签，并立即添加到这封邮件。`}
          placeholder="标签名称，例如：工作、客户、账单"
          submitLabel="新建并标记"
          validate={(value) => value.trim() ? undefined : '请输入标签名称'}
          onSubmit={(value) => createAndApplyLabel(value)}
          onCancel={() => setLabelPromptOpen(false)}
        />
      ) : null}
    </section>
  )
}
