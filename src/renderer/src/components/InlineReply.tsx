import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlignCenter, AlignLeft, AlignRight, BriefcaseBusiness, Check, ChevronDown, Eye, FileText,
  Languages, Maximize2, Minimize2, Paperclip, PenLine, Reply, Send, SlidersHorizontal, Sparkles,
  Trash2, Undo2, X
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type {
  AttachmentPreview, Contact, Draft, DraftAttachment, MailBodyStyle, MessageDetail, MessageSummary
} from '../../../shared/types'
import { useApp } from '../store'
import { deliveryWarnings, replyDraft, report, submitMessage } from '../mailActions'
import { addressLine, escapeHtml, formatBytes, parseAddresses } from '../utils'
import { AttachmentPreviewContent } from './ui/AttachmentPreviewContent'
import { FollowUpOptions } from './FollowUpOptions'
import { RevisionPreview, styles, useWriting, type Revision } from './WritingTools'

const DEFAULT_BODY_STYLE: MailBodyStyle = {
  fontSize: 15,
  lineHeight: 1.85,
  fontFamily: 'sans',
  textAlign: 'left'
}

const BODY_FONTS: Record<MailBodyStyle['fontFamily'], string> = {
  sans: 'Segoe UI Variable, Segoe UI, Microsoft YaHei UI, sans-serif',
  serif: 'SimSun, Noto Serif SC, Georgia, serif',
  mono: 'Cascadia Mono, Consolas, monospace'
}

const SYSTEM_OPEN_EXTENSION = /\.(docx?|docm|dotx|xlsx?|xlsm|xltx|pptx?|pptm|potx|pdf|odt|ods|odp)$/i
const SYSTEM_OPEN_TYPE = /msword|wordprocessingml|ms-excel|spreadsheetml|ms-powerpoint|presentationml|opendocument|application\/pdf/i
const VALID_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

function messageBodyHtml(text: string, style: MailBodyStyle): string {
  const fontFamily = BODY_FONTS[style.fontFamily]
  return `<div style="font-family:${fontFamily};font-size:${style.fontSize}px;line-height:${style.lineHeight};text-align:${style.textAlign}">${escapeHtml(text).replace(/\n/g, '<br>')}</div>`
}

function contactAddress(contact: Pick<Contact, 'name' | 'email'>): string {
  return contact.name?.trim() && contact.name !== contact.email
    ? `${contact.name} <${contact.email}>`
    : contact.email
}

function recipientQuery(value: string): string {
  const separator = Math.max(value.lastIndexOf(','), value.lastIndexOf(';'))
  return (separator >= 0 ? value.slice(separator + 1) : value).trim()
}

function appendRecipient(value: string, contact: Pick<Contact, 'name' | 'email'>): string {
  if (parseAddresses(value).some(address => address.email.toLowerCase() === contact.email.toLowerCase())) return value
  const formatted = contactAddress(contact)
  const separator = Math.max(value.lastIndexOf(','), value.lastIndexOf(';'))
  const prefix = separator >= 0 ? value.slice(0, separator + 1) : ''
  const tail = (separator >= 0 ? value.slice(separator + 1) : value).trim()
  if (!tail) {
    const base = value.replace(/[\s,;]*$/, '')
    return base ? `${base}, ${formatted}, ` : `${formatted}, `
  }
  if (/^[^<]*<[^>]+>$/.test(tail) || VALID_EMAIL.test(tail)) {
    return `${prefix}${prefix ? ' ' : ''}${tail}, ${formatted}, `
  }
  return `${prefix}${prefix ? ' ' : ''}${formatted}, `
}

function ReplyRecipientField({
  label,
  value,
  onChange,
  contacts,
  placeholder,
  readOnly,
  autoFocus,
  className
}: {
  label: string
  value: string
  onChange: (value: string) => void
  contacts: Contact[]
  placeholder?: string
  readOnly?: boolean
  autoFocus?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const query = recipientQuery(value).toLowerCase()
  const selected = new Set(parseAddresses(value).map(address => address.email.toLowerCase()))
  const suggestions = readOnly ? [] : contacts
    .filter(contact => !selected.has(contact.email.toLowerCase()))
    .filter(contact => !query || contact.name.toLowerCase().includes(query) || contact.email.toLowerCase().includes(query))
    .slice(0, 6)

  return <div className={`reply-address-field${className ? ` ${className}` : ''}`} ref={wrapRef}>
    <label>{label}</label>
    <div className="reply-address-control">
      <input
        value={value}
        readOnly={readOnly}
        autoFocus={autoFocus}
        aria-label={label}
        placeholder={placeholder}
        onChange={event => {
          onChange(event.target.value)
          setOpen(true)
        }}
        onFocus={() => { if (!readOnly) setOpen(true) }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return
          if (open && suggestions[0] && (event.key === 'Enter' || event.key === 'Tab')) {
            event.preventDefault()
            onChange(appendRecipient(value, suggestions[0]))
            setOpen(false)
          }
        }}
      />
    </div>
    {open && suggestions.length ? <div className="recipient-suggestions reply-recipient-suggestions">
      {suggestions.map(contact => <button
        type="button"
        key={contact.email}
        className="recipient-suggestion"
        onMouseDown={event => event.preventDefault()}
        onClick={() => {
          onChange(appendRecipient(value, contact))
          setOpen(false)
        }}
      >
        <span className="reply-contact-avatar" aria-hidden="true">{(contact.name || contact.email).slice(0, 1).toUpperCase()}</span>
        <span>
          <b>{contact.name || contact.email}</b>
          <small>{contact.email}</small>
        </span>
      </button>)}
    </div> : null}
  </div>
}

export function InlineReply({ message }: { message: MessageDetail }) {
  const { t } = useTranslation()
  const settings = useApp(state => state.settings)
  const accounts = useApp(state => state.accounts)
  const account = accounts.find(item => item.id === message.accountId)
  const editing = useApp(state => state.replyId === message.id)
  const composer = useApp(state => state.composer)
  const { openComposer, toast } = useApp.getState()
  const [draft, setDraft] = useState<Draft>()
  const [text, setText] = useState('')
  const [toText, setToText] = useState('')
  const [ccText, setCcText] = useState('')
  const [bodyStyle, setBodyStyle] = useState<MailBodyStyle>(DEFAULT_BODY_STYLE)
  const [stylePanelOpen, setStylePanelOpen] = useState(false)
  const [aiMenuOpen, setAiMenuOpen] = useState(false)
  const [review, setReview] = useState(false)
  const [sending, setSending] = useState(false)
  const [followUpDays, setFollowUpDays] = useState(0)
  const [followUpAt, setFollowUpAt] = useState<number | undefined>()
  const [keepTask, setKeepTask] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const [revision, setRevision] = useState<Revision>()
  const [original, setOriginal] = useState<string>()
  const [attachments, setAttachments] = useState<DraftAttachment[]>([])
  const [attachmentPreview, setAttachmentPreview] = useState<{ attachment: DraftAttachment; preview: AttachmentPreview }>()
  const [savedContacts, setSavedContacts] = useState<Contact[]>([])
  const [contactMessages, setContactMessages] = useState<MessageSummary[]>([])
  const editor = useRef<HTMLTextAreaElement>(null)
  const aiMenuRef = useRef<HTMLDivElement>(null)
  const dirty = useRef(false)
  const latest = useRef<Draft | undefined>(undefined)
  const pending = useRef(Promise.resolve())
  const { request, busy, cancel } = useWriting(message.accountId)
  const reply = replyDraft(message, 'reply', '')
  const defaultStyle = (): MailBodyStyle => ({
    ...DEFAULT_BODY_STYLE,
    fontSize: settings?.reading.textSize || DEFAULT_BODY_STYLE.fontSize
  })

  useEffect(() => {
    if (!editing) return
    let active = true
    void Promise.all([
      window.onemail.listContacts(),
      window.onemail.listMessages({ limit: 200 })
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
      const email = mail.from?.email?.trim()
      if (!email || own.has(email.toLowerCase())) continue
      const key = email.toLowerCase()
      const existing = map.get(key)
      if (!existing) {
        map.set(key, {
          id: `mail:${key}`, name: mail.from.name || email, email, vip: false, blocked: false,
          messageCount: 1, lastSeenAt: mail.date
        })
      } else {
        existing.messageCount += 1
        if (mail.date > (existing.lastSeenAt ?? 0)) {
          existing.lastSeenAt = mail.date
          if (mail.from.name) existing.name = mail.from.name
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
        if (!existing.lastSeenAt) existing.lastSeenAt = contact.lastSeenAt
      } else {
        map.set(key, { ...contact })
      }
    }
    return [...map.values()].sort((left, right) =>
      (right.lastSeenAt ?? 0) - (left.lastSeenAt ?? 0) || left.name.localeCompare(right.name, 'zh-CN')
    )
  }, [accounts, contactMessages, savedContacts])

  const makeDraft = (body: string): Draft => ({
    to: [],
    cc: [],
    bcc: [],
    subject: '',
    attachments: [],
    references: [],
    text: body,
    html: messageBodyHtml(body, bodyStyle),
    bodyStyle,
    ...replyDraft(message, 'reply', body),
    id: latest.current?.id || draft?.id || crypto.randomUUID(),
    accountId: message.accountId,
    mode: 'reply',
    updatedAt: Date.now()
  })

  const finish = () => {
    setReview(false)
    setRevision(undefined)
    setOriginal(undefined)
    setStylePanelOpen(false)
    setAiMenuOpen(false)
    setAttachmentPreview(undefined)
    if (useApp.getState().replyId === message.id) useApp.setState({ replyId: '' })
  }

  function save() {
    const payload = latest.current
    if (!dirty.current || !payload) return pending.current
    dirty.current = false
    setSaving(true)
    pending.current = pending.current.then(async () => {
      const recipientEmails = (payload.to ?? []).map(item => item.email.toLowerCase()).join(',')
      const defaultEmails = (reply.to ?? []).map(item => item.email.toLowerCase()).join(',')
      const ccEmails = (payload.cc ?? []).map(item => item.email.toLowerCase()).join(',')
      const defaultCc = (reply.cc ?? []).map(item => item.email.toLowerCase()).join(',')
      const empty = !payload.text.trim() && !payload.attachments.length && recipientEmails === defaultEmails && ccEmails === defaultCc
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
    const systemOpen = SYSTEM_OPEN_EXTENSION.test(attachment.filename) || SYSTEM_OPEN_TYPE.test(attachment.contentType)
    if (systemOpen) {
      try {
        const error = await window.onemail.openPath(attachment.path)
        if (error) toast('error', t('compose.attach.openFailed', { error }))
      } catch (error) {
        report(error)
      }
      return
    }
    try {
      const preview = await window.onemail.previewLocalFile(attachment.path)
      if (preview.kind === 'other' || preview.kind === 'pdf') {
        const error = await window.onemail.openPath(attachment.path)
        if (error) toast('error', t('compose.attach.openFailed', { error }))
        return
      }
      setAttachmentPreview({ attachment, preview })
    } catch (error) {
      report(error)
    }
  }

  function write(body: string) {
    const next = {
      ...(latest.current || makeDraft(body)),
      text: body,
      html: messageBodyHtml(body, bodyStyle),
      bodyStyle,
      updatedAt: Date.now()
    }
    latest.current = next
    dirty.current = true
    setText(body)
    setReview(false)
    setRevision(undefined)
    setOriginal(undefined)
  }

  function changeRecipients(field: 'to' | 'cc', value: string) {
    if (field === 'to') setToText(value)
    else setCcText(value)
    patchDraft({ [field]: parseAddresses(value) })
  }

  function changeBodyStyle(patch: Partial<MailBodyStyle>) {
    const next = { ...bodyStyle, ...patch }
    setBodyStyle(next)
    if (latest.current || text.trim()) patchDraft({ bodyStyle: next, html: messageBodyHtml(text, next) })
  }

  useEffect(() => {
    if (composer) return
    setLoaded(false)
    let active = true
    void window.onemail.listDrafts().then(items => {
      if (!active || dirty.current) return
      const found = items.find(item => item.sourceId === message.id && item.mode === 'reply' && item.accountId === message.accountId)
      setDraft(found)
      latest.current = found
      setText(found?.text || '')
      setAttachments(found?.attachments ?? [])
      setToText((found?.to ?? reply.to ?? []).map(addressLine).join(', '))
      setCcText((found?.cc ?? reply.cc ?? []).map(addressLine).join(', '))
      setBodyStyle(found?.bodyStyle ?? defaultStyle())
    }).catch(report).finally(() => { if (active) setLoaded(true) })
    return () => { active = false }
  }, [message.id, composer])

  useEffect(() => {
    if (!editing) return
    const timer = setTimeout(save, 650)
    return () => clearTimeout(timer)
  }, [editing, text, attachments, toText, ccText, bodyStyle])

  useEffect(() => {
    if (!editing) {
      setReview(false)
      setStylePanelOpen(false)
      setAiMenuOpen(false)
      setAttachmentPreview(undefined)
      setRevision(undefined)
      void save()
      return
    }
    if (!loaded) return
    if (draft && (draft.bcc.length || draft.remoteDraftId || draft.remoteDraftUid ||
      draft.calendarReply || draft.html.includes('<blockquote') || draft.attachments.some(item => item.contentId))) {
      openComposer(draft)
      finish()
      return
    }
    editor.current?.focus()
  }, [editing, loaded])

  useEffect(() => {
    if (!aiMenuOpen) return
    const close = (event: MouseEvent) => {
      if (!aiMenuRef.current?.contains(event.target as Node)) setAiMenuOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [aiMenuOpen])

  useEffect(() => () => { void save() }, [])

  const revise = async (mode: keyof typeof styles) => {
    if (!editor.current || !text.trim()) return
    setAiMenuOpen(false)
    const { selectionStart, selectionEnd } = editor.current
    const selected = selectionEnd > selectionStart
    const source = selected ? text.slice(selectionStart, selectionEnd) : text
    const next = await request({
      kind: mode === 'translate' ? 'translate' : 'rewrite',
      text: source,
      instruction: styles[mode],
      language: settings?.reading.translationTarget
    })
    if (next && latest.current?.text === text) {
      setRevision({ original: text, next: selected ? text.slice(0, selectionStart) + next + text.slice(selectionEnd) : next })
    }
  }

  async function send() {
    const payload = latest.current
    const recipients = (payload?.to ?? []).filter(item => VALID_EMAIL.test(item.email.trim()))
    if (!payload?.text.trim() || !recipients.length || sending || !review) {
      if (!recipients.length) toast('error', t('mail.reply.recipientInvalid'))
      return
    }
    setSending(true)
    try {
      dirty.current = false
      await pending.current
      await window.onemail.saveDraft(payload)
      await submitMessage({ ...payload, followUpDays, followUpAt, keepTask }, payload.id)
      latest.current = undefined
      setText('')
      setToText('')
      setCcText('')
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
      setToText((reply.to ?? []).map(addressLine).join(', '))
      setCcText((reply.cc ?? []).map(addressLine).join(', '))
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
          setToText(old.to.map(addressLine).join(', '))
          setCcText(old.cc.map(addressLine).join(', '))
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
      <button className="btn primary" disabled={!loaded} onClick={() => useApp.setState({ replyId: message.id })}>
        <Reply size={15} />{draft ? t('mail.reply.continueEditing') : t('mail.reply.reply')}
      </button>
    </div>
  </div>

  const sender = latest.current?.from || reply.from || account?.email || ''
  const subject = latest.current?.subject || reply.subject || ''
  const recipients = parseAddresses(toText).filter(address => VALID_EMAIL.test(address.email.trim()))
  const primaryRecipient = recipients[0]
  const previewLabel = review
    ? t('mail.reply.sendPreview')
    : primaryRecipient
      ? t('mail.reply.replyTo', { recipient: primaryRecipient.name || primaryRecipient.email })
      : t('mail.reply.reply')
  const openReview = () => {
    if (!recipients.length) {
      toast('error', t('mail.reply.recipientInvalid'))
      return
    }
    if (!text.trim() || busy) return
    setAiMenuOpen(false)
    setStylePanelOpen(false)
    setReview(true)
  }
  const fontFamily = BODY_FONTS[bodyStyle.fontFamily]
  const aiActions = [
    { mode: 'rewrite' as const, label: t('mail.writing.rewrite'), Icon: PenLine },
    { mode: 'shorter' as const, label: t('mail.writing.shorter'), Icon: Minimize2 },
    { mode: 'formal' as const, label: t('mail.writing.formal'), Icon: BriefcaseBusiness },
    { mode: 'translate' as const, label: t('mail.writing.translate'), Icon: Languages }
  ]

  return <aside className="inline-compose" inert={discarding} aria-label={previewLabel} onKeyDown={event => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    if (sending) return
    if (attachmentPreview) setAttachmentPreview(undefined)
    else if (aiMenuOpen) setAiMenuOpen(false)
    else if (stylePanelOpen) setStylePanelOpen(false)
    else if (review) setReview(false)
    else if (revision) setRevision(undefined)
    else void close()
  }}>
    <header>
      {review ? <Eye size={18} /> : <Reply size={18} />}
      <b>{previewLabel}</b><span className="spacer" />
      <button className="icon-button" title={t('mail.reply.openFullComposer')} disabled={sending} onClick={async () => {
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
        label={t('mail.reply.recipientLabel')}
        value={toText}
        onChange={value => changeRecipients('to', value)}
        contacts={contactOptions}
        placeholder={t('mail.reply.recipientPlaceholder')}
        readOnly={review || sending}
        autoFocus={!review}
      />
      <ReplyRecipientField
        label={t('mail.reply.ccLabel')}
        value={ccText}
        onChange={value => changeRecipients('cc', value)}
        contacts={contactOptions}
        placeholder={t('mail.reply.ccPlaceholder')}
        readOnly={review || sending}
      />
      <div className="reply-address-row">
        <span>{t('mail.reply.subjectLabel')}</span>
        <b title={subject}>{subject}</b>
      </div>
    </div>

    {!review && <div className="reply-editor-tools">
      <button type="button" className="reply-tool reply-attach-trigger" title={t('mail.reply.attach')} onClick={() => void attach()}>
        <Paperclip size={16} /><span>{t('mail.reply.attach')}</span>
      </button>
      <button type="button" className="reply-tool reply-style-trigger" title={t('mail.reply.bodySettings')}
        aria-expanded={stylePanelOpen} onClick={() => setStylePanelOpen(value => !value)}>
        <SlidersHorizontal size={16} /><span>{t('mail.reply.bodySettings')}</span><ChevronDown size={13} />
      </button>
      <span className="spacer" />
      {draft && !dirty.current && !saving && <small className="reply-saved"><Check size={13} />{t('mail.reply.saved')}</small>}
      {saving && <small className="reply-saved">…</small>}
    </div>}

    {attachments.length > 0 && <div className="reply-files">
      {attachments.map(file => <div className="reply-file" key={file.id}>
        <button type="button" className="reply-file-open" title={t('mail.reply.previewFile', { filename: file.filename })}
          onClick={() => void openAttachment(file)}>
          <FileText size={15} />
          <span><b title={file.filename}>{file.filename}</b><small>{formatBytes(file.size)}</small></span>
        </button>
        {!review && <button type="button" className="reply-file-remove" title={t('mail.reply.removeFile')}
          aria-label={t('mail.reply.removeFile')} onClick={() => updateFiles(attachments.filter(item => item.id !== file.id))}>
          <X size={14} />
        </button>}
      </div>)}
    </div>}

    {!review && stylePanelOpen && <div className="reply-style-panel" role="group" aria-label={t('mail.reply.bodySettings')}>
      <div className="reply-style-row">
        <span>{t('mail.reply.fontSize')}</span>
        <div className="reply-style-stepper">
          <button type="button" aria-label="A-" onClick={() => changeBodyStyle({ fontSize: Math.max(12, bodyStyle.fontSize - 1) })}>A-</button>
          <b>{bodyStyle.fontSize}px</b>
          <button type="button" aria-label="A+" onClick={() => changeBodyStyle({ fontSize: Math.min(24, bodyStyle.fontSize + 1) })}>A+</button>
        </div>
      </div>
      <div className="reply-style-row">
        <span>{t('mail.reply.lineSpacing')}</span>
        <div className="reply-style-options">
          {([
            [1.55, t('mail.reply.spacingCompact')],
            [1.85, t('mail.reply.spacingNormal')],
            [2.2, t('mail.reply.spacingRelaxed')]
          ] as const).map(([value, label]) => <button type="button" key={value}
            aria-pressed={Math.abs(bodyStyle.lineHeight - value) < 0.01}
            onClick={() => changeBodyStyle({ lineHeight: value })}>{label}</button>)}
        </div>
      </div>
      <div className="reply-style-row">
        <span>{t('mail.reply.fontFamily')}</span>
        <div className="reply-style-options">
          {([
            ['sans', t('mail.reply.fontSans')],
            ['serif', t('mail.reply.fontSerif')],
            ['mono', t('mail.reply.fontMono')]
          ] as const).map(([value, label]) => <button type="button" key={value}
            aria-pressed={bodyStyle.fontFamily === value}
            onClick={() => changeBodyStyle({ fontFamily: value })}>{label}</button>)}
        </div>
      </div>
      <div className="reply-style-row">
        <span>{t('mail.reply.alignment')}</span>
        <div className="reply-style-options reply-style-align">
          {([
            ['left', t('mail.reply.alignLeft'), AlignLeft],
            ['center', t('mail.reply.alignCenter'), AlignCenter],
            ['right', t('mail.reply.alignRight'), AlignRight]
          ] as const).map(([value, label, Icon]) => <button type="button" key={value}
            title={label} aria-label={label} aria-pressed={bodyStyle.textAlign === value}
            onClick={() => changeBodyStyle({ textAlign: value })}><Icon size={15} /></button>)}
        </div>
      </div>
    </div>}

    {review ? <div className="inline-review">
      <div className="reply-review-body">
        <p style={{ fontFamily, fontSize: bodyStyle.fontSize, lineHeight: bodyStyle.lineHeight, textAlign: bodyStyle.textAlign }}>{text}</p>
        <FollowUpOptions days={followUpDays} setDays={setFollowUpDays} at={followUpAt} setAt={setFollowUpAt} keep={keepTask} setKeep={setKeepTask} body={text} />
        {!attachments.length && /附件|attach/i.test(text) && <span className="deadline">{t('mail.reply.attachmentHint')}</span>}
        {deliveryWarnings(message.accountId, sender, latest.current?.to || [], subject, text, message.id)
          .map(warning => <p className="deadline" key={warning}>{warning}</p>)}
      </div>
      <footer>
        <button className="btn" disabled={sending} onClick={() => setReview(false)}>{t('mail.reply.backToEdit')}</button>
        <span className="spacer" />
        <button className="btn primary" disabled={sending} onClick={() => void send()}>
          <Send size={14} />{sending ? t('mail.reply.sending') : t('mail.reply.confirmSend')}
        </button>
      </footer>
    </div> : <>
      {revision ? <RevisionPreview revision={revision} cancel={() => setRevision(undefined)} apply={() => {
        write(revision.next)
        setOriginal(revision.original)
      }} /> : <textarea
        ref={editor}
        value={text}
        aria-label={t('mail.reply.bodyAria')}
        placeholder={t('mail.reply.placeholder')}
        style={{ fontFamily, fontSize: bodyStyle.fontSize, lineHeight: bodyStyle.lineHeight, textAlign: bodyStyle.textAlign }}
        onChange={event => write(event.target.value)}
        onKeyDown={event => {
          if (event.ctrlKey && event.key === 'Enter' && !event.nativeEvent.isComposing && text.trim() && !busy) {
            event.preventDefault()
            openReview()
          }
        }}
      />}
      {!revision && <footer className="reply-footer">
        <div className="reply-ai-tools" ref={aiMenuRef}>
          {busy ? <button type="button" className="reply-ai-trigger" onClick={cancel}>
            <span className="spinner" /><span>{t('mail.writing.stop')}</span>
          </button> : (!!settings?.ai.channels.length || original !== undefined) && <>
            <button type="button" className="reply-ai-trigger" aria-expanded={aiMenuOpen}
              aria-haspopup="menu" title={t('mail.reply.aiMenu')}
              onClick={() => setAiMenuOpen(value => !value)}>
              <Sparkles size={15} /><span>{t('mail.reply.aiTools')}</span><ChevronDown size={12} />
            </button>
            {aiMenuOpen && <div className="reply-ai-popover" role="menu" aria-label={t('mail.reply.aiMenu')}>
              {!!settings?.ai.channels.length && aiActions.map(({ mode, label, Icon }) => (
                <button type="button" role="menuitem" key={mode} disabled={!text.trim()} onClick={() => void revise(mode)}>
                  <Icon size={14} /><span>{label}</span>
                </button>
              ))}
              {original !== undefined && <button type="button" role="menuitem" onClick={() => {
                setAiMenuOpen(false)
                write(original)
              }}>
                <Undo2 size={14} /><span>{t('mail.writing.restore')}</span>
              </button>}
            </div>}
            {original !== undefined && <button type="button" className="reply-ai-undo" title={t('mail.writing.restore')}
              onClick={() => write(original)}><Undo2 size={14} /></button>}
          </>}
        </div>
        <span className="spacer" />
        <button type="button" className="btn reply-save-draft" onClick={() => void close()}>{t('mail.reply.saveDraft')}</button>
        <button type="button" className="btn primary reply-preview" disabled={!text.trim() || busy} onClick={openReview}>
          <Eye size={15} />{t('mail.reply.preview')}
        </button>
      </footer>}
    </>}

    {attachmentPreview && <div className="modal-backdrop file-preview reply-file-preview" onMouseDown={event => {
      event.stopPropagation()
      if (event.target === event.currentTarget) setAttachmentPreview(undefined)
    }}>
      <div className="modal">
        <div className="modal-head">
          <b>{attachmentPreview.attachment.filename}</b>
          <span className="spacer" />
          <button type="button" className="icon-button" title={t('mail.attachments.closePreview')} onClick={() => setAttachmentPreview(undefined)}>
            <X size={16} />
          </button>
        </div>
        <AttachmentPreviewContent preview={attachmentPreview.preview} title={attachmentPreview.attachment.filename} />
      </div>
    </div>}
  </aside>
}
