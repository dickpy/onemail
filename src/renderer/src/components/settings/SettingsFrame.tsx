import { Check, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../../store'
import { AddAccount } from '../AddAccount'
import { SettingsNav } from '../SettingsNav'

const SETTINGS_PANEL_SIZE_KEY = 'onemail.settingsPanel.size'
const SETTINGS_PANEL_SIZE_VERSION = 4
const SETTINGS_PANEL_MIN_WIDTH = 480
const SETTINGS_PANEL_MIN_HEIGHT = 380

export function SettingsFrame({ tab, children }: { tab: string; children: ReactNode }) {
  const { t } = useTranslation()
  const accountForm = useApp(state => state.accountForm)
  const openSettings = useApp(state => state.openSettings)
  const close = useApp(state => state.closeSettings)
  const dialog = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const resizeCleanup = useRef<(() => void) | null>(null)
  type PanelSize = { v: number; width: number; height: number; vw: number; vh: number }
  const [size, setSize] = useState<PanelSize | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_PANEL_SIZE_KEY) || 'null')
      if (saved?.v === SETTINGS_PANEL_SIZE_VERSION && Number.isFinite(saved.width) && Number.isFinite(saved.height) && saved.vw > 0 && saved.vh > 0) {
        return { v: SETTINGS_PANEL_SIZE_VERSION, width: saved.width, height: saved.height, vw: saved.vw, vh: saved.vh }
      }
    } catch {
      // ignore invalid stored size
    }
    return null
  })
  const [opener] = useState(() => document.activeElement as HTMLElement | null)
  const [destination, setDestination] = useState<{ id: string; field?: string }>()
  const autoSave = !['im', 'accounts', 'rules', 'scheduled', 'transfer', 'labels', 'vip'].includes(tab)

  useEffect(() => () => opener?.focus({ preventScroll: true }), [opener])
  useEffect(() => () => resizeCleanup.current?.(), [])

  useEffect(() => {
    const handleResize = () => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      setSize(current => {
        if (!current || current.vw <= 0 || current.vh <= 0) return current
        if (Math.abs(current.vw - vw) < 2 && Math.abs(current.vh - vh) < 2) return current
        const next: PanelSize = {
          v: SETTINGS_PANEL_SIZE_VERSION,
          width: Math.round(Math.min(Math.max(SETTINGS_PANEL_MIN_WIDTH, current.width * (vw / current.vw)), vw - 24)),
          height: Math.round(Math.min(Math.max(SETTINGS_PANEL_MIN_HEIGHT, current.height * (vh / current.vh)), vh - 24)),
          vw,
          vh
        }
        try { localStorage.setItem(SETTINGS_PANEL_SIZE_KEY, JSON.stringify(next)) } catch { /* ignore */ }
        return next
      })
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const frame = dialog.current
      if (!frame) return
      const target = event.target as Node | null
      if (target && frame.contains(target)) return
      if (target instanceof Element && target.closest('.app-dialog')) return
      if (frame.querySelector('.mini-modal, .oauth-device-modal')) return
      close()
    }
    document.addEventListener('pointerdown', handlePointerDown, true)
    return () => document.removeEventListener('pointerdown', handlePointerDown, true)
  }, [close])

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    const frame = dialog.current
    if (!frame) return
    event.preventDefault()
    event.stopPropagation()
    const rect = frame.getBoundingClientRect()
    const origin = { x: event.clientX, y: event.clientY, width: rect.width, height: rect.height }
    const startVw = window.innerWidth
    const startVh = window.innerHeight
    let latest: PanelSize = { v: SETTINGS_PANEL_SIZE_VERSION, width: rect.width, height: rect.height, vw: startVw, vh: startVh }
    const move = (moveEvent: PointerEvent) => {
      latest = {
        v: SETTINGS_PANEL_SIZE_VERSION,
        width: Math.round(Math.min(Math.max(SETTINGS_PANEL_MIN_WIDTH, origin.width + origin.x - moveEvent.clientX), window.innerWidth - 24)),
        height: Math.round(Math.min(Math.max(SETTINGS_PANEL_MIN_HEIGHT, origin.height + origin.y - moveEvent.clientY), window.innerHeight - 24)),
        vw: window.innerWidth,
        vh: window.innerHeight
      }
      setSize(latest)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      resizeCleanup.current = null
      try {
        localStorage.setItem(SETTINGS_PANEL_SIZE_KEY, JSON.stringify(latest))
      } catch {
        // ignore storage failures
      }
    }
    resizeCleanup.current = up
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  useLayoutEffect(() => {
    if (!accountForm) dialog.current?.querySelector<HTMLInputElement>('.settings-search input')?.focus()
  }, [accountForm])

  useLayoutEffect(() => {
    const content = page.current
    if (!content) return
    if (document.activeElement === document.body) {
      dialog.current?.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus()
    }
    const field = destination?.id === tab && destination.field
    const target = field && (content.querySelector<HTMLElement>(`[data-setting="${field}"]`) ??
      content.querySelector<HTMLElement>('[data-setting="ai.channels"]'))
    if (!target) {
      content.scrollTop = 0
      return
    }
    target.scrollIntoView({ block: 'center' })
    const control = target.matches('button,input') ? target :
      target.querySelector<HTMLElement>('button[aria-pressed=true]') ??
      target.querySelector<HTMLElement>('input:enabled, select:enabled, textarea:enabled, button:enabled')
    control?.focus({ preventScroll: true })
    target.classList.add('setting-found')
    const timer = window.setTimeout(() => target.classList.remove('setting-found'), 1800)
    return () => {
      window.clearTimeout(timer)
      target.classList.remove('setting-found')
    }
  }, [destination, tab])

  useEffect(() => {
    // Clicking a heading or removing a focused search result can leave focus on body.
    const handleKeys = (event: KeyboardEvent) => {
      const frame = dialog.current
      if (!frame || (event.target !== document.body && !frame.contains(event.target as Node))) return
      event.stopPropagation()
      if (event.defaultPrevented || event.isComposing || frame.querySelector(':popover-open')) return
      const nested = frame.querySelector<HTMLElement>('.mini-modal,.oauth-device-modal')
      if (event.key === 'Tab') {
        const region = nested ?? frame
        const controls = Array.from(region.querySelectorAll<HTMLElement>(
          'button:enabled, input:enabled, select:enabled, textarea:enabled, summary, a[href], [tabindex="0"]'
        )).filter(node => node.getClientRects().length)
        const first = controls[0]
        const last = controls[controls.length - 1]
        if (!region.contains(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
          event.preventDefault()
          const next = event.shiftKey ? last : first
          next?.focus()
        }
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        if (nested) nested.querySelector<HTMLButtonElement>('[data-cancel]')?.click()
        else if (accountForm) frame.querySelector<HTMLButtonElement>('.acct-back')?.click()
        else {
          if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
          close()
        }
      } else if (!accountForm && !nested && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        frame.querySelector<HTMLInputElement>('.settings-search input')?.select()
      }
    }
    document.addEventListener('keydown', handleKeys)
    return () => document.removeEventListener('keydown', handleKeys)
  }, [accountForm, close])

  return <div className="settings-backdrop">
    <div className="settings-screen" role="dialog" aria-label={t('common.nav.settings')}
      ref={dialog} style={size ? { width: size.width, height: size.height } : undefined}>
      <div className="settings-resize" aria-hidden="true" onPointerDown={startResize}
        onDoubleClick={() => {
          setSize(null)
          localStorage.removeItem(SETTINGS_PANEL_SIZE_KEY)
        }} />
      {accountForm ? <AddAccount /> : <>
        <SettingsNav tab={tab} onSelect={(id, field) => {
          openSettings(id)
          setDestination({ id, field })
        }} />
        <main className="settings-main">
          <header className="settings-head">
            <h1>{t(`settings.nav.${tab}`)}</h1>
            {autoSave && <span className="settings-autosave"><Check size={14}/>{t('settings.common.autoSaved')}</span>}
            {tab === 'rules' && <span className="settings-autosave">{t('settings.center.manualSave')}</span>}
            <button className="icon-button settings-done" aria-label={t('common.window.close')}
              title={`${t('common.window.close')} (Esc)`} onClick={close}><X size={18}/></button>
          </header>
          <div className="settings-page" key={tab} ref={page}>{children}</div>
        </main>
      </>}
    </div>
  </div>
}
