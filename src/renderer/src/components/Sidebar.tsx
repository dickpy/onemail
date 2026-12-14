import {
  Activity, Archive, CalendarDays, CheckCheck, Clock3, Contact, FileText, Folder, Hourglass, Inbox, ListChecks,
  Bookmark, FolderKanban, Mail, Monitor, Moon, NotebookPen, Paperclip, Plus, Reply, Send, Settings, ShieldAlert, Sparkles, SquarePen, Star, Sun, Trash2, Users, X,
  ArrowUp, ArrowDown, SlidersHorizontal, SendHorizontal, SunMedium
} from 'lucide-react'
import { useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp, visibleAccounts, type MailScope } from '../store'
import { cn, displayCategory, displayLabel } from '../utils'
import { dragType, handleDrop, report } from '../mailActions'

const links = {
  today:SunMedium,inbox:Inbox,starred:Star,snoozed:Clock3,drafts:FileText,outbox:SendHorizontal,sent:Send,archive:Archive,
  attachments:Paperclip,projects:FolderKanban,cleanup:Sparkles,needsReply:Reply,action:ListChecks,waiting:Hourglass,important:CheckCheck
}
type Entry = keyof typeof links
const defaults = Object.keys(links) as Entry[]
const views = ['today','outbox','attachments','projects','cleanup'] as const
const navKey='onemail.navigation'
function readLayout():{order:Entry[]; hidden:Entry[]} {
  try {
    const stored = JSON.parse(localStorage.getItem(navKey) || '{}')
    const order:Entry[]=stored.order.filter((key:Entry)=>defaults.includes(key))
    return {order:[...new Set([...order,...defaults])],hidden:stored.hidden.filter((key:Entry)=>key!=='inbox' && defaults.includes(key))}
  } catch {
    return {order:defaults,hidden:[]}
  }
}
const secondary = [
  ['vip',Contact], ['spam',ShieldAlert], ['trash',Trash2], ['all',Mail]
] as const
const destinations = [
  ['contacts',Users], ['calendar',CalendarDays], ['notes',NotebookPen], ['ai-monitor',Activity]
] as const

function targetScope(key: Exclude<Entry,typeof views[number]> | typeof secondary[number][0]): MailScope {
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
  const [layout,setLayout] = useState(readLayout)
  const preferences = useRef<HTMLDialogElement>(null)
  const update = (next:typeof layout) => {
    localStorage.setItem(navKey,JSON.stringify(next))
    setLayout(next)
  }
  const relocate = (key:Entry,index:number) => {
    const order = layout.order.filter(value=>value!==key)
    order.splice(index,0,key)
    update({...layout,order})
  }
  const visible = visibleAccounts({accounts,workspaces,activeWorkspaceId,accountFilter})
  const todayTab = useApp(state=>state.todayTab)
  const ids = new Set(visible.map(account => account.id))
  const searches = savedSearches.filter(saved =>
    (!saved.query?.accountId || ids.has(saved.query.accountId)) &&
    (!saved.query?.accountIds || saved.query.accountIds.some(id=>ids.has(id))) &&
    (!saved.query?.workspaceId || workspaces.find(item=>item.id===saved.query?.workspaceId)?.accountIds.some(id=>ids.has(id))))
  const folderList = folders.filter(folder => ids.has(folder.accountId) && ['custom','inbox'].includes(folder.kind))
  const theme = settings?.appearance.theme || 'system'
  const Theme = theme === 'dark' ? Moon : theme === 'system' ? Monitor : Sun
  const active = scope.kind === 'unified' ? scope.unified : scope.kind
  const accountName = (id:string) => visible.find(item => item.id === id)?.displayName
  const entry = (key:Entry | typeof secondary[number][0],Icon:typeof Inbox) => {
    const destination = views.find(value=>value===key)
    const selected = view==='today' ? key===(todayTab==='waiting'?'waiting':'today') : destination ? view===key : view==='mail' && active===key
    const label = t(`common.nav.${key}`)
    return <button key={key} title={label} aria-label={label} aria-current={selected?'page':undefined}
      className={cn('nav-link',selected && 'active')} data-view={key}
      onClick={() => {
        if (key==='waiting' || key==='today') {
          useApp.setState({todayTab:key==='waiting'?'waiting':'open'})
          setView('today')
        } else if (destination) setView(destination)
        else setScope(targetScope(key as Parameters<typeof targetScope>[0]))
      }}
      {...(key === 'archive' ? dropProps('archive') : key === 'trash' ? dropProps('delete') : {})}>
      <Icon size={17}/><span>{label}</span>
      {key !== 'all' && counts[key] > 0 && <small>{counts[key].toLocaleString()}</small>}
    </button>
  }
  return <aside className="sidebar inbox-nav">
    <button className="new-message" title={t('common.nav.newMessage')} onClick={() => visible.length ? openComposer({mode:'new'}) : openAccountForm('add')}>
      <SquarePen size={17}/><span>{t('common.nav.compose')}</span><kbd>{settings?.shortcuts.compose}</kbd>
    </button>
    <div className="nav-scroll">
      {layout.order.map((key,index) => <div key={key}>
        {[8,11].includes(index) && <div className="nav-separator"/>}
        {!layout.hidden.includes(key) && entry(key,links[key])}
      </div>)}
      <button className="nav-link" title={t('common.nav.moreFolders')} aria-expanded={extra} onClick={() => setExtra(!extra)}>
        <Folder size={17}/><span>{extra ? t('common.nav.collapseFolders') : t('common.nav.moreFolders')}</span>
      </button>
      {extra && <>
        {secondary.map(([key,Icon])=>entry(key,Icon))}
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
      {searches.length ? <details open className="nav-group">
        <summary>{t('common.nav.savedSearches')}</summary>
        {searches.map((saved) => (
          <div className="saved-search-row" key={saved.id}>
            <button className={cn('nav-link', scope.kind === 'search' && scope.text === saved.text && 'active')}
              title={saved.text} onClick={() => setScope({ kind: 'search', text: saved.text, query: saved.query })}>
              <Bookmark size={15}/><span>{saved.name}</span>
            </button>
            <button className="icon-button" title={t('common.common.delete')} onClick={async (event) => {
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
      <button className="icon-button" title={t('work.settings')} onClick={()=>preferences.current?.showModal()}><SlidersHorizontal size={16}/></button>
      <button className="icon-button" title={t('common.nav.toggleTheme')} onClick={() => {
        if (!settings) return
        const next = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system'
        void window.onemail.saveSettings({...settings,appearance:{...settings.appearance,theme:next}}).catch(report)
      }}><Theme size={17}/></button>
      <button className="icon-button" title={t('common.nav.settings')} onClick={() => openSettings('general')}><Settings size={17}/></button>
    </div>
    <dialog ref={preferences} className="nav-editor">
      <div className="modal-head"><b>{t('work.settings')}</b><span className="spacer"/>
        <button className="icon-button" onClick={()=>preferences.current?.close()} aria-label={t('work.close')}><X size={16}/></button></div>
      <div className="modal-body">
        {layout.order.map((key,index)=><div key={key} className="row" draggable
          onDragStart={event=>event.dataTransfer.setData('application/x-onemail-nav',key)}
          onDragOver={event=>event.preventDefault()} onDrop={event=>{
            const moved = event.dataTransfer.getData('application/x-onemail-nav') as Entry
            if (defaults.includes(moved)) relocate(moved,index)
          }}>
          <label><input type="checkbox" disabled={key==='inbox'} checked={!layout.hidden.includes(key)}
            onChange={event=>update({...layout,hidden:event.target.checked ? layout.hidden.filter(value=>value!==key):[...layout.hidden,key]})}/>
            {t(`common.nav.${key}`)}</label><span className="spacer"/>
          <button className="icon-button" title={t('work.moveUp')} disabled={!index} onClick={()=>relocate(key,index-1)}><ArrowUp size={15}/></button>
          <button className="icon-button" title={t('work.moveDown')} disabled={index===layout.order.length-1} onClick={()=>relocate(key,index+1)}><ArrowDown size={15}/></button>
        </div>)}
      </div>
      <div className="modal-foot"><button className="btn" onClick={()=>update({order:defaults,hidden:[]})}>{t('work.reset')}</button>
        <button className="btn primary" onClick={()=>preferences.current?.close()}>{t('common.common.done')}</button></div>
    </dialog>
  </aside>
}
