import { Files, FolderKanban, ListChecks, MessageSquare, Pencil, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MessageSummary } from '../../../shared/types'
import { useApp } from '../store'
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
  const workspace = state.workspaces.find((item) => item.id === selectedId) || state.workspaces[0]

  useEffect(() => {
    if (!selectedId && state.workspaces[0]) setSelectedId(state.workspaces[0].id)
  }, [selectedId, state.workspaces])

  useEffect(() => {
    if (!workspace) {
      setMessages([])
      return
    }
    let active = true
    setBusy(true)
    setSummary('')
    void window.onemail.listMessages({ workspaceId: workspace.id, limit: 1_000, newestFirst: true })
      .then((items) => {
        if (!active) return
        const keywords = (workspace.keywords ?? []).map((item) => item.trim().toLowerCase()).filter(Boolean)
        setMessages(keywords.length ? items.filter((mail) =>
          keywords.some((word) => `${mail.subject} ${mail.snippet} ${mail.labels.join(' ')}`.toLowerCase().includes(word))
        ) : items)
      })
      .catch(report)
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [workspace?.id, workspace?.keywords?.join('|')])

  const actionable = useMemo(() => messages.filter((mail) => ['reply', 'action'].includes(mail.task || '')), [messages])
  const files = useMemo(() => messages.filter((mail) => mail.hasAttachments).length, [messages])

  const openMail = async (mail: MessageSummary) => {
    useApp.getState().setAccountFilter(mail.accountId)
    useApp.getState().setView('mail')
    await useApp.getState().openMessage(mail.id)
  }

  const summarize = async () => {
    if (!workspace || !messages.length) return
    setBusy(true)
    try {
      const result = await window.onemail.ai({
        kind: 'ask',
        accountIds: workspace.accountIds,
        messageIds: messages.slice(0, 20).map((mail) => mail.id),
        requestId: crypto.randomUUID(),
        instruction: `Summarize the current project in the user's language. List decisions, open questions, promised deliverables, and the next action. Cite only supplied messages. Project: ${workspace.name}. ${workspace.description || ''}`
      })
      setSummary(result.text)
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }

  if (!state.workspaces.length) {
    return <div className="projects-view"><div className="today-empty">
      <FolderKanban size={30} />
      <b>{t('mail.projects.empty')}</b>
      <button className="btn primary" onClick={() => state.openSettings('workspaces')}>{t('mail.projects.create')}</button>
    </div></div>
  }

  return (
    <div className="projects-view">
      <header className="today-header">
        <span className="today-sun"><FolderKanban size={20} /></span>
        <div><h1>{t('mail.projects.title')}</h1><p>{t('mail.projects.subtitle')}</p></div>
        <button className="btn" onClick={() => state.openSettings('workspaces')}><Pencil size={14} />{t('mail.projects.edit')}</button>
      </header>
      <div className="projects-body">
        <aside className="projects-list">
          {state.workspaces.map((item) => (
            <button key={item.id} className={cn(workspace?.id === item.id && 'active')} onClick={() => setSelectedId(item.id)}>
              <WorkspaceLogo workspace={item} size={30} />
              <span><b>{item.name}</b><small>{t('settings.workspaces.accountCount', { count: item.accountIds.length })}</small></span>
            </button>
          ))}
        </aside>
        <section className="projects-main">
          {workspace ? <>
            <div className="project-hero">
              <WorkspaceLogo workspace={workspace} size={46} />
              <div>
                <h2>{workspace.name}</h2>
                <p>{workspace.description || t('mail.projects.allMail')}</p>
                {workspace.keywords?.length ? <small>{t('mail.projects.keywords', { keywords: workspace.keywords.join(', ') })}</small> : null}
              </div>
            </div>
            <div className="project-stats">
              <div><MessageSquare size={16} /><b>{messages.length}</b><span>{t('mail.projects.messages')}</span></div>
              <div><ListChecks size={16} /><b>{actionable.length}</b><span>{t('mail.projects.actionable')}</span></div>
              <div><Files size={16} /><b>{files}</b><span>{t('mail.projects.files')}</span></div>
            </div>
            <div className="project-section-head">
              <h3>{t('mail.projects.recent')}</h3>
              <button className="btn" disabled={busy || !messages.length} onClick={() => void summarize()}>
                <Sparkles size={14} />{busy ? t('mail.projects.summarizing') : t('mail.projects.summarize')}
              </button>
            </div>
            {summary ? <div className="project-summary">{summary}</div> : null}
            <div className="project-mail-list">
              {!messages.length && !busy ? <div className="today-empty"><MessageSquare size={27} /><b>{t('mail.projects.noMatch')}</b></div> : null}
              {messages.slice(0, 80).map((mail) => (
                <button key={mail.id} onClick={() => void openMail(mail)}>
                  <span><b>{mail.subject || t('mail.common.noSubject')}</b><small>{mail.from.name || mail.from.email} · {mail.snippet}</small></span>
                  {mail.task && mail.task !== 'other' ? <em>{t(`mail.today.${mail.task}`)}</em> : null}
                  <time>{formatMessageDate(mail.date)}</time>
                </button>
              ))}
            </div>
          </> : null}
        </section>
      </div>
    </div>
  )
}
