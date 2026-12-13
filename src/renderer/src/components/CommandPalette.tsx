import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Archive, Bookmark, CalendarDays, Cloud, Inbox, Mail, NotebookPen, RefreshCw, Search, Settings, Sparkles, Star, Trash2, Users } from 'lucide-react'
import type { MessageSummary } from '../../../shared/types'
import { mailRange, useApp, visibleAccounts } from '../store'
import { changeFlags, moveOut, report } from '../mailActions'
import { cn } from '../utils'

export function CommandPalette() {
  const open = useApp(state => state.paletteOpen)
  return open ? <SearchDialog/> : null
}

function SearchDialog() {
  const { t } = useTranslation()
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
  const remote = accounts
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
        state.toast('info', t('compose.palette.serverMatches', { count: pages.flat().length }))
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
    {label:t('compose.palette.newMail'),icon:Mail,hint:shortcuts?.compose,run:() => state.openComposer({mode:'new'})},
    {label:t('compose.palette.goInbox'),icon:Inbox,run:() => state.setScope({kind:'unified',unified:'inbox'})},
    {label:t('compose.palette.needsReply'),icon:Mail,run:() => state.setScope({kind:'needsReply'})},
    {label:t('compose.palette.syncAll'),icon:RefreshCw,hint:shortcuts?.sync,run:() => state.syncAll()},
    {label:t('compose.palette.calendar'),icon:CalendarDays,run:() => state.setView('calendar')},
    {label:t('compose.palette.notes'),icon:NotebookPen,run:() => state.setView('notes')},
    {label:t('compose.palette.contacts'),icon:Users,run:() => state.setView('contacts')},
    {label:t('compose.palette.settings'),icon:Settings,hint:shortcuts?.settings,run:() => state.openSettings('general')},
    {label:t('compose.palette.addAccount'),icon:Mail,run:() => state.openAccountForm('add')},
    ...(selected && state.view === 'mail' ? [
      {label:t('compose.palette.archiveThis'),icon:Archive,run:() => moveOut([selected.id],'archive')},
      {label:t('compose.palette.deleteThis'),icon:Trash2,run:() => moveOut([selected.id],'delete')},
      {label:selected.starred?t('compose.palette.unstarThis'):t('compose.palette.starThis'),icon:Star,run:() => void changeFlags([selected.id],{flagged:!selected.starred}).catch(report)}
    ] : [])
  ].filter(item => item.label.toLowerCase().includes(text.toLowerCase()))
  const smart = /上个?月|未回|没有回|(?:找到|发来|最近|上周|哪些|帮我|过去|三天|今天|昨天|之前|本周).+/.test(text)
  const options: {label:string;icon:typeof Mail;hint?:string;run:()=>unknown;async?:boolean}[] = []
  if (text) {
    const plain = {label:t('compose.palette.searchFor',{text}),icon:Search,hint:t('compose.palette.local'),run:() => state.setScope({kind:'search',text})}
    const ai = {label:t('compose.palette.understand'),icon:Sparkles,hint:t('compose.palette.naturalLanguage'),run:() => execute('smart'),async:true}
    const save = {
      label: t('mail.savedSearch.save'),
      icon: Bookmark,
      hint: t('compose.palette.local'),
      run: async () => {
        await window.onemail.saveSavedSearch({
          id: crypto.randomUUID(),
          name: t('mail.savedSearch.defaultName', { date: new Date().toLocaleDateString() }),
          text,
          query: state.scope.kind === 'search' && state.scope.text === text ? state.scope.query : undefined,
          createdAt: Date.now()
        })
        await useApp.getState().refreshSavedSearches()
        state.toast('success', t('mail.savedSearch.saved'))
        close()
      },
      async: true
    }
    options.push(...(smart ? [ai,plain,save] : [plain,ai,save]))
  }
  options.push(...commands)
  for (const mail of results) options.push({label:mail.subject || t('compose.palette.noSubject'),icon:Mail,hint:mail.from.name || mail.from.email,
    run:() => { state.setView('mail'); void state.openMessage(mail.id) }})
  if (text && remote.length) options.push({label:t('compose.palette.remoteServers',{count:remote.length}),icon:Cloud,run:() => execute('remote'),async:true})
  const pick = (choice:typeof options[number]) => {
    if (!choice || busy) return
    if (!choice.async) close()
    void choice.run()
  }
  return <div className="palette" onMouseDown={event => {if (event.target === event.currentTarget) close()}}>
    <div className="palette-card" role="dialog" aria-label={t('compose.palette.ariaLabel')}>
      <div className="palette-input"><Search size={18}/>
        <input autoFocus value={query} placeholder={t('compose.palette.placeholder')} onChange={event => setQuery(event.target.value)}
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
      <div className="palette-list">{options.length === 0 ? <p className="faint" style={{ padding: 14 }}>{t('compose.palette.empty')}</p> : null}{options.map((choice,i) =>
        <button key={i} className={cn('palette-item',index === i && 'active')} onClick={() => pick(choice)}
          onMouseEnter={() => setIndex(i)}><choice.icon size={16}/><span>{choice.label}</span><span className="hint">{choice.hint}</span></button>)}</div>
      <div className="modal-foot">{accounts.length === 1 ? accounts[0].email : t('compose.palette.accounts',{count:accounts.length})} · {t('compose.palette.hints')}</div>
    </div>
  </div>
}
