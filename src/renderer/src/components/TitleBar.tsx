import { Bell, Minus, PanelLeft, Search, Square, X } from 'lucide-react'
import { BrandMark, PRODUCT_NAME } from './Brand'
import { useApp } from '../store'

export function TitleBar() {
  const shortcut = useApp(state => state.settings?.shortcuts.search)
  const aiOpen = useApp(state => state.aiOpen)
  const view = useApp(state => state.view)
  const scope = useApp(state => state.scope)
  const state = useApp.getState()
  const canNavigate = state.ready && view !== 'add-account'
  const controls = (
    <div className="window-controls">
      <button onClick={() => window.onemail.minimize()} aria-label="最小化">
        <Minus size={14} />
      </button>
      <button onClick={() => window.onemail.maximize()} aria-label="最大化">
        <Square size={12} />
      </button>
      <button className="close" onClick={() => window.onemail.close()} aria-label="关闭">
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
        {canNavigate && <button className="icon-button" title="展开或收起侧边栏" onClick={state.toggleSidebar}><PanelLeft size={17} /></button>}
      </div>
      {canNavigate && <>
        <div className="top-search-center">
          <button className="global-search" onClick={() => state.openPalette(true)}>
            <Search size={16} /><span>{scope.kind === 'search' ? scope.text : '搜索当前邮箱或执行命令'}</span><kbd>{shortcut}</kbd>
          </button>
        </div>
        <div className="top-actions">
          <button className="icon-button" title="通知" onClick={() => state.openSettings('notifications')}><Bell size={16} /></button>
          <button className="assistant-toggle" aria-pressed={aiOpen} title="onemail AI" onClick={() => {
            if (view !== 'mail') state.setView('mail')
            state.setAiOpen(!aiOpen)
          }}><BrandMark size={16} /><span>邮件助手</span></button>
        </div>
      </>}
      {controls}
    </div>
  )
}
