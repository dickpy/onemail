import {
  Activity, Archive, CalendarDays, CheckCheck, Clock3, Contact, FileText, Folder, Hourglass, Inbox, ListChecks,
  Bookmark, FolderKanban, Mail, Monitor, Moon, NotebookPen, Paperclip, Plus, Reply, Send, Settings, ShieldAlert, Sparkles, SquarePen, Star, Sun, Trash2, Users, X
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp, visibleAccounts, type MailScope } from '../store'
import { cn, displayCategory, displayLabel } from '../utils'
import { dragType, handleDrop, report } from '../mailActions'

const primary = [
  ['inbox',Inbox], ['needsReply',Reply], ['action',ListChecks],
  ['waiting',Hourglass], ['snoozed',Clock3], ['important',CheckCheck],
  ['starred',Star], ['drafts',FileText], ['sent',Send], ['archive',Archive]
] as const
const secondary = [
  ['vip',Contact], ['spam',ShieldAlert], ['trash',Trash2], ['all',Mail]
] as const
const destinations = [
  ['today',Sun], ['attachments',Paperclip], ['outbox',Send], ['cleanup',Sparkles], ['projects',FolderKanban], ['contacts',Users], ['calendar',CalendarDays], ['notes',NotebookPen], ['ai-monitor',Activity]
] as const

function targetScope(key: typeof primary[number][0] | typeof secondary[number][0]): MailScope {
  switch (key) {
    case 'inbox': case 'drafts': case 'sent': case 'archive': case 'spam': case 'trash': case 'all':
      return {kind:'unified', unified:key}
    default: return {kind:key}
  }
}

function dropProps(kind:'label'|'folder'|'archive'|'delete', target?:string, accountId?:string) {
  return {
    onDragOver(event:React.DragEvent) {
      if (!event.dataTransfer.types.includes(dragType)) return
      event.preventDefault()
      event.currentTarget.classList.add('drop-target')
    },
    onDragLeave(event:React.DragEvent) { event.currentTarget.classList.remove('drop-target') },
    onDrop(event:React.DragEvent) {
      event.currentTarget.classList.remove('drop-target')
      handleDrop(event,kind,target,accountId)
    }
  }
}

export function Sidebar() {
  const { t } = useTranslation()
  const {scope,accounts,workspaces,savedSearches,activeWorkspaceId,accountFilter,counts,folders,labels,settings,view,
    setView,setScope,openSettings,openComposer,openAccountForm} = useApp()
  const [extra,setExtra] = useState(false)
  const visible = visibleAccounts({accounts,workspaces,activeWorkspaceId,accountFilter})
  const ids = new Set(visible.map(account => account.id))
  const folderList = folders.filter(folder => ids.has(folder.accountId) && ['custom','inbox'].includes(folder.kind))
  const theme = settings?.appearance.theme || 'system'
  const Theme = theme === 'dark' ? Moon : theme === 'system' ? Monitor : Sun
  const active = scope.kind === 'unified' ? scope.unified : scope.kind
  const accountName = (id:string) => visible.find(item => item.id === id)?.displayName
  const items = (rows: ReadonlyArray<typeof primary[number] | typeof secondary[number]>) => rows.map(([key,Icon]) =>
    <button key={key} title={t(`common.nav.${key}`)} className={cn('nav-link', view === 'mail' && active === key && 'active')}
      onClick={() => setScope(targetScope(key))}
      {...(key === 'archive' ? dropProps('archive') : key === 'trash' ? dropProps('delete') : {})}>
      <Icon size={17}/><span>{t(`common.nav.${key}`)}</span>
      {key !== 'all' && counts[key] > 0 && <small>{counts[key]}</small>}
    </button>)
  return <aside className="sidebar inbox-nav">
    <button className="new-message" title={t('common.nav.newMessage')} onClick={() => visible.length ? openComposer({mode:'new'}) : openAccountForm('add')}>
      <SquarePen size={17}/><span>{t('common.nav.compose')}</span><kbd>{settings?.shortcuts.compose}</kbd>
    </button>
    <div className="nav-scroll">
      {items(primary)}
      <button className="nav-link" title={t('common.nav.moreFolders')} aria-expanded={extra} onClick={() => setExtra(!extra)}>
        <Folder size={17}/><span>{extra ? t('common.nav.collapseFolders') : t('common.nav.moreFolders')}</span>
      </button>
      {extra && <>
        {items(secondary)}
        {folderList.map(folder => <button className={cn('nav-link',scope.kind === 'folder' && scope.folderPath === folder.path &&
          scope.accountId === folder.accountId && 'active')} key={`${folder.accountId}:${folder.path}`}
          title={`${accountName(folder.accountId)} · ${folder.name}`}
          {...dropProps('folder',folder.path,folder.accountId)}
          onClick={() => setScope({kind:'folder',accountId:folder.accountId,folderPath:folder.path,name:folder.name})}>
          <Folder size={15}/><span>{folder.name}</span>{visible.length > 1 && <small>{accountName(folder.accountId)}</small>}
        </button>)}
        <button className="nav-link" title={t('common.nav.manageFolders')} onClick={() => openSettings('folders')}><Plus size={16}/><span>{t('common.nav.manageFolders')}</span></button>
      </>}
      {settings?.smartInbox.enabled && <details open className="nav-group">
        <summary>{t('common.nav.smartFolders')}</summary>
        {['Receipts','Newsletters','Forums'].filter(category => settings.smartInbox.categories.includes(category.toLowerCase())).map(category => <button key={category} title={displayCategory(category)}
          className={cn('nav-link',scope.kind === 'category' && scope.category === category && 'active')}
          onClick={() => setScope({kind:'category',category})}>
          <Folder size={16}/><span>{displayCategory(category)}</span>{!!counts[category] && <small>{counts[category]}</small>}
        </button>)}
        <button className="nav-link" onClick={() => openSettings('rules')}><Plus size={16}/><span>{t('common.nav.manageRules')}</span></button>
      </details>}
      {savedSearches.length ? <details open className="nav-group">
        <summary>{t('common.nav.savedSearches')}</summary>
        {savedSearches.map((saved) => (
          <div className="saved-search-row" key={saved.id}>
            <button className={cn('nav-link', scope.kind === 'search' && scope.text === saved.text && 'active')}
              title={saved.text} onClick={() => setScope({ kind: 'search', text: saved.text, query: saved.query })}>
              <Bookmark size={15}/><span>{saved.name}</span>
            </button>
            <button className="icon-button" title={t('common.delete')} onClick={async (event) => {
              event.stopPropagation()
              await window.onemail.deleteSavedSearch(saved.id)
              await useApp.getState().refreshSavedSearches()
            }}><X size={12}/></button>
          </div>
        ))}
      </details> : null}
      <details className="nav-group" open>
        <summary>{t('common.nav.tags')}</summary>
        {labels.filter(item => ids.has(item.accountId)).map(label => <button key={label.id}
          title={`${accountName(label.accountId)} · ${displayLabel(label.name)}`}
          className={cn('nav-link',scope.kind === 'label' && scope.label === label.name && scope.accountId === label.accountId && 'active')}
          {...dropProps('label',label.name,label.accountId)} onClick={() => setScope({kind:'label',label:label.name,accountId:label.accountId})}>
          <span className="nav-swatch" style={{background:label.color}}/><span>{displayLabel(label.name)}</span>
          {visible.length > 1 && <small>{accountName(label.accountId)}</small>}
        </button>)}
        <button className="nav-link" onClick={() => openSettings('labels')}><Plus size={16}/><span>{t('common.nav.manageTags')}</span></button>
      </details>
    </div>
    <div className="nav-apps">
      {destinations.map(([key,Icon]) => <button className={cn('icon-button',view === key && 'active')} title={t(`common.nav.${key === 'ai-monitor' ? 'aiMonitor' : key}`)} key={key}
        onClick={() => setView(view === key ? 'mail' : key)}><Icon size={17}/></button>)}
    </div>
    <div className="nav-apps">
      <button className="icon-button" title={t('common.nav.toggleTheme')} onClick={() => {
        if (!settings) return
        const next = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system'
        void window.onemail.saveSettings({...settings,appearance:{...settings.appearance,theme:next}}).catch(report)
      }}><Theme size={17}/></button>
      <button className="icon-button" title={t('common.nav.settings')} onClick={() => openSettings('general')}><Settings size={17}/></button>
    </div>
  </aside>
}
