import {
  Activity, Archive, CalendarDays, CheckCheck, Clock3, Contact, FileText, Folder, Hourglass, Inbox, ListChecks,
  Mail, Monitor, Moon, NotebookPen, Plus, Reply, Send, Settings, ShieldAlert, SquarePen, Star, Sun, Trash2, Users
} from 'lucide-react'
import { useState } from 'react'
import { useApp, visibleAccounts, type MailScope } from '../store'
import { cn, displayCategory, displayLabel } from '../utils'
import { dragType, handleDrop, report } from '../mailActions'

const primary = [
  ['inbox','收件箱',Inbox], ['needsReply','待回复',Reply], ['action','待处理',ListChecks],
  ['waiting','等待对方',Hourglass], ['snoozed','稍后处理',Clock3], ['important','重要邮件',CheckCheck],
  ['starred','星标',Star], ['drafts','草稿',FileText], ['sent','已发送',Send], ['archive','归档',Archive]
] as const
const secondary = [
  ['vip','重要联系人',Contact], ['spam','垃圾邮件',ShieldAlert], ['trash','已删除',Trash2], ['all','全部邮件',Mail]
] as const
const destinations = [
  ['contacts','通讯录',Users], ['calendar','日历',CalendarDays], ['notes','备忘录',NotebookPen], ['ai-monitor','AI 用量',Activity]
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
  const {scope,accounts,workspaces,activeWorkspaceId,accountFilter,counts,folders,labels,settings,view,
    setView,setScope,openSettings,openComposer,openAccountForm} = useApp()
  const [extra,setExtra] = useState(false)
  const visible = visibleAccounts({accounts,workspaces,activeWorkspaceId,accountFilter})
  const ids = new Set(visible.map(account => account.id))
  const folderList = folders.filter(folder => ids.has(folder.accountId) && ['custom','inbox'].includes(folder.kind))
  const theme = settings?.appearance.theme || 'system'
  const Theme = theme === 'dark' ? Moon : theme === 'system' ? Monitor : Sun
  const active = scope.kind === 'unified' ? scope.unified : scope.kind
  const accountName = (id:string) => visible.find(item => item.id === id)?.displayName
  const items = (rows: ReadonlyArray<typeof primary[number] | typeof secondary[number]>) => rows.map(([key,label,Icon]) =>
    <button key={key} title={label} className={cn('nav-link', view === 'mail' && active === key && 'active')}
      onClick={() => setScope(targetScope(key))}
      {...(key === 'archive' ? dropProps('archive') : key === 'trash' ? dropProps('delete') : {})}>
      <Icon size={17}/><span>{label}</span>
      {key !== 'all' && counts[key] > 0 && <small>{counts[key]}</small>}
    </button>)
  return <aside className="sidebar inbox-nav">
    <button className="new-message" title="新建邮件" onClick={() => visible.length ? openComposer({mode:'new'}) : openAccountForm('add')}>
      <SquarePen size={17}/><span>写邮件</span><kbd>{settings?.shortcuts.compose}</kbd>
    </button>
    <div className="nav-scroll">
      {items(primary)}
      <button className="nav-link" title="更多文件夹" aria-expanded={extra} onClick={() => setExtra(!extra)}>
        <Folder size={17}/><span>{extra?'收起文件夹':'更多文件夹'}</span>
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
        <button className="nav-link" title="管理文件夹" onClick={() => openSettings('folders')}><Plus size={16}/><span>管理文件夹</span></button>
      </>}
      {settings?.smartInbox.enabled && <details open className="nav-group">
        <summary>智能文件夹</summary>
        {['Receipts','Newsletters','Forums'].filter(category => settings.smartInbox.categories.includes(category.toLowerCase())).map(category => <button key={category} title={displayCategory(category)}
          className={cn('nav-link',scope.kind === 'category' && scope.category === category && 'active')}
          onClick={() => setScope({kind:'category',category})}>
          <Folder size={16}/><span>{displayCategory(category)}</span>{!!counts[category] && <small>{counts[category]}</small>}
        </button>)}
        <button className="nav-link" onClick={() => openSettings('rules')}><Plus size={16}/><span>管理规则</span></button>
      </details>}
      <details className="nav-group" open>
        <summary>标签</summary>
        {labels.filter(item => ids.has(item.accountId)).map(label => <button key={label.id}
          title={`${accountName(label.accountId)} · ${displayLabel(label.name)}`}
          className={cn('nav-link',scope.kind === 'label' && scope.label === label.name && scope.accountId === label.accountId && 'active')}
          {...dropProps('label',label.name,label.accountId)} onClick={() => setScope({kind:'label',label:label.name,accountId:label.accountId})}>
          <span className="nav-swatch" style={{background:label.color}}/><span>{displayLabel(label.name)}</span>
          {visible.length > 1 && <small>{accountName(label.accountId)}</small>}
        </button>)}
        <button className="nav-link" onClick={() => openSettings('labels')}><Plus size={16}/><span>管理标签</span></button>
      </details>
    </div>
    <div className="nav-apps">
      {destinations.map(([key,label,Icon]) => <button className={cn('icon-button',view === key && 'active')} title={label} key={key}
        onClick={() => setView(view === key ? 'mail' : key)}><Icon size={17}/></button>)}
    </div>
    <div className="nav-apps">
      <button className="icon-button" title="切换主题" onClick={() => {
        if (!settings) return
        const next = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system'
        void window.onemail.saveSettings({...settings,appearance:{...settings.appearance,theme:next}}).catch(report)
      }}><Theme size={17}/></button>
      <button className="icon-button" title="设置" onClick={() => openSettings('general')}><Settings size={17}/></button>
    </div>
  </aside>
}
