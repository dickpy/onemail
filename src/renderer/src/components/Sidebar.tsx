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
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  SquarePen,
  Star,
  Sun,
  Trash2,
  X
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp, visibleAccounts, type MailScope } from '../store'
import { cn, displayCategory, displayLabel } from '../utils'
import { dragType, handleDrop } from '../mailActions'

const links = {
  inbox: Inbox,
  today: Sun,
  starred: Star,
  vip: ContactRound,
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
  const visible = visibleAccounts({ accounts, accountFilter })
  const todayTab = useApp(state => state.todayTab)
  const ids = new Set(visible.map(account => account.id))
  const searches = savedSearches.filter(saved =>
    (!saved.query?.accountId || ids.has(saved.query.accountId)) &&
    (!saved.query?.accountIds || saved.query.accountIds.some(id => ids.has(id))))
  const folderList = folders.filter(folder => ids.has(folder.accountId) && folder.kind === 'custom')
  const labelList = labels.filter(label => ids.has(label.accountId))
  const active = scope.kind === 'unified' ? scope.unified : scope.kind
  const accountName = (id: string) => visible.find(item => item.id === id)?.displayName
  const smartCategories = ['Receipts', 'Newsletters', 'Forums'].filter(category => settings?.smartInbox.enabled && settings.smartInbox.categories.includes(category.toLowerCase()))
  const hasSmart = smartCategories.length > 0 || searches.length > 0
  const targetAccount = accountFilter || (scope.kind === 'folder' || scope.kind === 'label' ? scope.accountId : '') || visible[0]?.id
  const shownFolders = foldersOpen ? folderList : folderList.slice(0, 3)
  const shownLabels = labelsOpen ? labelList : labelList.slice(0, 3)

  const entry = (key: Entry | typeof footer[number][0], Icon: typeof Inbox, labelKey?: string, secondary = false) => {
    const page = key === 'attachments'
    const selected = view === 'today'
      ? key === 'today'
      : page ? view === 'attachments' : view === 'mail' && active === key
    const label = labelKey ?? t(`common.nav.${key}`)
    return <button key={key} title={label} aria-label={label} aria-current={selected ? 'page' : undefined}
      className={cn('nav-link', secondary && 'secondary-nav', selected && 'active')} data-view={key}
      onClick={() => {
        if (key === 'today') {
          useApp.setState({ todayTab: 'open' })
          setView('today')
        } else if (page) setView(key as 'attachments' | 'cleanup')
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

  return <aside className="sidebar inbox-nav">
    <button className="new-message" title={t('common.nav.newMessage')} onClick={() => visible.length ? openComposer({ mode: 'new' }) : openAccountForm('add')}>
      <SquarePen size={16}/><span>{t('common.nav.compose')}</span><kbd>{settings?.shortcuts.compose}</kbd>
    </button>
    <div className="nav-scroll">
      {(Object.keys(links) as Entry[]).map(key => entry(key, links[key]))}

      <div className="nav-section">
        <span>{t('common.nav.groupFolders')}</span>
        <button className="nav-section-action" title={t('common.nav.newFolder')} onClick={() => openCreator('folder')}><Plus size={13}/></button>
      </div>
      {creatorForm('folder')}
      {shownFolders.map(folder => <button className={cn('nav-link', 'secondary-nav', scope.kind === 'folder' && scope.folderPath === folder.path &&
        scope.accountId === folder.accountId && 'active')} key={`${folder.accountId}:${folder.path}`}
        title={`${accountName(folder.accountId)} · ${folder.name}`}
        {...dropProps('folder', folder.path, folder.accountId)}
        onClick={() => setScope({ kind: 'folder', accountId: folder.accountId, folderPath: folder.path, name: folder.name })}>
        <Folder size={15}/><span>{folder.name}</span>{visible.length > 1 && <small>{accountName(folder.accountId)}</small>}
      </button>)}
      {folderList.length > 3 && <button className="nav-link subtle secondary-nav" onClick={() => setFoldersOpen(!foldersOpen)} aria-expanded={foldersOpen}>
        {foldersOpen ? <ChevronDown size={12}/> : <ChevronRight size={12}/>}
        <span>{foldersOpen ? t('common.nav.collapseFolders') : t('common.nav.allFolders', { count: folderList.length })}</span>
      </button>}

      <div className="nav-section">
        <span>{t('common.nav.tags')}</span>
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
      {labelList.length > 3 && <button className="nav-link subtle secondary-nav" onClick={() => setLabelsOpen(!labelsOpen)} aria-expanded={labelsOpen}>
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
                <Bookmark size={14}/><span>{saved.name}</span>
              </button>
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
