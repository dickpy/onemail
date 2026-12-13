import { useEffect, useRef, useState } from 'react'
import { Archive, CalendarDays, Cloud, Inbox, Mail, NotebookPen, RefreshCw, Search, Settings, Sparkles, Star, Trash2, Users } from 'lucide-react'
import type { MessageSummary } from '../../../shared/types'
import { mailRange, useApp, visibleAccounts } from '../store'
import { changeFlags, moveOut, report } from '../mailActions'
import { cn } from '../utils'

export function CommandPalette() {
  const open = useApp(state => state.paletteOpen)
  return open ? <SearchDialog/> : null
}

function SearchDialog() {
  const state = useApp()
  const [query,setQuery] = useState(state.searchText)
  const [index,setIndex] = useState(0)
  const [results,setResults] = useState<MessageSummary[]>([])
  const [busy,setBusy] = useState(false)
  const request = useRef('')
  const text = query.trim()
  const accounts = visibleAccounts(state)
  const range = mailRange(state)
  const rangeId = JSON.stringify([range,accounts.map(item => item.id)])
  const close = () => state.openPalette(false)
  const selected = state.selectedMessage
  const shortcuts = state.settings?.shortcuts
  const remote = accounts.filter(item => item.sync === 'gmail' || item.sync === 'graph')
  useEffect(() => {
    setIndex(0)
    setResults([])
    let active = true
    const timer = setTimeout(() => {
      if (text) void window.onemail.searchMessages({...range,text,limit:8}).then(items => {
        if (active) setResults(items)
      }).catch(report)
    },170)
    return () => {
      clearTimeout(timer)
      active = false
      if (request.current) window.onemail.cancelAI(request.current)
      request.current = ''
    }
  },[text,rangeId])
  useEffect(() => {
    document.querySelector('.palette-item.active')?.scrollIntoView({block:'nearest'})
  },[index])
  async function execute(mode:'remote'|'smart') {
    const id = crypto.randomUUID()
    request.current = id
    setBusy(true)
    try {
      if (mode === 'remote') {
        const pages = await Promise.all(remote.map(item => window.onemail.searchRemote(item.id,text)))
        if (id !== request.current) return
        setResults(pages.flat().sort((a,b) => b.date-a.date))
        state.toast('info',`服务器匹配 ${pages.flat().length} 封`)
      } else {
        const query = await window.onemail.interpretSearch(text,range,id)
        if (id !== request.current) return
        state.setScope({kind:'search',text,query})
        close()
      }
    } catch (error) {
      if (id === request.current) report(error)
    } finally { setBusy(false) }
  }
  const commands = [
    {label:'新建邮件',icon:Mail,hint:shortcuts?.compose,run:() => state.openComposer({mode:'new'})},
    {label:'前往收件箱',icon:Inbox,run:() => state.setScope({kind:'unified',unified:'inbox'})},
    {label:'待回复',icon:Mail,run:() => state.setScope({kind:'needsReply'})},
    {label:'同步全部账户',icon:RefreshCw,hint:shortcuts?.sync,run:() => state.syncAll()},
    {label:'打开日历',icon:CalendarDays,run:() => state.setView('calendar')},
    {label:'打开备忘录',icon:NotebookPen,run:() => state.setView('notes')},
    {label:'打开通讯录',icon:Users,run:() => state.setView('contacts')},
    {label:'设置',icon:Settings,hint:shortcuts?.settings,run:() => state.openSettings('general')},
    {label:'添加账户',icon:Mail,run:() => state.openAccountForm('add')},
    ...(selected && state.view === 'mail' ? [
      {label:'归档这封邮件',icon:Archive,run:() => moveOut([selected.id],'archive')},
      {label:'删除这封邮件',icon:Trash2,run:() => moveOut([selected.id],'delete')},
      {label:selected.starred?'取消星标':'加星标',icon:Star,run:() => void changeFlags([selected.id],{flagged:!selected.starred}).catch(report)}
    ] : [])
  ].filter(item => item.label.toLowerCase().includes(text.toLowerCase()))
  const smart = /上个?月|未回|没有回|(?:找到|发来|最近|上周|哪些|帮我|过去|三天|今天|昨天|之前|本周).+/.test(text)
  const options: {label:string;icon:typeof Mail;hint?:string;run:()=>unknown;async?:boolean}[] = []
  if (text) {
    const plain = {label:`搜索「${text}」`,icon:Search,hint:'本地',run:() => state.setScope({kind:'search',text})}
    const ai = {label:'理解条件并搜索',icon:Sparkles,hint:'自然语言',run:() => execute('smart'),async:true}
    options.push(...(smart ? [ai,plain] : [plain,ai]))
  }
  options.push(...commands)
  for (const mail of results) options.push({label:mail.subject || '无主题',icon:Mail,hint:mail.from.name || mail.from.email,
    run:() => { state.setView('mail'); void state.openMessage(mail.id) }})
  if (text && remote.length) options.push({label:`搜索 ${remote.length} 个服务器邮箱`,icon:Cloud,run:() => execute('remote'),async:true})
  const pick = (choice:typeof options[number]) => {
    if (!choice || busy) return
    if (!choice.async) close()
    void choice.run()
  }
  return <div className="palette" onMouseDown={event => {if (event.target === event.currentTarget) close()}}>
    <div className="palette-card" role="dialog" aria-label="搜索与命令">
      <div className="palette-input"><Search size={18}/>
        <input autoFocus value={query} placeholder="搜索邮件、输入自然语言或执行命令" onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Escape') close()
            if (event.key === 'Enter') pick(options[index])
            if (event.key === 'ArrowDown') setIndex(Math.min(options.length-1,index+1))
            if (event.key === 'ArrowUp') setIndex(Math.max(0,index-1))
            if (['Escape','Enter','ArrowDown','ArrowUp'].includes(event.key)) event.preventDefault()
          }}/>
        {busy && <span className="spinner"/>}<button className="kbd" onClick={close}>Esc</button>
      </div>
      <div className="palette-list">{options.map((choice,i) =>
        <button key={i} className={cn('palette-item',index === i && 'active')} onClick={() => pick(choice)}
          onMouseEnter={() => setIndex(i)}><choice.icon size={16}/><span>{choice.label}</span><span className="hint">{choice.hint}</span></button>)}</div>
      <div className="modal-foot">{accounts.length === 1 ? accounts[0].email : `${accounts.length} 个账户`} · ↑↓ 选择 · Enter 执行</div>
    </div>
  </div>
}
