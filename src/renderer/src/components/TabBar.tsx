import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeftToLine, ArrowRightToLine, Copy, Mail, Pin, PinOff, Plus, RotateCcw, X, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ASSISTANT_TAB, useApp } from '../store'
import gemini from '../assets/ai/gemini.svg'
import { cn } from '../utils'

export function TabBar() {
  const { t } = useTranslation()
  const assistant = useApp(state => state.view === 'assistant')
  const assistantTab = useApp(state => state.assistantScope !== null)
  const assistantPinned = useApp(state => state.assistantPinned)
  const tabs = useApp(state => state.tabs)
  const activeTabId = useApp(state => state.activeTabId)
  const active = assistant ? ASSISTANT_TAB : activeTabId
  const canReopen = useApp(state => state.closedTabs.length > 0)
  const { activateTab, closeTab, newTab, duplicateTab, togglePin, closeGroup, reopenTab, reorderTabs } = useApp.getState()
  const drag = useRef('')
  const track = useRef<HTMLDivElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState<{id:string; x:number; y:number} | null>(null)
  const order = useApp.getState().tabOrder()
  const index = menu ? order.indexOf(menu.id) : -1
  const pinned = (id: string) => id === ASSISTANT_TAB ? assistantPinned : !!tabs.find(item => item.id === id)?.pinned
  const canClose = order.length > 1
  const target = menu?.id || ''
  const unpinned = (id: string) => !pinned(id)
  useLayoutEffect(() => {
    track.current?.querySelector('.mail-tab.active')?.scrollIntoView({block:'nearest',inline:'nearest'})
  }, [active, tabs.length, assistantTab, assistantPinned])
  useLayoutEffect(() => {
    const node = popup.current
    if (!menu || !node) return
    node.style.left = Math.max(5,Math.min(menu.x,innerWidth-node.offsetWidth-6))+'px'
    node.style.top = Math.max(5,Math.min(menu.y,innerHeight-node.offsetHeight-6))+'px'
    node.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }, [menu])
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    const outside = (event: PointerEvent) => { if (!popup.current?.contains(event.target as Node)) close() }
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('blur',close)
    window.addEventListener('resize',close)
    return () => {
      window.removeEventListener('pointerdown',outside,true)
      window.removeEventListener('blur',close)
      window.removeEventListener('resize',close)
    }
  }, [menu])
  const host = document.querySelector('.app-shell')
  const item = (key:string, Icon: typeof Mail, action:()=>void, enabled=true, shortcut='') =>
    <button type="button" role="menuitem" data-action={key} disabled={!enabled} onClick={() => {setMenu(null); action()}}>
      <Icon size={15}/>{t('common.tabs.'+key)}{shortcut && <kbd>{shortcut}</kbd>}
    </button>
  return <div className="mail-tab-bar" role="tablist" aria-label={t('common.tabs.label')}>
    <div className="mail-tab-track" ref={track} onWheel={event=>{
      if (!event.deltaX && !event.ctrlKey) event.currentTarget.scrollLeft += event.deltaY
    }}>
      {order.map(id => {
        const ai = id === ASSISTANT_TAB
        const isPinned = pinned(id)
        const tab = tabs.find(item => item.id === id)
        const title = ai ? t('workspace.agent.workspace') : tab?.page ? t('common.nav.' + tab.page) : tab?.title
        return <div key={id} role="presentation" data-tab-id={id}
          className={cn('mail-tab', ai && 'assistant-tab', id === active && 'active', isPinned && 'pinned')}
          draggable={!ai}
          onContextMenu={event=>{
            event.preventDefault()
            const rect = event.currentTarget.getBoundingClientRect()
            setMenu({id,x:event.clientX || rect.left,y:event.clientY || rect.bottom})
          }}
          onDragStart={event => {
            drag.current = id
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('application/x-onemail-tab',id)
          }}
          onDragOver={event => {
            if (!drag.current || drag.current === id || ai) return
            event.preventDefault()
            reorderTabs(drag.current,id)
          }}
          onDragEnd={()=>{drag.current=''}}
          onAuxClick={event => {if(event.button===1){event.preventDefault();closeTab(id)}}}>
          <button role="tab" aria-selected={active===id} className="mail-tab-main" title={title}
            onClick={()=>void activateTab(id)}>
            {ai ? <img width="16" height="16" src={gemini} alt=""/> : <Mail size={14}/>}
            <span>{title}</span>{isPinned && <Pin className="tab-pin" size={12}/>}
          </button>
          {!isPinned && <button className="mail-tab-close" title={t(canClose?'common.tabs.closeTab':'common.tabs.lastTab')}
            aria-label={t('common.tabs.closeTab')} onClick={()=>closeTab(id)}><X size={12}/></button>}
        </div>
      })}
      <button className="mail-tab-new" onClick={newTab} title={t('common.tabs.newTab')+' (Ctrl+T)'} aria-label={t('common.tabs.newTab')}><Plus size={15}/></button>
    </div>
    {menu && host && index>=0 && createPortal(<div ref={popup} className="context-menu tab-context" role="menu"
      onContextMenu={event=>event.preventDefault()} onKeyDown={event=>{
        event.stopPropagation()
        if (event.key==='Escape'||event.key==='Tab') {setMenu(null);track.current?.querySelector<HTMLButtonElement>('.active .mail-tab-main')?.focus()}
        if (event.key==='ArrowDown'||event.key==='ArrowUp') {
          event.preventDefault()
          const buttons=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
          buttons[(buttons.indexOf(document.activeElement as HTMLButtonElement)+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus()
        }
      }}>
      {item('newTab',Plus,newTab,true,'Ctrl+T')}
      {target!==ASSISTANT_TAB && item('duplicate',Copy,()=>duplicateTab(target))}
      {item(pinned(target)?'unpin':'pin',pinned(target)?PinOff:Pin,()=>togglePin(target))}
      <hr/>
      {item('closeTab',X,()=>closeTab(target),canClose,'Ctrl+W')}
      {item('closeOthers',XCircle,()=>closeGroup(target,'other'),order.some(id=>id!==target && unpinned(id)))}
      {item('closeLeft',ArrowLeftToLine,()=>closeGroup(target,'left'),order.slice(0,index).some(unpinned))}
      {item('closeRight',ArrowRightToLine,()=>closeGroup(target,'right'),order.slice(index+1).some(unpinned))}
      <hr/>
      {item('reopen',RotateCcw,reopenTab,canReopen,'Ctrl+Shift+T')}
    </div>,host)}
  </div>
}
