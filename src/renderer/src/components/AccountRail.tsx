import { Layers3, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../store'
import { cn } from '../utils'
import { ProviderLogo } from './ProviderLogo'
import { WorkspaceLogo } from './WorkspaceLogo'

function badge(value: number, unreadLabel: string) {
  if (!value) return null
  return <span className="rail-unread" aria-label={unreadLabel}>{value > 99 ? '99+' : value}</span>
}

export function AccountRail() {
  const { t } = useTranslation()
  const accounts = useApp(state => state.accounts)
  const workspaces = useApp(state => state.workspaces)
  const accountFilter = useApp(state => state.accountFilter)
  const activeWorkspaceId = useApp(state => state.activeWorkspaceId)
  const unreadByAccount = useApp(state => state.unreadByAccount)
  const setAccountFilter = useApp(state => state.setAccountFilter)
  const setActiveWorkspace = useApp(state => state.setActiveWorkspace)
  const setView = useApp(state => state.setView)
  const openAccountForm = useApp(state => state.openAccountForm)
  const openSettings = useApp(state => state.openSettings)
  const visible = accounts.filter(account => account.enabled && !account.hidden)
  const allUnread = visible.reduce((sum, account) => sum + (unreadByAccount[account.id] ?? 0), 0)
  const unreadFor = (accountIds: string[]) => visible
    .filter(account => accountIds.includes(account.id))
    .reduce((sum, account) => sum + (unreadByAccount[account.id] ?? 0), 0)
  const chooseAll = () => {
    setActiveWorkspace('')
    setAccountFilter('')
    setView('mail')
  }
  const chooseAccount = (id: string) => {
    setAccountFilter(id)
    setView('mail')
  }
  const chooseWorkspace = (id: string) => {
    setActiveWorkspace(id)
    setView('mail')
  }
  return <aside className="account-rail" aria-label={t('common.rail.label')}>
    <div className="account-rail-scroll">
      <button
        className={cn('rail-scope-button', !accountFilter && !activeWorkspaceId && 'active')}
        aria-pressed={!accountFilter && !activeWorkspaceId}
        title={t('common.rail.allMailboxes', { count: allUnread })}
        onClick={chooseAll}
      >
        <span className="rail-scope-logo all"><Layers3 size={23}/></span>
        {badge(allUnread, t('common.rail.unread', { count: allUnread }))}
      </button>
      <div className="rail-separator" />
      {visible.map(account => {
        const unread = unreadByAccount[account.id] ?? 0
        return <button
          key={account.id}
          className={cn('rail-scope-button', accountFilter === account.id && 'active')}
          data-account-id={account.id}
          aria-pressed={accountFilter === account.id}
          title={`${account.displayName || account.email}${unread ? ` · ${t('common.rail.unread', { count: unread })}` : ''}`}
          onClick={() => chooseAccount(account.id)}
        >
          <ProviderLogo email={account.email} provider={account.provider} size={33}/>
          {badge(unread, t('common.rail.unread', { count: unread }))}
          {account.lastError && <span className="rail-sync-error" title={account.lastError}/>}
        </button>
      })}
      <button className="rail-add-button" title={t('common.rail.addAccount')} aria-label={t('common.rail.addAccount')} onClick={() => openAccountForm('add')}>
        <Plus size={19}/>
      </button>
      {workspaces.length > 0 && <div className="rail-separator" />}
      {workspaces.map(workspace => {
        const unread = unreadFor(workspace.accountIds)
        return <button
          key={workspace.id}
          className={cn('rail-scope-button', !accountFilter && activeWorkspaceId === workspace.id && 'active')}
          data-workspace-id={workspace.id}
          aria-pressed={!accountFilter && activeWorkspaceId === workspace.id}
          title={`${workspace.name} · ${t('common.rail.accounts', { count: workspace.accountIds.length })}${unread ? ` · ${t('common.rail.unread', { count: unread })}` : ''}`}
          onClick={() => chooseWorkspace(workspace.id)}
        >
          <WorkspaceLogo workspace={workspace} size={34}/>
          {badge(unread, t('common.rail.unread', { count: unread }))}
        </button>
      })}
      <button className="rail-add-button" title={t('common.rail.addWorkspace')} aria-label={t('common.rail.addWorkspace')} onClick={() => openSettings('workspaces')}>
        <Plus size={19}/>
      </button>
    </div>
  </aside>
}
