import {
  CalendarDays,
  Files,
  FolderKanban,
  ListChecks,
  MessageSquare,
  Pencil,
  Sparkles,
  TableProperties,
  Plus,
  X
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MessageSummary, MailAttachmentItem, FlowItem, ProjectQuote } from '../../../shared/types'
import { useApp, visibleAccounts } from '../store'
import { redactCodes } from '../../../shared/mailTasks'
import { cn, formatMessageDate } from '../utils'
import { report } from '../mailActions'
import { WorkspaceLogo } from './WorkspaceLogo'

export function ProjectsView() {
  const { t } = useTranslation()
  const state = useApp()
  const [selectedId, setSelectedId] = useState(state.activeWorkspaceId || state.workspaces[0]?.id || '')
  const [messages, setMessages] = useState<MessageSummary[]>([])
  const [summary, setSummary] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [files, setFiles] = useState<MailAttachmentItem[]>([])
  const [tasks, setTasks] = useState<FlowItem[]>([])
  const [tab, setTab] = useState<'messages' | 'actionable' | 'files' | 'sessions' | 'quotes'>('messages')
  const [quotes, setQuotes] = useState<ProjectQuote[]>([])
  const [options, setOptions] = useState<MessageSummary[]>([])
  const [selection, setSelection] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const picker = useRef<HTMLDialogElement>(null)
  const [limit, setLimit] = useState(80)
  const request = useRef('')
  const workspace = state.workspaces.find((item) => item.id === selectedId) || state.workspaces[0]
  const accountIds = visibleAccounts(state)
    .filter((account) => workspace?.accountIds.includes(account.id))
    .map((account) => account.id)
  const scopeKey = JSON.stringify([workspace, accountIds])
  useEffect(() => {
    setSelectedId(state.activeWorkspaceId || state.workspaces[0]?.id || '')
  }, [state.activeWorkspaceId])
  useEffect(() => {
    let active = true
    setMessages([])
    setFiles([])
    setTasks([])
    setQuotes([])
    setOptions([])
    picker.current?.close()
    setTab('messages')
    setSummary('')
    setBusy(false)
    setLoading(false)
    if (!workspace || !accountIds.length) return
    const scope = { workspaceId: workspace.id, accountIds }
    const words = (workspace.keywords || []).map((word) => word.toLowerCase().trim()).filter(Boolean)
    const members = new Set((workspace.members || []).map((item) => item.toLowerCase()))
    const labels = new Set(workspace.labelNames || [])
    const manual = new Set(workspace.messageIds || [])
    const all = !words.length && !members.size && !labels.size && !manual.size
    setLoading(true)
    void Promise.all([
      window.onemail.listMessages({ ...scope, limit: -1, newestFirst: true }),
      window.onemail.listAttachmentItems({ ...scope, limit: Number.MAX_SAFE_INTEGER }),
      window.onemail.listFlow(scope)
    ])
      .then(([items, attachments, flow]) => {
        if (!active) return
        setOptions(items)
        const matched = items.filter(
          (mail) =>
            all ||
            manual.has(mail.id) ||
            words.some((word) => `${mail.subject} ${mail.snippet}`.toLowerCase().includes(word)) ||
            mail.labels.some((label) => labels.has(label)) ||
            [mail.from, ...mail.to, ...mail.cc].some((person) => members.has(person.email.toLowerCase()))
        )
        const ids = new Set(matched.map((mail) => mail.id))
        setMessages(matched)
        const potential = matched.filter((mail) =>
          /报价|询价|quotation|\bquote\b|proposal/i.test(`${mail.subject} ${mail.snippet}`)
        )
        if (potential.length)
          void window.onemail
            .projectQuotes(
              scope,
              potential.map((mail) => mail.id)
            )
            .then((rows) => {
              if (active) setQuotes(rows)
            })
            .catch((error) => {
              if (active) report(error)
            })
        setFiles(attachments.filter((file) => ids.has(file.messageId)))
        setTasks(
          flow.items.filter(
            (task) =>
              task.status !== 'done' &&
              (task.messageId
                ? ids.has(task.messageId)
                : all ||
                  words.some((word) => task.title.toLowerCase().includes(word)) ||
                  task.recipients?.some((person) => members.has(person.email.toLowerCase())))
          )
        )
      })
      .catch((error) => {
        if (active) report(error)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      if (request.current) window.onemail.cancelAI(request.current)
      request.current = ''
    }
  }, [scopeKey])
  useEffect(() => setLimit(80), [tab, scopeKey])
  const meetings = useMemo(() => messages.filter((mail) => mail.cardHint?.kind === 'meeting'), [messages])
  const sections = [
    ['messages', MessageSquare, messages.length],
    ['actionable', ListChecks, tasks.length],
    ['files', Files, files.length],
    ['sessions', CalendarDays, meetings.length],
    ['quotes', TableProperties, quotes.length]
  ] as const
  const rows = useMemo(() => {
    if (tab === 'files')
      return files.map((file) => ({
        id: JSON.stringify([file.messageId, file.attachment.id]),
        messageId: file.messageId,
        title: file.attachment.filename,
        detail: file.subject,
        date: file.date
      }))
    if (tab === 'actionable')
      return tasks.map((task) => ({
        id: task.id,
        messageId: task.messageId,
        title: task.title,
        detail: task.counterpart,
        date: task.dueAt || task.createdAt
      }))
    return (tab === 'sessions' ? meetings : messages).map((mail) => ({
      id: mail.id,
      messageId: mail.id,
      title: mail.subject,
      detail: `${mail.from.name || mail.from.email} · ${redactCodes(mail.snippet)}`,
      date: mail.date
    }))
  }, [tab, files, tasks, meetings, messages])
  const sectionTitle = (key: typeof tab) =>
    t(key === 'quotes' ? 'work.quotes' : key === 'sessions' ? 'work.sessions' : `mail.projects.${key}`)
  const openSource = async (id: string, quote?: string) => {
    await state.openMessage(id)
    if (quote && useApp.getState().selectedMessage?.id === id) useApp.setState({ sourceQuote: quote })
  }
  const filtered = useMemo(
    () =>
      options
        .filter((mail) =>
          `${mail.subject} ${mail.from.email} ${mail.from.name} ${mail.snippet}`
            .toLowerCase()
            .includes(search.trim().toLowerCase())
        )
        .slice(0, 100),
    [options, search]
  )
  const link = async (linked: boolean) => {
    if (!workspace || !selection.length) return
    try {
      const workspaces = await window.onemail.linkProjectMail(workspace.id, selection, linked)
      useApp.setState({ workspaces })
      picker.current?.close()
    } catch (error) {
      report(error)
    }
  }
  const summarize = async () => {
    if (!workspace || !messages.length) return
    if (!state.settings?.ai.allowMailContent || !state.settings.ai.channels.length) return state.openSettings('ai')
    const id = crypto.randomUUID()
    request.current = id
    setBusy(true)
    try {
      const result = await window.onemail.ai({
        kind: 'ask',
        accountIds,
        messageIds: messages.slice(0, 20).map((mail) => mail.id),
        requestId: id,
        instruction: `Summarize this project in the user's language. List decisions, open questions, promised deliverables, and the next action. Cite only supplied messages. Project: ${workspace.name}. ${workspace.description || ''}`
      })
      if (request.current === id) setSummary(result.text)
    } catch (error) {
      if (request.current === id) report(error)
    } finally {
      if (request.current === id) {
        request.current = ''
        setBusy(false)
      }
    }
  }

  if (!state.workspaces.length) {
    return (
      <div className="projects-view">
        <div className="today-empty">
          <FolderKanban size={30} />
          <b>{t('mail.projects.empty')}</b>
          <button className="btn primary" onClick={() => state.openSettings('workspaces')}>
            {t('mail.projects.create')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="projects-view">
      <header className="today-header">
        <span className="today-sun">
          <FolderKanban size={20} />
        </span>
        <div>
          <h1>{t('mail.projects.title')}</h1>
          <p>{t('mail.projects.subtitle')}</p>
        </div>
        <button
          className="btn"
          disabled={!options.length}
          onClick={() => {
            setSelection([])
            setSearch('')
            picker.current?.showModal()
          }}
        >
          <Plus size={14} />
          {t('work.linkMail')}
        </button>
        <button className="btn" onClick={() => state.openSettings('workspaces')}>
          <Pencil size={14} />
          {t('mail.projects.edit')}
        </button>
      </header>
      <div className="projects-body">
        <aside className="projects-list">
          {state.workspaces.map((item) => (
            <button
              key={item.id}
              className={cn(workspace?.id === item.id && 'active')}
              onClick={() => setSelectedId(item.id)}
            >
              <WorkspaceLogo workspace={item} size={30} />
              <span>
                <b>{item.name}</b>
                <small>{t('settings.workspaces.accountCount', { count: item.accountIds.length })}</small>
              </span>
            </button>
          ))}
        </aside>
        <section className="projects-main">
          {workspace ? (
            <>
              <div className="project-hero">
                <WorkspaceLogo workspace={workspace} size={46} />
                <div>
                  <h2>{workspace.name}</h2>
                  <p>{workspace.description || t('mail.projects.allMail')}</p>
                  {workspace.keywords?.length ? (
                    <small>{t('mail.projects.keywords', { keywords: workspace.keywords.join(', ') })}</small>
                  ) : null}
                </div>
              </div>
              <div className="project-stats">
                {sections.map(([key, Icon, count]) => (
                  <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>
                    <Icon size={16} />
                    <b>{count}</b>
                    <span>{sectionTitle(key)}</span>
                  </button>
                ))}
              </div>
              <div className="project-section-head">
                <h3>{tab === 'messages' ? t('mail.projects.recent') : sectionTitle(tab)}</h3>
                <button className="btn" disabled={busy || !messages.length} onClick={() => void summarize()}>
                  <Sparkles size={14} />
                  {busy ? t('mail.projects.summarizing') : t('mail.projects.summarize')}
                </button>
              </div>
              {summary ? <div className="project-summary">{summary}</div> : null}
              {tab === 'quotes' ? (
                <div className="project-comparison">
                  {quotes.length ? (
                    <table>
                      <thead>
                        <tr>
                          {['supplier', 'taxIncluded', 'delivery', 'terms'].map((key) => (
                            <th key={key}>{t(`work.${key}`)}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {quotes.map((item) => (
                          <tr key={item.messageId}>
                            <td>
                              <button onClick={() => void openSource(item.messageId)}>
                                <b>{item.sender}</b>
                                <small>{item.subject}</small>
                              </button>
                            </td>
                            {(['amount', 'delivery', 'terms'] as const).map((key) => (
                              <td key={key}>
                                {item[key] ? (
                                  <button
                                    title={t('work.original')}
                                    onClick={() => void openSource(item.messageId, item[key])}
                                  >
                                    {item[key]}
                                  </button>
                                ) : (
                                  <span className="faint">{t('work.unknown')}</span>
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="today-empty">
                      <TableProperties size={25} />
                      {t('work.emptyQuotes')}
                    </div>
                  )}
                </div>
              ) : (
                <div className="project-mail-list">
                  {loading && <div className="loading-bar" />}
                  {!rows.length && !loading && (
                    <div className="today-empty">
                      <MessageSquare size={27} />
                      <b>{t('work.noMatches')}</b>
                    </div>
                  )}
                  {rows.slice(0, limit).map((row) => (
                    <button
                      key={row.id}
                      onClick={() => (row.messageId ? void state.openMessage(row.messageId) : state.setView('today'))}
                    >
                      <span>
                        <b>{redactCodes(row.title) || t('mail.common.noSubject')}</b>
                        <small>{redactCodes(row.detail || '')}</small>
                      </span>
                      <time>{formatMessageDate(row.date)}</time>
                    </button>
                  ))}
                  {rows.length > limit && (
                    <button className="btn" onClick={() => setLimit(limit + 80)}>
                      {t('work.moreResults')}
                    </button>
                  )}
                </div>
              )}
            </>
          ) : null}
        </section>
      </div>
      <dialog className="project-picker" ref={picker}>
        <div className="modal-head">
          <b>
            {t('work.linkMail')} · {workspace?.name}
          </b>
          <span className="spacer" />
          <button className="icon-button" aria-label={t('work.close')} onClick={() => picker.current?.close()}>
            <X size={16} />
          </button>
        </div>
        <input
          className="input"
          placeholder={t('work.searchScope')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div className="rule-results">
          {filtered.map((mail) => (
            <label key={mail.id}>
              <input
                type="checkbox"
                checked={selection.includes(mail.id)}
                onChange={(event) =>
                  setSelection(
                    event.target.checked ? [...selection, mail.id] : selection.filter((id) => id !== mail.id)
                  )
                }
              />
              <span>{redactCodes(mail.subject) || t('mail.common.noSubject')}</span>
              <small>{mail.from.email}</small>
              {workspace?.messageIds?.includes(mail.id) && <small>{t('work.linked')}</small>}
            </label>
          ))}
        </div>
        <div className="modal-foot">
          <button
            className="btn"
            disabled={!selection.some((id) => workspace?.messageIds?.includes(id))}
            onClick={() => void link(false)}
          >
            {t('work.unlinkMail')}
          </button>
          <button className="btn primary" disabled={!selection.length} onClick={() => void link(true)}>
            {t('work.linkMail')} ({selection.length})
          </button>
        </div>
      </dialog>
    </div>
  )
}
