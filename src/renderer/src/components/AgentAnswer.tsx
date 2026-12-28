import { createPortal } from 'react-dom'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Copy, Mail, RefreshCw } from 'lucide-react'
import type { AgentSource } from '../../../shared/types'
import { useApp } from '../store'

interface AnswerProps {
  text: string
  sources?: AgentSource[]
  retry?: () => void
  complete: boolean
  onOpenSource?: (source: AgentSource, quote?: string) => void
}

const marker = /\[mail:(\d+)(?::([^\]\n]{1,160}))?\]/g

export function AgentAnswer({ text, sources = [], retry, complete, onOpenSource }: AnswerProps) {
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

  function inline(value: string): ReactNode {
    return value.split(/(\*\*[^*]+\*\*|\x60[^\x60]+\x60|\[mail:\d+(?::[^\]\n]{1,160})?\])/g).map((part, index) => {
      if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{inline(part.slice(2, -2))}</strong>
      if (part.length > 2 && part.startsWith('\x60') && part.endsWith('\x60')) return <code key={index}>{part.slice(1, -1)}</code>
      const match = /^\[mail:(\d+)(?::([^\]\n]{1,160}))?\]$/.exec(part)
      if (!match) return part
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

  const blocks: ReactNode[] = []
  const lines = text.trim().split(/\r?\n/).map(line => line.trim())
  const cells = (line: string) => line.replace(/^\||\x7c$/g, '').split('|').map(cell => cell.trim())
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    if (!line || /^---+$/.test(line)) continue
    if (line.includes('|') && lines[index + 1]?.includes('|') && cells(lines[index + 1]).every(cell => /^:?-{2,}:?$/.test(cell))) {
      const columns = cells(line)
      const rows = []
      index++
      while (lines[index + 1]?.includes('|')) rows.push(cells(lines[++index]))
      blocks.push(<div key={index} className="agent-table"><table>
        <thead><tr>{columns.map((column, i) => <th key={i}>{inline(column)}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{inline(cell)}</td>)}</tr>)}</tbody>
      </table></div>)
      continue
    }
    const ordered = /^\d+[.)]\s+/
    const bullet = /^[-*·]\s+/
    if (ordered.test(line) || bullet.test(line)) {
      const List = ordered.test(line) ? 'ol' : 'ul'
      const prefix = List === 'ol' ? ordered : bullet
      const items = []
      while (index < lines.length && prefix.test(lines[index])) {
        items.push(<li key={index}>{inline(lines[index].replace(prefix, ''))}</li>)
        index++
      }
      index--
      blocks.push(<List key={index}>{items}</List>)
    } else if (/^#{1,6}\s+/.test(line)) {
      blocks.push(<p key={index} className="agent-heading">{inline(line.replace(/^#{1,6}\s+/, ''))}</p>)
    } else if (line.startsWith('> ')) {
      blocks.push(<blockquote key={index}>{inline(line.slice(2))}</blockquote>)
    } else {
      blocks.push(<p key={index}>{inline(line)}</p>)
    }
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
    <div className="agent-msg assistant">{blocks}{!complete && <span className="agent-stream-caret" aria-hidden="true" />}</div>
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
