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
import { cn } from '../lib/utils'
import { pluginIcon } from '../plugins/icons'
import { AIProviderIcon } from './AIProviderIcon'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Tabs, TabsList, TabsTrigger } from './ui/tabs'

type MarketTab = 'market' | 'installed' | 'updates' | 'mine'
type CategoryFilter = 'all' | MarketPlugin['category']

const CATEGORIES: MarketPlugin['category'][] = ['theme', 'office', 'mail', 'model', 'data', 'dev', 'life']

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

  const activeTheme = useApp(state => state.settings?.appearance.themePluginId)
  const selectTheme = async (themePluginId: string) => {
    const current = useApp.getState().settings
    if (!current) return
    const next = { ...current, appearance: { ...current.appearance, themePluginId } }
    await window.onemail.saveSettings(next)
    useApp.getState().setSettings(next)
  }

  const uninstall = async (plugin: MarketPlugin) => {
    setBusy(plugin.id)
    try {
      if (activeTheme === plugin.id) await selectTheme('')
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
    <section className="plugin-market flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--panel-shadow)]">
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto max-w-[1400px] px-9 pt-8 pb-7">
          <header className="flex flex-wrap items-start justify-between gap-5">
            <div>
              <h1 className="text-[27px] leading-tight font-bold tracking-[-0.02em] text-foreground">{t('workspace.plugins.title')}</h1>
              <p className="mt-1.5 text-[12.5px] text-muted-foreground">{t('workspace.plugins.subtitle')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[11.5px] text-muted-foreground">{syncedLabel}</span>
              <Button
                variant="outline"
                size="sm"
                className="h-9 gap-1.5 rounded-[10px] px-3 text-xs"
                disabled={syncing}
                title={t('workspace.plugins.syncHint')}
                onClick={() => void syncMarket(true)}
              >
                <RefreshCw className={cn('size-3.5', syncing && 'animate-spin')} />
                {syncing ? t('workspace.plugins.syncing') : t('workspace.plugins.sync')}
              </Button>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  placeholder={t('workspace.plugins.searchPlaceholder')}
                  aria-label={t('workspace.plugins.searchPlaceholder')}
                  className="h-9 w-[220px] rounded-[10px] pl-8 text-xs shadow-none"
                />
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-9 gap-1.5 px-2.5 text-xs text-muted-foreground"
                onClick={() => useApp.getState().toast('info', t('workspace.plugins.toast.uploadSoon'))}
              >
                <Upload className="size-3.5" />
                {t('workspace.plugins.upload')}
              </Button>
            </div>
          </header>

          <Tabs value={tab} onValueChange={value => setTab(value as MarketTab)} className="mt-5 gap-0">
            <TabsList className="w-full justify-start gap-0 border-b border-border">
              {tabs.map(item => (
                <TabsTrigger key={item.key} value={item.key} className="px-3.5 py-2 text-[12.5px]">
                  {item.label}
                  {item.count !== undefined && (
                    <span className="text-[11px] text-muted-foreground">{item.count}</span>
                  )}
                  {item.badge !== undefined && (
                    <span className="rounded-full bg-primary px-1.5 text-[10px] leading-4 font-semibold text-primary-foreground">{item.badge}</span>
                  )}
                </TabsTrigger>
              ))}
              <span className="ml-auto inline-flex items-center gap-1 pr-1 text-[11.5px] text-muted-foreground">
                {t('workspace.plugins.sortWeekly')}
                <ChevronDown className="size-3" />
              </span>
            </TabsList>
          </Tabs>

          {tab !== 'mine' && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className={cn(
                  'inline-flex h-7 items-center rounded-full px-3 text-[11.5px] font-medium transition-colors',
                  category === 'all' ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                )}
                onClick={() => setCategory('all')}
              >
                {t('workspace.plugins.categories.all')}
              </button>
              {CATEGORIES.map(key => (
                <button
                  key={key}
                  type="button"
                  className={cn(
                    'inline-flex h-7 items-center rounded-full px-3 text-[11.5px] font-medium transition-colors',
                    category === key ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  )}
                  onClick={() => setCategory(key)}
                >
                  {t(`workspace.plugins.categories.${key}`)}
                </button>
              ))}
            </div>
          )}

          <div className="mt-5">
            {tab === 'mine' ? (
              <div className="mx-auto mt-12 flex max-w-[360px] flex-col items-center gap-2 text-center text-xs text-muted-foreground">
                <PackageOpen className="size-6 text-muted-foreground/70" />
                <b className="text-[13.5px] font-semibold text-foreground">{t('workspace.plugins.mine.title')}</b>
                <span className="leading-relaxed">{t('workspace.plugins.mine.desc')}</span>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-1.5 gap-1.5 text-xs"
                  onClick={() => useApp.getState().toast('info', t('workspace.plugins.toast.uploadSoon'))}
                >
                  <Upload className="size-3.5" />
                  {t('workspace.plugins.mine.action')}
                </Button>
              </div>
            ) : groups.length === 0 ? (
              <div className="mx-auto mt-12 flex max-w-[360px] flex-col items-center gap-2 text-center text-xs text-muted-foreground">
                <PackageOpen className="size-6 text-muted-foreground/70" />
                <b className="text-[13.5px] font-semibold text-foreground">{emptyText}</b>
                {query.trim() ? (
                  <Button variant="outline" size="sm" className="mt-1.5 text-xs" onClick={() => setQuery('')}>
                    {t('workspace.plugins.clearSearch')}
                  </Button>
                ) : tab === 'market' ? (
                  <Button variant="outline" size="sm" className="mt-1.5 gap-1.5 text-xs" onClick={() => void syncMarket(true)}>
                    <RefreshCw className="size-3.5" />
                    {t('workspace.plugins.sync')}
                  </Button>
                ) : null}
              </div>
            ) : (
              groups.map(group => (
                <div className="mb-6" key={group.key}>
                  <div className="mb-2.5 flex items-baseline gap-2">
                    <h2 className="text-[13px] font-semibold text-foreground">{group.label}</h2>
                    {group.hint && <span className="text-[11px] text-muted-foreground">{group.hint}</span>}
                  </div>
                  <div className="pm-grid grid gap-2.5">
                    {group.items.map(plugin => {
                      const Icon = pluginIcon(plugin.icon)
                      const installedRecord = installedPlugins.find(item => item.id === plugin.id)
                      const isInstalled = Boolean(installedRecord)
                      const isBuiltin = Boolean(plugin.builtin || installedRecord?.builtin)
                      const providerId = plugin.kind === 'provider' ? plugin.id.replace(/^provider-/, '') : undefined
                      const preview = plugin.kind === 'theme' && plugin.preview
                        ? `onemail-plugin://${installedRecord ? plugin.id : 'market/' + plugin.id}/${plugin.preview.split('/').map(encodeURIComponent).join('/')}`
                        : ''
                      const isUpdate = tab === 'updates'
                      return (
                        <div
                          className={cn(
                            plugin.kind === 'theme' && 'pm-theme-card',
                            'group flex items-center gap-2.5 rounded-xl border border-border bg-card p-3 pr-3.5 transition-colors hover:border-foreground/15 hover:shadow-[0_2px_8px_rgb(0_0_0/0.05)]',
                            group.key === 'featured' && 'border-primary/15 bg-primary/[0.03]'
                          )}
                          key={plugin.id}
                          title={`${nameOf(plugin)} · ${authorOf(plugin)} · v${installedRecord?.version ?? plugin.version}`}
                        >
                          {providerId ? (
                            <span className="pm-tile provider"><AIProviderIcon preset={providerId} size={32} /></span>
                          ) : preview ? (
                            <span className="pm-tile theme"><img src={preview} alt="" draggable={false} /></span>
                          ) : (
                            <span className="pm-tile themed-icon"><Icon size={20} weight="duotone" /></span>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1 text-[12.5px] font-semibold text-foreground">
                              <span className="truncate">{nameOf(plugin)}</span>
                              {plugin.verified && <CircleCheck className="size-[11px] shrink-0 text-primary" />}
                              {isBuiltin && (
                                <Badge variant="secondary" className="h-4 px-1 text-[9px] font-normal text-muted-foreground">
                                  {t('workspace.plugins.builtin')}
                                </Badge>
                              )}
                            </div>
                            <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{descOf(plugin)}</div>
                          </div>
                          {isUpdate ? (
                            <Button
                              size="sm"
                              className="h-6 shrink-0 rounded-lg px-2.5 text-[11px]"
                              disabled={busy === plugin.id}
                              title={t('workspace.plugins.updateTo', { version: installedRecord?.updateVersion ?? '' })}
                              onClick={() => void applyUpdate(plugin)}
                            >
                              {t('workspace.plugins.update')}
                            </Button>
                          ) : isInstalled ? (
                            <>
                            {plugin.kind === 'theme' && <Button size="sm" variant="outline"
                              disabled={activeTheme === plugin.id || busy === plugin.id}
                              onClick={() => void selectTheme(plugin.id).catch(error => useApp.getState().toast('error', String(error)))}>
                              {activeTheme === plugin.id ? (english ? 'Active' : '使用中') : (english ? 'Apply' : '启用')}
                            </Button>}
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 shrink-0 rounded-full bg-emerald-500/12 text-emerald-600 hover:bg-emerald-500/20 hover:text-emerald-700 dark:text-emerald-300"
                              disabled={busy === plugin.id}
                              title={isBuiltin ? t('workspace.plugins.builtinUninstall') : t('workspace.plugins.uninstall')}
                              aria-label={t('workspace.plugins.uninstall')}
                              onClick={() => void uninstall(plugin)}
                            >
                              <Check className="size-3.5" />
                            </Button></>
                          ) : (
                            <Button
                              variant="outline"
                              size="icon"
                              className="size-7 shrink-0 rounded-full text-muted-foreground"
                              disabled={busy === plugin.id}
                              title={t('workspace.plugins.install')}
                              aria-label={t('workspace.plugins.install')}
                              onClick={() => void install(plugin)}
                            >
                              <Plus className="size-3.5" />
                            </Button>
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
      <footer className="flex shrink-0 items-center gap-2 border-t border-border bg-card px-9 py-2.5 text-[11px] text-muted-foreground">
        <ShieldCheck className="size-3" />
        {t('workspace.plugins.sandboxNote')}
      </footer>
    </section>
  )
}
