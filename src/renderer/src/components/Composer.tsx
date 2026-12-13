import {
  Bold,
  Check,
  ChevronDown,
  FileText,
  Italic,
  Link2,
  List,
  ListOrdered,
  Mic,
  Paperclip,
  Search,
  Send,
  Sparkles,
  Smile,
  Star,
  Trash2,
  Underline,
  Users,
  X
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Address, Contact, Draft, DraftAttachment, MessageSummary } from '../../../shared/types'
import { useApp } from '../store'
import { addressLine, cn, escapeHtml, formatBytes, parseAddresses, playNotificationSound } from '../utils'
import { RevisionPreview, styles, useWriting, WritingBar, type Revision } from './WritingTools'
import { report } from '../mailActions'
import { Avatar } from './Avatar'
import { PromptDialog } from './PromptDialog'

function contactAddress(contact: Pick<Contact, 'name' | 'email'>): string {
  return contact.name && contact.name.trim() && contact.name !== contact.email
    ? `${contact.name} <${contact.email}>`
    : contact.email
}

function recipientQuery(value: string): string {
  const separator = Math.max(value.lastIndexOf(','), value.lastIndexOf(';'))
  return (separator >= 0 ? value.slice(separator + 1) : value).trim()
}

function appendRecipient(value: string, contact: Pick<Contact, 'name' | 'email'>): string {
  if (parseAddresses(value).some((address) => address.email.toLowerCase() === contact.email.toLowerCase())) return value
  const formatted = contactAddress(contact)
  const separator = Math.max(value.lastIndexOf(','), value.lastIndexOf(';'))
  const prefix = separator >= 0 ? value.slice(0, separator + 1) : ''
  const tail = (separator >= 0 ? value.slice(separator + 1) : value).trim()
  if (!tail) {
    const base = value.replace(/[\s,;]*$/, '')
    return base ? `${base}, ${formatted}, ` : `${formatted}, `
  }
  if (/^[^<]*<[^>]+>$/.test(tail) || /^[^\s,;]+@[^\s,;]+$/.test(tail)) {
    return `${prefix}${prefix ? ' ' : ''}${tail}, ${formatted}, `
  }
  return `${prefix}${prefix ? ' ' : ''}${formatted}, `
}

function RecipientField({
  label,
  value,
  onChange,
  contacts,
  onPick,
  placeholder,
  extra
}: {
  label: string
  value: string
  onChange: (value: string) => void
  contacts: Contact[]
  onPick: () => void
  placeholder?: string
  extra?: ReactNode
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const query = recipientQuery(value).toLowerCase()
  const selected = new Set(parseAddresses(value).map((address) => address.email.toLowerCase()))
  const suggestions = contacts
    .filter((contact) => !selected.has(contact.email.toLowerCase()))
    .filter((contact) => !query || contact.name.toLowerCase().includes(query) || contact.email.toLowerCase().includes(query))
    .slice(0, 6)

  return (
    <div className="composer-field">
      <label>{label}</label>
      <div className="recipient-input-wrap" ref={wrapRef}>
        <input
          value={value}
          onChange={(event) => {
            onChange(event.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (open && suggestions[0] && (event.key === 'Enter' || event.key === 'Tab')) {
              event.preventDefault()
              onChange(appendRecipient(value, suggestions[0]))
              setOpen(false)
            }
          }}
          placeholder={placeholder}
        />
        {open && suggestions.length ? (
          <div className="recipient-suggestions">
            {suggestions.map((contact) => (
              <button
                type="button"
                key={contact.email}
                className="recipient-suggestion"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onChange(appendRecipient(value, contact))
                  setOpen(false)
                }}
              >
                <Avatar name={contact.name} email={contact.email} size="small" />
                <span>
                  <b>{contact.name || contact.email}</b>
                  <small>{contact.email}</small>
                </span>
                {contact.vip ? <Star size={12} className="vip-star" fill="currentColor" /> : null}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <button type="button" className="recipient-pick" title={t('compose.contactPickerTitle')} onClick={onPick}>
        <Users size={15} />
      </button>
      {extra}
    </div>
  )
}

export function Composer() {
  const { t, i18n } = useTranslation()
  const draft = useApp((state) => state.composer)
  const accounts = useApp((state) => state.accounts)
  const settings = useApp((state) => state.settings)
  const close = useApp((state) => state.closeComposer)
  const toast = useApp((state) => state.toast)
  const [accountId, setAccountId] = useState(draft?.accountId ?? accounts[0]?.id ?? '')
  const [to, setTo] = useState((draft?.to ?? []).map(addressLine).join(', '))
  const [cc, setCc] = useState((draft?.cc ?? []).map(addressLine).join(', '))
  const [bcc, setBcc] = useState((draft?.bcc ?? []).map(addressLine).join(', '))
  const [from, setFrom] = useState(draft?.from || accounts.find((item) => item.id === (draft?.accountId ?? accounts[0]?.id))?.email || '')
  const [showCc, setShowCc] = useState(Boolean(draft?.cc?.length || draft?.bcc?.length))
  const [subject, setSubject] = useState(draft?.subject ?? '')
  const [attachments, setAttachments] = useState<DraftAttachment[]>(draft?.attachments ?? [])
  const [sending, setSending] = useState(false)
  const [sendMenu, setSendMenu] = useState(false)
  const [templateMenu, setTemplateMenu] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const {request,busy:aiBusy,cancel} = useWriting(accountId)
  const [revision,setRevision] = useState<(Revision & {range?:Range; html:string})>()
  const [beforeAI,setBeforeAI] = useState<string>()
  const [preview,setPreview] = useState(false)
  const sendingNow = useRef(false)
  const publishing = useRef(false)
  const [draftId] = useState(() => draft?.id || crypto.randomUUID())
  const [checkItems, setCheckItems] = useState<{ ok: boolean; text: string }[]>([])
  const [pendingSend, setPendingSend] = useState(false)
  const [remoteDraft, setRemoteDraft] = useState({
    remoteDraftId: draft?.remoteDraftId,
    remoteDraftUid: draft?.remoteDraftUid,
    remoteDraftFolder: draft?.remoteDraftFolder
  })
  const [savedContacts, setSavedContacts] = useState<Contact[]>([])
  const [contactMessages, setContactMessages] = useState<MessageSummary[]>([])
  const [pickerField, setPickerField] = useState<'to' | 'cc' | 'bcc' | null>(null)
  const [pickerQuery, setPickerQuery] = useState('')
  const [pickerSelected, setPickerSelected] = useState<Set<string>>(new Set())
  const [dialog, setDialog] = useState<'ai' | 'link' | 'schedule' | null>(null)
  const [dictating, setDictating] = useState(false)
  const [dictationText, setDictationText] = useState('')
  const editorRef = useRef<HTMLDivElement>(null)
  const dictationRef = useRef<{ stop: () => void } | null>(null)
  const lastSaved = useRef('')
  const account = accounts.find((item) => item.id === accountId)

  useEffect(() => {
    const next = accounts.find((item) => item.id === accountId)
    if (!next) return
    if (!next.aliases.includes(from) && from !== next.email) setFrom(next.email)
  }, [accountId, accounts, from])

  useEffect(() => {
    if (!editorRef.current) return
    const html = draft?.html || (draft?.text ? escapeHtml(draft.text).replace(/\n/g, '<br>') : '')
    editorRef.current.innerHTML = html
    if (!html) editorRef.current.focus()
    const append = (event:Event) => setAttachments(items => [...items,...(event as CustomEvent<DraftAttachment[]>).detail])
    window.addEventListener('onemail:append-files',append)
    return () => window.removeEventListener('onemail:append-files',append)
  }, [])

  useEffect(() => {
    void Promise.all([
      window.onemail.listContacts(),
      window.onemail.listMessages({ limit: 1000 })
    ]).then(([contacts, messages]) => {
      setSavedContacts(contacts)
      setContactMessages(messages)
    })
  }, [])

  const contactOptions = useMemo(() => {
    const own = new Set(accounts.map((item) => item.email.toLowerCase()))
    const map = new Map<string, Contact>()
    for (const message of contactMessages) {
      const email = message.from?.email?.trim()
      if (!email || own.has(email.toLowerCase())) continue
      const key = email.toLowerCase()
      const existing = map.get(key)
      if (!existing) {
        map.set(key, {
          id: `mail:${key}`,
          name: message.from.name || email,
          email,
          vip: false,
          blocked: false,
          messageCount: 1,
          lastSeenAt: message.date
        })
      } else {
        existing.messageCount += 1
        if (message.date > (existing.lastSeenAt ?? 0)) {
          existing.lastSeenAt = message.date
          if (message.from.name) existing.name = message.from.name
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

  const pickerContacts = useMemo(() => {
    const text = pickerQuery.trim().toLowerCase()
    return contactOptions.filter((contact) =>
      !text || contact.name.toLowerCase().includes(text) || contact.email.toLowerCase().includes(text)
    )
  }, [contactOptions, pickerQuery])

  const signature = account ? settings?.signatures[account.id] || account.signature : ''

  const html = () => editorRef.current?.innerHTML ?? ''
  const text = () => editorRef.current?.innerText ?? ''

  const runChecks = () => {
    const body = text()
    const items: { ok: boolean; text: string }[] = [
      { ok: Boolean(to.trim()), text: t('compose.checks.recipient') },
      { ok: Boolean(subject.trim()), text: t('compose.checks.subject') },
      { ok: Boolean(body.trim()), text: t('compose.checks.body') }
    ]
    const mentionsAttachment = /(附件|attach|enclosed|attachment)/i.test(body)
    items.push({
      ok: !mentionsAttachment || attachments.length > 0,
      text: mentionsAttachment && !attachments.length ? t('compose.checks.attachmentMissing') : t('compose.checks.attachmentOk')
    })
    const mentionsDeadline = /(截止|deadline|之前|by\s|due)/i.test(body)
    const hasDate = /(\d{1,2}\s*[月/.-]\s*\d{1,2})|(周[一二三四五六日])|(今天|明天|后天|本周|下周)/.test(body)
    items.push({
      ok: !mentionsDeadline || hasDate,
      text: mentionsDeadline && !hasDate ? t('compose.checks.dateMissing') : t('compose.checks.dateOk')
    })
    return items
  }

  const aiTransform = async (mode:keyof typeof styles) => {
    const selection = window.getSelection()
    const range = selection?.rangeCount && !selection.isCollapsed && editorRef.current?.contains(selection.getRangeAt(0).commonAncestorContainer)
      ? selection.getRangeAt(0).cloneRange() : undefined
    const source = range?.toString() || text()
    if (!source.trim()) return toast('info', t('compose.ai.empty'))
    const originalHtml = html()
    const next = await request({kind:mode === 'translate' ? 'translate' : 'rewrite',text:source,
      instruction:styles[mode],language:settings?.reading.translationTarget,
      messageIds:draft?.sourceId && originalHtml.includes('<blockquote') ? [draft.sourceId] : undefined})
    if (next) setRevision({original:source,next,range,html:originalHtml})
  }

  const applyRevision = () => {
    const editor = editorRef.current
    if (!revision || !editor) return
    setRevision(undefined)
    if (revision.html !== html()) return toast('info', t('compose.ai.stale'))
    if (revision.range) {
      const selection = window.getSelection()
      editor.focus()
      selection?.removeAllRanges()
      selection?.addRange(revision.range)
      document.execCommand('insertText',false,revision.next)
    } else editor.innerHTML = escapeHtml(revision.next).replace(/\n/g,'<br>')
    setBeforeAI(revision.html)
    setPendingSend(false)
  }

  const openPicker = (field: 'to' | 'cc' | 'bcc') => {
    setPickerField(field)
    setPickerQuery('')
    setPickerSelected(new Set())
  }

  const togglePicked = (email: string) => {
    setPickerSelected((current) => {
      const next = new Set(current)
      if (next.has(email)) next.delete(email)
      else next.add(email)
      return next
    })
  }

  const addPicked = () => {
    if (!pickerField) return
    const chosen = contactOptions.filter((contact) => pickerSelected.has(contact.email.toLowerCase()))
    if (!chosen.length) return
    const current = pickerField === 'to' ? to : pickerField === 'cc' ? cc : bcc
    let next = current
    for (const contact of chosen) next = appendRecipient(next, contact)
    if (pickerField === 'to') setTo(next)
    else if (pickerField === 'cc') setCc(next)
    else setBcc(next)
    setPickerField(null)
  }

  const save = async (silent = true, remote = false) => {
    if (!accountId || sendingNow.current || publishing.current) return
    const payload: Draft = {
      id: draftId,
      sourceId:draft?.sourceId,
      accountId,
      mode: draft?.mode ?? 'new',
      to: parseAddresses(to),
      cc: parseAddresses(cc),
      bcc: parseAddresses(bcc),
      from,
      subject,
      text: text(),
      html: html(),
      inReplyTo: draft?.inReplyTo,
      references: draft?.references ?? [],
      attachments,
      updatedAt: Date.now(),
      ...remoteDraft
    }
    if (!draft?.updatedAt && !to.trim() && !subject.trim() && !payload.text.trim() && !attachments.length) return
    if (remote) publishing.current = true
    try { await window.onemail.saveDraft(payload) } catch (error) {
      publishing.current = false
      lastSaved.current = ''
      throw error
    }
    if (remote) {
      try {
        const published = await window.onemail.syncDraft(payload)
        setRemoteDraft({
          remoteDraftId: published.remoteDraftId,
          remoteDraftUid: published.remoteDraftUid,
          remoteDraftFolder: published.remoteDraftFolder
        })
      } catch (error) {
        toast('error', t('compose.draft.syncFailed', { error: error instanceof Error ? error.message : String(error) }))
      } finally { publishing.current = false }
    }
    setSavedAt(Date.now())
    if (!silent) toast('success', t('compose.draft.savedToast'))
  }

  useEffect(() => {
    const timer = setInterval(() => {
      const snapshot = JSON.stringify([accountId,from,to,cc,bcc,subject,html(),attachments])
      if (snapshot !== lastSaved.current && accountId && !sendingNow.current && !publishing.current) {
        lastSaved.current = snapshot
        void save().catch(report)
      }
    }, 1400)
    return () => clearInterval(timer)
  }, [to, cc, bcc, subject, attachments, accountId, from, remoteDraft])

  const send = async () => {
    if (sendingNow.current || publishing.current) return
    if (!accountId) {
      toast('error', t('compose.send.pickAccount'))
      return
    }
    if (!to.trim()) {
      toast('error', t('compose.send.needRecipient'))
      return
    }
    if (!subject.trim() && !html().trim()) {
      toast('error', t('compose.send.empty'))
      return
    }
    const items = runChecks()
    setCheckItems(items)
    if (items.some((item) => !item.ok) && !pendingSend) {
      setPendingSend(true)
      toast('info', t('compose.checks.prompt'))
      return
    }
    if (!preview) {
      setPreview(true)
      return
    }
    sendingNow.current = true
    setSending(true)
    try {
      const request = {
        accountId,
        from: account ? `${account.fullName || account.displayName} <${from || account.email}>` : undefined,
        to: parseAddresses(to),
        cc: parseAddresses(cc),
        bcc: parseAddresses(bcc),
        subject,
        text: text(),
        html: html(),
        inReplyTo: draft?.inReplyTo,
        references: draft?.references ?? [],
        attachments,
        trackOpens: true
      }
      const undoSeconds = Math.max(0, settings?.general.sendUndoSeconds ?? 0)
      if (undoSeconds > 0) {
        const undoDraft: Draft = {
          id: draftId,
          accountId,
          mode: draft?.mode ?? 'new',
          to: parseAddresses(to),
          cc: parseAddresses(cc),
          bcc: parseAddresses(bcc),
          from,
          subject,
          text: text(),
          html: html(),
          inReplyTo: draft?.inReplyTo,
          references: draft?.references ?? [],
          attachments,
          updatedAt: Date.now(),
          sourceId: draft?.sourceId
        }
        const scheduled = await window.onemail.scheduleMail({ ...request, sendAt: Date.now() + undoSeconds * 1000 })
        await window.onemail.deleteDraft(draftId)
        toast('info', t('compose.send.undoWindow', { seconds: undoSeconds }), () => {
          void window.onemail.cancelScheduled(scheduled.id).then(() => {
            useApp.getState().openComposer(undoDraft)
          })
        }, undoSeconds * 1000 + 1000)
        close()
        void useApp.getState().loadMail()
      } else {
        const result = await window.onemail.sendMail(request)
        if (result.ok) {
          await window.onemail.deleteDraft(draftId)
          toast('success', t('compose.send.success'))
          if (useApp.getState().settings?.sounds.sent) playNotificationSound('sent', useApp.getState().settings?.sounds.volume)
          close()
          void useApp.getState().loadMail()
        }
      }
    } catch (error) {
      toast('error', t('compose.send.failed', { error: error instanceof Error ? error.message : String(error) }))
    } finally {
      sendingNow.current = false
      setSending(false)
    }
  }

  const schedule = async (sendAt: number) => {
    if (!accountId) {
      toast('error', t('compose.send.pickAccount'))
      return
    }
    try {
      await window.onemail.scheduleMail({
        accountId,
        from: account ? `${account.fullName || account.displayName} <${from || account.email}>` : undefined,
        to: parseAddresses(to),
        cc: parseAddresses(cc),
        bcc: parseAddresses(bcc),
        subject,
        text: text(),
        html: html(),
        inReplyTo: draft?.inReplyTo,
        references: draft?.references ?? [],
        attachments,
        sendAt
      })
      await window.onemail.deleteDraft(draftId)
      toast('success', t('compose.send.scheduled', { date: new Date(sendAt).toLocaleString(i18n.language) }))
      close()
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    }
  }

  const exec = (command: string, value?: string) => {
    editorRef.current?.focus()
    document.execCommand(command, false, value)
  }

  const insertTemplate = (value: string) => {
    editorRef.current?.focus()
    document.execCommand('insertText', false, value)
    setTemplateMenu(false)
    setPendingSend(false)
  }

  const pickAttachments = async () => {
    const files = await window.onemail.pickAttachments()
    setAttachments((current) => [...current, ...files])
  }

  const aiDraft = async (instruction: string) => {
    if (!instruction.trim()) return
    const previous = html()
    const original = text()
    const next = await request({kind:'draft',instruction,tone:settings?.ai.writing[accountId]?.tone || 'natural'})
    if (next) setRevision({original,next,html:previous})
  }
  const closeSaved = () => {
    if (publishing.current || sendingNow.current) return
    void save(true).then(() => {close(); void useApp.getState().loadMail()}).catch(report)
  }
  useEffect(() => {
    const handle = (event:KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || pickerField || dialog) return
      if (event.key === 'Escape') {
        event.preventDefault()
        if (preview) setPreview(false)
        else if (revision) setRevision(undefined)
        else closeSaved()
      } else if (event.ctrlKey && event.key === 'Enter' && !revision && !preview) {
        event.preventDefault()
        void send()
      }
    }
    document.addEventListener('keydown',handle)
    return () => document.removeEventListener('keydown',handle)
  })
  useEffect(() => {setPendingSend(false)},[to,cc,bcc,accountId,attachments,subject])

  const dictate = () => {
    if (dictating) {
      dictationRef.current?.stop()
      return
    }
    const speechWindow = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string
        interimResults: boolean
        continuous: boolean
        onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
        onerror: () => void
        onend: () => void
        start: () => void
        stop: () => void
      }
      webkitSpeechRecognition?: new () => {
        lang: string
        interimResults: boolean
        continuous: boolean
        onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
        onerror: () => void
        onend: () => void
        start: () => void
        stop: () => void
      }
    }
    const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
    if (!SpeechRecognition) {
      toast('error', t('compose.voice.unsupported'))
      return
    }
    const recognition = new SpeechRecognition()
    recognition.lang = i18n.language === 'en' ? 'en-US' : 'zh-CN'
    recognition.interimResults = true
    recognition.continuous = false
    let finalText = ''
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results).map((result) => result[0]?.transcript ?? '').join(' ')
      finalText = transcript
      setDictationText(transcript)
    }
    recognition.onerror = () => {
      setDictating(false)
      setDictationText('')
      toast('error', t('compose.voice.failed'))
    }
    recognition.onend = () => {
      if (finalText && editorRef.current) editorRef.current.innerText += finalText
      setDictating(false)
      setDictationText('')
    }
    dictationRef.current = recognition
    setDictationText('')
    setDictating(true)
    recognition.start()
  }

  if (!draft) return null

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) closeSaved()
    }}>
      <div className="modal composer" onMouseDown={(event) => event.stopPropagation()}>
        <div className="composer-head">
          <div style={{ fontWeight: 700, fontSize: 14 }}>
            {draft.mode === 'reply' ? t('compose.title.reply') : draft.mode === 'replyAll' ? t('compose.title.replyAll') : draft.mode === 'forward' ? t('compose.title.forward') : t('compose.title.new')}
          </div>
          {savedAt ? <span className="faint" style={{ fontSize: 10.5 }}>{t('compose.draft.saved')}</span> : null}
          <span style={{ flex: 1 }} />
          <button className="icon-button" onClick={() => void save(false,true).catch(report)} title={t('compose.draft.save')}>
            <FileText size={16} />
          </button>
          <button className="icon-button" onClick={closeSaved} title={t('compose.close')}>
            <X size={17} />
          </button>
        </div>
        <div className="composer-field">
          <label>{t('compose.from')}</label>
          <select
            className="select"
            style={{ border: 0, background: 'transparent', padding: 0, width: 'auto', maxWidth: 360 }}
            value={accountId}
            onChange={(event) => {
              const next = accounts.find((item) => item.id === event.target.value)
              setAccountId(event.target.value)
              setFrom(next?.email || '')
            }}
          >
            {accounts.map((item) => (
              <option key={item.id} value={item.id}>{item.fullName ? `${item.fullName} <${item.email}>` : item.email}</option>
            ))}
          </select>
          {account ? (
            <select className="select" value={from || account.email} onChange={(event) => setFrom(event.target.value)}
              style={{ border: 0, background: 'transparent', padding: 0, width: 'auto' }} aria-label={t('compose.preview.from')}>
              <option value={account.email}>{account.email}</option>
              {account.aliases.map((alias) => <option key={alias} value={alias}>{alias}</option>)}
            </select>
          ) : null}
        </div>
        <RecipientField
          label={t('compose.to')}
          value={to}
          onChange={setTo}
          contacts={contactOptions}
          onPick={() => openPicker('to')}
          placeholder="name@example.com"
          extra={(
            <button className="faint" style={{ fontSize: 11, whiteSpace: 'nowrap' }} onClick={() => setShowCc((value) => !value)}>
              {t('compose.ccBcc')} <ChevronDown size={11} />
            </button>
          )}
        />
        {showCc ? (
          <>
            <RecipientField label={t('compose.cc')} value={cc} onChange={setCc} contacts={contactOptions} onPick={() => openPicker('cc')} placeholder={t('compose.optional')} />
            <RecipientField label={t('compose.bcc')} value={bcc} onChange={setBcc} contacts={contactOptions} onPick={() => openPicker('bcc')} placeholder={t('compose.optional')} />
          </>
        ) : null}
        <div className="composer-field">
          <label>{t('compose.subject')}</label>
          <input value={subject} onChange={(event) => setSubject(event.target.value)} placeholder={t('compose.subjectPlaceholder')} />
        </div>
        <div className="composer-body">
          <div
            ref={editorRef}
            className="composer-editor"
            contentEditable
            data-placeholder={t('compose.bodyPlaceholder')}
            suppressContentEditableWarning
            onInput={() => {
              setPendingSend(false)
              setBeforeAI(undefined)
              if (checkItems.length) setCheckItems(runChecks())
            }}
          />
          {attachments.length ? (
            <div className="attachment-grid" style={{ padding: '0 16px 12px', marginTop: 0 }}>
              {attachments.map((attachment) => (
                <div className="attachment-chip" key={attachment.id}>
                  <FileText size={17} />
                  <span style={{ minWidth: 0 }}>
                    <span className="name">{attachment.filename}</span>
                    <span className="size">{formatBytes(attachment.size)}</span>
                  </span>
                  <button className="icon-button" style={{ width: 24, height: 24 }} onClick={() => setAttachments((current) => current.filter((item) => item.id !== attachment.id))}>
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          {revision && <RevisionPreview revision={revision} apply={applyRevision} cancel={() => setRevision(undefined)}/>}
          <div className="composer-ai-bar" onMouseDown={event => event.preventDefault()}>
            <WritingBar busy={aiBusy} cancel={cancel} run={mode => void aiTransform(mode)} undo={beforeAI !== undefined ? () => {
              if (editorRef.current) editorRef.current.innerHTML = beforeAI
              setBeforeAI(undefined)
              setPendingSend(false)
            } : undefined}/>
            <span className="spacer"/>
            <button className="composer-check-btn" onClick={() => { setCheckItems(runChecks()); setPendingSend(false) }}>{t('compose.checks.title')}</button>
          </div>
          <div className="format-bar">
            <button className="icon-button" onClick={() => exec('bold')} title={t('compose.formatting.bold')}><Bold size={15} /></button>
            <button className="icon-button" onClick={() => exec('italic')} title={t('compose.formatting.italic')}><Italic size={15} /></button>
            <button className="icon-button" onClick={() => exec('underline')} title={t('compose.formatting.underline')}><Underline size={15} /></button>
            <span className="separator" />
            <button className="icon-button" onClick={() => exec('insertUnorderedList')} title={t('compose.formatting.bulletList')}><List size={15} /></button>
            <button className="icon-button" onClick={() => exec('insertOrderedList')} title={t('compose.formatting.numberedList')}><ListOrdered size={15} /></button>
            <button className="icon-button" title={t('compose.formatting.link')} onClick={() => setDialog('link')}><Link2 size={15} /></button>
            <button className="icon-button" title={t('compose.formatting.emoji')}><Smile size={15} /></button>
            <span className="separator" />
            <button className="icon-button" onClick={() => void pickAttachments()} title={t('compose.attach.add')}><Paperclip size={15} /></button>
            <button className="icon-button" onClick={() => setDialog('ai')} title={t('compose.ai.draft')}><Sparkles size={15} /></button>
            <button className="icon-button" onClick={() => setTemplateMenu((value) => !value)} title={t('compose.templates.title')}><FileText size={15} /></button>
            <button className="icon-button" onClick={dictate} title={t('compose.voice.dictate')}><Mic size={15} /></button>
            <span style={{ flex: 1 }} />
            {signature ? (
              <button className="pill-button" onClick={() => {
                if (editorRef.current) editorRef.current.innerHTML += `<div><br></div><div>${escapeHtml(signature).replace(/\n/g, '<br>')}</div>`
              }}>{t('compose.signature.insert')}</button>
            ) : null}
          </div>
          {templateMenu ? <div className="composer-template-menu">
            {(['received', 'review', 'meeting', 'invoice'] as const).map((key) => (
              <button key={key} onClick={() => insertTemplate(t(`compose.templates.${key}Text`))}>
                <b>{t(`compose.templates.${key}`)}</b>
                <span>{t(`compose.templates.${key}Text`)}</span>
              </button>
            ))}
          </div> : null}
        </div>
        {checkItems.length ? (
          <div className="send-checks">
            <div className="send-checks-head">
              <span>{t('compose.checks.title')}</span>
              <em>{t('compose.checks.pending', { count: checkItems.filter((item) => !item.ok).length })}</em>
              <button onClick={() => { setCheckItems([]); setPendingSend(false) }}>{t('compose.checks.hide')}</button>
            </div>
            {checkItems.map((item, index) => (
              <div key={index} className={cn('send-check', item.ok ? 'ok' : 'warn')}>
                <span className="send-check-icon">{item.ok ? '✓' : '!'}</span>
                {item.text}
              </div>
            ))}
          </div>
        ) : null}
        <div className="composer-foot">
          <div className="send-wrap">
            <button className="btn primary" disabled={sending} onClick={() => void send()}>
              {sending ? <span className="spinner" /> : <Send size={15} />}
              {sending ? t('compose.send.sending') : pendingSend ? t('compose.send.anyway') : t('compose.send.label')}
            </button>
            <button className="btn primary send-caret" onClick={() => setSendMenu((value) => !value)} title={t('compose.send.later')}>
              <ChevronDown size={14} />
            </button>
            {sendMenu ? (
              <div className="send-menu">
                <button onClick={() => void schedule(Date.now() + 60 * 60 * 1000)}>{t('compose.schedule.inOneHour')}</button>
                <button onClick={() => {
                  const date = new Date()
                  date.setHours(18, 0, 0, 0)
                  if (date.getTime() < Date.now()) date.setDate(date.getDate() + 1)
                  void schedule(date.getTime())
                }}>{t('compose.schedule.todayAt')}</button>
                <button onClick={() => {
                  const date = new Date()
                  date.setDate(date.getDate() + 1)
                  date.setHours(9, 0, 0, 0)
                  void schedule(date.getTime())
                }}>{t('compose.schedule.tomorrowAt')}</button>
                <button onClick={() => {
                  setDialog('schedule')
                }}>{t('compose.schedule.custom')}</button>
              </div>
            ) : null}
          </div>
          <button className="icon-button" title={t('compose.draft.discard')} onClick={() => {
            if (!window.confirm(t('compose.draft.discardConfirm'))) return
            sendingNow.current = true
            void window.onemail.deleteDraft(draftId).then(() => {close(); void useApp.getState().loadMail()}).catch(report)
          }}><Trash2 size={16} /></button>
          <span className="spacer" />
          <span className="faint" style={{ fontSize: 10.5 }}>{t('compose.preview.shortcut')}</span>
        </div>
        {preview && <div className="modal-backdrop send-preview"><div className="modal small">
          <div className="modal-head"><b>{t('compose.preview.title')}</b></div>
          <div className="modal-body">
            <p>{t('compose.preview.from')}　{from || account?.email}</p><p>{t('compose.preview.to')}　{to}</p>
            {cc && <p>{t('compose.preview.cc')}　{cc}</p>}{bcc && <p>{t('compose.preview.bcc')}　{bcc}</p>}
            <h3>{subject || t('compose.preview.noSubject')}</h3><p style={{whiteSpace:'pre-wrap'}}>{text()}</p>
            {attachments.map(file => <div key={file.id}>{file.filename} · {formatBytes(file.size)}</div>)}
          </div><div className="modal-foot"><button className="btn" disabled={sending} onClick={() => setPreview(false)}>{t('compose.preview.back')}</button>
          <button className="btn primary" disabled={sending} onClick={() => void send()}>{t('compose.preview.confirm')}</button></div>
        </div></div>}
        {dialog === 'ai' ? (
          <PromptDialog
            title={t('compose.aiDraft.title')}
            description={t('compose.aiDraft.description')}
            placeholder={t('compose.aiDraft.placeholder')}
            multiline
            submitLabel={t('compose.aiDraft.submit')}
            onCancel={() => setDialog(null)}
            onSubmit={async (instruction) => {
              setDialog(null)
              await aiDraft(instruction)
            }}
          />
        ) : null}
        {dialog === 'link' ? (
          <PromptDialog
            title={t('compose.link.title')}
            placeholder={t('compose.link.placeholder')}
            initialValue="https://"
            submitLabel={t('compose.link.submit')}
            validate={(value) => /^https?:\/\//i.test(value.trim()) ? undefined : t('compose.link.invalid')}
            onCancel={() => setDialog(null)}
            onSubmit={(value) => {
              exec('createLink', value.trim())
              setDialog(null)
            }}
          />
        ) : null}
        {dialog === 'schedule' ? (
          <PromptDialog
            title={t('compose.schedule.title')}
            description={t('compose.schedule.description')}
            placeholder="2026-12-13T09:00"
            submitLabel={t('compose.schedule.submit')}
            validate={(value) => Number.isFinite(Date.parse(value)) ? undefined : t('compose.schedule.invalid')}
            onCancel={() => setDialog(null)}
            onSubmit={(value) => {
              const at = Date.parse(value)
              setDialog(null)
              void schedule(at)
            }}
          />
        ) : null}
        {pickerField ? (
          <div className="contact-picker-backdrop" onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPickerField(null)
          }}>
            <div className="contact-picker" onMouseDown={(event) => event.stopPropagation()}>
              <div className="contact-picker-head">
                <b>{t('compose.picker.title')} · {pickerField === 'to' ? t('compose.picker.to') : pickerField === 'cc' ? t('compose.picker.cc') : t('compose.picker.bcc')}</b>
                <button className="icon-button" onClick={() => setPickerField(null)}><X size={15} /></button>
              </div>
              <div className="contact-picker-search">
                <Search size={15} />
                <input
                  autoFocus
                  value={pickerQuery}
                  onChange={(event) => setPickerQuery(event.target.value)}
                  placeholder={t('compose.picker.search')}
                />
              </div>
              <div className="contact-picker-list">
                {pickerContacts.length === 0 ? <p className="faint" style={{ padding: 14 }}>{t('compose.picker.empty')}</p> : null}
                {pickerContacts.map((contact) => {
                  const checked = pickerSelected.has(contact.email.toLowerCase())
                  return (
                    <button
                      type="button"
                      key={contact.email}
                      className={cn('contact-pick-row', checked && 'selected')}
                      onClick={() => togglePicked(contact.email.toLowerCase())}
                    >
                      <Avatar name={contact.name} email={contact.email} size="small" />
                      <span className="meta">
                        <b>{contact.name || contact.email}</b>
                        <small>{contact.email}</small>
                      </span>
                      {contact.vip ? <Star size={12} className="vip-star" fill="currentColor" /> : null}
                      <span className="tick">{checked ? <Check size={15} /> : null}</span>
                    </button>
                  )
                })}
              </div>
              <div className="contact-picker-foot">
                <span className="faint">{t('compose.picker.selected', { count: pickerSelected.size })}</span>
                <span className="spacer" />
                <button className="btn" onClick={() => setPickerField(null)}>{t('compose.picker.cancel')}</button>
                <button className="btn primary" disabled={!pickerSelected.size} onClick={addPicked}>{t('compose.picker.add')}</button>
              </div>
            </div>
          </div>
        ) : null}
        {dictating ? (
          <div className="voice-hud">
            <span className="voice-hud-mark"><Mic size={18} /></span>
            <div>
              <b>{t('compose.voice.listening')}</b>
              <span>{dictationText || t('compose.voice.prompt')}</span>
            </div>
            <button className="btn" onClick={() => dictationRef.current?.stop()}>{t('compose.voice.stop')}</button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
