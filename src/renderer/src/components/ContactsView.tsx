import { Ban, Mail, Search, Star, Trash2, UserPlus, UserRound, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Contact, MailAttachmentItem, MessageSummary } from '../../../shared/types'
import i18n from '../i18n'
import { useApp } from '../store'
import { cn, formatMessageDate } from '../utils'
import { Avatar } from './Avatar'
import { ProviderLogo } from './ProviderLogo'

interface ContactEntry extends Contact {
  accountIds: string[]
  lastMessage?: MessageSummary
  derived: boolean
}

export function ContactsView() {
  const { t } = useTranslation()
  const accounts = useApp((state) => state.accounts)
  const accountFilter = useApp((state) => state.accountFilter)
  const filter = useApp((state) => state.contactsFilter)
  const setAccountFilter = useApp((state) => state.setAccountFilter)
  const setContactsFilter = useApp((state) => state.setContactsFilter)
  const openComposer = useApp((state) => state.openComposer)
  const setSearchText = useApp((state) => state.setSearchText)
  const toast = useApp((state) => state.toast)
  const [saved, setSaved] = useState<Contact[]>([])
  const [messages, setMessages] = useState<MessageSummary[]>([])
  const [relatedFiles, setRelatedFiles] = useState<MailAttachmentItem[]>([])
  const [query, setQuery] = useState('')
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [draftEmail, setDraftEmail] = useState('')

  const load = async () => {
    try {
      const [contacts, mail] = await Promise.all([
        window.onemail.listContacts(),
        window.onemail.listMessages({ limit: 1000 })
      ])
      setSaved(contacts)
      setMessages(mail)
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const entries = useMemo(() => {
    const own = new Set(accounts.map((account) => account.email.toLowerCase()))
    const map = new Map<string, ContactEntry>()
    for (const message of messages) {
      if (accountFilter && message.accountId !== accountFilter) continue
      const email = message.from?.email?.trim()
      if (!email || own.has(email.toLowerCase())) continue
      const key = email.toLowerCase()
      const existing = map.get(key)
      if (!existing) {
        map.set(key, {
          id: `derived:${key}`,
          name: message.from.name || email,
          email,
          vip: false,
          blocked: false,
          messageCount: 1,
          lastSeenAt: message.date,
          accountIds: [message.accountId],
          lastMessage: message,
          derived: true
        })
      } else {
        existing.messageCount += 1
        if (!existing.accountIds.includes(message.accountId)) existing.accountIds.push(message.accountId)
        if (message.date > (existing.lastSeenAt ?? 0)) {
          existing.lastSeenAt = message.date
          existing.lastMessage = message
          if (message.from.name) existing.name = message.from.name
        }
      }
    }
    for (const contact of saved) {
      const key = contact.email.toLowerCase()
      if (own.has(key)) continue
      const existing = map.get(key)
      if (existing) {
        existing.id = contact.id
        existing.vip = contact.vip
        existing.blocked = contact.blocked
        existing.derived = false
        existing.messageCount = Math.max(existing.messageCount, contact.messageCount)
        if (!existing.lastSeenAt) existing.lastSeenAt = contact.lastSeenAt
      } else {
        map.set(key, {
          ...contact,
          accountIds: [],
          derived: false
        })
      }
    }
    return [...map.values()]
      .filter((entry) => (filter === 'vip' ? entry.vip : filter === 'blocked' ? entry.blocked : true))
      .filter((entry) => {
        const text = query.trim().toLowerCase()
        return !text || entry.name.toLowerCase().includes(text) || entry.email.toLowerCase().includes(text)
      })
      .sort((a, b) => (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0) || a.name.localeCompare(b.name, i18n.language === 'en' ? 'en' : 'zh-CN'))
  }, [messages, saved, accounts, accountFilter, filter, query])

  const selected = entries.find((entry) => entry.email === selectedEmail) ?? null
  const recent = useMemo(() => {
    if (!selected) return []
    return messages
      .filter((message) => message.from.email.toLowerCase() === selected.email.toLowerCase())
      .filter((message) => !accountFilter || message.accountId === accountFilter)
      .sort((a, b) => b.date - a.date)
      .slice(0, 8)
  }, [messages, selected, accountFilter])

  useEffect(() => {
    if (!selected) {
      setRelatedFiles([])
      return
    }
    let active = true
    void window.onemail.listAttachmentItems({
      accountIds: selected.accountIds.length ? selected.accountIds : undefined,
      text: selected.email,
      limit: 500
    }).then((items) => {
      if (active) setRelatedFiles(items)
    }).catch(() => {
      if (active) setRelatedFiles([])
    })
    return () => { active = false }
  }, [selected?.email, selected?.accountIds.join('|')])

  const save = async (entry: ContactEntry, patch: Partial<Contact>) => {
    const existing = saved.find((contact) => contact.email.toLowerCase() === entry.email.toLowerCase())
    const next: Contact = {
      id: existing?.id ?? crypto.randomUUID(),
      name: entry.name,
      email: entry.email,
      vip: existing?.vip ?? entry.vip,
      blocked: existing?.blocked ?? entry.blocked,
      messageCount: entry.messageCount,
      lastSeenAt: entry.lastSeenAt,
      ...patch
    }
    await window.onemail.saveContact(next)
    await load()
  }

  const remove = async (entry: ContactEntry) => {
    if (entry.derived) return
    await window.onemail.deleteContact(entry.id)
    if (selectedEmail === entry.email) setSelectedEmail(null)
    await load()
    toast('success', t('workspace.contacts.removed'))
  }

  const write = (entry: ContactEntry) => {
    const accountId = accountFilter || entry.accountIds[0] || accounts[0]?.id
    openComposer({ mode: 'new', accountId, to: [{ name: entry.name, email: entry.email }] })
  }

  const showMail = (entry: ContactEntry) => {
    const accountId = accountFilter || entry.accountIds[0]
    if (accountId) setAccountFilter(accountId)
    void setSearchText(`from:${entry.email}`)
  }

  const addContact = async (event: React.FormEvent) => {
    event.preventDefault()
    const email = draftEmail.trim()
    if (!email) return
    await window.onemail.saveContact({
      id: crypto.randomUUID(),
      name: draftName.trim() || email.split('@')[0],
      email,
      vip: false,
      blocked: false,
      messageCount: 0
    })
    await load()
    setSelectedEmail(email)
    setAdding(false)
    setDraftName('')
    setDraftEmail('')
  }

  return (
    <div className="contacts-view">
      <div className="contacts-top">
        <div>
          <h1>{t('workspace.contacts.title')}</h1>
          <p>{t('workspace.contacts.count', { count: entries.length })}{accountFilter ? ` · ${accounts.find((account) => account.id === accountFilter)?.email ?? ''}` : ''}</p>
        </div>
        <div className="contacts-search">
          <Search size={16} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('workspace.contacts.searchPlaceholder')} />
          <button className="icon-button" title={t('workspace.contacts.newContact')} onClick={() => setAdding(true)}>
            <UserPlus size={16} />
          </button>
        </div>
      </div>

      <div className="account-strip contacts-accounts">
        <button className={cn('account-chip', !accountFilter && 'active')} onClick={() => setAccountFilter('')}>
          <Users size={15} />
          <span>{t('workspace.common.allAccounts')}</span>
        </button>
        {accounts.filter((account) => !account.hidden && account.enabled).map((account) => (
          <button
            key={account.id}
            className={cn('account-chip', accountFilter === account.id && 'active')}
            onClick={() => setAccountFilter(account.id)}
            title={account.email}
          >
            <ProviderLogo email={account.email} provider={account.provider} size={17} />
            <span>{account.displayName || account.email}</span>
          </button>
        ))}
      </div>

      <div className="contacts-filters">
        {[['all', 'workspace.contacts.filters.all'], ['vip', 'workspace.contacts.filters.vip'], ['blocked', 'workspace.contacts.filters.blocked']].map(([id, labelKey]) => (
          <button key={id} className={cn('category-tab', filter === id && 'active')} onClick={() => setContactsFilter(id as typeof filter)}>
            {t(labelKey)}
          </button>
        ))}
        <span className="spacer" />
        <span className="faint">{t('workspace.contacts.sortedByRecent')}</span>
      </div>

      <div className="contacts-body">
        <div className="contacts-list">
          {loading ? <div className="loading-bar" /> : null}
          {!loading && entries.length === 0 ? (
            <div className="empty-state">
              <div className="inner">
                <div className="icon-wrap"><UserRound size={26} /></div>
                <h3>{t('workspace.contacts.empty.title')}</h3>
                <p>{t('workspace.contacts.empty.text')}</p>
                <button className="btn primary" style={{ marginTop: 12 }} onClick={() => setAdding(true)}>
                  <UserPlus size={14} /> {t('workspace.contacts.empty.action')}
                </button>
              </div>
            </div>
          ) : null}
          {entries.map((entry) => (
            <button
              key={entry.email}
              className={cn('contact-row', selectedEmail === entry.email && 'active')}
              onClick={() => setSelectedEmail(entry.email)}
            >
              <Avatar name={entry.name} email={entry.email} size="small" />
              <span className="contact-row-main">
                <span className="contact-row-name">
                  {entry.name}
                  {entry.vip ? <Star size={12} className="vip-star" fill="currentColor" /> : null}
                  {entry.blocked ? <Ban size={12} className="blocked-mark" /> : null}
                </span>
                <span className="contact-row-mail">{entry.email}</span>
              </span>
              <span className="contact-row-meta">
                <b>{entry.messageCount}</b>
                <small>{entry.lastSeenAt ? formatMessageDate(entry.lastSeenAt) : ''}</small>
              </span>
            </button>
          ))}
        </div>

        <div className="contacts-detail">
          {adding ? (
            <form className="contact-new" onSubmit={(event) => void addContact(event)}>
              <h2>{t('workspace.contacts.form.title')}</h2>
              <div className="field">
                <label>{t('workspace.contacts.form.name')}</label>
                <input value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder={t('workspace.contacts.form.namePlaceholder')} autoFocus />
              </div>
              <div className="field">
                <label>{t('workspace.contacts.form.email')}</label>
                <input value={draftEmail} onChange={(event) => setDraftEmail(event.target.value)} placeholder="name@example.com" required />
              </div>
              <div className="row">
                <button className="btn primary" type="submit"><UserPlus size={14} /> {t('workspace.contacts.form.save')}</button>
                <button className="btn" type="button" onClick={() => setAdding(false)}>{t('workspace.common.cancel')}</button>
              </div>
            </form>
          ) : !selected ? (
            <div className="empty-state">
              <div className="inner">
                <div className="icon-wrap"><Users size={28} /></div>
                <h3>{t('workspace.contacts.select.title')}</h3>
                <p>{t('workspace.contacts.select.text')}</p>
              </div>
            </div>
          ) : (
            <>
              <div className="contact-hero">
                <Avatar name={selected.name} email={selected.email} color={undefined} />
                <div className="contact-identity">
                  <h2>{selected.name}</h2>
                  <a href={`mailto:${selected.email}`} onClick={(event) => { event.preventDefault(); write(selected) }}>{selected.email}</a>
                  <div className="contact-tags">
                    {selected.accountIds.map((id) => {
                      const account = accounts.find((item) => item.id === id)
                      if (!account) return null
                      return (
                        <span key={id} className="contact-account-tag">
                          <ProviderLogo email={account.email} provider={account.provider} size={14} />
                          {account.email}
                        </span>
                      )
                    })}
                  </div>
                </div>
                <div className="contact-actions">
                  <button className="btn primary" onClick={() => write(selected)}><Mail size={14} /> {t('workspace.contacts.actions.write')}</button>
                  <button className={cn('btn', selected.vip && 'active-soft')} onClick={() => void save(selected, { vip: !selected.vip })}>
                    <Star size={14} fill={selected.vip ? 'currentColor' : 'none'} /> {selected.vip ? t('workspace.contacts.actions.unmarkVip') : t('workspace.contacts.actions.markVip')}
                  </button>
                  <button className={cn('btn', selected.blocked && 'danger-soft')} onClick={() => void save(selected, { blocked: !selected.blocked })}>
                    <Ban size={14} /> {selected.blocked ? t('workspace.contacts.actions.unblock') : t('workspace.contacts.actions.block')}
                  </button>
                  {!selected.derived ? (
                    <button className="btn" onClick={() => void remove(selected)}><Trash2 size={14} /> {t('workspace.contacts.actions.delete')}</button>
                  ) : null}
                </div>
              </div>

              <div className="contact-stats">
                <div><b>{selected.messageCount}</b><span>{t('workspace.contacts.stats.messages')}</span></div>
                <div><b>{recent.length}</b><span>{t('workspace.contacts.stats.recent')}</span></div>
                <div><b>{selected.lastSeenAt ? formatMessageDate(selected.lastSeenAt) : '—'}</b><span>{t('workspace.contacts.stats.lastContact')}</span></div>
                <div><b>{relatedFiles.length}</b><span>{t('workspace.contacts.stats.files')}</span></div>
              </div>

              <div className="contact-mail-head">
                <h3>{t('workspace.contacts.recentMail')}</h3>
                <button className="link-button" onClick={() => showMail(selected)}>{t('workspace.contacts.viewAll')}</button>
              </div>
              <div className="contact-mail-list">
                {recent.length === 0 ? <p className="faint">{t('workspace.contacts.noRecent')}</p> : null}
                {recent.map((message) => (
                  <button
                    key={message.id}
                    className="contact-mail-row"
                    onClick={async () => {
                      setAccountFilter(message.accountId)
                      await useApp.getState().openMessage(message.id)
                      useApp.getState().setView('mail')
                    }}
                  >
                    <span className="contact-mail-subject">{message.subject || t('workspace.common.noSubject')}</span>
                    <span className="contact-mail-snippet">{message.snippet}</span>
                    <span className="contact-mail-date">{formatMessageDate(message.date)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
