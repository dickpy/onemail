import {
  Archive,
  ArrowRight,
  CalendarDays,
  Inbox,
  Mail,
  NotebookPen,
  RefreshCw,
  Search,
  Settings,
  Star,
  Trash2
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { MessageSummary } from '../../../shared/types'
import { useApp } from '../store'
import { cn } from '../utils'

interface Command {
  id: string
  label: string
  hint?: string
  icon: React.ReactNode
  run: () => void
}

export function CommandPalette() {
  const open = useApp((state) => state.paletteOpen)
  const openPalette = useApp((state) => state.openPalette)
  const openComposer = useApp((state) => state.openComposer)
  const setView = useApp((state) => state.setView)
  const setScope = useApp((state) => state.setScope)
  const syncAll = useApp((state) => state.syncAll)
  const openSettings = useApp((state) => state.openSettings)
  const openAccountForm = useApp((state) => state.openAccountForm)
  const accountFilter = useApp((state) => state.accountFilter)
  const selectedMessage = useApp((state) => state.selectedMessage)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const [results, setResults] = useState<MessageSummary[]>([])
  const inputRef = useRef<HTMLInputElement>(null)

  const commands = useMemo<Command[]>(() => [
    { id: 'compose', label: '新建邮件', hint: 'Ctrl N', icon: <Mail size={17} />, run: () => openComposer({ mode: 'new' }) },
    { id: 'inbox', label: '前往所有收件箱', hint: 'G I', icon: <Inbox size={17} />, run: () => setScope({ kind: 'unified', unified: 'inbox' }) },
    { id: 'sync', label: '同步全部账户', hint: 'Ctrl R', icon: <RefreshCw size={17} />, run: () => void syncAll() },
    { id: 'calendar', label: '打开日历', icon: <CalendarDays size={17} />, run: () => setView('calendar') },
    { id: 'notes', label: '打开备忘录', icon: <NotebookPen size={17} />, run: () => setView('notes') },
    { id: 'contacts', label: '打开通讯录', icon: <Mail size={17} />, run: () => setView('contacts') },
    { id: 'settings', label: '设置', hint: 'Ctrl ,', icon: <Settings size={17} />, run: () => openSettings('general') },
    { id: 'account', label: '添加账户', icon: <ArrowRight size={17} />, run: () => openAccountForm('add') },
    ...(selectedMessage ? [
      { id: 'archive', label: '归档这封邮件', icon: <Archive size={17} />, run: () => void window.onemail.archiveMessages([selectedMessage.id]).then(() => { setScope({ kind: 'unified', unified: 'inbox' }); useApp.getState().closeMessage() }) },
      { id: 'delete', label: '删除这封邮件', icon: <Trash2 size={17} />, run: () => void window.onemail.deleteMessages([selectedMessage.id]).then(() => { setScope({ kind: 'unified', unified: 'inbox' }); useApp.getState().closeMessage() }) },
      { id: 'star', label: selectedMessage.starred ? '取消星标' : '加星标', icon: <Star size={17} />, run: () => void window.onemail.setFlags([selectedMessage.id], { flagged: !selectedMessage.starred }) }
    ] : [])
  ], [openComposer, setScope, syncAll, setView, openSettings, openAccountForm, selectedMessage])

  const filtered = commands.filter((command) => command.label.toLowerCase().includes(query.toLowerCase()))

  useEffect(() => {
    if (open) {
      setQuery('')
      setIndex(0)
      setTimeout(() => inputRef.current?.focus(), 30)
    }
  }, [open])

  useEffect(() => {
    setIndex(0)
  }, [query])

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setResults([])
      return
    }
    const timer = setTimeout(() => {
      void window.onemail.searchMessages({ text: query.trim(), accountId: accountFilter || undefined, limit: 8 }).then(setResults)
    }, 220)
    return () => clearTimeout(timer)
  }, [query, open, accountFilter])

  if (!open) return null

  return (
    <div className="palette" onMouseDown={(event) => {
      if (event.target === event.currentTarget) openPalette(false)
    }}>
      <div className="palette-card" onMouseDown={(event) => event.stopPropagation()}>
        <div className="palette-input">
          <Search size={18} className="faint" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索命令、邮件或设置"
            onKeyDown={(event) => {
              if (event.key === 'Escape') openPalette(false)
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setIndex((value) => Math.min(filtered.length - 1, value + 1))
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                setIndex((value) => Math.max(0, value - 1))
              }
              if (event.key === 'Enter' && filtered[index]) {
                event.preventDefault()
                filtered[index].run()
                openPalette(false)
              }
            }}
          />
          <span className="kbd">Esc</span>
        </div>
        <div className="palette-list">
          {filtered.map((command, commandIndex) => (
            <div
              key={command.id}
              className={cn('palette-item', commandIndex === index && 'active')}
              onMouseEnter={() => setIndex(commandIndex)}
              onClick={() => {
                command.run()
                openPalette(false)
              }}
            >
              <span className="faint">{command.icon}</span>
              <span>{command.label}</span>
              {command.hint ? <span className="hint">{command.hint}</span> : null}
            </div>
          ))}
          {filtered.length === 0 ? <div className="palette-item faint">没有匹配的命令</div> : null}
          {results.length ? (
            <>
              <div className="context-heading" style={{ paddingLeft: 12 }}>邮件</div>
              {results.map((message) => (
                <div
                  key={message.id}
                  className="palette-item"
                  onClick={() => {
                    void useApp.getState().openMessage(message.id)
                    openPalette(false)
                  }}
                >
                  <Mail size={15} className="faint" />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {message.subject || '（无主题）'}
                  </span>
                  <span className="hint">{message.from.name || message.from.email}</span>
                </div>
              ))}
            </>
          ) : null}
        </div>
        <div className="modal-foot" style={{ padding: '9px 14px' }}>
          <span className="faint" style={{ fontSize: 11 }}>↑↓ 选择 · Enter 执行 · Esc 关闭</span>
        </div>
      </div>
    </div>
  )
}
