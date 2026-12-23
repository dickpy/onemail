import { Ban, Mail, Search, Star, Trash2, Upload, UserPlus, UserRound, Users, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Contact, MailAttachmentItem, MessageSummary } from '../../../shared/types'
import i18n from '../i18n'
import { useApp, visibleAccounts } from '../store'
import { cn, formatMessageDate } from '../utils'
import { redactCodes } from '../../../shared/mailTasks'
import { report } from '../mailActions'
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
  const setAccountFilter = (id:string) => {
    const state = useApp.getState()
    state.setAccountFilter(id)
    state.setView('contacts')
  }
  const filter = useApp((state) => state.contactsFilter)
  const allIds = visibleAccounts({accounts,accountFilter:''}).map(account=>account.id)
  const scope = {accountIds: accountFilter ? [accountFilter] : allIds}
  const key = JSON.stringify([accountFilter,allIds])
  const generation = useRef(0)
  const [note,setNote] = useState('')
  const [company,setCompany]=useState('')
  const setContactsFilter = useApp((state) => state.setContactsFilter)
  const openComposer = useApp((state) => state.openComposer)
  const toast = useApp((state) => state.toast)
  const [saved, setSaved] = useState<Contact[]>([])
  const [messages, setMessages] = useState<MessageSummary[]>([])
  const [relatedFiles, setRelatedFiles] = useState<MailAttachmentItem[]>([])
  const [query, setQuery] = useState('')
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null)
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'count'>('recent')
  const listRef = useRef<HTMLDivElement>(null)
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [draftEmail, setDraftEmail] = useState('')
  const importRef = useRef<HTMLInputElement>(null)
  const [importPreview, setImportPreview] = useState<{ name: string; email: string; duplicate: boolean; existing?: Contact }[] | null>(null)

  const load = async () => {
    const version=++generation.current
    try {
      const [contacts, mail] = await Promise.all([
        window.onemail.listContacts(),
        window.onemail.listMessages({ ...scope, limit: -1, newestFirst:true })
      ])
      if (generation.current!==version) return
      setSaved(contacts)
      setMessages(mail)
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      if (generation.current===version) setLoading(false)
    }
  }

  useEffect(() => {
    setMessages([])
    setSelectedEmail(null)
    setLoading(true)
    void load()
    return ()=>{generation.current++}
  }, [key])

  const entries = useMemo(() => {
    const own = new Set(accounts.flatMap(account=>[account.email,...account.aliases]).map(email=>email.toLowerCase()))
    const map = new Map<string, ContactEntry>()
    for (const message of messages) {
      if (accountFilter && message.accountId !== accountFilter) continue
      const people = own.has(message.from.email.toLowerCase()) ? [...message.to,...message.cc] : [message.from]
      const unique = new Map(people.map(person=>[person.email.toLowerCase(),person]))
      for (const [email,person] of unique) {
        if (!email || own.has(email)) continue
        const current = map.get(email)
        if (current) {
          current.messageCount++
          if (!current.accountIds.includes(message.accountId)) current.accountIds.push(message.accountId)
        } else {
          map.set(email,{id:`derived:${email}`,name:person.name || person.email,email:person.email,vip:false,blocked:false,
            messageCount:1,lastSeenAt:message.date,accountIds:[message.accountId],lastMessage:message,derived:true})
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
        existing.notes = contact.notes
        existing.company = contact.company
        if (!existing.lastSeenAt) existing.lastSeenAt = contact.lastSeenAt
      } else {
    if (accountFilter && !contact.accountIds?.some(id=>id===accountFilter)) continue
        map.set(key, {
          ...contact,
          accountIds: (contact.accountIds || []).filter(id=>allIds.includes(id)),
          derived: false
        })
      }
    }
    return [...map.values()]
      .filter((entry) => (filter === 'vip' ? entry.vip : filter === 'blocked' ? entry.blocked : true))
      .filter((entry) => {
        const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
        const haystack = `${entry.name} ${entry.email} ${entry.company || ''} ${entry.notes || ''}`.toLowerCase()
        return tokens.every(token => haystack.includes(token))
      })
      .sort((a, b) => sortBy === 'name'
        ? a.name.localeCompare(b.name, i18n.language === 'en' ? 'en' : 'zh-CN')
        : sortBy === 'count'
          ? b.messageCount - a.messageCount || a.name.localeCompare(b.name, i18n.language === 'en' ? 'en' : 'zh-CN')
          : (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0) || a.name.localeCompare(b.name, i18n.language === 'en' ? 'en' : 'zh-CN'))
  }, [messages, saved, accounts, key, filter, query, sortBy])

  const selected = entries.find((entry) => entry.email === selectedEmail) ?? null
  useEffect(() => {
    if (!entries.length) {
      if (selectedEmail) setSelectedEmail(null)
      return
    }
    if (!selectedEmail || !entries.some(entry => entry.email === selectedEmail)) {
      setSelectedEmail(entries[0].email)
    }
  }, [entries, selectedEmail])
  useEffect(()=>{
    setNote(selected?.notes || '')
    setCompany(selected?.company || '')
  }, [selected?.email,selected?.notes,selected?.company])
  const related = useMemo(() => {
    if (!selected) return []
    return messages
      .filter(message=>[message.from,...message.to,...message.cc].some(person=>person.email.toLowerCase()===selected.email.toLowerCase()))
      .filter((message) => !accountFilter || message.accountId === accountFilter)
      .sort((a, b) => b.date - a.date)
  }, [messages, selected, accountFilter])
  const recent = related.slice(0,8)
  const tasks = related.filter(mail=>mail.task==='reply' || mail.task==='action')

  useEffect(() => {
    if (!selected) {
      setRelatedFiles([])
      return
    }
    let active = true
    setRelatedFiles([])
    void window.onemail.listAttachmentItems({
      ...scope,person:selected.email,limit:Number.MAX_SAFE_INTEGER
    }).then((items) => {
      if (active) setRelatedFiles(items)
    }).catch(() => {
      if (active) setRelatedFiles([])
    })
    return () => { active = false }
  }, [selected?.email, key])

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
      notes:existing?.notes, company:existing?.company, accountIds:existing?.accountIds || entry.accountIds,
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
    const accountId = accountFilter || entry.accountIds[0] || allIds[0]
    openComposer({ mode: 'new', accountId, to: [{ name: entry.name, email: entry.email }] })
  }

  const showMail = (entry: ContactEntry) => {
    useApp.getState().setScope({kind:'search',text:entry.email,query:{text:'',person:entry.email}})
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
      accountIds: allIds,
      messageCount: 0
    })
    await load()
    setSelectedEmail(email)
    setAdding(false)
    setDraftName('')
    setDraftEmail('')
  }

  const previewVcard = async (file: File) => {
    const text = await file.text()
    const cards = text.split(/BEGIN:VCARD/i).slice(1)
    const parsed: { name: string; email: string }[] = []
    for (const card of cards) {
      const unfolded = card.split(/\r?\n(?![ \t])/).join('')
      const email = unfolded.match(/^EMAIL(?:;[^:]*)?:([^\r\n]+)/im)?.[1]?.trim() || ''
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue
      const field = (name: string) => unfolded.match(new RegExp(`^${name}(?:;[^:]*)?:(.+)$`, 'im'))?.[1]?.trim() || ''
      const fn = field('FN') || field('N').split(';').filter(Boolean).reverse().join(' ').trim() || email
      parsed.push({ name: fn, email })
    }
    const unique = [...new Map(parsed.map(item => [item.email.toLowerCase(), item])).values()]
    setImportPreview(unique.map(item => {
      const existing = [...entries, ...saved].find(contact => contact.email.toLowerCase() === item.email.toLowerCase())
      return { ...item, duplicate: !!existing, existing: existing ? {
        id: existing.id, name: existing.name, email: existing.email, vip: existing.vip, blocked: existing.blocked,
        messageCount: existing.messageCount, notes: existing.notes, company: existing.company, accountIds: existing.accountIds
      } : undefined }
    }))
  }

  const commitImport = async () => {
    if (!importPreview) return
    try {
      for (const item of importPreview) {
        const existing = item.existing
        await window.onemail.saveContact({
          id: existing?.id || crypto.randomUUID(), name: existing?.name || item.name, email: existing?.email || item.email,
          vip: existing?.vip ?? false, blocked: existing?.blocked ?? false, messageCount: existing?.messageCount ?? 0,
          notes: existing?.notes || (existing?.company ? undefined : `Imported from vCard: ${item.name}`),
          company: existing?.company, accountIds: existing?.accountIds
        })
      }
      toast('success', t('workspace.contacts.importDone', { count: importPreview.length }))
      setImportPreview(null)
      await load()
    } catch (error) { report(error) }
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
          <input value={query} onChange={(event) => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Escape') { setQuery(''); return }
              if (event.key === 'ArrowDown' && entries.length) {
                event.preventDefault()
                setSelectedEmail(entries[0].email)
                requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>('.contact-row')?.focus())
              }
            }}
            placeholder={t('workspace.contacts.searchPlaceholder')} aria-label={t('workspace.contacts.searchPlaceholder')} />
          {query ? <button type="button" className="contact-search-clear" title={t('common.common.clear')} aria-label={t('common.common.clear')}
            onClick={() => setQuery('')}><X size={13}/></button> : null}
          <button className="icon-button" title={t('workspace.contacts.newContact')} onClick={() => setAdding(true)}>
            <UserPlus size={16} />
          </button>
          <button className="icon-button" title={t('workspace.contacts.importVcard')} onClick={() => importRef.current?.click()}>
            <Upload size={16} />
          </button>
          <input ref={importRef} type="file" accept=".vcf,text/vcard" hidden onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void previewVcard(file)
          }} />
        </div>
      </div>

      <div className="account-strip contacts-accounts">
        <button className={cn('account-chip', !accountFilter && 'active')} onClick={() => setAccountFilter('')}>
          <Users size={15} />
          <span>{t('workspace.common.allAccounts')}</span>
        </button>
              {accounts.filter(account => !account.hidden && account.enabled && allIds.includes(account.id)).map((account) => (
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
        <label className="contacts-sort">
          <span>{t('workspace.contacts.sortLabel')}</span>
          <select value={sortBy} onChange={event => setSortBy(event.target.value as typeof sortBy)} aria-label={t('workspace.contacts.sortLabel')}>
            <option value="recent">{t('workspace.contacts.sortedByRecent')}</option>
            <option value="name">{t('workspace.contacts.sortedByName')}</option>
            <option value="count">{t('workspace.contacts.sortedByCount')}</option>
          </select>
        </label>
      </div>

      <div className="contacts-body">
        <div className="contacts-list" ref={listRef} onKeyDown={event => {
          if (!['ArrowDown', 'ArrowUp'].includes(event.key) || !entries.length) return
          event.preventDefault()
          const current = Math.max(0, entries.findIndex(entry => entry.email === selectedEmail))
          const next = entries[Math.min(entries.length - 1, Math.max(0, current + (event.key === 'ArrowDown' ? 1 : -1)))]
          if (!next) return
          setSelectedEmail(next.email)
          requestAnimationFrame(() => listRef.current
            ?.querySelector<HTMLElement>(`.contact-row[data-contact-email="${CSS.escape(next.email)}"]`)?.focus())
        }}>
          {loading ? <div className="loading-bar" /> : null}
          {!loading && entries.length === 0 ? (
            <div className="empty-state">
              <div className="inner">
                <div className="icon-wrap"><UserRound size={26} /></div>
                <h3>{query.trim() ? t('workspace.contacts.noMatches') : t('workspace.contacts.empty.title')}</h3>
                <p>{query.trim() ? t('workspace.contacts.noMatchesHint') : t('workspace.contacts.empty.text')}</p>
                {!query.trim() && <button className="btn primary" style={{ marginTop: 12 }} onClick={() => setAdding(true)}>
                  <UserPlus size={14} /> {t('workspace.contacts.empty.action')}
                </button>}
              </div>
            </div>
          ) : null}
          {entries.map((entry) => (
            <button
              key={entry.email}
              className={cn('contact-row', selectedEmail === entry.email && 'active')}
              data-contact-email={entry.email}
              aria-selected={selectedEmail === entry.email}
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
                {entry.company ? <span className="contact-row-company">{entry.company}</span> : null}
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
                <h3>{t('work.notes')}</h3>
                <button className="link-button" disabled={note===(selected.notes || '') && company===(selected.company || '')}
                  onClick={()=>void save(selected,{notes:note,company:company.trim()}).catch(report)}>{t('work.save')}</button>
              </div>
              <input className="input" placeholder={t('work.company')} value={company} onChange={event=>setCompany(event.target.value)}/>
              <textarea className="textarea" rows={2} aria-label={t('work.notes')} value={note} onChange={event=>setNote(event.target.value)}/>
              {!!tasks.length && <details className="contact-related"><summary>{t('mail.projects.actionable')} · {tasks.length}</summary>
                {tasks.map(mail=><button className="contact-mail-row" key={mail.id} onClick={()=>void useApp.getState().openMessage(mail.id)}>{redactCodes(mail.subject)}</button>)}
              </details>}
              {!!relatedFiles.length && <details className="contact-related"><summary>{t('workspace.contacts.stats.files')} · {relatedFiles.length}</summary>
                {relatedFiles.map(file=><button className="contact-mail-row" key={JSON.stringify([file.messageId,file.attachment.id])} onClick={()=>void useApp.getState().openMessage(file.messageId)}>
                  <b>{file.attachment.filename}</b><span className="faint">{formatMessageDate(file.date)}</span></button>)}
              </details>}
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
                      await useApp.getState().openMessage(message.id)
                    }}
                  >
                    <span className="contact-mail-subject">{redactCodes(message.subject) || t('workspace.common.noSubject')}</span>
                    <span className="contact-mail-snippet">{redactCodes(message.snippet)}</span>
                    <span className="contact-mail-date">{formatMessageDate(message.date)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      {importPreview ? <div className="modal-backdrop">
        <div className="modal small">
          <div className="modal-head"><Upload size={16}/><h2>{t('workspace.contacts.importVcard')}</h2><span className="spacer"/><button className="icon-button" onClick={() => setImportPreview(null)}><X size={15}/></button></div>
          <div className="modal-body">
            <p className="settings-sub">{t('workspace.contacts.importSummary', { total: importPreview.length, added: importPreview.filter(item => !item.duplicate).length, duplicates: importPreview.filter(item => item.duplicate).length })}</p>
            <div className="contact-import-preview">
              {importPreview.map(item => <div className="contact-import-row" key={item.email}><b>{item.name}</b><span>{item.email}</span><em>{item.duplicate ? t('workspace.contacts.importDuplicate') : t('workspace.contacts.importNew')}</em></div>)}
            </div>
          </div>
          <div className="modal-foot"><button className="btn" onClick={() => setImportPreview(null)}>{t('workspace.common.cancel')}</button><button className="btn primary" disabled={!importPreview.length} onClick={() => void commitImport()}>{t('workspace.contacts.importConfirm', { count: importPreview.length })}</button></div>
        </div>
      </div> : null}
    </div>
  )
}
