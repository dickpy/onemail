import { Bell, Minus, Square, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { BrandMark, PRODUCT_NAME } from './Brand'
import { useApp } from '../store'
import { TabBar } from './TabBar'

export function TitleBar() {
  const { t } = useTranslation()
  const view = useApp(state => state.view)
  const state = useApp.getState()
  const canNavigate = state.ready && view !== 'add-account'
  const standalone = new URLSearchParams(window.location.search).has('conversation')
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
      <div className="top-brand" title={PRODUCT_NAME}>
        <BrandMark size={24} />
        <span>{PRODUCT_NAME}</span>
      </div>
      {canNavigate && !standalone ? <div className="top-tabs"><TabBar /></div> : <div className="top-tabs-spacer" />}
      {canNavigate && !standalone &&
        <div className="top-actions">
          <button className="icon-button" title={t('common.titlebar.notifications')} onClick={() => state.openSettings('notifications')}><Bell size={16} /></button>
        </div>
      }
      {controls}
    </div>
  )
}
