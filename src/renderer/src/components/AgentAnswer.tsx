import { createPortal } from 'react-dom'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Copy, Mail, RefreshCw } from 'lucide-react'
import type { AgentSource } from '../../../shared/types'
import { useApp } from '../store'
import { MarkdownContent } from './ui/MarkdownContent'

interface AnswerProps {
  text: string
  sources?: AgentSource[]
  retry?: () => void
  complete: boolean
  onOpenSource?: (source: AgentSource, quote?: string) => void
  onOpenHtml?: (html: string, name: string) => void
}

const marker = /\[mail:(\d+)(?::([^\]\n]{1,160}))?\]/g

export function AgentAnswer({ text, sources = [], retry, complete, onOpenSource, onOpenHtml }: AnswerProps) {
  const { t, i18n } = useTranslation()
  const selected = useApp(state => state.selectedMessage?.id)
  const openMessage = useApp(state => state.openMessage)
  const toast = useApp(state => state.toast)
  const shell = document.querySelector('.app-shell')
  const [preview, setPreview] = useState<{ source: AgentSource; top: number; left: number }>()
  const byNumber = new Map(sources.map(source => [source.number, source]))
  const cited = new Set(Array.from(text.matchAll(marker), match => Number(match[1])))
  const references = cited.size ? sources.filter(source => cited.has(source.number)) : sources

  async function navigate(source: AgentSource, quote?: string) {
    setPreview(undefined)
    const before = useApp.getState()
    if (before.view === 'assistant') await before.openInNewTab(source.id)
    else await openMessage(source.id)
    const state = useApp.getState()
    if (quote && state.selectedMessage?.id === source.id && !state.loadingMessage) {
      useApp.setState({ sourceQuote: quote })
    }
  }

  function showPreview(node: HTMLElement, source: AgentSource) {
    const rect = node.getBoundingClientRect()
    const next = {
      source,
      top: rect.bottom + 160 < window.innerHeight ? rect.bottom + 6 : rect.top - 154,
      left: Math.min(rect.left, window.innerWidth - 308)
    }
    setPreview(previous => previous?.source.id === next.source.id &&
      previous.top === next.top && previous.left === next.left ? previous : next)
  }

  function renderCitations(value: string): ReactNode {
    return value.split(/(\[mail:\d+(?::[^\]\n]{1,160})?\])/g).map((part, index) => {
      const match = /^\[mail:(\d+)(?::([^\]\n]{1,160}))?\]$/.exec(part)
      if (!match) return <span key={index}>{part}</span>
      const source = byNumber.get(Number(match[1]))
      if (!source) return <span key={index} className="agent-missing" title={t('workspace.agent.unavailable')}>[{match[1]}]</span>
      return <button key={index} className="agent-citation" aria-label={source.subject} aria-current={selected === source.id}
        onMouseEnter={event => showPreview(event.currentTarget, source)}
        onMouseMove={event => showPreview(event.currentTarget, source)}
        onFocus={event => showPreview(event.currentTarget, source)}
        onBlur={() => setPreview(undefined)} onMouseLeave={() => setPreview(undefined)}
        onClick={() => {
          if (onOpenSource) {
            setPreview(undefined)
            onOpenSource(source, match[2])
          } else void navigate(source, match[2])
        }}>{source.number}</button>
    })
  }

  async function copy() {
    const notes = references.filter(source => cited.has(source.number)).map(source => '[' + source.number + '] ' + source.subject)
    try {
      await navigator.clipboard.writeText([text.replace(marker, '[$1]'), ...notes].join('\n'))
      toast('info', t('workspace.agent.copied'))
    } catch (error) {
      toast('error', String(error))
    }
  }

  return <div className="agent-answer">
    <div className="agent-msg assistant"><MarkdownContent text={text} renderText={renderCitations} onOpenHtml={onOpenHtml} />{!complete && <span className="agent-stream-caret" aria-hidden="true" />}</div>
    {complete && references.length > 0 && <details className="agent-sources">
      <summary><Mail size={13}/>{t('workspace.agent.sourcesLabel')} · {references.length}<ChevronDown size={12} className="chev"/></summary>
      <div className="agent-source-list">
        {references.map(source => <button key={source.id} aria-current={selected === source.id} onClick={() => {
          if (onOpenSource) onOpenSource(source)
          else void navigate(source)
        }}>
          <b>{source.number}</b><span>{source.subject}</span><small>{source.sender}</small>
        </button>)}
      </div>
    </details>}
    {complete && <div className="agent-answer-actions">
      <button className="agent-icon" title={t('workspace.agent.copy')} onClick={copy}><Copy size={14}/></button>
      {retry && <button className="agent-icon" title={t('workspace.agent.regenerate')} onClick={retry}><RefreshCw size={14}/></button>}
    </div>}
    {preview && shell && createPortal(<div className="agent-cite-preview" role="tooltip" style={{ top: preview.top, left: preview.left }}>
      <b>{preview.source.subject}</b>
      <small>{preview.source.sender} · {new Date(preview.source.date).toLocaleString(i18n.language)}</small>
      <span>{preview.source.snippet}</span>
    </div>, shell)}
  </div>
}
