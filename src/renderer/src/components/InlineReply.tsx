import {
  useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent,
  type ReactNode
} from 'react'
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Baseline, Bold, Check, Clock3, Feather, FileText, Forward,
  Highlighter, IndentDecrease, IndentIncrease, Italic, List, ListOrdered, Maximize2, Minimize2,
  Languages, Paperclip, PenLine, Plus, Redo2, RemoveFormatting, Reply, ReplyAll, Send, Smile, Star, Strikethrough,
  Trash2, Underline, Undo2, UserRoundPlus, Users, X
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type {
  Address, Contact, Draft, DraftAttachment, MailBodyStyle, MessageDetail, MessageSummary
} from '../../../shared/types'
import { useApp } from '../store'
import { deliveryWarnings, replyDraft, report, submitMessage } from '../mailActions'
import { addressLine, cn, escapeHtml, formatBytes, parseAddresses } from '../utils'
import {
  composeEmailBodyHtml, DEFAULT_EMAIL_BODY_STYLE as DEFAULT_BODY_STYLE, EMAIL_BODY_FONTS as BODY_FONTS, unwrapEmailBodyHtml
} from '../emailBody'
import { FollowUpOptions } from './FollowUpOptions'
import { useWriting } from './WritingTools'
import { Avatar } from './Avatar'
import gemini from '../assets/ai/gemini.svg'

const FONT_OPTIONS = [
  ['Microsoft YaHei', '微软雅黑'],
  ['DengXian', '等线'],
  ['SimSun', '宋体'],
  ['KaiTi', '楷体'],
  ['Arial', 'Arial'],
  ['Calibri', 'Calibri'],
  ['Georgia', 'Georgia'],
  ['Times New Roman', 'Times New Roman'],
  ['Consolas', 'Consolas']
] as const

const FONT_SIZES = [10, 11, 12, 14, 16, 18, 20, 24, 28, 32]
const TEXT_COLORS = ['#111827', '#374151', '#dc2626', '#ea580c', '#d97706', '#16a34a', '#2563eb', '#7c3aed', '#db2777', '#ffffff']
const HIGHLIGHT_COLORS = ['transparent', '#fef08a', '#bbf7d0', '#bfdbfe', '#fbcfe8', '#fed7aa', '#e9d5ff']
const VALID_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const REPLY_TAB = '    '

type ReplySlashAction = 'reply' | 'rewrite' | 'translate'

interface ReplySlashState {
  query: string
  range: Range
  left: number
  top: number
}

interface ReplySlashOption {
  id: string
  label: string
  description: string
  icon: ReactNode
  action: ReplySlashAction
  instruction?: string
  language?: string
  badge?: string
}

function plainTextFragment(text: string): string {
  return escapeHtml(text).replace(/\n/g, '<br>')
}

function composeReplyHtml(fragment: string, plainText: string, style: MailBodyStyle): string {
  const content = fragment.trim() ? fragment : plainTextFragment(plainText)
  return composeEmailBodyHtml(content || '<br>', style, 'reply')
}

function unwrapReplyBodyHtml(html: string): string {
  return unwrapEmailBodyHtml(html)
}

function editorPlainText(node: HTMLElement | null): string {
  return (node?.innerText || '').replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trimEnd()
}

function sameAddressList(left: Address[], right: Address[]): boolean {
  return left.map(item => item.email.trim().toLowerCase()).join('|') === right.map(item => item.email.trim().toLowerCase()).join('|')
}

function mergeAddresses(primary: Address[], extra: Address[]): Address[] {
  const seen = new Set<string>()
  const result: Address[] = []
  for (const item of [...primary, ...extra]) {
    const key = item.email.trim().toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    result.push(item)
  }
  return result
}

function displayAddress(address: Address): string {
  return address.name?.trim() && address.name !== address.email ? address.name : address.email
}

function ReplyRecipientField({
  field,
  label,
  addresses,
  query,
  onQueryChange,
  onAdd,
  onRemove,
  contacts,
  placeholder,
  readOnly
}: {
  field: 'to' | 'cc' | 'bcc'
  label: string
  addresses: Address[]
  query: string
  onQueryChange: (value: string) => void
  onAdd: (addresses: Address[]) => void
  onRemove: (index: number) => void
  contacts: Contact[]
  placeholder?: string
  readOnly?: boolean
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [navigated, setNavigated] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const selected = new Set(addresses.map(address => address.email.toLowerCase()))
  const needle = query.trim().toLowerCase()
  const suggestions = readOnly ? [] : contacts
    .filter(contact => !selected.has(contact.email.toLowerCase()))
    .filter(contact => !needle || contact.name.toLowerCase().includes(needle) ||
      contact.email.toLowerCase().includes(needle) || contact.company?.toLowerCase().includes(needle))
    .slice(0, 8)
  const directCandidate = !readOnly && needle
    ? parseAddresses(query).find(address => VALID_EMAIL.test(address.email.trim()) &&
      !selected.has(address.email.toLowerCase()))
    : undefined
  const optionCount = suggestions.length + (directCandidate ? 1 : 0)

  useEffect(() => {
    if (activeIndex >= optionCount) setActiveIndex(Math.max(0, optionCount - 1))
  }, [activeIndex, optionCount])

  const commit = (value = query) => {
    const parsed = parseAddresses(value).filter(address => VALID_EMAIL.test(address.email.trim()))
    if (parsed.length) onAdd(parsed)
    if (parsed.length && value === query) onQueryChange('')
    setNavigated(false)
  }

  const choose = (contact: Contact) => {
    onAdd([{ name: contact.name && contact.name !== contact.email ? contact.name : '', email: contact.email }])
    onQueryChange('')
    setActiveIndex(0)
    setNavigated(false)
    setOpen(true)
    window.requestAnimationFrame(() => inputRef.current?.focus())
  }

  return <div className="reply-address-field" data-field={field} ref={wrapRef}>
    <label>{label}</label>
    <div className="reply-address-control">
      <div className="reply-recipient-chips" onClick={() => { if (!readOnly) inputRef.current?.focus() }}>
        {addresses.map((address, index) => <span className="reply-recipient-chip" key={`${address.email}-${index}`} title={addressLine(address)}>
          <Avatar name={address.name || address.email} email={address.email} size="small" />
          <span className="reply-recipient-chip-copy">
            <b>{displayAddress(address)}</b>
            {address.name && address.name !== address.email ? <small>{address.email}</small> : null}
          </span>
          {!readOnly && <button type="button" aria-label={t('mail.reply.removeRecipient', { recipient: address.email })}
            onClick={event => { event.stopPropagation(); onRemove(index) }}>
            <X size={12} />
          </button>}
        </span>)}
        {readOnly && !addresses.length && <span className="reply-empty-address">{t('mail.reply.noRecipients')}</span>}
        {!readOnly && <input
          ref={inputRef}
          value={query}
          aria-label={label}
          placeholder={addresses.length ? '' : placeholder}
          onChange={event => {
            const value = event.target.value
            const separator = Math.max(value.lastIndexOf(','), value.lastIndexOf(';'))
            if (separator >= 0) {
              commit(value.slice(0, separator))
              onQueryChange(value.slice(separator + 1).trimStart())
            } else {
              onQueryChange(value)
            }
            setActiveIndex(0)
            setNavigated(false)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            window.setTimeout(() => {
              if (document.activeElement !== inputRef.current) setOpen(false)
            }, 80)
            commit()
          }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Escape' && open) {
              event.preventDefault()
              event.stopPropagation()
              setOpen(false)
            } else if (event.key === 'ArrowDown' && optionCount) {
              event.preventDefault()
              setOpen(true)
              setNavigated(true)
              setActiveIndex(index => (navigated ? index + 1 : 0) % optionCount)
            } else if (event.key === 'ArrowUp' && optionCount) {
              event.preventDefault()
              setOpen(true)
              setNavigated(true)
              setActiveIndex(index => (navigated ? (index - 1 + optionCount) % optionCount : optionCount - 1))
            } else if ((event.key === 'Enter' || event.key === 'Tab') && (query.trim() || navigated) && optionCount) {
              event.preventDefault()
              const index = Math.min(activeIndex, optionCount - 1)
              if (index < suggestions.length) choose(suggestions[index])
              else if (directCandidate) commit(query)
            } else if (event.key === 'Backspace' && !query && addresses.length) {
              onRemove(addresses.length - 1)
            }
          }}
        />}
      </div>
      {!readOnly && <button type="button" className="reply-contact-button" title={t('mail.reply.recipientPickerTitle', { field: label })}
        aria-label={t('mail.reply.recipientPickerTitle', { field: label })}
        onMouseDown={event => event.preventDefault()}
        onClick={() => {
          setOpen(true)
          setNavigated(false)
          setActiveIndex(0)
          window.requestAnimationFrame(() => inputRef.current?.focus())
        }}>
        <UserRoundPlus size={15} />
      </button>}
    </div>
    {open && !readOnly ? <div className="recipient-suggestions reply-recipient-popover" role="listbox"
      aria-label={t('mail.reply.recipientPickerTitle', { field: label })}>
      <div className="reply-recipient-popover-head">
        <span className="reply-recipient-popover-icon"><Users size={14} /></span>
        <span>
          <b>{t('mail.reply.recipientPickerTitle', { field: label })}</b>
          <small>{t('mail.reply.recipientPickerHint')}</small>
        </span>
        <em>{t('mail.reply.recipientPickerCount', { count: suggestions.length })}</em>
      </div>
      <div className="reply-recipient-options">
        {suggestions.map((contact, index) => <button
          type="button"
          key={contact.email}
          role="option"
          aria-selected={index === activeIndex}
          className={`recipient-suggestion reply-recipient-option${index === activeIndex ? ' active' : ''}`}
          onMouseEnter={() => { setActiveIndex(index); setNavigated(true) }}
          onMouseDown={event => event.preventDefault()}
          onClick={() => choose(contact)}
        >
          <Avatar name={contact.name || contact.email} email={contact.email} size="small" />
          <span className="reply-recipient-option-copy">
            <b>{contact.name || contact.email}{contact.vip ? <Star size={11} fill="currentColor" /> : null}</b>
            <small>{contact.email}{contact.company ? ` · ${contact.company}` : ''}</small>
          </span>
          {index === activeIndex && navigated ? <kbd>↵</kbd> : null}
        </button>)}
        {directCandidate ? <button
          type="button"
          role="option"
          aria-selected={activeIndex === suggestions.length}
          className={`reply-recipient-direct${activeIndex === suggestions.length ? ' active' : ''}`}
          onMouseEnter={() => { setActiveIndex(suggestions.length); setNavigated(true) }}
          onMouseDown={event => event.preventDefault()}
          onClick={() => commit(query)}
        >
          <span className="reply-recipient-direct-icon"><Plus size={14} /></span>
          <span>
            <b>{t('mail.reply.recipientPickerDirect')}</b>
            <small>{directCandidate.email}</small>
          </span>
        </button> : null}
        {!suggestions.length && !directCandidate ? <div className="reply-recipient-empty">
          <UserRoundPlus size={20} /><span>{t('mail.reply.recipientPickerEmpty')}</span>
        </div> : null}
      </div>
      <div className="reply-recipient-popover-foot">{t('mail.reply.recipientPickerFooter')}</div>
    </div> : null}
  </div>
}

export function InlineReply({ message, onForward }: { message: MessageDetail; onForward: () => void }) {
  const openAssistantWithMail = useApp(state => state.openAssistantWithMail)
  const { t, i18n } = useTranslation()
  const settings = useApp(state => state.settings)
  const accounts = useApp(state => state.accounts)
  const account = accounts.find(item => item.id === message.accountId)
  const editing = useApp(state => state.replyId === message.id)
  const replyMode = useApp(state => state.replyMode === 'replyAll' ? 'replyAll' : 'reply')
  const replyModeRef = useRef<'reply' | 'replyAll'>(replyMode)
  replyModeRef.current = replyMode
  const composer = useApp(state => state.composer)
  const { openComposer, toast } = useApp.getState()
  const [draft, setDraft] = useState<Draft>()
  const [text, setText] = useState('')
  const [toAddresses, setToAddresses] = useState<Address[]>([])
  const [ccAddresses, setCcAddresses] = useState<Address[]>([])
  const [bccAddresses, setBccAddresses] = useState<Address[]>([])
  const [showBcc, setShowBcc] = useState(false)
  const [toQuery, setToQuery] = useState('')
  const [ccQuery, setCcQuery] = useState('')
  const [bccQuery, setBccQuery] = useState('')
  const [subjectText, setSubjectText] = useState('')
  const [bodyStyle, setBodyStyle] = useState<MailBodyStyle>(DEFAULT_BODY_STYLE)
  const [formatMenu, setFormatMenu] = useState<'color' | 'highlight' | null>(null)
  const [slash, setSlash] = useState<ReplySlashState | null>(null)
  const slashSelected = useRef<{ text: string; before: string } | null>(null)
  const [sending, setSending] = useState(false)
  const [followUpDays, setFollowUpDays] = useState(0)
  const [followUpAt, setFollowUpAt] = useState<number | undefined>()
  const [keepTask, setKeepTask] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const [original, setOriginal] = useState<string>()
  const [attachments, setAttachments] = useState<DraftAttachment[]>([])
  const [savedContacts, setSavedContacts] = useState<Contact[]>([])
  const [contactMessages, setContactMessages] = useState<MessageSummary[]>([])
  const [editorRevision, setEditorRevision] = useState(0)
  const [replyWidth, setReplyWidth] = useState<number | undefined>(() => {
    try {
      const saved = Number(localStorage.getItem('onemail.reply.width'))
      return Number.isFinite(saved) && saved > 0 ? saved : undefined
    } catch { return undefined }
  })
  const replyRef = useRef<HTMLElement>(null)
  const replyWidthRef = useRef(replyWidth)
  const editorStageRef = useRef<HTMLDivElement>(null)
  const editor = useRef<HTMLDivElement>(null)
  const formatBarRef = useRef<HTMLDivElement>(null)
  const savedSelection = useRef<Range | null>(null)
  const dirty = useRef(false)
  const latest = useRef<Draft | undefined>(undefined)
  const pending = useRef(Promise.resolve())
  const { request, busy, cancel } = useWriting(message.accountId)
  const reply = replyDraft(message, replyMode, '')
  const singleReply = replyDraft(message, 'reply', '')
  const defaultStyle = (): MailBodyStyle => ({
    ...DEFAULT_BODY_STYLE,
    fontSize: settings?.reading.textSize || DEFAULT_BODY_STYLE.fontSize
  })

  useEffect(() => {
    if (!editing) return
    let active = true
    void Promise.all([
      window.onemail.listContacts(),
      window.onemail.listMessages({ limit: -1, newestFirst: true })
    ]).then(([contacts, messages]) => {
      if (!active) return
      setSavedContacts(contacts)
      setContactMessages(messages)
    }).catch(() => {})
    return () => { active = false }
  }, [editing, message.accountId])

  const contactOptions = useMemo(() => {
    const own = new Set(accounts.flatMap(item => [item.email, ...item.aliases]).map(email => email.toLowerCase()))
    const map = new Map<string, Contact>()
    for (const mail of contactMessages) {
      const fromOwn = own.has((mail.from?.email || '').trim().toLowerCase())
      const people = fromOwn ? [...(mail.to || []), ...(mail.cc || [])] : [mail.from]
      const unique = new Map<string, typeof mail.from>()
      for (const person of people) {
        const address = person?.email?.trim()
        if (address) unique.set(address.toLowerCase(), person)
      }
      for (const [key, person] of unique) {
        const email = person.email.trim()
        if (own.has(key)) continue
        const existing = map.get(key)
        if (!existing) {
          map.set(key, {
            id: `mail:${key}`, name: person.name || email, email, vip: false, blocked: false,
            messageCount: 1, lastSeenAt: mail.date
          })
        } else {
          existing.messageCount += 1
          if (mail.date > (existing.lastSeenAt ?? 0)) {
            existing.lastSeenAt = mail.date
            if (person.name) existing.name = person.name
          }
        }
      }
    }
    for (const contact of savedContacts) {
      const key = contact.email.toLowerCase()
      if (own.has(key) || contact.blocked) continue
      const existing = map.get(key)
      if (existing) {
        existing.id = contact.id
        existing.name = contact.name || existing.name
        existing.vip = contact.vip
        existing.messageCount = Math.max(existing.messageCount, contact.messageCount)
        existing.company = contact.company ?? existing.company
        existing.notes = contact.notes ?? existing.notes
        if (!existing.lastSeenAt) existing.lastSeenAt = contact.lastSeenAt
      } else {
        map.set(key, { ...contact })
      }
    }
    return [...map.values()].sort((left, right) =>
      (right.lastSeenAt ?? 0) - (left.lastSeenAt ?? 0) || left.name.localeCompare(right.name, 'zh-CN')
    )
  }, [accounts, contactMessages, savedContacts])

  useLayoutEffect(() => {
    if (!editing) return
    const aside = replyRef.current
    const pane = aside?.parentElement
    if (!aside || !pane) return
    const apply = (preferred: number) => {
      const maximum = Math.max(360, pane.clientWidth - 440)
      const next = Math.max(360, Math.min(preferred, maximum))
      pane.style.setProperty('--reply-width', `${next}px`)
      replyWidthRef.current = next
      setReplyWidth(next)
    }
    apply(replyWidthRef.current ?? Math.round(pane.clientWidth * 0.49))
    const onResize = () => apply(replyWidthRef.current ?? Math.round(pane.clientWidth * 0.49))
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      pane.style.removeProperty('--reply-width')
    }
  }, [editing])

  const startReplyResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    const aside = replyRef.current
    const pane = aside?.parentElement
    if (!aside || !pane) return
    const startX = event.clientX
    const startWidth = aside.getBoundingClientRect().width
    const maximum = Math.max(360, pane.clientWidth - 440)
    const move = (moveEvent: PointerEvent) => {
      const next = Math.max(360, Math.min(maximum, startWidth + startX - moveEvent.clientX))
      pane.style.setProperty('--reply-width', `${next}px`)
      replyWidthRef.current = next
      setReplyWidth(next)
    }
    const finish = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      document.body.classList.remove('resizing-columns')
      localStorage.setItem('onemail.reply.width', String(replyWidthRef.current || startWidth))
    }
    document.body.classList.add('resizing-columns')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish, { once: true })
    window.addEventListener('pointercancel', finish, { once: true })
  }

  const nudgeReplyWidth = (delta: number) => {
    const aside = replyRef.current
    const pane = aside?.parentElement
    if (!aside || !pane) return
    const maximum = Math.max(360, pane.clientWidth - 440)
    const next = Math.max(360, Math.min(maximum, (replyWidthRef.current ?? aside.getBoundingClientRect().width) + delta))
    pane.style.setProperty('--reply-width', `${next}px`)
    replyWidthRef.current = next
    setReplyWidth(next)
    localStorage.setItem('onemail.reply.width', String(next))
  }

  const makeDraft = (body: string, mode: 'reply' | 'replyAll' = replyModeRef.current): Draft => {
    const base = replyDraft(message, mode, body)
    return {
      attachments: [],
      references: [],
      ...base,
      to: [...toAddresses],
      cc: [...ccAddresses],
      bcc: [...bccAddresses],
      subject: subjectText,
      text: body,
      html: composeReplyHtml(plainTextFragment(body), body, bodyStyle),
      bodyStyle,
      id: latest.current?.id || draft?.id || crypto.randomUUID(),
      accountId: message.accountId,
      mode,
      updatedAt: Date.now()
    }
  }

  const finish = () => {
    setOriginal(undefined)
    setFormatMenu(null)
    setSlash(null)
    slashSelected.current = null
    if (useApp.getState().replyId === message.id) useApp.setState({ replyId: '', replyMode: 'reply' })
  }

  function save() {
    const payload = latest.current
    if (!dirty.current || !payload) return pending.current
    dirty.current = false
    setSaving(true)
    pending.current = pending.current.then(async () => {
      const defaults = payload.mode === 'replyAll' ? replyDraft(message, 'replyAll', '') : singleReply
      const empty = !payload.text.trim() && !payload.attachments.length &&
        sameAddressList(payload.to, defaults.to ?? []) && sameAddressList(payload.cc, defaults.cc ?? []) &&
        sameAddressList(payload.bcc, []) &&
        payload.subject === (defaults.subject || '')
      if (empty) await window.onemail.deleteDraft(payload.id)
      else await window.onemail.saveDraft(payload)
      if (latest.current === payload) setDraft(empty ? undefined : payload)
    }).catch(error => {
      if (latest.current === payload) dirty.current = true
      report(error)
    }).finally(() => {
      if (latest.current === payload) setSaving(false)
    })
    return pending.current
  }

  function patchDraft(patch: Partial<Draft>) {
    latest.current = { ...(latest.current ?? makeDraft(text)), ...patch, updatedAt: Date.now() }
    dirty.current = true
  }

  function syncEditorDraft() {
    const node = editor.current
    if (!node) return
    const plain = editorPlainText(node)
    const next = {
      ...(latest.current ?? makeDraft(plain)),
      text: plain,
      html: composeReplyHtml(node.innerHTML, plain, bodyStyle),
      bodyStyle,
      updatedAt: Date.now()
    }
    latest.current = next
    dirty.current = true
    setText(plain)
    setEditorRevision(value => value + 1)
    setOriginal(undefined)
  }

  function updateFiles(files: DraftAttachment[]) {
    patchDraft({ attachments: files })
    setAttachments(files)
  }

  async function attach() {
    try {
      const chosen = await window.onemail.pickAttachments()
      if (chosen.length && useApp.getState().replyId === message.id) {
        updateFiles([...(latest.current?.attachments ?? attachments), ...chosen])
      }
    } catch (error) {
      report(error)
    }
  }

  async function openAttachment(attachment: DraftAttachment) {
    if (!attachment.path) return
    try {
      const error = await window.onemail.openPath(attachment.path)
      if (error) toast('error', t('compose.attach.openFailed', { error }))
    } catch (error) {
      report(error)
    }
  }

  function write(body: string) {
    const next = {
      ...(latest.current || makeDraft(body)),
      text: body,
      html: composeReplyHtml(plainTextFragment(body), body, bodyStyle),
      bodyStyle,
      updatedAt: Date.now()
    }
    latest.current = next
    dirty.current = true
    setText(body)
    setOriginal(undefined)
    if (editor.current) editor.current.innerHTML = plainTextFragment(body)
  }

  function updateAddresses(field: 'to' | 'cc' | 'bcc', next: Address[]) {
    if (field === 'to') setToAddresses(next)
    else if (field === 'cc') setCcAddresses(next)
    else setBccAddresses(next)
    patchDraft({ [field]: next })
  }

  function addRecipients(field: 'to' | 'cc' | 'bcc', incoming: Address[]) {
    const current = field === 'to' ? toAddresses : field === 'cc' ? ccAddresses : bccAddresses
    const next = [...current]
    for (const item of incoming) {
      const email = item.email.trim()
      if (!VALID_EMAIL.test(email) || next.some(address => address.email.toLowerCase() === email.toLowerCase())) continue
      next.push({ name: item.name?.trim() || '', email })
    }
    if (next.length !== current.length) updateAddresses(field, next)
  }

  function removeRecipient(field: 'to' | 'cc' | 'bcc', index: number) {
    const current = field === 'to' ? toAddresses : field === 'cc' ? ccAddresses : bccAddresses
    updateAddresses(field, current.filter((_, itemIndex) => itemIndex !== index))
  }

  function changeSubject(value: string) {
    setSubjectText(value)
    patchDraft({ subject: value })
  }

  function changeBodyStyle(patch: Partial<MailBodyStyle>) {
    const next = { ...bodyStyle, ...patch }
    setBodyStyle(next)
    const fragment = editor.current?.innerHTML || unwrapReplyBodyHtml(latest.current?.html || '') || plainTextFragment(text)
    if (latest.current || text.trim()) patchDraft({ bodyStyle: next, html: composeReplyHtml(fragment, text, next) })
  }

  const saveEditorSelection = () => {
    const selection = window.getSelection()
    if (!selection?.rangeCount || !editor.current) return
    const range = selection.getRangeAt(0)
    if (editor.current.contains(range.commonAncestorContainer)) savedSelection.current = range.cloneRange()
  }

  const restoreEditorSelection = () => {
    const node = editor.current
    if (!node) return
    node.focus()
    const range = savedSelection.current
    if (!range || !node.contains(range.commonAncestorContainer)) return
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  }

  const exec = (command: string, value?: string) => {
    if (!editor.current) return
    saveEditorSelection()
    restoreEditorSelection()
    if (!['undo', 'redo', 'insertText'].includes(command)) document.execCommand('styleWithCSS', false, 'true')
    document.execCommand(command, false, value)
    saveEditorSelection()
    syncEditorDraft()
  }

  const applyFontSize = (size: number) => {
    if (!editor.current) return
    saveEditorSelection()
    restoreEditorSelection()
    document.execCommand('styleWithCSS', false, 'false')
    document.execCommand('fontSize', false, '7')
    editor.current.querySelectorAll('font[size="7"]').forEach(font => {
      const span = document.createElement('span')
      span.style.fontSize = `${size}px`
      while (font.firstChild) span.appendChild(font.firstChild)
      font.replaceWith(span)
    })
    saveEditorSelection()
    syncEditorDraft()
  }

  const clearFormatting = () => {
    if (!editor.current) return
    saveEditorSelection()
    restoreEditorSelection()
    editor.current.focus()
    document.execCommand('removeFormat')
    document.execCommand('formatBlock', false, 'p')
    document.execCommand('unlink')
    saveEditorSelection()
    syncEditorDraft()
  }

  useEffect(() => {
    if (!editing || !loaded || !editor.current) return
    const source = latest.current?.html || composeReplyHtml('', text, bodyStyle)
    editor.current.innerHTML = unwrapReplyBodyHtml(source)
    const frame = window.requestAnimationFrame(() => {
      const node = editor.current
      if (!node) return
      node.focus()
      const selection = window.getSelection()
      const range = document.createRange()
      range.selectNodeContents(node)
      range.collapse(false)
      selection?.removeAllRanges()
      selection?.addRange(range)
      savedSelection.current = range.cloneRange()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [editing, loaded])

  useEffect(() => {
    if (!editing || !loaded) return
    const current = latest.current
    const switchedToAll = replyMode === 'replyAll' && current?.mode !== 'replyAll'
    const switchedToSingle = replyMode === 'reply' && current?.mode === 'replyAll'
    if (!switchedToAll && !switchedToSingle) return
    const toKey = (list: Address[]) => list.map(item => item.email.toLowerCase()).sort().join(',')
    const prevDefault = switchedToAll ? singleReply : replyDraft(message, 'replyAll', '')
    const nextDefault = switchedToAll ? replyDraft(message, 'replyAll', '') : singleReply
    const toChanged = toKey(current?.to ?? []) !== toKey(prevDefault.to ?? [])
    const ccChanged = toKey(current?.cc ?? []) !== toKey(prevDefault.cc ?? [])
    const nextTo = toChanged ? mergeAddresses(nextDefault.to ?? [], current?.to ?? []) : nextDefault.to ?? []
    const nextCc = switchedToAll ? nextDefault.cc ?? [] : ccChanged ? current?.cc ?? [] : []
    setToAddresses(nextTo)
    setCcAddresses(nextCc)
    const next: Draft = current
      ? { ...current, mode: replyMode, to: nextTo, cc: nextCc, updatedAt: Date.now() }
      : makeDraft(editorPlainText(editor.current), replyMode)
    next.to = nextTo
    next.cc = nextCc
    latest.current = next
    const hasBody = Boolean(next.text.trim() || next.attachments.length)
    if (hasBody) dirty.current = true
    else dirty.current = false
    setDraft(hasBody ? next : undefined)
  }, [editing, loaded, replyMode])

  useEffect(() => {
    const onSelectionChange = () => saveEditorSelection()
    document.addEventListener('selectionchange', onSelectionChange)
    return () => document.removeEventListener('selectionchange', onSelectionChange)
  }, [])

  useEffect(() => {
    if (composer) return
    setLoaded(false)
    let active = true
    void window.onemail.listDrafts().then(items => {
      if (!active || dirty.current) return
      const found = items.find(item => item.sourceId === message.id && (item.mode === 'reply' || item.mode === 'replyAll') && item.accountId === message.accountId)
      setDraft(found)
      latest.current = found
      setText(found?.text || '')
      setAttachments(found?.attachments ?? [])
      const initialMode = useApp.getState().replyMode === 'replyAll' ? 'replyAll' : 'reply'
      const initialDefaults = replyDraft(message, initialMode, '')
      setToAddresses(found?.to ?? initialDefaults.to ?? [])
      setCcAddresses(found?.cc ?? initialDefaults.cc ?? [])
      setBccAddresses(found?.bcc ?? [])
      setToQuery('')
      setCcQuery('')
      setBccQuery('')
      setShowBcc(Boolean(found?.bcc?.length))
      setSubjectText(found?.subject ?? singleReply.subject ?? '')
      setBodyStyle(found?.bodyStyle ?? defaultStyle())
      if (found?.mode === 'replyAll') {
        useApp.setState(state => state.replyId === message.id && state.replyMode !== 'replyAll' ? { replyMode: 'replyAll' } : {})
      }
    }).catch(report).finally(() => { if (active) setLoaded(true) })
    return () => { active = false }
  }, [message.id, composer])

  useEffect(() => {
    if (!editing) return
    const timer = setTimeout(save, 650)
    return () => clearTimeout(timer)
  }, [editing, text, attachments, toAddresses, ccAddresses, bccAddresses, subjectText, bodyStyle, editorRevision])

  useEffect(() => {
    if (!editing) {
      setFormatMenu(null)
      setSlash(null)
      slashSelected.current = null
      void save()
      return
    }
    if (!loaded) return
    if (draft && (draft.remoteDraftId || draft.remoteDraftUid ||
      draft.calendarReply || draft.html.includes('<blockquote') || draft.attachments.some(item => item.contentId))) {
      openComposer(draft)
      finish()
    }
  }, [editing, loaded])

  useEffect(() => {
    if (!formatMenu) return
    const close = (event: MouseEvent) => {
      if (!formatBarRef.current?.contains(event.target as Node)) setFormatMenu(null)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [formatMenu])

  useEffect(() => () => { void save() }, [])

  const detectReplySlash = (): ReplySlashState | null => {
    const node = editor.current
    const stage = editorStageRef.current
    const selection = window.getSelection()
    if (!node || !stage || !selection?.rangeCount) return null
    const range = selection.getRangeAt(0)
    if (!range.collapsed || !node.contains(range.startContainer) || range.startContainer.nodeType !== Node.TEXT_NODE) return null
    const textNode = range.startContainer as Text
    const before = textNode.textContent?.slice(0, range.startOffset) ?? ''
    const start = before.lastIndexOf('/')
    if (start < 0) return null
    const query = before.slice(start + 1)
    const previous = start > 0 ? before[start - 1] : ''
    if (query.length > 160 || query.includes('/') || query.includes('\n') || /[A-Za-z0-9:/._%+-]/.test(previous)) return null
    const trigger = document.createRange()
    trigger.setStart(textNode, start)
    trigger.setEnd(textNode, range.startOffset)
    const rect = trigger.getBoundingClientRect()
    const stageRect = stage.getBoundingClientRect()
    const width = Math.min(380, Math.max(220, stageRect.width - 24))
    const estimatedHeight = 42
    const left = Math.max(4, Math.min(rect.left - stageRect.left, stageRect.width - width - 4))
    const below = rect.bottom - stageRect.top + 8
    const above = rect.top - stageRect.top - estimatedHeight - 8
    const top = below + estimatedHeight <= stageRect.height || above < 4 ? below : above
    return { query, range: trigger, left, top }
  }

  const removeReplySlash = (state: ReplySlashState, restoreText = ''): Range => {
    const node = editor.current
    const selection = window.getSelection()
    if (!node || !selection) return document.createRange()
    node.focus()
    selection.removeAllRanges()
    selection.addRange(state.range)
    if (restoreText) document.execCommand('insertText', false, restoreText)
    else document.execCommand('delete', false)
    return selection.rangeCount ? selection.getRangeAt(0).cloneRange() : document.createRange()
  }

  const cancelReplySlash = () => {
    if (!slash) return
    removeReplySlash(slash, slashSelected.current?.text ?? '')
    slashSelected.current = null
    setSlash(null)
    saveEditorSelection()
  }

  const indentReplySelection = (outdent = false) => {
    const node = editor.current
    const selection = window.getSelection()
    if (!node || !selection?.rangeCount) return
    const range = selection.getRangeAt(0)
    if (!node.contains(range.commonAncestorContainer)) return
    if (outdent) {
      if (!range.collapsed) range.collapse(true)
      const start = range.startContainer
      if (start.nodeType !== Node.TEXT_NODE) return
      const textNode = start as Text
      const before = textNode.textContent?.slice(0, range.startOffset) ?? ''
      const whitespace = before.match(/[ \u00a0]{1,4}$/)?.[0]
      if (!whitespace) return
      const remove = document.createRange()
      remove.setStart(textNode, range.startOffset - whitespace.length)
      remove.setEnd(textNode, range.startOffset)
      selection.removeAllRanges()
      selection.addRange(remove)
      document.execCommand('delete', false)
    } else {
      if (!range.collapsed) {
        range.collapse(false)
        selection.removeAllRanges()
        selection.addRange(range)
      }
      document.execCommand('insertText', false, REPLY_TAB)
    }
    syncEditorDraft()
    saveEditorSelection()
  }

  const replySlashOptionsFor = (query: string): ReplySlashOption[] => {
    const defaultTarget = i18n.language.startsWith('zh') ? 'English' : 'Simplified Chinese'
    const commands: (ReplySlashOption & { aliases: string[] })[] = [
      {
        id: 'reply', aliases: ['ai ', '帮我回', '写回复', '起草回复'],
        label: t('mail.reply.aiReply'), description: t('mail.reply.aiReplyHint'),
        icon: <PenLine size={15} />, action: 'reply', instruction: ''
      },
      {
        id: 'polish', aliases: ['润色', '优化表达', 'polish'],
        label: t('compose.ai.slash.polish'), description: t('compose.ai.slash.polishHint'),
        icon: <Feather size={15} />, action: 'rewrite', instruction: t('compose.ai.slash.polishRule')
      },
      {
        id: 'shorter', aliases: ['精简', '更短', '缩写', 'shorten'],
        label: t('compose.ai.slash.shorter'), description: t('compose.ai.slash.shorterHint'),
        icon: <Minimize2 size={15} />, action: 'rewrite', instruction: 'Make the text noticeably shorter while keeping every fact, date and figure.'
      },
      {
        id: 'formal', aliases: ['正式', '更正式', 'formal'],
        label: t('compose.ai.slash.formal'), description: t('compose.ai.slash.formalHint'),
        icon: <Star size={15} />, action: 'rewrite', instruction: 'Make the text more formal and polite with a professional register.'
      },
      {
        id: 'natural', aliases: ['自然', '口语化', 'natural'],
        label: t('compose.ai.slash.natural'), description: t('compose.ai.slash.naturalHint'),
        icon: <Smile size={15} />, action: 'rewrite', instruction: 'Rewrite the text so it sounds natural, clear and human, without changing its meaning.'
      },
      {
        id: 'expand', aliases: ['扩写', '展开', '更详细', 'expand'],
        label: t('compose.ai.slash.expand'), description: t('compose.ai.slash.expandHint'),
        icon: <Maximize2 size={15} />, action: 'rewrite', instruction: 'Expand the text with useful, concrete detail while keeping the same intent and tone.'
      },
      {
        id: 'translate', aliases: ['翻译成', '翻译为', '翻译', '译成', '翻成', 'translate'],
        label: t('compose.ai.slash.translate'), description: t('compose.ai.slash.translateHint'),
        icon: <Languages size={15} />, action: 'translate', language: defaultTarget
      }
    ]
    const trimmed = query.trim()
    const normalized = trimmed.toLowerCase()
    if (!trimmed) return commands.filter(command => ['reply', 'polish', 'translate'].includes(command.id))
    const aliasMatch = commands
      .flatMap(command => command.aliases.map(alias => ({ command, alias })))
      .sort((left, right) => right.alias.length - left.alias.length)
      .find(({ alias }) => normalized.startsWith(alias.toLowerCase()))
    if (aliasMatch) {
      const remainder = trimmed.slice(aliasMatch.alias.length).trim()
      const command = { ...aliasMatch.command }
      if (command.action === 'reply') command.instruction = remainder || trimmed
      if (command.action === 'rewrite') {
        if (remainder) command.label = `${command.label} · ${remainder.slice(0, 24)}`
        command.instruction = remainder
          ? `${command.instruction} ${t('compose.ai.slash.extraInstruction', { instruction: remainder })}`
          : command.instruction
      }
      if (command.action === 'translate') {
        command.language = remainder.replace(/^(?:成|为|到)\s*/, '') || defaultTarget
        command.label = `${t('compose.ai.slash.translate')} → ${command.language}`
      }
      return [command]
    }
    const matching = commands
      .filter(command => command.aliases.some(alias => alias.toLowerCase().includes(normalized)))
      .map(command => ({ ...command, instruction: command.action === 'reply' ? trimmed : command.instruction }))
    matching.push({
      id: 'reply-request', aliases: [],
      label: t('compose.ai.slash.generateWith', { query: trimmed }),
      description: t('mail.reply.aiReplyHint'),
      icon: <PenLine size={15} />, action: 'reply', instruction: trimmed
    })
    return matching
  }

  const runReplySlashOption = async (option: ReplySlashOption) => {
    if (!slash || busy || !editor.current) return
    const currentSlash = slash
    const selected = slashSelected.current
    setSlash(null)
    removeReplySlash(currentSlash)
    slashSelected.current = null
    const bodyAfterCommand = editorPlainText(editor.current).trim()
    const source = selected?.text || bodyAfterCommand
    if (option.action !== 'reply' && !source.trim()) {
      toast('info', t('compose.ai.empty'))
      return
    }
    const useSelection = option.action !== 'reply' && !!selected?.text
    const before = selected?.before ?? bodyAfterCommand
    const selectedText = selected?.text ?? ''
    setOriginal(before)
    const composeBody = (value: string) => {
      if (!useSelection) return value
      const index = before.indexOf(selectedText)
      if (index < 0) return value
      return before.slice(0, index) + value + before.slice(index + selectedText.length)
    }
    let streamed = ''
    const writeStreamed = (value: string) => {
      const node = editor.current
      if (!node) return
      streamed = value
      const nextBody = composeBody(value)
      node.innerHTML = plainTextFragment(nextBody)
      node.scrollTop = node.scrollHeight
      const plain = editorPlainText(node)
      const payload = {
        ...(latest.current ?? makeDraft(plain)),
        text: plain,
        html: composeReplyHtml(node.innerHTML, plain, bodyStyle),
        bodyStyle,
        updatedAt: Date.now()
      }
      latest.current = payload
      dirty.current = true
      setText(plain)
    }
    let input: Parameters<typeof request>[0]
    if (option.action === 'reply') {
      input = { kind: 'reply', messageIds: [message.id], instruction: option.instruction ?? '' }
    } else if (option.action === 'translate') {
      input = { kind: 'translate', text: source, language: option.language }
    } else {
      input = { kind: 'rewrite', text: source, instruction: option.instruction }
    }
    const next = await request(input, writeStreamed)
    if (next) {
      if (next !== streamed) writeStreamed(next)
    } else if (!streamed.trim() && editor.current) {
      write(before)
      setOriginal(undefined)
      return
    }
    editor.current?.focus()
  }

  const handleReplyEditorKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === '/' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      const selection = window.getSelection()
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null
      slashSelected.current = range && !range.collapsed && event.currentTarget.contains(range.commonAncestorContainer)
        ? { text: range.toString(), before: text }
        : null
    }
    if (slash) {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        cancelReplySlash()
        return
      }
      if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault()
        if (!slash.query.trim()) return
        const option = replySlashOptionsFor(slash.query)[0]
        if (option) void runReplySlashOption(option)
        return
      }
    }
    if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      if (!busy) {
        event.preventDefault()
        indentReplySelection(event.shiftKey)
      }
      return
    }
    if (event.ctrlKey && event.key === 'Enter' && text.trim() && !busy && !slash) {
      event.preventDefault()
      void send()
    }
  }

  const handleReplyEditorInput = (event?: React.FormEvent<HTMLDivElement>) => {
    if ((event?.nativeEvent as InputEvent | undefined)?.isComposing) return
    if (slash) {
      const next = detectReplySlash()
      if (!next) {
        setSlash(null)
        slashSelected.current = null
      } else {
        setSlash(next)
      }
    } else {
      const next = detectReplySlash()
      if (next) setSlash(next)
    }
    syncEditorDraft()
  }

  const openSlashFromHint = () => {
    const node = editor.current
    if (!node || sending || busy) return
    node.focus()
    const selection = window.getSelection()
    const range = document.createRange()
    range.selectNodeContents(node)
    range.collapse(false)
    selection?.removeAllRanges()
    selection?.addRange(range)
    document.execCommand('insertText', false, '/')
    handleReplyEditorInput()
  }

  useEffect(() => {
    if (!slash) return
    const outside = (event: PointerEvent) => {
      if ((event.target as Element | null)?.closest('.composer-slash-menu')) return
      cancelReplySlash()
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [slash])

  async function send() {
    if (editor.current) syncEditorDraft()
    const payload = latest.current
    const node = editor.current
    const nextPayload = payload ? {
      ...payload,
      text: node ? editorPlainText(node) : payload.text,
      html: composeReplyHtml(node?.innerHTML || '', payload.text, payload.bodyStyle ?? bodyStyle)
    } : undefined
    const recipients = (nextPayload?.to ?? []).filter(item => VALID_EMAIL.test(item.email.trim()))
    const hasContent = Boolean(node && (nextPayload?.text.trim() || node.querySelector('img, video, table, hr')))
    if (!nextPayload || !hasContent || !recipients.length || sending) {
      if (!recipients.length) toast('error', t('mail.reply.recipientInvalid'))
      return
    }
    latest.current = nextPayload
    setSending(true)
    try {
      dirty.current = false
      await pending.current
      await window.onemail.saveDraft(nextPayload)
      await submitMessage({ ...nextPayload, followUpDays, followUpAt, keepTask }, nextPayload.id)
      latest.current = undefined
      setText('')
      setToAddresses(singleReply.to ?? [])
      setCcAddresses(singleReply.cc ?? [])
      setBccAddresses([])
      setToQuery('')
      setCcQuery('')
      setBccQuery('')
      setShowBcc(false)
      setSubjectText(singleReply.subject || '')
      setBodyStyle(defaultStyle())
      setAttachments([])
      setDraft(undefined)
      finish()
    } catch (error) {
      report(error)
    } finally {
      setSending(false)
    }
  }

  const close = async () => {
    await save()
    if (!dirty.current) finish()
  }

  const discard = async () => {
    const old = latest.current
    setDiscarding(true)
    dirty.current = false
    try {
      await pending.current
      if (old) await window.onemail.deleteDraft(old.id)
      latest.current = undefined
      setDraft(undefined)
      setText('')
      setAttachments([])
      setToAddresses(singleReply.to ?? [])
      setCcAddresses(singleReply.cc ?? [])
      setBccAddresses([])
      setToQuery('')
      setCcQuery('')
      setBccQuery('')
      setShowBcc(false)
      setSubjectText(singleReply.subject || '')
      setBodyStyle(defaultStyle())
      finish()
      if (old) toast('info', t('mail.toast.draftDiscarded'), () => {
        if (latest.current) return
        void window.onemail.saveDraft(old).then(() => {
          if (latest.current) return
          latest.current = old
          setDraft(old)
          setText(old.text)
          setAttachments(old.attachments)
          setToAddresses(old.to)
          setCcAddresses(old.cc)
          setBccAddresses(old.bcc)
          setShowBcc(Boolean(old.bcc.length))
          setSubjectText(old.subject)
          setBodyStyle(old.bodyStyle ?? defaultStyle())
        }).catch(report)
      })
    } catch (error) {
      report(error)
    } finally {
      setDiscarding(false)
    }
  }

  if (!editing || !loaded) return <div className="reply-dock">
    <div className="reply-actions">
      <button className={cn('reply-single', !draft && 'primary')} disabled={!loaded} onClick={() => useApp.getState().startReply(message.id, 'reply')}>
        <Reply size={17} /><span>{draft?.mode === 'reply' ? t('mail.reply.continueEditing') : t('mail.reply.reply')}</span>
      </button>
      <button className={cn('reply-all', draft?.mode === 'replyAll' && 'primary')} disabled={!loaded} onClick={() => useApp.getState().startReply(message.id, 'replyAll')}>
        <ReplyAll size={17} /><span>{draft?.mode === 'replyAll' ? t('mail.reply.continueEditing') : t('mail.reply.replyAllShort')}</span>
      </button>
      <button onClick={onForward}><Forward size={17} /><span>{t('mail.reader.forward')}</span></button>
      <button className="reply-assistant" onClick={() => openAssistantWithMail(message.id, message.subject, message.accountId, true)}>
        <img src={gemini} alt="" draggable={false} />{t('mail.reader.aiAssistant')}
      </button>
    </div>
  </div>

  const sender = latest.current?.from || reply.from || account?.email || ''
  const recipients = [...toAddresses, ...parseAddresses(toQuery)].filter(address => VALID_EMAIL.test(address.email.trim()))
  const primaryRecipient = recipients[0]
  const previewLabel = primaryRecipient
    ? t('mail.reply.replyTo', { recipient: primaryRecipient.name || primaryRecipient.email })
    : t('mail.reply.reply')
  const slashPreview = slash ? replySlashOptionsFor(slash.query)[0] : undefined
  const warnings = deliveryWarnings(message.accountId, sender, latest.current?.to || [], subjectText, text, message.id)
  const attachmentHint = !attachments.length && /附件|attach/i.test(text)

  return <aside ref={replyRef} className="inline-compose" inert={discarding} aria-label={previewLabel} onKeyDown={event => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    if (sending) return
    if (slash) cancelReplySlash()
    else if (formatMenu) setFormatMenu(null)
    else if (busy) cancel()
    else void close()
  }}>
    <div className="reply-resize-handle" role="separator" aria-orientation="vertical"
      aria-label={t('mail.reply.resizeHint')} aria-valuemin={360} aria-valuemax={1200}
      aria-valuenow={Math.round(replyWidth ?? 520)} tabIndex={0} title={t('mail.reply.resizeHint')}
      onPointerDown={startReplyResize}
      onDoubleClick={() => nudgeReplyWidth(-(replyWidthRef.current ?? 520) + Math.round((replyRef.current?.parentElement?.clientWidth ?? 1040) * 0.49))}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          event.stopPropagation()
          nudgeReplyWidth(event.key === 'ArrowRight' ? -24 : 24)
        }
      }} />
    <header>
      {replyMode === 'replyAll' ? <ReplyAll size={18} /> : <Reply size={18} />}
      <b>{previewLabel}</b><span className="spacer" />
      <button className="icon-button" title={t('mail.reply.openFullComposer')} disabled={sending} onClick={async () => {
        if (editor.current) syncEditorDraft()
        await save()
        if (dirty.current || useApp.getState().replyId !== message.id) return
        finish()
        openComposer(latest.current || makeDraft(text))
      }}><Maximize2 size={16} /></button>
      <button className="icon-button" title={t('mail.reply.discardDraft')} disabled={sending} onClick={() => void discard()}><Trash2 size={16} /></button>
      <button className="icon-button" title={t('mail.reply.collapseAndSave')} disabled={sending} onClick={() => void close()}><X size={18} /></button>
    </header>

    <div className="reply-envelope">
      <div className="reply-address-row reply-sender-row">
        <span>{t('mail.reply.senderLabel')}</span>
        <b title={sender}>{sender}</b>
      </div>
      <ReplyRecipientField
        field="to"
        label={t('mail.reply.recipientLabel')}
        addresses={toAddresses}
        query={toQuery}
        onQueryChange={setToQuery}
        onAdd={items => addRecipients('to', items)}
        onRemove={index => removeRecipient('to', index)}
        contacts={contactOptions}
        placeholder={t('mail.reply.recipientPlaceholder')}
        readOnly={sending}
      />
      <ReplyRecipientField
        field="cc"
        label={t('mail.reply.ccLabel')}
        addresses={ccAddresses}
        query={ccQuery}
        onQueryChange={setCcQuery}
        onAdd={items => addRecipients('cc', items)}
        onRemove={index => removeRecipient('cc', index)}
        contacts={contactOptions}
        placeholder={t('mail.reply.ccPlaceholder')}
        readOnly={sending}
      />
      {showBcc || bccAddresses.length ? (
        <ReplyRecipientField
          field="bcc"
          label={t('mail.reply.bccLabel')}
          addresses={bccAddresses}
          query={bccQuery}
          onQueryChange={setBccQuery}
          onAdd={items => addRecipients('bcc', items)}
          onRemove={index => removeRecipient('bcc', index)}
          contacts={contactOptions}
          placeholder={t('mail.reply.ccPlaceholder')}
          readOnly={sending}
        />
      ) : !sending ? (
        <button type="button" className="reply-add-bcc" onClick={() => {
          setShowBcc(true)
          window.setTimeout(() => replyRef.current?.querySelector<HTMLInputElement>('[data-field="bcc"] input')?.focus(), 0)
        }}>
          <Plus size={12}/>{t('mail.reply.addBcc')}
        </button>
      ) : null}
      <div className="reply-address-row reply-subject-row">
        <label htmlFor="reply-subject">{t('mail.reply.subjectLabel')}</label>
        <input id="reply-subject" className="reply-subject-input" value={subjectText}
          readOnly={sending} aria-label={t('mail.reply.subjectLabel')}
          onChange={event => changeSubject(event.target.value)} />
      </div>
    </div>

    {!sending && <div className="reply-format-bar" ref={formatBarRef} onMouseDown={event => {
      if ((event.target as HTMLElement).closest('select,input')) return
      event.preventDefault()
    }}>
      <button type="button" className="reply-format-attach reply-attach-trigger" title={t('mail.reply.attach')}
        onClick={() => void attach()}><Paperclip size={15} /><span>{t('mail.reply.attach')}</span></button>
      <span className="reply-format-sep" />
      <button type="button" className="reply-format-icon" title={t('compose.editor.undo')} onClick={() => exec('undo')}><Undo2 size={15} /></button>
      <button type="button" className="reply-format-icon" title={t('compose.editor.redo')} onClick={() => exec('redo')}><Redo2 size={15} /></button>
      <span className="reply-format-sep" />
      <select className="reply-format-select reply-font-select" aria-label={t('compose.editor.font')} title={t('compose.editor.font')} value=""
        onChange={event => {
          const value = event.target.value
          event.target.value = ''
          if (!value) return
          if (editorPlainText(editor.current)) exec('fontName', value)
          else changeBodyStyle({ fontFamily: /SimSun|Georgia|Times/.test(value) ? 'serif' : value === 'Consolas' ? 'mono' : 'sans' })
        }}>
        <option value="">{t('compose.editor.font')}</option>
        {FONT_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <select className="reply-format-select reply-size-select" aria-label={t('compose.editor.fontSize')} title={t('compose.editor.fontSize')} value=""
        onChange={event => {
          const value = Number(event.target.value)
          event.target.value = ''
          if (!value) return
          if (editorPlainText(editor.current)) applyFontSize(value)
          else changeBodyStyle({ fontSize: value })
        }}>
        <option value="">{t('compose.editor.fontSize')}</option>
        {FONT_SIZES.map(size => <option key={size} value={size}>{size}</option>)}
      </select>
      <select className="reply-format-select reply-spacing-select" aria-label={t('mail.reply.lineSpacing')} title={t('mail.reply.lineSpacing')}
        value={bodyStyle.lineHeight} onChange={event => changeBodyStyle({ lineHeight: Number(event.target.value) })}>
        <option value={1.55}>{t('mail.reply.spacingCompact')}</option>
        <option value={1.85}>{t('mail.reply.spacingNormal')}</option>
        <option value={2.2}>{t('mail.reply.spacingRelaxed')}</option>
      </select>
      <span className="reply-format-sep" />
      <button type="button" className="reply-format-icon" title={t('compose.formatting.bold')} onClick={() => exec('bold')}><Bold size={15} /></button>
      <button type="button" className="reply-format-icon" title={t('compose.formatting.italic')} onClick={() => exec('italic')}><Italic size={15} /></button>
      <button type="button" className="reply-format-icon" title={t('compose.formatting.underline')} onClick={() => exec('underline')}><Underline size={15} /></button>
      <button type="button" className="reply-format-icon" title={t('compose.editor.strikethrough')} onClick={() => exec('strikeThrough')}><Strikethrough size={15} /></button>
      <button type="button" className="reply-format-icon" title={t('compose.editor.textColor')} aria-label={t('compose.editor.textColor')}
        aria-expanded={formatMenu === 'color'} onClick={() => setFormatMenu(formatMenu === 'color' ? null : 'color')}><Baseline size={15} /></button>
      <button type="button" className="reply-format-icon" title={t('compose.editor.highlight')} aria-label={t('compose.editor.highlight')}
        aria-expanded={formatMenu === 'highlight'} onClick={() => setFormatMenu(formatMenu === 'highlight' ? null : 'highlight')}><Highlighter size={15} /></button>
      <span className="reply-format-sep" />
      <button type="button" className="reply-format-icon" title={t('compose.formatting.bulletList')} onClick={() => exec('insertUnorderedList')}><List size={15} /></button>
      <button type="button" className="reply-format-icon" title={t('compose.formatting.numberedList')} onClick={() => exec('insertOrderedList')}><ListOrdered size={15} /></button>
      <button type="button" className="reply-format-icon" title={t('compose.editor.outdent')} onClick={() => exec('outdent')}><IndentDecrease size={15} /></button>
      <button type="button" className="reply-format-icon" title={t('compose.editor.indent')} onClick={() => exec('indent')}><IndentIncrease size={15} /></button>
      <button type="button" className="reply-format-icon" title={t('compose.editor.alignLeft')} onClick={() => exec('justifyLeft')}><AlignLeft size={15} /></button>
      <button type="button" className="reply-format-icon" title={t('compose.editor.alignCenter')} onClick={() => exec('justifyCenter')}><AlignCenter size={15} /></button>
      <button type="button" className="reply-format-icon" title={t('compose.editor.alignRight')} onClick={() => exec('justifyRight')}><AlignRight size={15} /></button>
      <button type="button" className="reply-format-icon" title={t('compose.editor.alignJustify')} onClick={() => exec('justifyFull')}><AlignJustify size={15} /></button>
      <button type="button" className="reply-format-icon" title={t('compose.editor.clear')} onClick={clearFormatting}><RemoveFormatting size={15} /></button>
      {formatMenu === 'color' ? <div className="reply-format-popover reply-color-popover" role="menu" aria-label={t('compose.editor.textColor')}>
        {TEXT_COLORS.map(color => <button type="button" key={color} className="reply-color-swatch" style={{ background: color }}
          title={color} aria-label={color} onClick={() => { exec('foreColor', color); setFormatMenu(null) }} />)}
      </div> : null}
      {formatMenu === 'highlight' ? <div className="reply-format-popover reply-color-popover" role="menu" aria-label={t('compose.editor.highlight')}>
        {HIGHLIGHT_COLORS.map(color => <button type="button" key={color} className={`reply-color-swatch${color === 'transparent' ? ' none' : ''}`}
          style={color === 'transparent' ? undefined : { background: color }}
          title={color === 'transparent' ? t('compose.editor.highlightNone') : color}
          aria-label={color === 'transparent' ? t('compose.editor.highlightNone') : color}
          onClick={() => { exec('hiliteColor', color); setFormatMenu(null) }} />)}
      </div> : null}
    </div>}

    {attachments.length > 0 && <div className="reply-files">
      {attachments.map(file => <div className="reply-file" key={file.id}>
        <button type="button" className="reply-file-open" title={t('mail.reply.previewFile', { filename: file.filename })}
          onClick={() => void openAttachment(file)}>
          <FileText size={15} />
          <span><b title={file.filename}>{file.filename}</b><small>{formatBytes(file.size)}</small></span>
        </button>
        {!sending && <button type="button" className="reply-file-remove" title={t('mail.reply.removeFile')}
          aria-label={t('mail.reply.removeFile')} onClick={() => updateFiles(attachments.filter(item => item.id !== file.id))}>
          <X size={14} />
        </button>}
      </div>)}
    </div>}

    <>
      <div className="reply-editor-stage" ref={editorStageRef}>
        <div
          ref={editor}
          className={`reply-rich-editor${busy ? ' ai-writing' : ''}`}
          contentEditable={!sending && !busy}
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-busy={busy}
          aria-label={t('mail.reply.bodyAria')}
          data-placeholder={t('mail.reply.placeholder')}
          style={{ fontFamily: BODY_FONTS[bodyStyle.fontFamily], fontSize: bodyStyle.fontSize, lineHeight: bodyStyle.lineHeight, textAlign: bodyStyle.textAlign }}
          onInput={handleReplyEditorInput}
          onCompositionEnd={handleReplyEditorInput}
          onKeyUp={saveEditorSelection}
          onMouseUp={saveEditorSelection}
          onBlur={saveEditorSelection}
          onKeyDown={handleReplyEditorKeyDown}
        />
        {!text.trim() && !busy && !slash && !sending ? (
          <button type="button" className="reply-slash-hint" onMouseDown={event => event.preventDefault()}
            onClick={openSlashFromHint} title={t('compose.ai.slash.hintButton')}>
            <kbd>/</kbd><span>{t('compose.ai.slash.hintButton')}</span>
          </button>
        ) : null}
        {busy ? (
          <div className="reply-ai-status" role="status">
            <span className="spinner" />
            <span>{t('mail.reply.aiWriting')}</span>
            <button type="button" onClick={() => cancel()}>{t('mail.writing.stop')}</button>
          </div>
        ) : slash && slashPreview ? (
          <div className="reply-slash-prompt" style={{ left: slash.left, top: slash.top }} role="status">
            <kbd>↵</kbd>
            <span>{!slash.query.trim()
              ? t('compose.ai.slash.continueHint')
              : slashPreview.id === 'reply' || slashPreview.id === 'reply-request'
                ? t('mail.reply.aiReply')
                : slashPreview.label}</span>
            <small>{t('compose.ai.slash.escHint')}</small>
          </div>
        ) : null}
      </div>
      {attachmentHint ? <span className="deadline reply-send-warning">{t('mail.reply.attachmentHint')}</span> : null}
      {warnings.map(warning => <p className="deadline reply-send-warning" key={warning}>{warning}</p>)}
      <footer className="reply-footer">
        {original !== undefined && !busy ? <button type="button" className="composer-ai-undo" title={t('mail.writing.restore')}
          onClick={() => write(original)}><Undo2 size={13}/>{t('compose.ai.undo')}</button> : null}
        <details className="send-options reply-send-options">
          <summary><Clock3 size={14} /><span>{t('compose.send.options')}</span></summary>
          <div className="send-options-panel">
            <FollowUpOptions days={followUpDays} setDays={setFollowUpDays} at={followUpAt} setAt={setFollowUpAt} keep={keepTask} setKeep={setKeepTask} body={text} />
          </div>
        </details>
        <span className="spacer" />
        {draft && !dirty.current && !saving && <small className="reply-saved"><Check size={12} />{t('mail.reply.saved')}</small>}
        <button type="button" className="btn reply-save-draft" disabled={busy} onClick={() => void close()}>{t('mail.reply.saveDraft')}</button>
        <button type="button" className="btn primary reply-send" disabled={!text.trim() || busy || sending} onClick={() => void send()}>
          <Send size={15} />{sending ? t('mail.reply.sending') : t('mail.reply.send')}
        </button>
      </footer>
    </>

  </aside>
}
