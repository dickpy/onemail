import { promptValue } from './PromptDialog'
import {
  Archive,
  Bookmark,
  ChevronDown,
  ChevronRight,
  ContactRound,
  FileText,
  Folder,
  Inbox,
  Paperclip,
  Pin,
  Plus,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  Sparkles,
  SquarePen,
  Star,
  Sun,
  Trash2,
  Users,
  X
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp, visibleAccounts, type MailScope } from '../store'
import { cn, displayCategory, displayLabel } from '../utils'
import { dragType, handleDrop } from '../mailActions'

const links = {
  today: Sun,
  inbox: Inbox,
  starred: Star,
  vip: ContactRound,
  contacts: Users,
  sent: Send,
  drafts: FileText
} as const
type Entry = keyof typeof links
const footer = [['spam', ShieldAlert], ['trash', Trash2], ['archive', Archive], ['attachments', Paperclip]] as const
const labelColors = ['#4b6bfb', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6']

function targetScope(key: 'inbox' | 'sent' | 'drafts' | 'archive' | 'spam' | 'trash' | 'starred' | 'vip'): MailScope {
  if (key === 'starred') return { kind: 'starred' }
  if (key === 'vip') return { kind: 'vip' }
  return { kind: 'unified', unified: key }
}

function dropProps(kind: 'label' | 'folder' | 'archive' | 'delete', target?: string, accountId?: string) {
  return {
    onDragOver(event: React.DragEvent) {
      if (!event.dataTransfer.types.includes(dragType)) return
      event.preventDefault()
      event.currentTarget.classList.add('drop-target')
    },
    onDragLeave(event: React.DragEvent) { event.currentTarget.classList.remove('drop-target') },
    onDrop(event: React.DragEvent) {
      event.currentTarget.classList.remove('drop-target')
      handleDrop(event, kind, target, accountId)
    }
  }
}

export function Sidebar() {
  const { t } = useTranslation()
  const { scope, accounts, savedSearches, accountFilter, counts, folders, labels, settings, view,
    setView, setScope, openSettings, openComposer, openAccountForm, toast } = useApp()
  const [smartOpen, setSmartOpen] = useState(false)
  const [foldersOpen, setFoldersOpen] = useState(false)
  const [labelsOpen, setLabelsOpen] = useState(false)
  const [creator, setCreator] = useState<'folder' | 'label' | null>(null)
  const [creatorName, setCreatorName] = useState('')
  const [creatorAccount, setCreatorAccount] = useState('')
  const [creatorColor, setCreatorColor] = useState(labelColors[0])
  const [creatorBusy, setCreatorBusy] = useState(false)
  const [sidebarQuery, setSidebarQuery] = useState('')
  const [savedCounts, setSavedCounts] = useState<Record<string, number>>({})
  const folderHold = useRef<number | undefined>(undefined)
  const visible = visibleAccounts({ accounts, accountFilter })
  const ids = new Set(visible.map(account => account.id))
  const searches = savedSearches.filter(saved =>
    (!saved.query?.accountId || ids.has(saved.query.accountId)) &&
    (!saved.query?.accountIds || saved.query.accountIds.some(id => ids.has(id))))
  const accountName = (id: string) => visible.find(item => item.id === id)?.displayName
  const normalizedQuery = sidebarQuery.trim().toLowerCase()
  const folderVisibility = settings?.folderVisibility || {}
  const folderPins = settings?.folderPins ?? []
  const folderList = folders.filter(folder => {
    if (!ids.has(folder.accountId) || folder.kind !== 'custom') return false
    const visibility = folderVisibility[`${folder.accountId}:${folder.path}`]
    if (visibility === 'hidden' || (visibility === 'nonempty' && folder.total === 0)) return false
    return !normalizedQuery || `${folder.name} ${accountName(folder.accountId) || ''} ${folder.path}`.toLowerCase().includes(normalizedQuery)
  })
  const pinOrder = new Map(folderPins.map((key, index) => [key, index]))
  const orderedFolderList = [...folderList].sort((left, right) => {
    const leftOrder = pinOrder.get(`${left.accountId}:${left.path}`)
    const rightOrder = pinOrder.get(`${right.accountId}:${right.path}`)
    if (leftOrder === undefined && rightOrder === undefined) return 0
    if (leftOrder === undefined) return 1
    if (rightOrder === undefined) return -1
    return leftOrder - rightOrder
  })
  const labelList = labels.filter(label => ids.has(label.accountId) && (
    !normalizedQuery || `${label.name} ${displayLabel(label.name)} ${accountName(label.accountId) || ''}`.toLowerCase().includes(normalizedQuery)
  ))
  const active = scope.kind === 'unified' ? scope.unified : scope.kind
  const smartCategories = ['Receipts', 'Newsletters', 'Forums'].filter(category => settings?.smartInbox.enabled && settings.smartInbox.categories.includes(category.toLowerCase()))
  const hasSmart = smartCategories.length > 0 || searches.length > 0
  const targetAccount = accountFilter || (scope.kind === 'folder' || scope.kind === 'label' ? scope.accountId : '') || visible[0]?.id
  const activeFolderKey = scope.kind === 'folder' ? `${scope.accountId}:${scope.folderPath}` : ''
  const pinnedFolders = orderedFolderList.filter(folder => {
    const key = `${folder.accountId}:${folder.path}`
    return folderVisibility[key] === 'always' || folderVisibility[key] === 'nonempty'
  })
  const defaultFolders = orderedFolderList
    .filter(folder => folderVisibility[`${folder.accountId}:${folder.path}`] !== 'more')
    .slice(0, Math.max(3, pinnedFolders.length))
  const shownFolderKeys = new Set([
    ...folderPins,
    ...pinnedFolders.map(folder => `${folder.accountId}:${folder.path}`),
    ...defaultFolders.map(folder => `${folder.accountId}:${folder.path}`),
    ...(activeFolderKey ? [activeFolderKey] : [])
  ])
  const shownFolders = normalizedQuery || foldersOpen
    ? orderedFolderList
    : orderedFolderList.filter(folder => shownFolderKeys.has(`${folder.accountId}:${folder.path}`))
  const shownLabels = normalizedQuery || labelsOpen ? labelList : labelList.slice(0, 3)

  useEffect(() => {
    let active = true
    void Promise.all(searches.map(async saved => {
      const items = await window.onemail.searchMessages({
        text: saved.text, ...saved.query,
        accountIds: (saved.query?.accountIds || [...ids]).filter(id => ids.has(id)),
        unread: true, limit: 200
      }).catch(() => [])
      return [saved.id, items.length] as const
    })).then(entries => { if (active) setSavedCounts(Object.fromEntries(entries)) })
    return () => { active = false }
  }, [savedSearches, accountFilter, accounts, folderList.length])

  useEffect(() => () => window.clearTimeout(folderHold.current), [])

  const searchSaved = async (saved: (typeof savedSearches)[number], action: 'up' | 'down' | 'edit') => {
    if (action === 'edit') {
      const name = await promptValue(t('common.nav.savedSearches'), saved.name)
      if (!name?.trim()) return
      const text = await promptValue(t('compose.palette.searchTips'), saved.text)
      if (text === null) return
      void window.onemail.saveSavedSearch({ ...saved, name: name.trim(), text: text.trim() || saved.text }).then(async () => {
        await useApp.getState().refreshSavedSearches()
        toast('success', t('mail.savedSearch.saved'))
      }).catch((error) => toast('error', error instanceof Error ? error.message : String(error)))
      return
    }
    void window.onemail.moveSavedSearch(saved.id, action === 'up' ? -1 : 1).then(items => {
      useApp.setState({ savedSearches: items })
    }).catch((error) => toast('error', error instanceof Error ? error.message : String(error)))
  }

  const entry = (key: Entry | typeof footer[number][0], Icon: typeof Inbox, labelKey?: string, secondary = false) => {
    const page = key === 'attachments' || key === 'contacts'
    const selected = view === 'today'
      ? key === 'today'
      : page ? view === 'attachments' : view === 'mail' && active === key
    const label = labelKey ?? t(`common.nav.${key}`)
    return <button key={key} title={label} aria-label={label} aria-current={selected ? 'page' : undefined}
      className={cn('nav-link', secondary && 'secondary-nav', selected && 'active')} data-view={key}
      onClick={() => {
        if (key === 'today') {
          useApp.setState({ todayTab: 'overview' })
          setView('today')
        } else if (page) setView(key as 'attachments' | 'cleanup' | 'contacts')
        else setScope(targetScope(key as Parameters<typeof targetScope>[0]))
      }}
      {...(key === 'archive' ? dropProps('archive') : key === 'trash' ? dropProps('delete') : {})}>
      <Icon size={16}/><span>{label}</span>
      {counts[key] > 0 && <small>{counts[key].toLocaleString()}</small>}
    </button>
  }

  function openCreator(kind: 'folder' | 'label') {
    setCreator(kind)
    setCreatorName('')
    setCreatorAccount(targetAccount || visible[0]?.id || '')
    setCreatorColor(labelColors[0])
  }

  async function submitCreator() {
    const name = creatorName.trim()
    if (!name || !creatorAccount || !creator || creatorBusy) return
    setCreatorBusy(true)
    try {
      if (creator === 'folder') {
        await window.onemail.createFolder(creatorAccount, name)
        const next = await window.onemail.listFolders(creatorAccount)
        useApp.setState({ folders: [...useApp.getState().folders.filter(item => item.accountId !== creatorAccount), ...next] })
        toast('success', t('settings.toast.folderCreated'))
      } else {
        await window.onemail.createLabel(creatorAccount, name, creatorColor)
        useApp.setState({ labels: await window.onemail.listLabels() })
        toast('success', t('settings.toast.labelCreated'))
      }
      setCreator(null)
      setCreatorName('')
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setCreatorBusy(false)
    }
  }

  const creatorForm = (kind: 'folder' | 'label') => {
    if (creator !== kind) return null
    return <form className="nav-create-card" onSubmit={event => { event.preventDefault(); void submitCreator() }}>
      <div className="nav-create-title">
        <span>{t(kind === 'folder' ? 'common.nav.newFolder' : 'common.nav.newLabel')}</span>
        <button type="button" className="icon-button" onClick={() => setCreator(null)} aria-label={t('common.common.cancel')}><X size={12}/></button>
      </div>
      <input autoFocus className="input" value={creatorName} onChange={event => setCreatorName(event.target.value)}
        placeholder={t(kind === 'folder' ? 'settings.folders.newName' : 'settings.labels.newName')} />
      {visible.length > 1 && <select className="select" value={creatorAccount} onChange={event => setCreatorAccount(event.target.value)}>
        {visible.map(account => <option key={account.id} value={account.id}>{account.displayName || account.email}</option>)}
      </select>}
      {kind === 'label' && <div className="nav-color-row" role="group" aria-label={t('settings.labels.color')}>
        {labelColors.map(color => <button key={color} type="button" aria-label={color} aria-pressed={creatorColor === color}
          className={cn(creatorColor === color && 'active')} style={{ background: color }} onClick={() => setCreatorColor(color)} />)}
      </div>}
      <div className="nav-create-actions">
        <button type="button" className="btn" onClick={() => setCreator(null)}>{t('common.common.cancel')}</button>
        <button type="submit" className="btn primary" disabled={!creatorName.trim() || !creatorAccount || creatorBusy}>
          {creatorBusy ? <span className="spinner" /> : null}
          {t(kind === 'folder' ? 'settings.folders.create' : 'settings.labels.add')}
        </button>
      </div>
    </form>
  }

  const toggleFolderPin = (key: string) => {
    const current = useApp.getState().settings
    if (!current) return
    const pins = current.folderPins ?? []
    const nextPins = pins.includes(key) ? pins.filter(item => item !== key) : [...pins, key]
    const next = { ...current, folderPins: nextPins }
    useApp.setState({ settings: next })
    void window.onemail.saveSettings(next).catch(error => {
      useApp.setState({ settings: current })
      toast('error', error instanceof Error ? error.message : String(error))
    })
  }

  return <aside className="sidebar inbox-nav" tabIndex={-1}>
    <button className="new-message" title={t('common.nav.newMessage')} onClick={() => visible.length ? openComposer({ mode: 'new' }) : openAccountForm('add')}>
      <SquarePen size={16}/><span>{t('common.nav.compose')}</span>
    </button>
    <label className="sidebar-search">
      <Search size={13}/>
      <input value={sidebarQuery} onChange={event => setSidebarQuery(event.target.value)} placeholder={t('common.nav.searchFolders')}
        onKeyDown={event => { if (event.key === 'Escape') setSidebarQuery('') }} />
      {sidebarQuery ? <button type="button" onClick={() => setSidebarQuery('')} aria-label={t('common.common.clear')}><X size={12}/></button> : null}
    </label>
    <div className="nav-scroll">
      {(Object.keys(links) as Entry[]).map(key => entry(key, links[key]))}

      <div className="nav-section">
        <span>{t('common.nav.groupFolders')}</span>
        <button className="nav-section-action manage-section" title={t('common.nav.manageFolders')} onClick={() => openSettings('folders')}><Settings2 size={13}/></button>
        <button className="nav-section-action" title={t('common.nav.newFolder')} onClick={() => openCreator('folder')}><Plus size={13}/></button>
      </div>
      {creatorForm('folder')}
      {shownFolders.map(folder => {
        const key = `${folder.accountId}:${folder.path}`
        const pinned = folderPins.includes(key)
        return <div className="folder-nav-row" key={key} data-folder-row={key}>
        <button className={cn('nav-link', 'secondary-nav', scope.kind === 'folder' && scope.folderPath === folder.path &&
        scope.accountId === folder.accountId && 'active')}
        data-folder-key={`${folder.accountId}:${folder.path}`}
        aria-current={scope.kind === 'folder' && scope.folderPath === folder.path && scope.accountId === folder.accountId ? 'page' : undefined}
        title={`${accountName(folder.accountId)} · ${folder.name}`}
        {...dropProps('folder', folder.path, folder.accountId)}
        onClick={() => setScope({ kind: 'folder', accountId: folder.accountId, folderPath: folder.path, name: folder.name })}>
        <Folder size={15}/><span>{folder.name}</span>{visible.length > 1 && <small>{accountName(folder.accountId)}</small>}
        </button>
        <button type="button" className={cn('folder-pin-button', pinned && 'active')} aria-pressed={pinned}
          title={pinned ? t('common.nav.unpinFolder') : t('common.nav.pinFolder')}
          aria-label={pinned ? t('common.nav.unpinFolder') : t('common.nav.pinFolder')}
          onClick={event => { event.stopPropagation(); toggleFolderPin(key) }}>
          <Pin size={13} fill={pinned ? 'currentColor' : 'none'}/>
        </button>
        </div>
      })}
      {(folderList.length > shownFolders.length || foldersOpen) && <button className="nav-link subtle secondary-nav" onClick={() => setFoldersOpen(!foldersOpen)} aria-expanded={foldersOpen}
        onDragOver={event => {
          if (!event.dataTransfer.types.includes(dragType)) return
          event.preventDefault()
          if (!foldersOpen && !folderHold.current) folderHold.current = window.setTimeout(() => { setFoldersOpen(true); folderHold.current = undefined }, 650)
        }}
        onDragLeave={() => { window.clearTimeout(folderHold.current); folderHold.current = undefined }}
        onDrop={() => { window.clearTimeout(folderHold.current); folderHold.current = undefined }}>
        {foldersOpen ? <ChevronDown size={12}/> : <ChevronRight size={12}/>}
        <span>{foldersOpen ? t('common.nav.collapseFolders') : t('common.nav.allFolders', { count: folderList.length })}</span>
      </button>}

      <div className="nav-section">
        <span>{t('common.nav.tags')}</span>
        <button className="nav-section-action manage-section" title={t('common.nav.manageTags')} onClick={() => openSettings('labels')}><Settings2 size={13}/></button>
        <button className="nav-section-action" title={t('common.nav.newLabel')} onClick={() => openCreator('label')}><Plus size={13}/></button>
      </div>
      {creatorForm('label')}
      {shownLabels.map(label => <button key={label.id}
        title={`${accountName(label.accountId)} · ${displayLabel(label.name)}`}
        className={cn('nav-link', 'secondary-nav', scope.kind === 'label' && scope.label === label.name && scope.accountId === label.accountId && 'active')}
        {...dropProps('label', label.name, label.accountId)} onClick={() => setScope({ kind: 'label', label: label.name, accountId: label.accountId })}>
        <span className="nav-swatch" style={{ background: label.color }}/><span>{displayLabel(label.name)}</span>
        {visible.length > 1 && <small>{accountName(label.accountId)}</small>}
      </button>)}
      {(labelList.length > 3 || labelsOpen) && <button className="nav-link subtle secondary-nav" onClick={() => setLabelsOpen(!labelsOpen)} aria-expanded={labelsOpen}>
        {labelsOpen ? <ChevronDown size={12}/> : <ChevronRight size={12}/>}
        <span>{labelsOpen ? t('common.nav.collapseTags') : t('common.nav.allTags', { count: labelList.length })}</span>
      </button>}

      {hasSmart ? <>
        <button className="nav-section nav-section-toggle" onClick={() => setSmartOpen(!smartOpen)} aria-expanded={smartOpen}>
          <span>{t('common.nav.groupSmart')}</span>
          {smartOpen ? <ChevronDown size={13}/> : <ChevronRight size={13}/>}
        </button>
        {smartOpen ? <>
          {smartCategories.map(category => <button key={category} title={displayCategory(category)}
            className={cn('nav-link', 'secondary-nav', scope.kind === 'category' && scope.category === category && 'active')}
            onClick={() => setScope({ kind: 'category', category })}>
            <Folder size={15}/><span>{displayCategory(category)}</span>{!!counts[category] && <small>{counts[category]}</small>}
          </button>)}
          <button className="nav-link secondary-nav" onClick={() => openSettings('rules')}><Sparkles size={15}/><span>{t('common.nav.manageRules')}</span></button>
          {searches.length ? <div className="nav-subsection secondary-nav">{t('common.nav.savedSearches')}</div> : null}
          {searches.map(saved => (
            <div className="saved-search-row secondary-nav" key={saved.id}>
              <button className={cn('nav-link', scope.kind === 'search' && scope.text === saved.text && 'active')}
                title={saved.text} onClick={() => setScope({ kind: 'search', text: saved.text, query: saved.query })}>
                <Bookmark size={14}/><span>{saved.name}</span>{!!savedCounts[saved.id] && <small>{savedCounts[saved.id]}</small>}
              </button>
              <button className="icon-button search-order" title={t('common.nav.moveUp')} onClick={(event) => { event.stopPropagation(); searchSaved(saved, 'up') }}>↑</button>
              <button className="icon-button search-order" title={t('common.nav.moveDown')} onClick={(event) => { event.stopPropagation(); searchSaved(saved, 'down') }}>↓</button>
              <button className="icon-button search-order" title={t('common.nav.rename')} onClick={(event) => { event.stopPropagation(); searchSaved(saved, 'edit') }}>✎</button>
              <button className="icon-button" title={t('common.common.delete')} onClick={async (event) => {
                event.stopPropagation()
                await window.onemail.deleteSavedSearch(saved.id)
                await useApp.getState().refreshSavedSearches()
              }}><X size={12}/></button>
            </div>
          ))}
        </> : null}
      </> : null}

    </div>
    <div className="nav-footer" aria-label={t('common.nav.groupFolders')}>
      {footer.map(([key, Icon]) => <button key={key} className={cn('nav-footer-button', view === 'mail' && active === key && 'active')}
        title={t(`common.nav.${key}`)} aria-label={t(`common.nav.${key}`)}
        onClick={() => key === 'attachments' ? setView('attachments') : setScope(targetScope(key))}
        {...(key === 'trash' ? dropProps('delete') : key === 'archive' ? dropProps('archive') : {})}>
        <Icon size={17}/>
      </button>)}
    </div>
  </aside>
}
