import { Layers3, Plus } from 'lucide-react'
import { useApp } from '../store'
import { cn } from '../utils'
import { ProviderLogo } from './ProviderLogo'
import { WorkspaceLogo } from './WorkspaceLogo'

function badge(value: number) {
  if (!value) return null
  return <span className="rail-unread" aria-label={`${value} 封未读`}>{value > 99 ? '99+' : value}</span>
}

export function AccountRail() {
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
  return <aside className="account-rail" aria-label="邮箱和工作区">
    <div className="account-rail-scroll">
      <button
        className={cn('rail-scope-button', !accountFilter && !activeWorkspaceId && 'active')}
        aria-pressed={!accountFilter && !activeWorkspaceId}
        title={`全部邮箱 · ${allUnread} 封未读`}
        onClick={chooseAll}
      >
        <span className="rail-scope-logo all"><Layers3 size={23}/></span>
        {badge(allUnread)}
      </button>
      <div className="rail-separator" />
      {visible.map(account => {
        const unread = unreadByAccount[account.id] ?? 0
        return <button
          key={account.id}
          className={cn('rail-scope-button', accountFilter === account.id && 'active')}
          data-account-id={account.id}
          aria-pressed={accountFilter === account.id}
          title={`${account.displayName || account.email}${unread ? ` · ${unread} 封未读` : ''}`}
          onClick={() => chooseAccount(account.id)}
        >
          <ProviderLogo email={account.email} provider={account.provider} size={33}/>
          {badge(unread)}
          {account.lastError && <span className="rail-sync-error" title={account.lastError}/>}
        </button>
      })}
      <button className="rail-add-button" title="添加邮箱" aria-label="添加邮箱" onClick={() => openAccountForm('add')}>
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
          title={`${workspace.name} · ${workspace.accountIds.length} 个邮箱${unread ? ` · ${unread} 封未读` : ''}`}
          onClick={() => chooseWorkspace(workspace.id)}
        >
          <WorkspaceLogo workspace={workspace} size={34}/>
          {badge(unread)}
        </button>
      })}
      <button className="rail-add-button" title="新建工作区" aria-label="新建工作区" onClick={() => openSettings('workspaces')}>
        <Plus size={19}/>
      </button>
    </div>
  </aside>
}
