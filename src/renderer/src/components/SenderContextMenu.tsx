import { Copy, Search, SquarePen, UserPlus, Users } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../store'

export interface SenderMenuTarget {
  x: number
  y: number
  name: string
  email: string
  accountId: string
}

export function SenderContextMenu({ target, onClose }: { target: SenderMenuTarget; onClose: () => void }) {
  const { t } = useTranslation()
  const menu = useRef<HTMLDivElement>(null)
  const toast = useApp(state => state.toast)
  const openComposer = useApp(state => state.openComposer)
  const setScope = useApp(state => state.setScope)
  const email = target.email.trim()
  const name = target.name.trim() || email.split('@')[0]

  useEffect(() => {
    const outside = (event: MouseEvent) => {
      if (menu.current && !menu.current.contains(event.target as Node)) onClose()
    }
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
      const items = [...(menu.current?.querySelectorAll<HTMLButtonElement>('.context-item') ?? [])]
      if (!items.length) return
      event.preventDefault()
      const current = items.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? (current + 1 + items.length) % items.length
          : (current - 1 + items.length) % items.length
      items[next]?.focus()
    }
    const timer = window.setTimeout(() => document.addEventListener('mousedown', outside), 0)
    window.addEventListener('keydown', keys)
    menu.current?.querySelector<HTMLButtonElement>('.context-item')?.focus()
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('mousedown', outside)
      window.removeEventListener('keydown', keys)
    }
  }, [onClose])

  const copy = async (value: string, message: string) => {
    try {
      await navigator.clipboard.writeText(value)
      toast('success', message)
    } catch (error) {
      toast('error', String(error))
    }
  }

  const saveContact = async () => {
    const contacts = await window.onemail.listContacts()
    const existing = contacts.find(contact => contact.email.toLowerCase() === email.toLowerCase())
    await window.onemail.saveContact({
      ...existing,
      id: existing?.id ?? crypto.randomUUID(),
      name: existing?.name || name,
      email,
      vip: existing?.vip ?? false,
      blocked: existing?.blocked ?? false,
      messageCount: existing?.messageCount ?? 0,
      accountIds: existing?.accountIds ?? [target.accountId]
    })
    toast('success', t('mail.senderMenu.contactSaved'))
  }

  const item = (label: string, icon: React.ReactNode, action: () => void | Promise<void>) => (
    <button type="button" className="context-item" onClick={() => { onClose(); void Promise.resolve(action()).catch(error => toast('error', String(error))) }}>
      {icon}<span>{label}</span>
    </button>
  )

  return <div className="context-menu sender-context-menu" ref={menu}
    role="menu" aria-label={t('mail.senderMenu.label', { name })} style={{ left: Math.min(target.x, window.innerWidth - 276), top: Math.min(target.y, window.innerHeight - 244) }}>
    {item(t('mail.senderMenu.copyEmail'), <Copy size={14}/>, () => copy(email, t('mail.senderMenu.emailCopied')))}
    {item(t('mail.senderMenu.copyAddress'), <Copy size={14}/>, () => copy(target.name.trim() ? `${target.name.trim()} <${email}>` : email, t('mail.senderMenu.addressCopied')))}
    <div className="context-sep" />
    {item(t('mail.senderMenu.saveContact'), <UserPlus size={14}/>, saveContact)}
    <div className="context-sep" />
    {item(t('mail.senderMenu.compose'), <SquarePen size={14}/>, () => openComposer({ mode: 'new', accountId: target.accountId, to: [{ name, email }] }))}
    {item(t('mail.senderMenu.viewMail'), <Users size={14}/>, () => setScope({ kind: 'search', text: email, query: { text: '', person: email } }))}
    {item(t('mail.senderMenu.searchMail'), <Search size={14}/>, () => setScope({ kind: 'search', text: name, query: { text: name } }))}
  </div>
}
