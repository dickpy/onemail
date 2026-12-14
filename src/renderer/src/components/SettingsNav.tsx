import { ArrowLeft, Search, Settings2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../store'
import { settingsGroups, settingsTabs, groupForTab } from './settings/nav'
import { IconTile } from './ui/IconTile'

export function SettingsNav() {
  const { t } = useTranslation()
  const tab = useApp(state => state.settingsTab)
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const activeGroup = groupForTab(tab)
  const setView = useApp(state => state.setView)
  const matches = query
    ? settingsTabs.filter(item => `${t(item.labelKey)} ${item.id} ${t(`settings.search.${item.id}`)}`.toLowerCase().includes(query))
    : []

  return <aside className="settings-nav">
    <button className="settings-back" onClick={() => setView('mail')}>
      <ArrowLeft size={15} />
      <span>{t('account.back')}</span>
    </button>
    <div className="settings-nav-brand">
      <IconTile icon={Settings2} size={30} />
      <div><b>{t('settings.center.title')}</b><span>{t('settings.center.subtitle')}</span></div>
    </div>
    <label className="settings-search"><Search size={15}/><input value={search} placeholder={t('settings.nav.search')}
      onChange={event => setSearch(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter' && matches[0]) { useApp.setState({ settingsTab: matches[0].id }); setSearch('') } }}/></label>
    {query ? (
      <div className="settings-nav-results">
        {matches.length ? matches.map(item => <button key={item.id} className={tab === item.id ? 'active' : ''}
          onClick={() => { useApp.setState({ settingsTab: item.id }); setSearch('') }}>
          <item.icon size={15}/><span>{t(item.labelKey)}</span>
          <small>{t(groupForTab(item.id).titleKey)}</small>
        </button>) : <p className="settings-nav-empty">{t('settings.nav.noMatch')}</p>}
      </div>
    ) : (
      <nav className="settings-nav-groups" aria-label={t('settings.center.title')}>
        {settingsGroups.map(group => <button key={group.id} className={group.id === activeGroup.id ? 'active' : ''}
          onClick={() => useApp.setState({ settingsTab: group.tabs[0].id })}>
          <group.icon size={16}/><span>{t(group.titleKey)}</span>
        </button>)}
      </nav>
    )}
  </aside>
}
