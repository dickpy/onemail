import { Activity, CalendarDays, Mails, NotebookPen, Plus, Settings, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../store'
import { cn } from '../utils'
import { ProviderLogo } from './ProviderLogo'

const destinations = [
  ['contacts', Users],
  ['calendar', CalendarDays],
  ['notes', NotebookPen],
  ['ai-monitor', Activity]
] as const

function badge(value: number, unreadLabel: string) {
  if (!value) return null
  return <span className="rail-unread" aria-label={unreadLabel}>{value > 99 ? '99+' : value}</span>
}

export function AccountRail() {
  const { t } = useTranslation()
  const accounts = useApp(state => state.accounts)
  const accountFilter = useApp(state => state.accountFilter)
  const unreadByAccount = useApp(state => state.unreadByAccount)
  const view = useApp(state => state.view)
  const setAccountFilter = useApp(state => state.setAccountFilter)
  const setView = useApp(state => state.setView)
  const openSettings = useApp(state => state.openSettings)
  const settingsOpen = useApp(state => !!state.settingsTab)
  const openAccountForm = useApp(state => state.openAccountForm)
  const toast = useApp(state => state.toast)
  const syncAll = useApp(state => state.syncAll)
  const visible = accounts.filter(account => account.enabled && !account.hidden)
  const allUnread = visible.reduce((sum, account) => sum + (unreadByAccount[account.id] ?? 0), 0)
  const showingMail = !destinations.some(([key]) => key === view)
  const chooseAccount = (id: string) => {
    setAccountFilter(id)
    setView('mail')
  }
  return <aside className="account-rail" aria-label={t('common.rail.label')}>
    <div className="rail-unified">
      <button
        className={cn('rail-scope-button rail-all-mail', showingMail && !accountFilter && 'active')}
        aria-pressed={showingMail && !accountFilter}
        aria-label={t('common.rail.allMailboxes', { count: allUnread })}
        title={t('common.rail.allMailboxes', { count: allUnread })}
        onClick={() => chooseAccount('')}
      >
        <span className="rail-all-icon" aria-hidden="true"><Mails size={22} strokeWidth={1.8} /></span>
        {badge(allUnread, t('common.rail.unread', { count: allUnread }))}
      </button>
    </div>
    <div className="account-rail-scroll">
      {visible.map(account => {
        const unread = unreadByAccount[account.id] ?? 0
        return <div className="rail-account" key={account.id}>
          <button
            className={cn('rail-scope-button', showingMail && accountFilter === account.id && 'active')}
            data-account-id={account.id}
            aria-pressed={showingMail && accountFilter === account.id}
            aria-label={account.displayName || account.email}
            title={`${account.displayName || account.email}${unread ? ` · ${t('common.rail.unread', { count: unread })}` : ''}`}
            onClick={() => chooseAccount(account.id)}
          >
            <ProviderLogo email={account.email} provider={account.provider} size={30}/>
            {badge(unread, t('common.rail.unread', { count: unread }))}
          </button>
          {account.lastError && <button className="rail-error-button" aria-label={t('common.rail.syncError', { email: account.email })} title={account.lastError}
            onClick={() => { toast('error', `${account.displayName || account.email} · ${account.lastError}`); void syncAll(account.id) }}>!</button>}
        </div>
      })}
      <button className="rail-add-button" title={t('common.rail.addAccount')} aria-label={t('common.rail.addAccount')} onClick={() => openAccountForm('add')}>
        <Plus size={19}/>
      </button>
    </div>
    <div className="rail-footer">
      {destinations.map(([key, Icon]) => <button key={key}
        className={cn('rail-app-button', view === key && 'active')}
        title={t(`common.nav.${key === 'ai-monitor' ? 'aiMonitor' : key}`)}
        aria-label={t(`common.nav.${key === 'ai-monitor' ? 'aiMonitor' : key}`)}
        aria-pressed={view === key}
        onClick={() => setView(view === key ? 'mail' : key)}><Icon size={18}/></button>)}
      <button className={cn('rail-app-button', settingsOpen && 'active')} title={t('common.nav.settings')} aria-haspopup="dialog"
        aria-label={t('common.nav.settings')} onClick={() => openSettings('general')}><Settings size={18}/></button>
    </div>
  </aside>
}
