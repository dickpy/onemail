import { useEffect, useLayoutEffect, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, ChevronUp, Inbox, ListChecks, Mail, MessageSquarePlus, X } from 'lucide-react'
import type { FlowItem, MessageSummary } from '../../../shared/types'
import { flowTab } from '../../../shared/mailTasks'
import { mailRange } from '../store'
import { report } from '../mailActions'
import { formatMessageDate } from '../utils'
import { AgentMailPane } from './AgentMailPane'
import type { Reference } from './AgentReferences'
import { Avatar } from './Avatar'
import './agent-today.css'

type Kind = 'mail' | 'task'
type Detail = { kind: Kind; id: string } | { kind: 'linked'; id: string; title: string }
interface Props {
  host: RefObject<HTMLElement | null>
  accountFilter: string
  welcome: boolean
  clock: Date
  attached: Reference[]
  attach(item: Reference): void
  setPreviewFold(value: boolean | undefined): void
  summary(text: string): void
  insert(text: string): void
}

export function AgentToday({ host, accountFilter, welcome, clock, attached, attach, insert, summary, setPreviewFold }: Props) {
  const { t, i18n } = useTranslation()
  const tr = (zh: string, en: string) => i18n.language.startsWith('zh') ? zh : en
  const [messages, setMessages] = useState<MessageSummary[]>([])
  const [tasks, setTasks] = useState<FlowItem[]>([])
  const [detail, setDetail] = useState<Detail>()
  const [limit, setLimit] = useState(20)
  const [tab, setTab] = useState<Kind>('mail')
  const [width, setWidth] = useState<number>()
  const [revision, setRevision] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const previewOpen = !!detail
  useLayoutEffect(() => {
    if (!previewOpen) return
    setPreviewFold(true)
    return () => setPreviewFold(undefined)
  }, [previewOpen, setPreviewFold])

  const active = welcome || previewOpen
  const close = () => setDetail(undefined)
  const task = detail?.kind === 'task' ? tasks.find(item => item.id === detail.id) : undefined
  const mail = detail?.kind === 'mail' ? messages.find(item => item.id === detail.id) : undefined
  const list = task ? tasks : messages.slice(0, limit)
  const index = detail && detail.kind !== 'linked' ? list.findIndex(item => item.id === detail.id) : -1

  useEffect(() => {
    if (!active) return
    let timer: number
    const off = window.onemail.onEvent(event => {
      if (event.type === 'mail-changed' || event.type === 'new-mail' || (event.type === 'sync' && event.payload.state === 'idle')) {
        clearTimeout(timer)
        timer = window.setTimeout(() => setRevision(n => n + 1), 180)
      }
    })
    return () => { off(); clearTimeout(timer) }
  }, [active])

  useEffect(() => {
    if (!active) return
    let stale = false
    const range = mailRange({ accountFilter })
    void Promise.all([
      window.onemail.listMessages({ ...range, unified: 'inbox', newestFirst: true, limit: limit + 1,
        after: new Date(clock).setHours(0,0,0,0), before: new Date(clock).setHours(24,0,0,0) }),
      window.onemail.listFlow(range)
    ]).then(([rows, flow]) => {
      if (stale) return
      setMessages(rows)
      setTasks(flow.items.filter(item => flowTab(item, Date.now()) === 'open'))
      setLoaded(true)
    }).catch(error => { if (!stale) report(error) })
    return () => { stale = true }
  }, [active, clock, accountFilter, limit, revision])

  useEffect(() => {
    if (detail && detail.kind !== 'linked' && index < 0) setDetail(undefined)
  }, [detail, index])

  const count = messages.length > limit ? limit + '+' : messages.length
  useEffect(() => {
    if (loaded) summary(tr(`今天收到 ${count} 封邮件，还有 ${tasks.length} 项待办。`,
      `Today’s inbox: ${count} · Open tasks: ${tasks.length}`))
  }, [loaded, count, tasks.length, i18n.language, summary])

  function step(delta: number) {
    const item = list[index + delta]
    if (item && index >= 0) setDetail({ kind: task ? 'task' : 'mail', id: item.id })
  }

  useEffect(() => {
    if (!detail) return
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || document.querySelector('dialog[open],[role="dialog"],.agent-pop,.context-menu,:popover-open')) return
      if (e.key === 'Escape') { e.preventDefault(); close(); return }
      if (e.target instanceof HTMLElement && e.target.closest('textarea,input,[contenteditable]')) return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        step(e.key === 'ArrowDown' ? 1 : -1)
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [detail, tasks, messages, limit, index])

  useEffect(() => {
    if (detail && detail.kind !== 'linked') setTab(detail.kind)
    const row = host.current?.querySelector<HTMLElement>('.ah-row.selected')
    const parent = row?.parentElement
    if (row && parent) {
      const top = row.getBoundingClientRect().top - parent.getBoundingClientRect().top
      if (top < 0) parent.scrollTop += top
      else if (top + row.offsetHeight > parent.clientHeight) parent.scrollTop += top + row.offsetHeight - parent.clientHeight
    }
  }, [detail, host])

  async function finish(item: FlowItem) {
    try {
      await window.onemail.setFlowStatus(item.id, 'done')
      setRevision(n => n + 1)
    } catch (error) { report(error) }
  }

  const title = (value: string) => value || t('mail.common.noSubject')
  const due = (item: FlowItem) => item.dueAt ? formatMessageDate(item.dueAt) : ''
  const add = tr('加入对话','Add to chat')
  const has = (id: string) => attached.some(ref => ref.id === id && !ref.attachmentId)
  const headings = { mail: tr('今日收件箱','Today’s inbox'), task: tr('今日待办','Today’s tasks') }
  const controls = index >= 0 && <>
    <small>{index + 1} / {list.length}</small>
    <button className="agent-icon" disabled={!index} aria-label={tr('上一条','Previous')} onClick={() => step(-1)}><ChevronUp size={16}/></button>
    <button className="agent-icon" disabled={index === list.length - 1} aria-label={tr('下一条','Next')} onClick={() => step(1)}><ChevronDown size={16}/></button>
  </>
  const content = task ? [task.title, task.description, task.dueAt && new Date(task.dueAt).toLocaleString(i18n.language)].filter(Boolean).join('\n') : ''
  const subject = title(mail?.subject || (detail?.kind === 'linked' ? detail.title : ''))
  const pane = detail && host.current && (task || mail || detail.kind === 'linked') && createPortal(
    <div className="ah-pane" style={{ width }}>
      <div className="ah-grip" role="separator" aria-orientation="vertical"
        onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            setWidth(Math.max(300, Math.min(1080, e.currentTarget.parentElement!.getBoundingClientRect().right - e.clientX)))
        }}/>
      {task ? <section className="aw-letter">
        <div className="aw-letter-head"><ListChecks size={17}/><b>{tr('待办详情','Task details')}</b>
          <span className="aw-space"/>{controls}
          <button className="agent-icon" title={t('workspace.common.close')} onClick={close}><X size={17}/></button>
        </div>
        <div className="ah-doc" key={task.id}>
          <h2>{title(task.title)}</h2>
          <p>{task.counterpart}</p>
          {task.dueAt && <p>{tr('截止时间','Due')}　{new Date(task.dueAt).toLocaleString(i18n.language)}</p>}
          {task.description && <><h4>{tr('任务描述','Description')}</h4><p>{task.description}</p></>}
          {task.messageId && <button className="btn" onClick={() => setDetail({kind:'linked', id:task.messageId!,title:task.title})}>
            <Mail size={15}/>{tr('查看关联邮件','View linked email')}</button>}
        </div>
        <div className="ah-actions">
          <button className="btn" onClick={() => void finish(task)}><Check size={15}/>{t('mail.today.complete')}</button>
          <button className="btn ah-add" onClick={() => {
            if (task.messageId) attach({id:task.messageId, subject:title(task.title)})
            insert(content)
          }}><MessageSquarePlus size={15}/>{add}</button>
        </div>
      </section> : <AgentMailPane key={detail.id} onClose={close} controls={controls}
        source={{id:detail.id, subject, sender:mail?.from.name || mail?.from.email || '', date:mail?.date ?? 0, number:1, snippet:''}}
        footer={<div className="ah-actions">
          <button className="btn" onClick={() => { attach({id:detail.id,subject}); insert(tr('请起草回复：','Draft a reply: ')) }}>{tr('起草回复','Draft reply')}</button>
          <button className="btn ah-add" disabled={has(detail.id)} onClick={() => attach({id:detail.id, subject})}>
            <MessageSquarePlus size={15}/>{has(detail.id) ? tr('已加入','Added') : add}</button>
        </div>}/>}
    </div>, host.current)

  return <>{welcome && <div className="ah-board" data-tab={tab}>
    <div className="ah-tabs">{(['mail','task'] as const).map(kind => <button key={kind} aria-pressed={tab === kind} onClick={() => setTab(kind)}>{headings[kind]}</button>)}</div>
    <section className="ah-mail">
      <h3><Inbox size={17}/>{headings.mail}<small>{count}</small></h3>
      <div className="ah-list">
        {loaded && !messages.length && <p>{t('mail.today.empty_receivedToday')}</p>}
        {messages.slice(0,limit).map(item => <div className={'ah-row'+(mail?.id === item.id?' selected':'')} key={item.id}>
          <button onClick={() => setDetail({kind:'mail',id:item.id})}>
            <Avatar name={Array.from(item.from.name || item.from.email)[0] || '?'} email={item.from.email} size="small"/>
            <span><b>{title(item.subject)}</b><small>{item.from.name || item.from.email}</small></span><time>{formatMessageDate(item.date)}</time>
          </button>
          <button className="agent-icon" title={add} disabled={has(item.id)} onClick={() => attach({id:item.id,subject:title(item.subject)})}>
            {has(item.id)?<Check size={15}/>:<MessageSquarePlus size={15}/>}</button>
        </div>)}
        {messages.length > limit && <button onClick={() => setLimit(limit+20)}>{t('mail.today.more')}</button>}
      </div>
    </section>
    <section className="ah-tasks">
      <h3><ListChecks size={17}/>{headings.task}<small>{tasks.length}</small></h3>
      <div className="ah-list">
        {loaded && !tasks.length && <p>{t('mail.today.emptyOpen')}</p>}
        {tasks.map(item => <div className={'ah-row'+(task?.id === item.id?' selected':'')} key={item.id}>
          <button className="ah-check" title={t('mail.today.complete')} onClick={() => void finish(item)}/>
          <button onClick={() => setDetail({kind:'task',id:item.id})}>
            <span><b>{title(item.title)}</b><small>{item.counterpart || item.description}</small></span><time>{due(item)}</time>
          </button>
        </div>)}
      </div>
    </section>
  </div>}{pane}</>
}
