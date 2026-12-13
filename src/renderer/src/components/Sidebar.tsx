import {
  Archive,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  Inbox,
  Mail,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  Users
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useApp, type MailScope } from '../store'
import { cn, displayLabel } from '../utils'
import { needsReply } from '../utils'

function active(scope: MailScope, candidate: MailScope): boolean {
  if (scope.kind !== candidate.kind) return false
  if (scope.kind === 'unified' && candidate.kind === 'unified') return scope.unified === candidate.unified
  if (scope.kind === 'label' && candidate.kind === 'label') return scope.label === candidate.label
  if (scope.kind === 'folder' && candidate.kind === 'folder') return scope.folderPath === candidate.folderPath
  if (scope.kind === 'account' && candidate.kind === 'account') return scope.accountId === candidate.accountId
  if (scope.kind === 'starred' && candidate.kind === 'starred') return true
  if (scope.kind === 'needsReply' && candidate.kind === 'needsReply') return true
  if (scope.kind === 'vip' && candidate.kind === 'vip') return true
  return false
}

export function Sidebar() {
  const scope = useApp((state) => state.scope)
  const accountFilter = useApp((state) => state.accountFilter)
  const contactsFilter = useApp((state) => state.contactsFilter)
  const view = useApp((state) => state.view)
  const accounts = useApp((state) => state.accounts)
  const workspaces = useApp((state) => state.workspaces)
  const activeWorkspaceId = useApp((state) => state.activeWorkspaceId)
  const labels = useApp((state) => state.labels)
  const folders = useApp((state) => state.folders)
  const messages = useApp((state) => state.messages)
  const setScope = useApp((state) => state.setScope)
  const setContactsFilter = useApp((state) => state.setContactsFilter)
  const setView = useApp((state) => state.setView)
  const openComposer = useApp((state) => state.openComposer)
  const openSettings = useApp((state) => state.openSettings)
  const setAiOpen = useApp((state) => state.setAiOpen)
  const [moreMailOpen, setMoreMailOpen] = useState(false)
  const [labelsOpen, setLabelsOpen] = useState(true)
  const [smartFoldersOpen, setSmartFoldersOpen] = useState(true)

  const currentMessages = useMemo(
    () => accountFilter ? messages.filter((message) => message.accountId === accountFilter) : messages,
    [messages, accountFilter]
  )
  const starredCount = useMemo(() => currentMessages.filter((message) => message.starred).length, [currentMessages])
  const draftCount = useMemo(() => currentMessages.filter((message) => message.draft).length, [currentMessages])
  const needsReplyCount = useMemo(() => currentMessages.filter((message) => needsReply(message)).length, [currentMessages])
  const activeWorkspace = workspaces.find((workspace) => workspace.id === activeWorkspaceId)
  const workspaceAccounts = (activeWorkspace ? accounts.filter((account) => activeWorkspace.accountIds.includes(account.id)) : accounts)
    .filter((account) => account.enabled && !account.hidden)
  const visibleLabels = useMemo(() => {
    const seen = new Set<string>()
    const activeAccountIds = new Set(workspaceAccounts.map((account) => account.id))
    return labels.filter((label) => {
      if (!activeAccountIds.has(label.accountId)) return false
      if (accountFilter && label.accountId !== accountFilter) return false
      const key = label.name.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [labels, workspaceAccounts, accountFilter])
  const scopedAccountIds = new Set(accountFilter ? [accountFilter] : workspaceAccounts.map((account) => account.id))
  const scopedUnread = folders
    .filter((folder) => scopedAccountIds.has(folder.accountId))
    .reduce((sum, folder) => sum + (folder.unread ?? 0), 0)
  const focusedInbox = Boolean(accountFilter || activeWorkspaceId)

  type SidebarItem = { label: string; icon: React.ReactNode; scope?: MailScope; count?: number; onClick?: () => void; active?: boolean }
  const standard: SidebarItem[] = [
    { label: focusedInbox ? '收件箱' : '所有收件箱', icon: <Inbox size={17} />, scope: { kind: 'unified', unified: 'inbox' }, count: scopedUnread },
    { label: '重要联系人', icon: <Star size={17} />, scope: { kind: 'vip' } },
    { label: '已加星标', icon: <Star size={17} />, scope: { kind: 'starred' }, count: starredCount },
    { label: focusedInbox ? '已发邮件' : '所有已发邮件', icon: <Send size={17} />, scope: { kind: 'unified', unified: 'sent' } },
    { label: focusedInbox ? '草稿' : '所有草稿', icon: <FileText size={17} />, scope: { kind: 'unified', unified: 'drafts' }, count: draftCount },
    { label: focusedInbox ? '垃圾邮件' : '所有垃圾邮件', icon: <ShieldAlert size={17} />, scope: { kind: 'unified', unified: 'spam' } }
  ]
  const extra: SidebarItem[] = [
    { label: '需要回复', icon: <Mail size={17} />, scope: { kind: 'needsReply' }, count: needsReplyCount },
    { label: focusedInbox ? '归档' : '所有归档', icon: <Archive size={17} />, scope: { kind: 'unified', unified: 'archive' } },
    { label: focusedInbox ? '已删除邮件' : '所有已删除邮件', icon: <Trash2 size={17} />, scope: { kind: 'unified', unified: 'trash' } }
  ]

  return (
    <aside className="sidebar">
      <div className="sidebar-drag-region" />
      <div className="sidebar-head">
        <button className="new-message" onClick={() => openComposer({ mode: 'new', accountId: accountFilter || workspaceAccounts[0]?.id })}>
          <span>新建邮件</span>
          <kbd>Ctrl N</kbd>
        </button>
        <button className="attach-button" title="onemail AI" onClick={() => setAiOpen(true)}>
          <Sparkles size={18} />
        </button>
      </div>
      <div className="sidebar-scroll">
        <div className="section-label">邮箱</div>
        {standard.map((item) => (
          <div
            key={item.label}
            className={cn('sidebar-row', (item.active ?? (item.scope ? active(scope, item.scope) : false)) && 'active')}
            onClick={() => item.onClick ? item.onClick() : item.scope ? setScope(item.scope) : undefined}
          >
            <span className="icon">{item.icon}</span>
            <span className="name">{item.label}</span>
            {item.count ? <span className="count">{item.count}</span> : null}
          </div>
        ))}
        <div
          className={cn('sidebar-row', view === 'contacts' && 'active')}
          onClick={() => { setContactsFilter('all'); setView('contacts') }}
        >
          <span className="icon"><Users size={16} /></span>
          <span className="name">通讯录</span>
        </div>
        <div className="sidebar-row more-row" onClick={() => setMoreMailOpen((value) => !value)}>
          <span className="icon">{moreMailOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</span>
          <span className="name">{moreMailOpen ? '收起' : '更多'}</span>
        </div>
        {moreMailOpen ? extra.map((item) => (
          <div
            key={item.label}
            className={cn('sidebar-row', (item.active ?? (item.scope ? active(scope, item.scope) : false)) && 'active')}
            onClick={() => item.onClick ? item.onClick() : item.scope ? setScope(item.scope) : undefined}
          >
            <span className="icon">{item.icon}</span>
            <span className="name">{item.label}</span>
            {item.count ? <span className="count">{item.count}</span> : null}
          </div>
        )) : null}

        {visibleLabels.length > 0 ? (
          <>
            <div className="section-label clickable" onClick={() => setLabelsOpen((value) => !value)}>
              <span>标签</span>
              <button
                className="section-actions"
                title={labelsOpen ? '收起标签' : '展开标签'}
                onClick={(event) => {
                  event.stopPropagation()
                  setLabelsOpen((value) => !value)
                }}
              >
                {labelsOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </button>
            </div>
            {labelsOpen ? (
              <>
                {visibleLabels.map((label) => {
                  const labelScope: MailScope = { kind: 'label', accountId: label.accountId, label: label.name }
                  return (
                    <div
                      key={label.id}
                      className={cn('sidebar-row', active(scope, labelScope) && 'active')}
                      onClick={() => setScope(labelScope)}
                    >
                      <span className="label-dot" style={{ color: label.name.toLowerCase() === 'newsletters' ? '#10b981' : label.color }} />
                      <span className="name">{displayLabel(label.name)}</span>
                    </div>
                  )
                })}
                <div className="sidebar-row new-item-row" onClick={() => openSettings('labels')}>
                  <span className="icon"><Plus size={16} /></span>
                  <span className="name">新建标签</span>
                </div>
              </>
            ) : null}
          </>
        ) : null}

        <div className="section-label clickable" onClick={() => setSmartFoldersOpen((value) => !value)}>
          <span>智能文件夹</span>
          <button
            className="section-actions"
            title={smartFoldersOpen ? '收起智能文件夹' : '展开智能文件夹'}
            onClick={(event) => {
              event.stopPropagation()
              setSmartFoldersOpen((value) => !value)
            }}
          >
            {smartFoldersOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        </div>
        {smartFoldersOpen ? (
          <>
            <div
              className={cn('sidebar-row', scope.kind === 'category' && scope.category === 'Receipts' && 'active')}
              onClick={() => setScope({ kind: 'category', category: 'Receipts' })}
            >
              <span className="icon"><Folder size={16} /></span>
              <span className="name">发票</span>
            </div>
            <div
              className={cn('sidebar-row', scope.kind === 'category' && scope.category === 'Newsletters' && 'active')}
              onClick={() => setScope({ kind: 'category', category: 'Newsletters' })}
            >
              <span className="icon"><Folder size={16} /></span>
              <span className="name">新闻通讯</span>
            </div>
            <div className="sidebar-row" onClick={() => openSettings('rules')}>
              <span className="icon"><Plus size={16} /></span>
              <span className="name">新建智能文件夹</span>
            </div>
          </>
        ) : null}

      </div>
    </aside>
  )
}
