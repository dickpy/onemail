import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Check,
  ChevronDown,
  CircleCheck,
  PackageOpen,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload
} from 'lucide-react'
import type { MarketPlugin } from '../../../shared/types'
import { useApp } from '../store'
import { cn } from '../utils'
import { pluginIcon, pluginTone } from '../plugins/icons'

type MarketTab = 'market' | 'installed' | 'updates' | 'mine'
type CategoryFilter = 'all' | MarketPlugin['category']

const CATEGORIES: MarketPlugin['category'][] = ['office', 'mail', 'data', 'dev', 'life']

export function PluginMarketView() {
  const { t, i18n } = useTranslation()
  const english = i18n.language === 'en'
  const installedPlugins = useApp(state => state.plugins)
  const market = useApp(state => state.market)
  const syncing = useApp(state => state.marketSyncing)
  const loadPlugins = useApp(state => state.loadPlugins)
  const syncMarket = useApp(state => state.syncMarket)
  const [tab, setTab] = useState<MarketTab>('market')
  const [category, setCategory] = useState<CategoryFilter>('all')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  const nameOf = (plugin: MarketPlugin) => english ? plugin.nameEn || plugin.name : plugin.name
  const descOf = (plugin: MarketPlugin) => english ? plugin.descEn || plugin.desc : plugin.desc
  const authorOf = (plugin: MarketPlugin) => english ? plugin.authorEn || plugin.author || '' : plugin.author || ''

  const catalog = market?.plugins ?? []
  const installedIds = useMemo(() => new Set(installedPlugins.map(plugin => plugin.id)), [installedPlugins])
  const pendingUpdates = useMemo(() => installedPlugins.filter(plugin => plugin.updateAvailable), [installedPlugins])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return catalog.filter(plugin => {
      if (tab === 'installed' && !installedIds.has(plugin.id)) return false
      if (tab === 'updates' && !pendingUpdates.some(item => item.id === plugin.id)) return false
      if (tab === 'mine') return false
      if (category !== 'all' && plugin.category !== category) return false
      if (!needle) return true
      return [plugin.name, plugin.nameEn ?? '', plugin.desc, plugin.descEn ?? '', plugin.author ?? '', plugin.authorEn ?? '']
        .some(value => value.toLowerCase().includes(needle))
    })
  }, [catalog, tab, category, query, installedIds, pendingUpdates])

  const groups = useMemo(() => {
    const result: { key: string; label: string; hint?: string; items: MarketPlugin[] }[] = []
    if (tab === 'market' && category === 'all') {
      const featured = visible.filter(plugin => plugin.featured)
      if (featured.length) {
        result.push({
          key: 'featured',
          label: t('workspace.plugins.groups.featured'),
          hint: t('workspace.plugins.groups.featuredHint'),
          items: featured
        })
      }
    }
    const rest = tab === 'market' && category === 'all' ? visible.filter(plugin => !plugin.featured) : visible
    for (const key of CATEGORIES) {
      const items = rest.filter(plugin => plugin.category === key)
      if (!items.length) continue
      result.push({
        key,
        label: t(`workspace.plugins.categories.${key}`),
        hint: t('workspace.plugins.count', { count: items.length }),
        items
      })
    }
    return result
  }, [visible, tab, category, t])

  const install = async (plugin: MarketPlugin) => {
    setBusy(plugin.id)
    try {
      await window.onemail.pluginInstall(plugin.id)
      await loadPlugins()
      useApp.getState().toast('success', t('workspace.plugins.toast.installed', { name: nameOf(plugin) }))
    } catch (error) {
      useApp.getState().toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(null)
    }
  }

  const uninstall = async (plugin: MarketPlugin) => {
    setBusy(plugin.id)
    try {
      await window.onemail.pluginUninstall(plugin.id)
      await loadPlugins()
      useApp.getState().toast('info', t('workspace.plugins.toast.uninstalled', { name: nameOf(plugin) }))
    } catch (error) {
      useApp.getState().toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(null)
    }
  }

  const applyUpdate = async (plugin: MarketPlugin) => {
    setBusy(plugin.id)
    try {
      const version = installedPlugins.find(item => item.id === plugin.id)?.updateVersion
      await window.onemail.pluginUpdate(plugin.id)
      await loadPlugins()
      useApp.getState().toast('success', t('workspace.plugins.toast.updated', { name: nameOf(plugin), version }))
    } catch (error) {
      useApp.getState().toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(null)
    }
  }

  const tabs: { key: MarketTab; label: string; count?: number; badge?: number }[] = [
    { key: 'market', label: t('workspace.plugins.tabs.market') },
    { key: 'installed', label: t('workspace.plugins.tabs.installed'), count: installedPlugins.length },
    { key: 'updates', label: t('workspace.plugins.tabs.updates'), badge: pendingUpdates.length || undefined },
    { key: 'mine', label: t('workspace.plugins.tabs.mine') }
  ]

  const emptyText = tab === 'updates'
    ? t('workspace.plugins.empty.updates')
    : query.trim()
      ? t('workspace.plugins.empty.search')
      : tab === 'installed'
        ? t('workspace.plugins.empty.installed')
        : t('workspace.plugins.empty.market')

  const syncedLabel = market?.syncedAt
    ? t('workspace.plugins.syncedAt', {
        time: new Date(market.syncedAt).toLocaleTimeString(english ? 'en-US' : 'zh-CN', { hour: '2-digit', minute: '2-digit' })
      })
    : t('workspace.plugins.neverSynced')

  return (
    <section className="plugin-market">
      <div className="pm-scroll">
        <div className="pm-inner">
          <header className="pm-head">
            <div>
              <h1>{t('workspace.plugins.title')}</h1>
              <p>{t('workspace.plugins.subtitle')}</p>
            </div>
            <div className="pm-head-actions">
              <span className="pm-synced">{syncedLabel}</span>
              <button className="pm-sync" disabled={syncing} title={t('workspace.plugins.syncHint')} onClick={() => void syncMarket(true)}>
                <RefreshCw size={14} className={cn(syncing && 'pm-spin')} />
                {syncing ? t('workspace.plugins.syncing') : t('workspace.plugins.sync')}
              </button>
              <label className="pm-search">
                <Search size={14} />
                <input
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  placeholder={t('workspace.plugins.searchPlaceholder')}
                  aria-label={t('workspace.plugins.searchPlaceholder')}
                />
              </label>
              <button className="pm-upload" onClick={() => useApp.getState().toast('info', t('workspace.plugins.toast.uploadSoon'))}>
                <Upload size={14} />{t('workspace.plugins.upload')}
              </button>
            </div>
          </header>

          <nav className="pm-tabs" role="tablist">
            {tabs.map(item => (
              <button
                key={item.key}
                role="tab"
                aria-selected={tab === item.key}
                className={cn('pm-tab', tab === item.key && 'active')}
                onClick={() => setTab(item.key)}
              >
                {item.label}
                {item.count !== undefined && <span className="pm-tab-count">{item.count}</span>}
                {item.badge !== undefined && <span className="pm-tab-badge">{item.badge}</span>}
              </button>
            ))}
            <span className="pm-tabs-grow" />
            <span className="pm-sort">{t('workspace.plugins.sortWeekly')}<ChevronDown size={12} /></span>
          </nav>

          {tab !== 'mine' && (
            <div className="pm-chips">
              <button className={cn('pm-chip', category === 'all' && 'active')} onClick={() => setCategory('all')}>
                {t('workspace.plugins.categories.all')}
              </button>
              {CATEGORIES.map(key => (
                <button
                  key={key}
                  className={cn('pm-chip', category === key && 'active')}
                  onClick={() => setCategory(key)}
                >
                  {t(`workspace.plugins.categories.${key}`)}
                </button>
              ))}
            </div>
          )}

          <div className="pm-body">
            {tab === 'mine' ? (
              <div className="pm-empty">
                <PackageOpen size={26} />
                <b>{t('workspace.plugins.mine.title')}</b>
                <span>{t('workspace.plugins.mine.desc')}</span>
                <button className="pm-upload" onClick={() => useApp.getState().toast('info', t('workspace.plugins.toast.uploadSoon'))}>
                  <Upload size={14} />{t('workspace.plugins.mine.action')}
                </button>
              </div>
            ) : groups.length === 0 ? (
              <div className="pm-empty">
                <PackageOpen size={26} />
                <b>{emptyText}</b>
                {query.trim() ? (
                  <button className="pm-upload" onClick={() => setQuery('')}>{t('workspace.plugins.clearSearch')}</button>
                ) : tab === 'market' ? (
                  <button className="pm-upload" onClick={() => void syncMarket(true)}>
                    <RefreshCw size={14} />{t('workspace.plugins.sync')}
                  </button>
                ) : null}
              </div>
            ) : (
              groups.map(group => (
                <div className="pm-group" key={group.key}>
                  <div className="pm-group-head">
                    <h2>{group.label}</h2>
                    {group.hint && <span>{group.hint}</span>}
                  </div>
                  <div className="pm-grid">
                    {group.items.map(plugin => {
                      const Icon = pluginIcon(plugin.icon)
                      const installedRecord = installedPlugins.find(item => item.id === plugin.id)
                      const isInstalled = Boolean(installedRecord)
                      const isBuiltin = Boolean(plugin.builtin || installedRecord?.builtin)
                      const isUpdate = tab === 'updates'
                      return (
                        <div className={cn('pm-item', group.key === 'featured' && 'featured')} key={plugin.id}
                          title={`${nameOf(plugin)} · ${authorOf(plugin)} · v${installedRecord?.version ?? plugin.version}`}>
                          <span className={cn('pm-tile', pluginTone(plugin.tone))}><Icon size={16} /></span>
                          <div className="pm-item-main">
                            <div className="pm-item-name">
                              {nameOf(plugin)}
                              {plugin.verified && <span className="pm-verified"><CircleCheck size={11} /></span>}
                            </div>
                            <div className="pm-item-desc">{descOf(plugin)}</div>
                          </div>
                          {isBuiltin ? (
                            <span className="pm-builtin">{t('workspace.plugins.builtin')}</span>
                          ) : isUpdate ? (
                            <button
                              className="pm-update"
                              disabled={busy === plugin.id}
                              title={t('workspace.plugins.updateTo', { version: installedRecord?.updateVersion ?? '' })}
                              onClick={() => void applyUpdate(plugin)}
                            >
                              {t('workspace.plugins.update')}
                            </button>
                          ) : isInstalled ? (
                            <button
                              className="pm-add installed"
                              disabled={busy === plugin.id}
                              title={t('workspace.plugins.uninstall')}
                              aria-label={t('workspace.plugins.uninstall')}
                              onClick={() => void uninstall(plugin)}
                            >
                              <Check size={13} />
                            </button>
                          ) : (
                            <button
                              className="pm-add"
                              disabled={busy === plugin.id}
                              title={t('workspace.plugins.install')}
                              aria-label={t('workspace.plugins.install')}
                              onClick={() => void install(plugin)}
                            >
                              <Plus size={14} />
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      <footer className="pm-foot">
        <ShieldCheck size={12} />
        {t('workspace.plugins.sandboxNote')}
      </footer>
    </section>
  )
}
