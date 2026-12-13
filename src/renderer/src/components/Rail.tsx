import {
  Archive,
  CalendarDays,
  Inbox,
  Mail,
  Monitor,
  Moon,
  NotebookPen,
  Settings,
  Sun,
  Users
} from 'lucide-react'
import { useApp } from '../store'
import { cn } from '../utils'
import type { Account } from '../../../shared/types'
import { PRODUCT_NAME } from './Brand'
import { ProviderLogo } from './ProviderLogo'

export function Rail() {
  const accounts = useApp((state) => state.accounts)
  const folders = useApp((state) => state.folders)
  const workspaces = useApp((state) => state.workspaces)
  const activeWorkspaceId = useApp((state) => state.activeWorkspaceId)
  const view = useApp((state) => state.view)
  const scope = useApp((state) => state.scope)
  const accountFilter = useApp((state) => state.accountFilter)
  const unread = useApp((state) => state.totalUnread)
  const allMessages = useApp((state) => state.messages)
  const settings = useApp((state) => state.settings)
  const setSettings = useApp((state) => state.setSettings)
  const setView = useApp((state) => state.setView)
  const setScope = useApp((state) => state.setScope)
  const setAccountFilter = useApp((state) => state.setAccountFilter)
  const openSettings = useApp((state) => state.openSettings)

  const accountActive = (account: Account) => accountFilter === account.id
  const workspace = workspaces.find((item) => item.id === activeWorkspaceId)
  const visibleAccounts = (workspace ? accounts.filter((account) => workspace.accountIds.includes(account.id)) : accounts)
    .filter((account) => account.enabled && !account.hidden)
  const visibleIds = new Set(visibleAccounts.map((account) => account.id))
  const scopedUnread = workspace
    ? allMessages.filter((message) => message.unread && visibleIds.has(message.accountId)).length
    : unread
  const accountUnread = (accountId: string) =>
    folders.filter((folder) => folder.accountId === accountId).reduce((sum, folder) => sum + (folder.unread ?? 0), 0)
  const theme = settings?.appearance.theme ?? 'system'
  const setTheme = (next: 'light' | 'dark' | 'system') => {
    if (!settings || settings.appearance.theme === next) return
    const updated = { ...settings, appearance: { ...settings.appearance, theme: next } }
    setSettings(updated)
    void window.onemail.saveSettings(updated)
  }

  return (
    <aside className="rail">
      <div className="rail-app" title={PRODUCT_NAME}>
        <Mail size={22} strokeWidth={2.1} />
      </div>
      <button
        className={cn('rail-button', view === 'mail' && !accountFilter && scope.kind === 'unified' && 'active')}
        onClick={() => setScope({ kind: 'unified', unified: 'inbox' })}
        title="所有收件箱"
      >
        <Inbox size={21} />
        {scopedUnread > 0 ? <span className="badge">{scopedUnread > 99 ? '99+' : scopedUnread}</span> : null}
      </button>
      <button
        className={cn('rail-button', view === 'mail' && scope.kind === 'unified' && scope.unified === 'archive' && 'active')}
        onClick={() => setScope({ kind: 'unified', unified: 'archive' })}
        title="所有归档"
      >
        <Archive size={20} />
      </button>
      <button
        className={cn('rail-button', view === 'calendar' && 'active')}
        onClick={() => setView('calendar')}
        title="日历"
      >
        <CalendarDays size={20} />
      </button>
      <button
        className={cn('rail-button', view === 'notes' && 'active')}
        onClick={() => setView('notes')}
        title="备忘录"
      >
        <NotebookPen size={20} />
      </button>
      <button
        className={cn('rail-button', view === 'contacts' && 'active')}
        onClick={() => setView('contacts')}
        title="通讯录"
      >
        <Users size={20} />
      </button>
      {visibleAccounts.map((account) => (
        <button
          key={account.id}
          className={cn('rail-account', accountActive(account) && 'active')}
          title={account.email}
          onClick={() => setAccountFilter(account.id)}
        >
          <ProviderLogo email={account.email} provider={account.provider} size={26} />
          {accountUnread(account.id) ? (
            <span className="badge">{accountUnread(account.id) > 99 ? '99+' : accountUnread(account.id)}</span>
          ) : null}
        </button>
      ))}
      <div className="rail-spacer" />
      <div className="rail-theme" role="group" aria-label="主题">
        <button className={cn(theme === 'light' && 'active')} onClick={() => setTheme('light')} title="浅色主题">
          <Sun size={17} />
        </button>
        <button className={cn(theme === 'dark' && 'active')} onClick={() => setTheme('dark')} title="深色主题">
          <Moon size={16} />
        </button>
        <button className={cn(theme === 'system' && 'active')} onClick={() => setTheme('system')} title="跟随系统">
          <Monitor size={16} />
        </button>
      </div>
      <button className="rail-button" onClick={() => openSettings('general')} title="设置">
        <Settings size={20} />
      </button>
    </aside>
  )
}
