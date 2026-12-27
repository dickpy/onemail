import { Mail, Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useApp, type MailTab } from '../store'
import gemini from '../assets/ai/gemini.svg'
import { cn } from '../utils'

export function TabBar() {
  const { t } = useTranslation()
  const assistant = useApp(state => state.view === 'assistant')
  const assistantTab = useApp(state => state.assistantScope !== null)
  const tabs = useApp(state => state.tabs)
  const activeTabId = useApp(state => state.activeTabId)
  const activate = useApp(state => state.activateTab)
  const close = useApp(state => state.closeTab)
  const create = useApp(state => state.newTab)
  const reorder = useApp(state => state.reorderTabs)
  const drag = { id: '' }
  const dragStart = (tab: MailTab, event: React.DragEvent) => {
    drag.id = tab.id
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('application/x-onemail-tab', tab.id)
  }
  return <div className="mail-tab-bar" role="tablist" aria-label={t('common.tabs.label')}>
    <div className="mail-tab-track">
      {tabs.map(tab => <div key={tab.id} role="presentation"
        className={cn('mail-tab', !assistant && tab.id === activeTabId && 'active')}
        draggable
        onDragStart={event => dragStart(tab, event)}
        onDragOver={event => {
          if (!drag.id || drag.id === tab.id) return
          event.preventDefault()
          reorder(drag.id, tab.id)
        }}
        onDragEnd={() => { drag.id = '' }}
        onAuxClick={event => { if (event.button === 1) { event.preventDefault(); close(tab.id) } }}>
        <button role="tab" aria-selected={!assistant && tab.id === activeTabId} className="mail-tab-main"
          title={tab.title} onClick={() => void activate(tab.id)}>
          <Mail size={13}/><span>{tab.title}</span>
        </button>
        <button className="mail-tab-close" aria-label={tabs.length <= 1 ? t('common.tabs.lastTab') : t('common.tabs.closeTab')}
          title={tabs.length <= 1 ? t('common.tabs.lastTab') : t('common.tabs.closeTab')}
          onClick={() => close(tab.id)}><X size={12}/></button>
      </div>)}
      {assistantTab && <div role="presentation" className={cn('mail-tab assistant-tab', assistant && 'active')}>
        <button className="mail-tab-main" role="tab" aria-selected={assistant} onClick={() => useApp.getState().setView('assistant')}>
          <img width="15" height="15" src={gemini} alt="" /><span>{t('workspace.agent.workspace')}</span>
        </button>
        <button className="mail-tab-close" aria-label={t('common.tabs.closeTab')} onClick={() => useApp.getState().closeAssistant()}><X size={12}/></button>
      </div>}
      <button className="mail-tab-new" onClick={create} title={`${t('common.tabs.newTab')} (Ctrl+T)`} aria-label={t('common.tabs.newTab')}><Plus size={15}/></button>
    </div>
  </div>
}
