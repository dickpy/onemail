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
      <button type="button" className="recipient-pick" title="从通讯录选择" onClick={onPick}>
        <Users size={15} />
      </button>
      {extra}
    </div>
  )
}

export function Composer() {
  const draft = useApp((state) => state.composer)
  const accounts = useApp((state) => state.accounts)
  const settings = useApp((state) => state.settings)
  const close = useApp((state) => state.closeComposer)
  const toast = useApp((state) => state.toast)
  const [accountId, setAccountId] = useState(draft?.accountId ?? accounts[0]?.id ?? '')
  const [to, setTo] = useState((draft?.to ?? []).map(addressLine).join(', '))
  const [cc, setCc] = useState((draft?.cc ?? []).map(addressLine).join(', '))
  const [bcc, setBcc] = useState((draft?.bcc ?? []).map(addressLine).join(', '))
  const [showCc, setShowCc] = useState(Boolean(draft?.cc?.length || draft?.bcc?.length))
  const [subject, setSubject] = useState(draft?.subject ?? '')
  const [attachments, setAttachments] = useState<DraftAttachment[]>(draft?.attachments ?? [])
  const [sending, setSending] = useState(false)
  const [sendMenu, setSendMenu] = useState(false)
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
      { ok: Boolean(to.trim()), text: '已填写收件人' },
      { ok: Boolean(subject.trim()), text: '已填写主题' },
      { ok: Boolean(body.trim()), text: '正文不为空' }
    ]
    const mentionsAttachment = /(附件|attach|enclosed|attachment)/i.test(body)
    items.push({
      ok: !mentionsAttachment || attachments.length > 0,
      text: mentionsAttachment && !attachments.length ? '正文提到附件，但没有添加附件' : '附件与正文一致'
    })
    const mentionsDeadline = /(截止|deadline|之前|by\s|due)/i.test(body)
    const hasDate = /(\d{1,2}\s*[月/.-]\s*\d{1,2})|(周[一二三四五六日])|(今天|明天|后天|本周|下周)/.test(body)
    items.push({
      ok: !mentionsDeadline || hasDate,
      text: mentionsDeadline && !hasDate ? '提到截止时间，但没有写具体日期' : '时间表述包含具体日期'
    })
    return items
  }

  const aiTransform = async (mode:keyof typeof styles) => {
    const selection = window.getSelection()
    const range = selection?.rangeCount && !selection.isCollapsed && editorRef.current?.contains(selection.getRangeAt(0).commonAncestorContainer)
      ? selection.getRangeAt(0).cloneRange() : undefined
    const source = range?.toString() || text()
    if (!source.trim()) return toast('info','先写一点内容，或选中要修改的文字')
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
    if (revision.html !== html()) return toast('info','草稿已修改，请重新生成。')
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
      from: account?.email,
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
        toast('error', `草稿未同步到服务器：${error instanceof Error ? error.message : String(error)}`)
      } finally { publishing.current = false }
    }
    setSavedAt(Date.now())
    if (!silent) toast('success', '草稿已保存')
  }

  useEffect(() => {
    const timer = setInterval(() => {
      const snapshot = JSON.stringify([accountId,to,cc,bcc,subject,html(),attachments])
      if (snapshot !== lastSaved.current && accountId && !sendingNow.current && !publishing.current) {
        lastSaved.current = snapshot
        void save().catch(report)
      }
    }, 1400)
    return () => clearInterval(timer)
  }, [to, cc, bcc, subject, attachments, accountId, remoteDraft])

  const send = async () => {
    if (sendingNow.current || publishing.current) return
    if (!accountId) {
      toast('error', '请选择发件账户')
      return
    }
    if (!to.trim()) {
      toast('error', '请添加至少一个收件人')
      return
    }
    if (!subject.trim() && !html().trim()) {
      toast('error', '邮件是空的')
      return
    }
    const items = runChecks()
    setCheckItems(items)
    if (items.some((item) => !item.ok) && !pendingSend) {
      setPendingSend(true)
      toast('info', '发送前检查有提醒，确认后再点一次发送')
      return
    }
    if (!preview) {
      setPreview(true)
      return
    }
    sendingNow.current = true
    setSending(true)
    try {
      const result = await window.onemail.sendMail({
        accountId,
        from: account ? `${account.fullName || account.displayName} <${account.email}>` : undefined,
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
      })
      if (result.ok) {
        await window.onemail.deleteDraft(draftId)
        toast('success', '邮件已发送')
        if (useApp.getState().settings?.sounds.sent) playNotificationSound('sent', useApp.getState().settings?.sounds.volume)
        close()
        void useApp.getState().loadMail()
      }
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      sendingNow.current = false
      setSending(false)
    }
  }

  const schedule = async (sendAt: number) => {
    if (!accountId) {
      toast('error', '请选择发件账户')
      return
    }
    try {
      await window.onemail.scheduleMail({
        accountId,
        from: account ? `${account.fullName || account.displayName} <${account.email}>` : undefined,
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
      toast('success', `已安排在 ${new Date(sendAt).toLocaleString('zh-CN')} 发送`)
      close()
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    }
  }

  const exec = (command: string, value?: string) => {
    editorRef.current?.focus()
    document.execCommand(command, false, value)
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
      toast('error', '此系统不支持语音听写')
      return
    }
    const recognition = new SpeechRecognition()
    recognition.lang = 'zh-CN'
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
      toast('error', '没有听清，请再试一次')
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
            {draft.mode === 'reply' ? '回复' : draft.mode === 'replyAll' ? '回复所有人' : draft.mode === 'forward' ? '转发' : '新建邮件'}
          </div>
          {savedAt ? <span className="faint" style={{ fontSize: 10.5 }}>草稿已保存</span> : null}
          <span style={{ flex: 1 }} />
          <button className="icon-button" onClick={() => void save(false,true).catch(report)} title="保存草稿">
            <FileText size={16} />
          </button>
          <button className="icon-button" onClick={closeSaved} title="关闭">
            <X size={17} />
          </button>
        </div>
        <div className="composer-field">
          <label>发件人</label>
          <select
            className="select"
            style={{ border: 0, background: 'transparent', padding: 0, width: 'auto', maxWidth: 360 }}
            value={accountId}
            onChange={(event) => setAccountId(event.target.value)}
          >
            {accounts.map((item) => (
              <option key={item.id} value={item.id}>{item.fullName ? `${item.fullName} <${item.email}>` : item.email}</option>
            ))}
          </select>
          {account?.aliases.length ? (
            <select className="select" style={{ border: 0, background: 'transparent', padding: 0, width: 'auto' }}>
              {account.aliases.map((alias) => <option key={alias}>{alias}</option>)}
            </select>
          ) : null}
        </div>
        <RecipientField
          label="收件人"
          value={to}
          onChange={setTo}
          contacts={contactOptions}
          onPick={() => openPicker('to')}
          placeholder="name@example.com"
          extra={(
            <button className="faint" style={{ fontSize: 11, whiteSpace: 'nowrap' }} onClick={() => setShowCc((value) => !value)}>
              抄送/密送 <ChevronDown size={11} />
            </button>
          )}
        />
        {showCc ? (
          <>
            <RecipientField label="抄送" value={cc} onChange={setCc} contacts={contactOptions} onPick={() => openPicker('cc')} placeholder="可选" />
            <RecipientField label="密送" value={bcc} onChange={setBcc} contacts={contactOptions} onPick={() => openPicker('bcc')} placeholder="可选" />
          </>
        ) : null}
        <div className="composer-field">
          <label>主题</label>
          <input value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="邮件主题" />
        </div>
        <div className="composer-body">
          <div
            ref={editorRef}
            className="composer-editor"
            contentEditable
            data-placeholder="写点什么…"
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
            <button className="composer-check-btn" onClick={() => { setCheckItems(runChecks()); setPendingSend(false) }}>发送前检查</button>
          </div>
          <div className="format-bar">
            <button className="icon-button" onClick={() => exec('bold')} title="粗体"><Bold size={15} /></button>
            <button className="icon-button" onClick={() => exec('italic')} title="斜体"><Italic size={15} /></button>
            <button className="icon-button" onClick={() => exec('underline')} title="下划线"><Underline size={15} /></button>
            <span className="separator" />
            <button className="icon-button" onClick={() => exec('insertUnorderedList')} title="项目符号"><List size={15} /></button>
            <button className="icon-button" onClick={() => exec('insertOrderedList')} title="编号"><ListOrdered size={15} /></button>
            <button className="icon-button" title="链接" onClick={() => setDialog('link')}><Link2 size={15} /></button>
            <button className="icon-button" title="表情"><Smile size={15} /></button>
            <span className="separator" />
            <button className="icon-button" onClick={() => void pickAttachments()} title="添加附件"><Paperclip size={15} /></button>
            <button className="icon-button" onClick={() => setDialog('ai')} title="AI 起草"><Sparkles size={15} /></button>
            <button className="icon-button" onClick={dictate} title="语音听写"><Mic size={15} /></button>
            <span style={{ flex: 1 }} />
            {signature ? (
              <button className="pill-button" onClick={() => {
                if (editorRef.current) editorRef.current.innerHTML += `<div><br></div><div>${escapeHtml(signature).replace(/\n/g, '<br>')}</div>`
              }}>插入签名</button>
            ) : null}
          </div>
        </div>
        {checkItems.length ? (
          <div className="send-checks">
            <div className="send-checks-head">
              <span>发送前检查</span>
              <em>{checkItems.filter((item) => !item.ok).length} 项待确认</em>
              <button onClick={() => { setCheckItems([]); setPendingSend(false) }}>隐藏</button>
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
              {sending ? '发送中…' : pendingSend ? '仍然发送' : '发送'}
            </button>
            <button className="btn primary send-caret" onClick={() => setSendMenu((value) => !value)} title="稍后发送">
              <ChevronDown size={14} />
            </button>
            {sendMenu ? (
              <div className="send-menu">
                <button onClick={() => void schedule(Date.now() + 60 * 60 * 1000)}>1 小时后</button>
                <button onClick={() => {
                  const date = new Date()
                  date.setHours(18, 0, 0, 0)
                  if (date.getTime() < Date.now()) date.setDate(date.getDate() + 1)
                  void schedule(date.getTime())
                }}>今天 18:00</button>
                <button onClick={() => {
                  const date = new Date()
                  date.setDate(date.getDate() + 1)
                  date.setHours(9, 0, 0, 0)
                  void schedule(date.getTime())
                }}>明天 09:00</button>
                <button onClick={() => {
                  setDialog('schedule')
                }}>自定义…</button>
              </div>
            ) : null}
          </div>
          <button className="icon-button" title="丢弃草稿" onClick={() => {
            sendingNow.current = true
            void window.onemail.deleteDraft(draftId).then(() => {close(); void useApp.getState().loadMail()}).catch(report)
          }}><Trash2 size={16} /></button>
          <span className="spacer" />
          <span className="faint" style={{ fontSize: 10.5 }}>Ctrl+Enter 预览</span>
        </div>
        {preview && <div className="modal-backdrop send-preview"><div className="modal small">
          <div className="modal-head"><b>发送预览</b></div>
          <div className="modal-body">
            <p>发件人　{account?.email}</p><p>收件人　{to}</p>
            {cc && <p>抄送　{cc}</p>}{bcc && <p>密送　{bcc}</p>}
            <h3>{subject || '无主题'}</h3><p style={{whiteSpace:'pre-wrap'}}>{text()}</p>
            {attachments.map(file => <div key={file.id}>{file.filename} · {formatBytes(file.size)}</div>)}
          </div><div className="modal-foot"><button className="btn" disabled={sending} onClick={() => setPreview(false)}>返回编辑</button>
          <button className="btn primary" disabled={sending} onClick={() => void send()}>确认发送</button></div>
        </div></div>}
        {dialog === 'ai' ? (
          <PromptDialog
            title="AI 起草"
            description="说明这封邮件想说什么，生成后可以预览修改。"
            placeholder="例如：感谢对方，确认周五下午可以开会"
            multiline
            submitLabel="生成草稿"
            onCancel={() => setDialog(null)}
            onSubmit={async (instruction) => {
              setDialog(null)
              await aiDraft(instruction)
            }}
          />
        ) : null}
        {dialog === 'link' ? (
          <PromptDialog
            title="插入链接"
            placeholder="https://example.com"
            initialValue="https://"
            submitLabel="插入"
            validate={(value) => /^https?:\/\//i.test(value.trim()) ? undefined : '请输入 http:// 或 https:// 链接'}
            onCancel={() => setDialog(null)}
            onSubmit={(value) => {
              exec('createLink', value.trim())
              setDialog(null)
            }}
          />
        ) : null}
        {dialog === 'schedule' ? (
          <PromptDialog
            title="自定义发送时间"
            description="输入本地时间，例如 2026-12-13T09:00。"
            placeholder="2026-12-13T09:00"
            submitLabel="安排发送"
            validate={(value) => Number.isFinite(Date.parse(value)) ? undefined : '时间格式无效'}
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
                <b>从通讯录选择 · {pickerField === 'to' ? '收件人' : pickerField === 'cc' ? '抄送' : '密送'}</b>
                <button className="icon-button" onClick={() => setPickerField(null)}><X size={15} /></button>
              </div>
              <div className="contact-picker-search">
                <Search size={15} />
                <input
                  autoFocus
                  value={pickerQuery}
                  onChange={(event) => setPickerQuery(event.target.value)}
                  placeholder="搜索姓名或邮箱"
                />
              </div>
              <div className="contact-picker-list">
                {pickerContacts.length === 0 ? <p className="faint" style={{ padding: 14 }}>没有匹配的联系人</p> : null}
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
                <span className="faint">已选 {pickerSelected.size} 位</span>
                <span className="spacer" />
                <button className="btn" onClick={() => setPickerField(null)}>取消</button>
                <button className="btn primary" disabled={!pickerSelected.size} onClick={addPicked}>添加</button>
              </div>
            </div>
          </div>
        ) : null}
        {dictating ? (
          <div className="voice-hud">
            <span className="voice-hud-mark"><Mic size={18} /></span>
            <div>
              <b>正在听写</b>
              <span>{dictationText || '请开始说话…'}</span>
            </div>
            <button className="btn" onClick={() => dictationRef.current?.stop()}>停止</button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
