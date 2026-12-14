import { Bell, Minus, PanelLeft, Search, Square, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { BrandMark, PRODUCT_NAME } from './Brand'
import { useApp } from '../store'

export function TitleBar() {
  const { t } = useTranslation()
  const shortcut = useApp(state => state.settings?.shortcuts.search)
  const aiOpen = useApp(state => state.aiOpen)
  const view = useApp(state => state.view)
  const scope = useApp(state => state.scope)
  const state = useApp.getState()
  const canNavigate = state.ready && view !== 'add-account'
  const settingsOpen = view === 'settings'
  const controls = (
    <div className="window-controls">
      <button onClick={() => window.onemail.minimize()} aria-label={t('common.window.minimize')}>
        <Minus size={14} />
      </button>
      <button onClick={() => window.onemail.maximize()} aria-label={t('common.window.maximize')}>
        <Square size={12} />
      </button>
      <button className="close" onClick={() => window.onemail.close()} aria-label={t('common.window.close')}>
        <X size={15} />
      </button>
    </div>
  )

  return (
    <div className="titlebar inbox-top">
      <div className="top-leading">
        <div className="titlebar-title">
          <BrandMark size={28} />
          <span>{PRODUCT_NAME}</span>
        </div>
        {canNavigate && <button className="icon-button" title={t('common.titlebar.toggleSidebar')} onClick={state.toggleSidebar}><PanelLeft size={17} /></button>}
      </div>
      {canNavigate && !settingsOpen && <>
        <div className="top-search-center">
          <button className="global-search" onClick={() => state.openPalette(true)}>
            <Search size={16} /><span>{scope.kind === 'search' ? scope.text : t('common.titlebar.searchPlaceholder')}</span><kbd>{shortcut}</kbd>
          </button>
        </div>
        <div className="top-actions">
          <button className="icon-button" title={t('common.titlebar.notifications')} onClick={() => state.openSettings('notifications')}><Bell size={16} /></button>
          <button className="assistant-toggle" aria-pressed={aiOpen} title={t('common.titlebar.aiTitle')} onClick={() => {
            if (view !== 'mail') state.setView('mail')
            state.setAiOpen(!aiOpen)
          }}><BrandMark size={16} /><span>{t('common.titlebar.assistant')}</span></button>
        </div>
      </>}
      {controls}
    </div>
  )
}
