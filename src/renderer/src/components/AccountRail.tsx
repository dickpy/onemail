import { useEffect, useState } from 'react'
import { Moon, MoreHorizontal, Palette, Plus, Settings, Store, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../store'
import { cn } from '../utils'
import { pluginIcon } from '../plugins/icons'
import gemini from '../assets/ai/gemini.svg'
import { ProviderLogo } from './ProviderLogo'
import { RailAppLogo, pluginRailLogoKind, type RailLogoKind } from './RailAppLogo'
const MAX_RAIL_PLUGINS = 4

const destinations: ['plugins' | 'calendar', RailLogoKind][] = [
  ['plugins', 'plugins'],
  ['calendar', 'calendar']
] as const

function badge(value: number, unreadLabel: string) {
  if (!value) return null
  return <span className="rail-unread" aria-label={unreadLabel}>{value > 99 ? '99+' : value}</span>
}

function AllMailMark() {
  return <svg viewBox="0 0 36 36" width="30" height="30" aria-hidden="true">
    <defs>
      <linearGradient id="onemail-all-mail-gradient" x1="5" y1="8" x2="29" y2="31" gradientUnits="userSpaceOnUse">
        <stop stopColor="color-mix(in srgb, var(--link) 62%, white)" />
        <stop offset="1" stopColor="color-mix(in srgb, var(--link) 84%, black)" />
      </linearGradient>
    </defs>
    <rect x="9" y="5.5" width="19" height="15" rx="4.2" fill="var(--link)" opacity=".22" />
    <rect x="6" y="10" width="21" height="15" rx="4.2" fill="var(--link)" opacity=".42" />
    <rect x="3" y="14.5" width="25.5" height="16" rx="4.6" fill="url(#onemail-all-mail-gradient)" />
    <path d="m5.1 17.1 10.65 6.9 10.6-6.9" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" opacity=".96" />
    <path d="m5.2 28 7.6-6.2m13.9 6.2-7.55-6.2" fill="none" stroke="#fff" strokeWidth="1.25" strokeLinecap="round" opacity=".34" />
  </svg>
}

export function AccountRail() {
  const { t } = useTranslation()
  const accounts = useApp(state => state.accounts)
  const accountFilter = useApp(state => state.accountFilter)
  const unreadByAccount = useApp(state => state.unreadByAccount)
  const view = useApp(state => state.view)
  const settings = useApp(state => state.settings)
  const setSettings = useApp(state => state.setSettings)
  const chooseAccount = useApp(state => state.visitAccount)
  const setView = useApp(state => state.setView)
  const openSettings = useApp(state => state.openSettings)
  const settingsOpen = useApp(state => !!state.settingsTab)
  const settingsTab = useApp(state => state.settingsTab)
  const openAccountForm = useApp(state => state.openAccountForm)
  const toast = useApp(state => state.toast)
  const syncAll = useApp(state => state.syncAll)
  const plugins = useApp(state => state.plugins)
  const railPlugins = plugins.filter(plugin => plugin.kind !== 'provider' && plugin.kind !== 'theme')
  const activePluginId = useApp(state => state.activePluginId)
  const openPlugin = useApp(state => state.openPlugin)
  const [moreOpen, setMoreOpen] = useState(false)
  const [popPos, setPopPos] = useState({ top: 200, left: 64 })
  useEffect(() => {
    if (!moreOpen) return
    const close = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('.rail-plugin-pop, .rail-plugin-more')) return
      setMoreOpen(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [moreOpen])
  useEffect(() => {
    if (railPlugins.length <= MAX_RAIL_PLUGINS) setMoreOpen(false)
  }, [railPlugins.length])
  const visible = accounts.filter(account => account.enabled && !account.hidden)
  const allUnread = visible.reduce((sum, account) => sum + (unreadByAccount[account.id] ?? 0), 0)
  const showingMail = view !== 'assistant' && view !== 'plugin' && !destinations.some(([key]) => key === view)
  const theme = settings?.appearance.theme ?? 'light'
  const chooseTheme = async (nextTheme: 'light' | 'dark') => {
    const current = useApp.getState().settings
    if (!current || current.appearance.theme === nextTheme) return
    const next = { ...current, appearance: { ...current.appearance, theme: nextTheme } }
    setSettings(next)
    try {
      await window.onemail.saveSettings(next)
    } catch (error) {
      setSettings(current)
      toast('error', error instanceof Error ? error.message : String(error))
    }
  }
  return <aside className="account-rail" aria-label={t('common.rail.label')}>
    <div className="rail-assistant-slot">
      <button type="button" className="rail-assistant" aria-pressed={view === 'assistant'}
        title={t('workspace.agent.workspace')} aria-label={t('workspace.agent.workspace')}
        onClick={() => setView('assistant')}>
        <img src={gemini} alt="" draggable={false} />
      </button>
    </div>
    <div className="rail-unified">
      <button
        className={cn('rail-scope-button rail-all-mail', showingMail && !accountFilter && 'active')}
        aria-pressed={showingMail && !accountFilter}
        aria-label={t('common.rail.allMailboxes', { count: allUnread })}
        title={t('common.rail.allMailboxes', { count: allUnread })}
        onClick={() => chooseAccount('')}
      >
        <span className="rail-all-icon" aria-hidden="true"><AllMailMark /></span>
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
    {railPlugins.length > 0 && <div className="rail-plugins">
      {railPlugins.slice(0, MAX_RAIL_PLUGINS).map(plugin => {
        const logoKind = pluginRailLogoKind(plugin)
        const Icon = pluginIcon(plugin.icon)
        const label = t('common.rail.openPlugin', { name: plugin.name })
        return <button key={plugin.id}
          className={cn('rail-plugin-button', logoKind && 'rail-logo-button', view === 'plugin' && activePluginId === plugin.id && 'active')}
          title={label} aria-label={label} aria-pressed={view === 'plugin' && activePluginId === plugin.id}
          onClick={() => openPlugin(plugin.id)}>
          <span className="rail-plugin-icon">
            {logoKind ? <RailAppLogo kind={logoKind} /> : <Icon size={19} weight="regular" />}
          </span>
        </button>
      })}
      {railPlugins.length > MAX_RAIL_PLUGINS && <button
        className={cn('rail-plugin-button rail-plugin-more', moreOpen && 'active')}
        title={t('common.rail.morePlugins')} aria-label={t('common.rail.morePlugins')}
        onClick={event => {
          const rect = event.currentTarget.getBoundingClientRect()
          setPopPos({ top: Math.max(60, Math.min(rect.top - 8, window.innerHeight - 420)), left: rect.right + 10 })
          setMoreOpen(open => !open)
        }}>
        <MoreHorizontal size={17} />
      </button>}
    </div>}
    {moreOpen && <div className="rail-plugin-pop" style={{ top: popPos.top, left: popPos.left }}>
      <div className="rail-plugin-pop-head">{t('common.rail.allPlugins', { count: railPlugins.length })}</div>
      {railPlugins.map(plugin => {
        const Icon = pluginIcon(plugin.icon)
        return <button key={plugin.id} className="rail-plugin-pop-item" onClick={() => { setMoreOpen(false); openPlugin(plugin.id) }}>
          <span className="rail-plugin-pop-icon">
            <Icon size={19} weight="regular" />
          </span>
          <span>{plugin.name}</span>
          {view === 'plugin' && activePluginId === plugin.id && <span className="rail-plugin-pop-open">{t('common.rail.opened')}</span>}
        </button>
      })}
      <button className="rail-plugin-pop-foot" onClick={() => { setMoreOpen(false); setView('plugins') }}>
        <Store size={14} />{t('common.rail.browsePlugins')}
      </button>
    </div>}
    <div className="rail-footer">
      {destinations.map(([key, logoKind]) => <button key={key}
        className={cn('rail-app-button', 'rail-logo-button', view === key && 'active')}
        title={t(`common.nav.${key === 'plugins' ? 'plugins' : key}`)}
        aria-label={t(`common.nav.${key === 'plugins' ? 'plugins' : key}`)}
        aria-pressed={view === key}
        onClick={() => setView(view === key ? 'mail' : key)}><RailAppLogo kind={logoKind}/></button>)}
    </div>
    <div className="rail-bottom">
      <div className="rail-theme-switch" role="group" aria-label={t('settings.appearance.theme')}>
        <button type="button" className="rail-theme-button" aria-pressed={theme === 'light'}
          title={t('settings.appearance.themeLight')} aria-label={t('settings.appearance.themeLight')}
          onClick={() => void chooseTheme('light')}><Sun size={17}/></button>
        <button type="button" className="rail-theme-button" aria-pressed={theme === 'dark'}
          title={t('settings.appearance.themeDark')} aria-label={t('settings.appearance.themeDark')}
          onClick={() => void chooseTheme('dark')}><Moon size={17}/></button>
        <button type="button" className="rail-theme-button" aria-pressed={settingsOpen && settingsTab === 'appearance'}
          title={t('settings.appearance.styleName')} aria-label={t('settings.appearance.styleName')}
          onClick={() => openSettings('appearance')}><Palette size={17}/></button>
      </div>
      <button className={cn('rail-app-button', settingsOpen && 'active')} title={t('common.nav.settings')} aria-haspopup="dialog"
        aria-label={t('common.nav.settings')} onClick={() => openSettings('general')}><Settings size={18}/></button>
    </div>
  </aside>
}
