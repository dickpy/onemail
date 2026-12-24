import { useEffect, useRef, useState } from 'react'
import { ArrowDownLeft, ChevronDown, RefreshCw, Sparkles, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { MailInsight, MessageDetail } from '../../../shared/types'
import { useApp } from '../store'
import { cn } from '../utils'

export function highlightQuote(frame: HTMLIFrameElement, quote: string) {
  const doc = frame.contentDocument
  if (!doc?.body || !quote.trim()) return
  doc.querySelectorAll('mark[data-source]').forEach(mark => mark.replaceWith(...mark.childNodes))
  doc.body.normalize()
  const nodes: { node:Text; start:number; offsets:number[] }[] = []
  const walker = doc.createTreeWalker(doc.body,NodeFilter.SHOW_TEXT)
  let text = ''
  let current = walker.nextNode() as Text | null
  while (current) {
    if (!current.parentElement?.closest('style,script')) {
      const offsets:number[] = []
      const start = text.length
      for (let i=0; i<current.length; i++) {
        if (/\s/.test(current.data[i])) continue
        text += current.data[i].toLowerCase()
        offsets.push(i)
      }
      nodes.push({node:current,start,offsets})
    }
    current = walker.nextNode() as Text | null
  }
  const search = quote.replace(/\s/g,'').toLowerCase()
  const index = text.indexOf(search)
  if (index < 0) return
  for (const {node,start,offsets} of nodes) {
    const from = Math.max(index-start,0)
    const to = Math.min(index+search.length-start,offsets.length)
    if (from >= to) continue
    const range = doc.createRange()
    range.setStart(node,offsets[from])
    range.setEnd(node,offsets[to-1]+1)
    const mark = doc.createElement('mark')
    mark.dataset.source = 'true'
    const style = getComputedStyle(frame)
    mark.style.backgroundColor = style.getPropertyValue('--selection') || '#ffe591'
    mark.style.color = style.getPropertyValue('--text') || '#34280b'
    mark.style.borderRadius = '3px'
    range.surroundContents(mark)
  }
  doc.querySelector('mark[data-source]')?.scrollIntoView({block:'center'})
}

export function MailInsights({message,onResult,onLocate,compact}:{
  compact?:boolean
  message:MessageDetail
  onResult:(data:MailInsight) => void
  onLocate:(quote:string) => void
}) {
  const { t } = useTranslation()
  const ai = useApp(state => state.settings?.ai)
  const [data,setData] = useState<MailInsight>()
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [open,setOpen] = useState(true)
  const [narrow,setNarrow] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const request = useRef('')
  useEffect(() => {
    const pane = root.current?.closest('.reader-pane')
    if (!pane) return
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 600))
    observer.observe(pane)
    return () => observer.disconnect()
  }, [])
  function cancel() {
    if (request.current) window.onemail.cancelAI(request.current)
    request.current = ''
    setBusy(false)
  }
  async function load(force:boolean) {
    cancel()
    const id = crypto.randomUUID()
    request.current = id
    setError('')
    setBusy(true)
    try {
      const result = await window.onemail.insights(message.id,id,force)
      if (request.current !== id) return
      setData(result)
      onResult(result)
    } catch (error) {
      if (request.current === id) setError(error instanceof Error ? error.message.split('Error: ').pop()! : String(error))
    } finally {
      if (request.current === id) setBusy(false)
    }
  }
  useEffect(() => {
    const timer = setTimeout(() => void load(false),ai?.autoInsights ? 450 : 0)
    return () => {
      clearTimeout(timer)
      if (request.current) window.onemail.cancelAI(request.current)
      request.current = ''
    }
  },[message.id,ai?.allowMailContent,ai?.activeChannelId,ai?.autoInsights,ai?.localOnly])
  const ready = !!ai?.allowMailContent && !!ai.channels.length
  if (compact || !ready && !data?.points.length) return null
  const expanded = open && !narrow
  return <div ref={root} className={cn('mail-insights',!expanded && 'collapsed')}>
    <div className="insight-head">
      <button className="insight-toggle" onClick={() => setOpen(!open)} aria-expanded={expanded}
        title={expanded ? t('mail.insights.collapse') : t('mail.insights.expand')}>
        <ChevronDown size={14} className={expanded ? '' : 'closed'}/>
      </button>
      <Sparkles size={16}/>
      <b>{data && !data.local ? t('mail.insights.aiPoints') : t('mail.insights.mailPoints')}</b>
      <span className="spacer"/>
      {busy ? <button onClick={cancel}>{t('mail.insights.stop')} <X size={12}/></button> : ready &&
        <button onClick={() => void load(true)}><RefreshCw size={12}/>{error ? t('mail.insights.retry') : data?.local ? t('mail.insights.aiSummary') : t('mail.insights.regenerate')}</button>}
    </div>
    {expanded ? error ? <span role="alert">{error}</span> : busy ? <span>{t('mail.insights.organizing')}</span> : data && <>
      {(!data.local || !data.points.some(item => item.value === data.summary)) && <p>{data.summary}</p>}
      <div className="insight-points">{data.points.map((item,index) =>
        <button key={index} title={t('mail.insights.viewSource', { quote: item.quote })} onClick={() => onLocate(item.quote)}>
          <b>{item.label}</b> {item.value} <ArrowDownLeft size={13}/>
        </button>)}</div>
    </> : null}
  </div>
}
