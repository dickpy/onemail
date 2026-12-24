import { confirmAction } from './PromptDialog'
import { Archive, Check, Clock3, FileWarning, MailX, Megaphone, Newspaper, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MessageSummary } from '../../../shared/types'
import { isAutomatic, oneTimeCode, redactCodes } from '../../../shared/mailTasks'
import { mailRange, useApp } from '../store'
import { cn, formatMessageDate } from '../utils'
import { report } from '../mailActions'

type Category = 'subscriptions' | 'promotions' | 'codes' | 'large' | 'duplicates'

function candidates(messages: MessageSummary[]) {
  const now = Date.now()
  const eligible = messages.filter(
    (mail) =>
      !mail.draft &&
      !mail.important &&
      !mail.starred &&
      !mail.pinned &&
      (!mail.snoozedUntil || mail.snoozedUntil <= now) &&
      !['reply', 'action'].includes(mail.task || '')
  )
  const latest = new Set<string>()
  const duplicates = eligible.filter((mail) => {
    if (!isAutomatic(mail) || !mail.subject.trim() || !mail.snippet || mail.hasAttachments) return false
    const key = JSON.stringify([
      mail.accountId,
      mail.from.email.toLowerCase(),
      mail.subject.trim(),
      mail.snippet.trim()
    ])
    if (latest.has(key)) return true
    latest.add(key)
    return false
  })
  return {
    subscriptions: eligible.filter((mail) => mail.category === 'Newsletters' && now - mail.date > 30 * 86400000),
    promotions: eligible.filter((mail) => mail.category === 'Promotions' && now - mail.date > 90 * 86400000),
    codes: eligible.filter((mail) => now - mail.date > 86400000 && oneTimeCode(mail, mail.snippet)),
    large: eligible.filter((mail) => (mail.size ?? 0) > 10 * 1024 * 1024),
    duplicates
  } satisfies Record<Category, MessageSummary[]>
}

export function CleanupView() {
  const { t } = useTranslation()
  const state = useApp()
  const [messages, setMessages] = useState<MessageSummary[]>([])
  const [category, setCategory] = useState<Category>('subscriptions')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)

  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState<'archive' | 'delete'>()
  const [limit, setLimit] = useState(100)
  const revision = useRef(0)
  const scope = JSON.stringify(mailRange(state))
  const getCandidates = () =>
    window.onemail.listMessages({ ...mailRange(state), unified: 'inbox', limit: -1, newestFirst: true })

  useEffect(() => {
    let active = true
    const load = async () => {
      const id = ++revision.current
      setBusy(true)
      try {
        const rows = await getCandidates()
        if (active && revision.current === id) setMessages(rows)
      } catch (error) {
        if (active) report(error)
      } finally {
        if (active && revision.current === id) setBusy(false)
      }
    }
    setSelected(new Set())
    setMessages([])
    setFailed(undefined)
    void load()
    const off = window.onemail.onEvent((event) => {
      if (event.type === 'mail-changed' || event.type === 'new-mail') void load()
    })
    return () => {
      active = false
      off()
    }
  }, [scope])

  const groups = useMemo(() => candidates(messages), [messages])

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
    const count = selectedVisible.length
    if (pending || !count || (operation === 'delete' && !await confirmAction(t('work.confirmDelete', { count })))) return
    setPending(true)
    const perform = async () => {
      try {
        const fresh = candidates(await getCandidates())[category]
        const eligible = new Map(fresh.map((row) => [row.id, row.messageId]))
        const groups = new Map<string, string[]>()
        for (const mail of selectedVisible) {
          if (eligible.get(mail.id) !== mail.messageId) continue
          const batch = groups.get(mail.accountId) || []
          batch.push(mail.id)
          groups.set(mail.accountId, batch)
        }
        const failedIds = new Set<string>()
        for (const ids of groups.values()) {
          try {
            if (operation === 'archive') await window.onemail.archiveMessages(ids)
            else await window.onemail.deleteMessages(ids)
          } catch (error) {
            ids.forEach((id) => failedIds.add(id))
            report(error)
          }
        }
        const next = await getCandidates()
        const remaining = next.filter((mail) => failedIds.has(mail.id)).map((mail) => mail.id)
        if (JSON.stringify(mailRange(useApp.getState())) === scope) {
          setSelected(new Set(remaining))
          setFailed(remaining.length ? operation : undefined)
          setMessages(next)
        }
        if (remaining.length) state.toast('error', t('work.failedItems', { count: remaining.length }))
        else state.toast('success', t('mail.cleanup.done', { count: [...groups.values()].flat().length }))
        await useApp.getState().loadMail()
      } finally {
        setPending(false)
      }
    }
    const timer = window.setTimeout(() => void perform().catch(report), 7000)
    state.toast(
      'info',
      t('work.cleanupPending', { count }),
      () => {
        window.clearTimeout(timer)
        setPending(false)
      },
      7000
    )
  }

  return (
    <div className="cleanup-view">
      <header className="today-header">
        <span className="today-sun">
          <Sparkles size={20} />
        </span>
        <div>
          <h1>{t('mail.cleanup.title')}</h1>
          <p>
            {t('mail.cleanup.subtitle')} · {t('mail.cleanup.protected')}
          </p>
        </div>
      </header>
      <div className="cleanup-body">
        <aside className="cleanup-categories">
          {(Object.keys(groups) as Category[]).map((key) => {
            const Icon = icons[key]
            return (
              <button
                key={key}
                disabled={pending}
                className={cn(category === key && 'active')}
                onClick={() => {
                  setCategory(key)
                  setLimit(100)
                  setFailed(undefined)
                  setSelected(new Set())
                }}
              >
                <Icon size={17} />
                <span>
                  <b>{t(`mail.cleanup.${key}`)}</b>
                  <small>{t(`mail.cleanup.${key}Hint`)}</small>
                </span>
                <em>{groups[key].length}</em>
              </button>
            )
          })}
        </aside>
        <section className="cleanup-main">
          <div className="cleanup-toolbar">
            <b>{t(`mail.cleanup.${category}`)}</b>
            <span>{t('mail.cleanup.selected', { count: selectedVisible.length })}</span>
            <button
              className="link-button"
              disabled={pending}
              onClick={() => setSelected(new Set(visible.map((mail) => mail.id)))}
            >
              {t('mail.cleanup.selectAll')}
            </button>
            <button className="link-button" disabled={pending || !selected.size} onClick={() => setSelected(new Set())}>
              {t('mail.cleanup.clear')}
            </button>
          </div>
          <div className="cleanup-list">
            {busy && <div className="loading-bar" />}
            {!visible.length && !busy ? (
              <div className="today-empty">
                <Check size={28} />
                <b>{t('mail.cleanup.empty')}</b>
              </div>
            ) : null}
            {visible.slice(0, limit).map((mail) => {
              const checked = selected.has(mail.id)
              return (
                <label key={mail.id} className={cn('cleanup-row', checked && 'selected')}>
                  <input
                    type="checkbox"
                    disabled={pending}
                    checked={checked}
                    onChange={() =>
                      setSelected((current) => {
                        const next = new Set(current)
                        if (next.has(mail.id)) next.delete(mail.id)
                        else next.add(mail.id)
                        return next
                      })
                    }
                  />
                  <span className="cleanup-row-main">
                    <b>{redactCodes(mail.subject) || t('mail.common.noSubject')}</b>
                    <span>
                      {mail.from.name || mail.from.email} · {redactCodes(mail.snippet)}
                    </span>
                  </span>
                  <small>{formatMessageDate(mail.date)}</small>
                </label>
              )
            })}
            {visible.length > limit && (
              <button className="btn" onClick={() => setLimit(limit + 100)}>
                {t('work.moreResults')}
              </button>
            )}
          </div>
          <div className="cleanup-actions">
            {failed && (
              <button className="btn" disabled={pending || !selectedVisible.length} onClick={() => act(failed)}>
                {t('work.retryFailed')}
              </button>
            )}
            <button className="btn" disabled={pending || !selectedVisible.length} onClick={() => void act('archive')}>
              <Archive size={15} />
              {t('mail.cleanup.archive')}
            </button>
            <button
              className="btn danger-soft"
              disabled={pending || !selectedVisible.length}
              onClick={() => void act('delete')}
            >
              <Trash2 size={15} />
              {t('mail.cleanup.delete')}
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
