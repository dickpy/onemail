import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Search, Star, Users, X } from 'lucide-react'
import type { Contact } from '../../../shared/types'
import { parseAddresses } from '../utils'
import { Avatar } from './Avatar'
import { cn } from '../utils'

const CONTACT_EMAIL_RE = /^[^@\s{}[\]]+@[^@\s{}[\]]+\.[^@\s{}[\]]+$/

export async function loadContactOptions(accounts: Array<{ email: string; aliases?: string[] }>): Promise<Contact[]> {
  const own = new Set(accounts.flatMap(item => [item.email, ...(item.aliases || [])]).map(email => email.toLowerCase()))
  let lastError: unknown
  const queryMessages = async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await window.onemail.listMessages({ limit: 600, newestFirst: true })
      } catch (error) {
        lastError = error
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)))
      }
    }
    return undefined
  }
  const [contacts, messages] = await Promise.all([
    window.onemail.listContacts().catch(error => { lastError = error; return undefined }),
    queryMessages()
  ])
  if (!messages && lastError) throw lastError
  const safeContacts = contacts ?? []
  const safeMessages = messages ?? []
  const map = new Map<string, Contact>()
  for (const message of safeMessages) {
    const fromOwn = own.has((message.from?.email || '').trim().toLowerCase())
    const people = fromOwn ? [...(message.to || []), ...(message.cc || [])] : [message.from]
    for (const person of people) {
      const email = person?.email?.trim()
      if (!email) continue
      const key = email.toLowerCase()
      if (own.has(key)) continue
      const existing = map.get(key)
      if (!existing) {
        map.set(key, {
          id: `mail:${key}`, name: person.name || email, email,
          vip: false, blocked: false, messageCount: 1, lastSeenAt: message.date
        })
      } else {
        existing.messageCount += 1
        if (message.date > (existing.lastSeenAt ?? 0)) {
          existing.lastSeenAt = message.date
          if (person.name) existing.name = person.name
        }
      }
    }
  }
  for (const contact of safeContacts) {
    const key = contact.email.toLowerCase()
    if (own.has(key) || contact.blocked || !CONTACT_EMAIL_RE.test(contact.email)) continue
    const existing = map.get(key)
    if (existing) {
      map.set(key, { ...existing, ...contact, name: contact.name || existing.name })
    } else {
      map.set(key, { ...contact })
    }
  }
  return [...map.values()]
    .filter(contact => CONTACT_EMAIL_RE.test(contact.email))
    .sort((a, b) => (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0) || a.name.localeCompare(b.name, 'zh-CN'))
}

export function contactAddress(contact: Pick<Contact, 'name' | 'email'>): string {
  return contact.name && contact.name.trim() && contact.name !== contact.email
    ? `${contact.name} <${contact.email}>`
    : contact.email
}

export function appendRecipient(value: string, contact: Pick<Contact, 'name' | 'email'>): string {
  if (parseAddresses(value).some(address => address.email.toLowerCase() === contact.email.toLowerCase())) return value
  const formatted = contactAddress(contact)
  const separator = Math.max(value.lastIndexOf(','), value.lastIndexOf(';'), value.lastIndexOf('，'))
  const prefix = separator >= 0 ? value.slice(0, separator + 1) : ''
  const tail = (separator >= 0 ? value.slice(separator + 1) : value).trim()
  if (!tail) {
    const base = value.replace(/[\s,;，]*$/, '')
    return base ? `${base}, ${formatted}, ` : `${formatted}, `
  }
  if (/^[^<]*<[^>]+>$/.test(tail) || /^[^\s,;]+@[^\s,;]+$/.test(tail)) {
    return `${prefix}${prefix ? ' ' : ''}${tail}, ${formatted}, `
  }
  return `${prefix}${prefix ? ' ' : ''}${formatted}, `
}

function recipientQuery(value: string): string {
  const separator = Math.max(value.lastIndexOf(','), value.lastIndexOf(';'), value.lastIndexOf('，'))
  return (separator >= 0 ? value.slice(separator + 1) : value).trim()
}

export function DraftRecipientField({
  label,
  value,
  onChange,
  contacts,
  onPick,
  placeholder,
  extra,
  fieldClass,
  inputProps
}: {
  label: string
  value: string
  onChange: (value: string) => void
  contacts: Contact[]
  onPick: () => void
  placeholder?: string
  extra?: ReactNode
  fieldClass?: string
  inputProps?: React.InputHTMLAttributes<HTMLInputElement> & { 'data-field'?: string }
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const query = recipientQuery(value).toLowerCase()
  const selected = new Set(parseAddresses(value).map(address => address.email.toLowerCase()))
  const suggestions = useMemo(() => contacts
    .filter(contact => !selected.has(contact.email.toLowerCase()))
    .filter(contact => !query || contact.name.toLowerCase().includes(query) || contact.email.toLowerCase().includes(query) ||
      contact.company?.toLowerCase().includes(query))
    .slice(0, 7), [contacts, query, value])

  return (
    <div className={cn('composer-field draft-recipient-field', fieldClass)}>
      <label>{label}</label>
      <div className="recipient-input-wrap" ref={wrapRef}>
        <input
          {...inputProps}
          value={value}
          onChange={event => {
            onChange(event.target.value)
            setOpen(true)
            setActive(0)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'ArrowDown' && suggestions.length) {
              event.preventDefault()
              setOpen(true)
              setActive(current => (current + 1) % suggestions.length)
            } else if (event.key === 'ArrowUp' && suggestions.length) {
              event.preventDefault()
              setActive(current => (current - 1 + suggestions.length) % suggestions.length)
            } else if (open && suggestions[active] && (event.key === 'Enter' || event.key === 'Tab')) {
              event.preventDefault()
              onChange(appendRecipient(value, suggestions[active]))
              setActive(0)
              if (event.key === 'Enter') setOpen(false)
            } else if (event.key === 'Escape' && open) {
              event.preventDefault()
              event.stopPropagation()
              setOpen(false)
            }
          }}
          placeholder={placeholder}
        />
        {open && suggestions.length ? (
          <div className="recipient-suggestions" role="listbox">
            {suggestions.map((contact, index) => (
              <button
                type="button"
                key={contact.email}
                role="option"
                aria-selected={index === active}
                className={cn('recipient-suggestion', index === active && 'active')}
                onMouseDown={event => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => {
                  onChange(appendRecipient(value, contact))
                  setOpen(false)
                  setActive(0)
                }}
              >
                <Avatar name={contact.name} email={contact.email} size="small" />
                <span>
                  <b>{contact.name || contact.email}</b>
                  <small>{contact.email}{contact.company ? ` · ${contact.company}` : ''}</small>
                </span>
                {contact.vip ? <Star size={12} className="vip-star" fill="currentColor" /> : null}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <button type="button" className="recipient-pick" title={t('compose.contactPickerTitle')} aria-label={t('compose.contactPickerTitle')} onClick={onPick}>
        <Users size={15} />
      </button>
      {extra}
    </div>
  )
}

export function ContactPickerModal({
  field,
  currentValue,
  contacts,
  onClose,
  onConfirm
}: {
  field: 'to' | 'cc' | 'bcc'
  currentValue: string
  contacts: Contact[]
  onClose: () => void
  onConfirm: (nextValue: string) => void
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const existing = new Set(parseAddresses(currentValue).map(item => item.email.toLowerCase()))
  const filtered = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return contacts
      .map((contact, index) => {
        const haystack = `${contact.name.toLowerCase()} ${contact.email.toLowerCase()} ${contact.company?.toLowerCase() || ''}`
        if (tokens.some(token => !haystack.includes(token))) return null
        const exact = tokens.length > 0 && tokens.every(token => token === contact.name.toLowerCase() || token === contact.email.toLowerCase())
        return { contact, index, score: exact ? 0 : contact.vip ? 1 : 2 }
      })
      .filter((item): item is { contact: Contact; index: number; score: number } => Boolean(item))
      .sort((a, b) => a.score - b.score || a.index - b.index)
      .map(item => item.contact)
  }, [contacts, query])

  const toggle = (email: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(email)) next.delete(email)
      else next.add(email)
      return next
    })
  }

  const commit = () => {
    let next = currentValue
    for (const email of selected) {
      const contact = contacts.find(item => item.email.toLowerCase() === email)
      if (contact) next = appendRecipient(next, contact)
    }
    onConfirm(next)
    onClose()
  }

  const label = field === 'to' ? t('compose.picker.to') : field === 'cc' ? t('compose.picker.cc') : t('compose.picker.bcc')

  return (
    <div className="contact-picker-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
      <div className="contact-picker draft-contact-picker" role="dialog" aria-modal="true" aria-label={t('compose.picker.title')}
        onMouseDown={event => event.stopPropagation()}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            setActive(prev => Math.min(Math.max(0, filtered.length - 1), prev + 1))
          } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            setActive(prev => Math.max(0, prev - 1))
          } else if (event.key === 'Enter' && !(event.target as HTMLElement).closest('button')) {
            event.preventDefault()
            if (event.ctrlKey || event.metaKey) {
              if (selected.size) commit()
            } else {
              const contact = filtered[active]
              const email = contact?.email.toLowerCase()
              if (email && !existing.has(email)) {
                toggle(email)
                searchRef.current?.focus()
              }
            }
          }
        }}>
        <div className="contact-picker-head">
          <b>{t('compose.picker.title')}</b>
          <span className="contact-picker-field-tag">{label}</span>
          <span className="spacer" />
          <button type="button" className="icon-button" aria-label={t('compose.picker.cancel')} onClick={onClose}><X size={15} /></button>
        </div>
        <div className="contact-picker-search">
          <Search size={15} />
          <input ref={searchRef} autoFocus value={query}
            onChange={event => { setQuery(event.target.value); setActive(0) }}
            placeholder={t('compose.picker.search')} />
        </div>
        <div className="contact-picker-meta">
          <span>{t('compose.picker.scope')}</span>
          <span className="contact-picker-meta-right">{t('compose.picker.results', { count: filtered.length })}</span>
        </div>
        <div className="contact-picker-list" role="listbox" aria-multiselectable="true" ref={listRef}>
          {filtered.length === 0 ? <div className="contact-picker-empty">
            <Search size={22} /><b>{t('compose.picker.empty')}</b><span>{t('compose.picker.emptyHint')}</span>
          </div> : null}
          {filtered.map((contact, index) => {
            const email = contact.email.toLowerCase()
            const already = existing.has(email)
            const checked = selected.has(email)
            return <button type="button" key={contact.email} role="option" tabIndex={-1}
              aria-selected={checked || already} disabled={already}
              className={cn('contact-pick-row', (checked || already) && 'selected', already && 'already-added', index === active && 'active')}
              onMouseEnter={() => setActive(index)}
              onClick={() => { toggle(email); searchRef.current?.focus() }}>
              <Avatar name={contact.name} email={contact.email} size="small" />
              <span className="meta">
                <b>{contact.name || contact.email}</b>
                <small>{contact.email}{contact.company ? ` · ${contact.company}` : ''}</small>
              </span>
              {contact.vip ? <Star size={12} className="vip-star" fill="currentColor" /> : null}
              <span className={cn('tick', (checked || already) && 'checked')}>{(checked || already) ? <Check size={13} /> : null}</span>
            </button>
          })}
        </div>
        <div className="contact-picker-foot">
          <span className="contact-picker-keyboard">{t('compose.picker.keyboardHint')}</span>
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>{t('compose.picker.cancel')}</button>
          <button type="button" className="btn primary" disabled={!selected.size} onClick={commit}>
            {t('compose.picker.addCount', { count: selected.size })}
          </button>
        </div>
      </div>
    </div>
  )
}


