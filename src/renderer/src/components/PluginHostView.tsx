import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshCw, Store } from 'lucide-react'
import { useApp } from '../store'
import { cn } from '../utils'
import { pluginIcon, pluginLogo, pluginTone } from '../plugins/icons'
import { NotesView } from './NotesView'

const THEME_KEYS = [
  '--card-bg', '--content-bg', '--content-soft', '--text', '--muted', '--faint',
  '--border', '--tone', '--accent', '--selection', '--mail-soft', '--mail-paper',
  '--surface', '--canvas', '--highlight', '--hairline', '--font'
]

function readThemeTokens(): Record<string, string> {
  const root = document.documentElement
  const target = document.querySelector('.app-shell') ?? root
  const style = window.getComputedStyle(target)
  const tokens: Record<string, string> = {
    'color-scheme': root.dataset.theme === 'dark' ? 'dark' : 'light',
    lang: root.lang || navigator.language || 'zh-CN'
  }
  for (const key of THEME_KEYS) {
    const value = style.getPropertyValue(key).trim()
    if (value) tokens[key] = value
  }
  return tokens
}

export function PluginHostView() {
  const { t, i18n } = useTranslation()
  const plugin = useApp(state => state.plugins.find(item => item.id === state.activePluginId && item.kind !== 'provider'))
  const openMessage = useApp(state => state.openMessage)
  const setView = useApp(state => state.setView)
  const toast = useApp(state => state.toast)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const english = i18n.language === 'en'
  const name = plugin ? (english ? plugin.nameEn || plugin.name : plugin.name) : ''

  useEffect(() => {
    if (!plugin || plugin.builtin) return
    const onMessage = async (event: MessageEvent) => {
      const frame = iframeRef.current?.contentWindow
      if (!frame || event.source !== frame) return
      const data = event.data as { __onemail?: string; id?: number; method?: string; args?: Record<string, unknown> }
      if (!data || data.__onemail !== 'request' || typeof data.method !== 'string') return
      const reply = (payload: Record<string, unknown>) => frame.postMessage({ __onemail: 'response', id: data.id, ...payload }, '*')
      try {
        if (data.method === 'theme.get') {
          reply({ result: readThemeTokens() })
          return
        }
        if (data.method === 'ui.notify') {
          toast('info', String(data.args?.text ?? ''))
          reply({ result: { ok: true } })
          return
        }
        if (data.method === 'ui.openMail') {
          const id = String(data.args?.id ?? '')
          reply({ result: { ok: true } })
          setView('mail')
          if (id) void openMessage(id)
          return
        }
        const result = await window.onemail.pluginInvoke(plugin.id, data.method, data.args ?? {})
        reply({ result })
      } catch (error) {
        reply({ error: error instanceof Error ? error.message : String(error) })
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [plugin, openMessage, setView, toast])

  useEffect(() => {
    if (!plugin || plugin.builtin) return
    const push = () => {
      const frame = iframeRef.current?.contentWindow
      if (!frame) return
      frame.postMessage({ __onemail: 'theme', tokens: readThemeTokens() }, '*')
    }
    const timer = window.setTimeout(push, 100)
    const observer = new MutationObserver(push)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-style', 'style', 'class', 'lang']
    })
    if (document.body) {
      observer.observe(document.body, { attributes: true, attributeFilter: ['style', 'class'] })
    }
    return () => {
      window.clearTimeout(timer)
      observer.disconnect()
    }
  }, [plugin, reloadKey])

  if (!plugin) return null
  const Icon = pluginIcon(plugin.icon)
  const logo = pluginLogo(plugin.icon)
  return (
    <section className="plugin-host">
      <header className="plugin-host-bar">
        <span className="plugin-host-name">
          <span className={cn('plugin-host-icon', pluginTone(plugin.tone), logo && 'logo')}>
            {logo ? <img src={logo} alt="" className="size-[16px]" draggable={false} /> : <Icon size={15} weight="duotone" />}
          </span>
          {name}
          <span className="plugin-host-version">v{plugin.version}</span>
        </span>
        <span className="plugin-host-grow" />
        <button className="plugin-host-btn" onClick={() => setView('plugins')}><Store size={14} />{t('workspace.plugins.host.market')}</button>
        {!plugin.builtin && <button className="plugin-host-btn" title={t('workspace.plugins.host.reload')} aria-label={t('workspace.plugins.host.reload')}
          onClick={() => setReloadKey(key => key + 1)}><RefreshCw size={14} /></button>}
      </header>
      {plugin.builtin ? (
        <div className="plugin-host-builtin">
          {plugin.id === 'notes' ? <NotesView /> : null}
        </div>
      ) : (
        <iframe
          key={reloadKey}
          ref={iframeRef}
          className="plugin-host-frame"
          title={name}
          src={`onemail-plugin://${plugin.id}/index.html`}
          sandbox="allow-scripts allow-forms allow-popups allow-modals"
          onLoad={() => {
            const frame = iframeRef.current?.contentWindow
            if (frame) frame.postMessage({ __onemail: 'theme', tokens: readThemeTokens() }, '*')
          }}
        />
      )}
    </section>
  )
}
