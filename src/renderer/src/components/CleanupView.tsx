import { Archive, Check, Clock3, FileWarning, MailX, Megaphone, Newspaper, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MessageSummary } from '../../../shared/types'
import { coreInfo } from '../../../shared/mailInfo'
import { mailRange, useApp } from '../store'
import { cn, formatMessageDate } from '../utils'
import { report } from '../mailActions'

type Category = 'subscriptions' | 'promotions' | 'codes' | 'large' | 'duplicates'

export function CleanupView() {
  const { t } = useTranslation()
  const state = useApp()
  const [messages, setMessages] = useState<MessageSummary[]>([])
  const [category, setCategory] = useState<Category>('subscriptions')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setBusy(true)
    try {
      setMessages(await window.onemail.listMessages({ ...mailRange(state), unified: 'all', limit: 2_000, newestFirst: true }))
    } catch (error) {
      state.toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    void load()
  }, [state.activeWorkspaceId, state.accountFilter])

  const groups = useMemo(() => {
    const now = Date.now()
    const eligible = messages.filter((mail) =>
      !mail.starred && !mail.pinned && !['reply', 'action'].includes(mail.task || '') &&
      !['draft', 'trash', 'spam'].includes(mail.folderPath.toLowerCase()))
    const duplicateCounts = new Map<string, number>()
    for (const mail of eligible) {
      const key = `${mail.accountId}:${mail.subject.trim().toLowerCase()}`
      duplicateCounts.set(key, (duplicateCounts.get(key) || 0) + 1)
    }
    return {
      subscriptions: eligible.filter((mail) => mail.category === 'Newsletters' && now - mail.date > 30 * 86400_000),
      promotions: eligible.filter((mail) => mail.category === 'Promotions' && now - mail.date > 90 * 86400_000),
      codes: eligible.filter((mail) => coreInfo(mail)?.kind === 'otp' && now - mail.date > 24 * 3600_000),
      large: eligible.filter((mail) => (mail.size ?? 0) > 10 * 1024 * 1024),
      duplicates: eligible.filter((mail) => (duplicateCounts.get(`${mail.accountId}:${mail.subject.trim().toLowerCase()}`) || 0) > 3)
    } satisfies Record<Category, MessageSummary[]>
  }, [messages])

  const visible = groups[category]
  const selectedVisible = visible.filter((mail) => selected.has(mail.id))
  const icons = {
    subscriptions: Newspaper,
    promotions: Megaphone,
    codes: Clock3,
    large: FileWarning,
    duplicates: MailX
  } satisfies Record<Category, typeof Newspaper>

  const act = async (operation: 'archive' | 'delete') => {
    if (!selectedVisible.length) return
    try {
      if (operation === 'archive') await window.onemail.archiveMessages(selectedVisible.map((mail) => mail.id))
      else await window.onemail.deleteMessages(selectedVisible.map((mail) => mail.id))
      state.toast('success', t('mail.cleanup.done', { count: selectedVisible.length }))
      setSelected(new Set())
      await load()
    } catch (error) {
      report(error)
    }
  }

  return (
    <div className="cleanup-view">
      <header className="today-header">
        <span className="today-sun"><Sparkles size={20} /></span>
        <div><h1>{t('mail.cleanup.title')}</h1><p>{t('mail.cleanup.subtitle')} · {t('mail.cleanup.protected')}</p></div>
      </header>
      <div className="cleanup-body">
        <aside className="cleanup-categories">
          {(Object.keys(groups) as Category[]).map((key) => {
            const Icon = icons[key]
            return <button key={key} className={cn(category === key && 'active')} onClick={() => {
              setCategory(key)
              setSelected(new Set())
            }}>
              <Icon size={17} />
              <span><b>{t(`mail.cleanup.${key}`)}</b><small>{t(`mail.cleanup.${key}Hint`)}</small></span>
              <em>{groups[key].length}</em>
            </button>
          })}
        </aside>
        <section className="cleanup-main">
          <div className="cleanup-toolbar">
            <b>{t(`mail.cleanup.${category}`)}</b>
            <span>{t('mail.cleanup.selected', { count: selectedVisible.length })}</span>
            <button className="link-button" onClick={() => setSelected(new Set(visible.map((mail) => mail.id)))}>{t('mail.cleanup.selectAll')}</button>
            <button className="link-button" disabled={!selected.size} onClick={() => setSelected(new Set())}>{t('mail.cleanup.clear')}</button>
          </div>
          <div className="cleanup-list">
            {busy && <div className="loading-bar" />}
            {!visible.length && !busy ? <div className="today-empty"><Check size={28} /><b>{t('mail.cleanup.empty')}</b></div> : null}
            {visible.map((mail) => {
              const checked = selected.has(mail.id)
              return <label key={mail.id} className={cn('cleanup-row', checked && 'selected')}>
                <input type="checkbox" checked={checked} onChange={() => setSelected((current) => {
                  const next = new Set(current)
                  if (next.has(mail.id)) next.delete(mail.id)
                  else next.add(mail.id)
                  return next
                })} />
                <span className="cleanup-row-main">
                  <b>{mail.subject || t('mail.common.noSubject')}</b>
                  <span>{mail.from.name || mail.from.email} · {mail.snippet}</span>
                </span>
                <small>{formatMessageDate(mail.date)}</small>
              </label>
            })}
          </div>
          <div className="cleanup-actions">
            <button className="btn" disabled={!selectedVisible.length} onClick={() => void act('archive')}><Archive size={15} />{t('mail.cleanup.archive')}</button>
            <button className="btn danger-soft" disabled={!selectedVisible.length} onClick={() => void act('delete')}><Trash2 size={15} />{t('mail.cleanup.delete')}</button>
          </div>
        </section>
      </div>
    </div>
  )
}
