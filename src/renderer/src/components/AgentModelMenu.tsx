import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronRight, Search, Settings2 } from 'lucide-react'
import type { AgentModelOption } from '../../../shared/types'
import { AIProviderIcon, ModelIcon } from './AIProviderIcon'
import './agent-model-menu.css'

// Native top layer keeps the menu inside the dock's event boundary without clipping it to the chat column.
export function ModelPopup({ anchor, children, effort = false, label }: {
  anchor: RefObject<HTMLButtonElement | null>
  children: ReactNode
  effort?: boolean
  label: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    const button = anchor.current
    if (!el || !button) return
    el.showPopover()
    function position() {
      if (!el || !button) return
      const r = button.getBoundingClientRect()
      const width = effort ? 276 : Math.max(142, Math.min(205, r.width))
      const left = Math.max(8, Math.min(r.left, innerWidth - width - 8))
      const right = innerWidth - left - width - 16
      const flip = !effort && right < 194 && left > right
      const above = r.top >= Math.min(300, innerHeight - r.bottom)
      el.style.width = width + 'px'
      el.style.left = left + 'px'
      el.style.bottom = above ? innerHeight - r.top + 7 + 'px' : 'auto'
      el.style.top = above ? 'auto' : r.bottom + 7 + 'px'
      el.style.setProperty('--picker-space', Math.min(368, (above ? r.top : innerHeight - r.bottom) - 16) + 'px')
      el.style.setProperty('--picker-width', Math.min(252, flip ? left - 16 : right) + 'px')
      el.classList.toggle('to-left', flip)
      el.classList.toggle('below', !above)
    }
    position()
    const observer = new ResizeObserver(position)
    observer.observe(button)
    if (button.parentElement) observer.observe(button.parentElement)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
      if (el.matches(':popover-open')) el.hidePopover()
    }
  }, [anchor, effort])
  return <div ref={ref} popover="manual" className="agent-choices model-popup" id="agent-model-effort-menu" role="dialog" aria-label={label}>{children}</div>
}

export function ModelChannels({ models, selected, choose, settings, agent, loading, hint }: {
  models: AgentModelOption[]
  selected: (model: AgentModelOption) => boolean
  choose: (model: AgentModelOption) => void
  settings: () => void
  agent: string
  loading: boolean
  hint?: string
}) {
  const {t,i18n} = useTranslation()
  const zh = i18n.language.startsWith('zh')
  const groups = new Map<string, AgentModelOption[]>()
  for (const item of models) {
    const id = item.channelId || item.channel || agent
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id)!.push(item)
  }
  const [hover,setHover] = useState('')
  const [query,setQuery] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const search = useRef<HTMLInputElement>(null)
  const cancel = () => window.clearTimeout(timer.current)
  useLayoutEffect(() => cancel, [])
  const active = groups.has(hover) ? hover : [...groups].find(([,items])=>items.some(selected))?.[0] || [...groups.keys()][0]
  const visible = (groups.get(active) || []).filter(item =>
    (item.label+' '+item.id).toLowerCase().includes(query.trim().toLowerCase()))
  function switchTo(id:string) {
    cancel()
    if (active !== id) setQuery('')
    setHover(id)
  }
  return <>
    <div className="mp-card mp-channels">
      <div className="mp-heading">{zh?'渠道':'Channels'}
        <button title={t('workspace.agent.channelSettings')} onClick={settings}><Settings2 size={14}/></button>
      </div>
      <div className="mp-scroll">
        {loading ? <small>{t('workspace.agent.modelsLoading')}</small> : !groups.size ? <small>{hint || t('workspace.agent.modelsEmpty')}</small> :
          [...groups].map(([id,items])=>{
            const first = items[0]
            const name = first.channel || agent
            return <button key={id} title={name} aria-expanded={id===active}
              onPointerEnter={e=>{cancel(); if(e.pointerType==='mouse')timer.current=window.setTimeout(()=>switchTo(id),150)}}
              onPointerLeave={cancel} onClick={()=>switchTo(id)}
              onKeyDown={e=>{if(e.key==='ArrowRight'){e.preventDefault();switchTo(id);search.current?.focus()}}}>
              <AIProviderIcon preset={first.provider || name.toLowerCase()} size={18}/>
              <span className="mp-name">{name}</span><ChevronRight size={13}/>
            </button>
          })}
      </div>
    </div>
    {!!groups.size && !loading && <div className="mp-card mp-models" onPointerEnter={cancel}>
      <label><Search size={14}/><input ref={search} value={query} placeholder={zh?'搜索模型':'Search models'}
        onChange={e=>setQuery(e.target.value)} /></label>
      <div className="mp-scroll" key={active}>
        {!visible.length && <small>{t('workspace.agent.noModels')}</small>}
        {visible.map(item=><button key={item.id} title={item.label} aria-pressed={selected(item)} onClick={()=>choose(item)}>
          <ModelIcon model={item.id} preset={item.provider} size={18}/>
          <span className="mp-name">{item.label.split('/').pop()}</span>
          {selected(item)&&<Check size={15}/>}
        </button>)}
      </div>
    </div>}
  </>
}
