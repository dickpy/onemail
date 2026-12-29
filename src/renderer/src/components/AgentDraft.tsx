import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  ExternalLink,
  FileText,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Mail,
  Paperclip,
  Redo2,
  RemoveFormatting,
  Save,
  Send,
  Smile,
  Strikethrough,
  Underline,
  Undo2,
  UserSearch,
  X
} from 'lucide-react'
import type { Account, AttachmentPreview, Contact, Draft, DraftAttachment } from '../../../shared/types'
import { contentIdReferences, normalizeContentId } from '../../../shared/inlineImages'
import { cleanAddressList, parseAddressText, validAddressText } from '../draftRecipients'
import { submitMessage } from '../mailActions'
import { useApp } from '../store'
import { addressLine, escapeHtml, fileToDataUrl, formatBytes, parseAddresses } from '../utils'
import { composeEmailBodyHtml, COMPOSER_EMAIL_BODY_STYLE, unwrapEmailBodyHtml } from '../emailBody'
import { AttachmentPreviewContent } from './ui/AttachmentPreviewContent'
import { PromptDialog } from './PromptDialog'
import { QuickPhrases } from './QuickPhrases'
import { ContactPickerModal, DraftRecipientField, loadContactOptions } from './RecipientPicker'

export type Preview = Pick<Draft, 'subject' | 'text'> & { to?: string; cc?: string; html?: string }
type DraftSnapshot = {
  subject: string
  text: string
  to: string
  cc: string
  bcc: string
  html: string
  attachments: DraftAttachment[]
}
export type WorkingDraft = Preview & {
  id: string
  accountId: string
  recipient: string
  cc?: string
  bcc?: string
  html?: string
  from?: string
  attachments?: DraftAttachment[]
  reply?: Partial<Draft>
  previous?: DraftSnapshot
}

const EMAIL_HEADER = /^[^@\s<>(),;{}[\]]+@[^@\s<>(),;{}[\]]+\.[^@\s<>(),;{}[\]]+$/
const IMAGE_EXTENSION = /\.(png|jpe?g|gif|webp|bmp)$/i
const EMOJIS = ['😀', '😄', '😊', '🙂', '🤝', '👍', '🙏', '🎉', '✅', '📎', '📅', '⏰', '💡', '✨', '🔥', '⭐', '📝']
const PASTE_TAGS = new Set([
  'P', 'DIV', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'A', 'UL', 'OL', 'LI',
  'BLOCKQUOTE', 'H1', 'H2', 'H3', 'HR', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'SPAN', 'FONT'
])

function safePasteHtml(raw: string): string {
  const parsed = new DOMParser().parseFromString(raw, 'text/html')
  parsed.querySelectorAll('script,style,meta,link,object,embed,iframe,svg,canvas,button,input,select,textarea').forEach(node => node.remove())
  for (const element of Array.from(parsed.body.querySelectorAll('*'))) {
    if (!element.isConnected) continue
    const tag = element.tagName.toUpperCase()
    if (!PASTE_TAGS.has(tag) || (tag === 'FONT' && !element.getAttribute('color'))) {
      const fragment = parsed.createDocumentFragment()
      while (element.firstChild) fragment.appendChild(element.firstChild)
      element.replaceWith(fragment)
      continue
    }
    const href = tag === 'A' ? element.getAttribute('href')?.trim() ?? '' : ''
    const color = tag === 'FONT' ? element.getAttribute('color') ?? '' : ''
    for (const attribute of Array.from(element.attributes)) element.removeAttribute(attribute.name)
    if (tag === 'A' && /^(?:https?:|mailto:)/i.test(href)) element.setAttribute('href', href)
    if (tag === 'FONT' && /^#[0-9a-f]{3,8}$/i.test(color)) element.setAttribute('color', color)
  }
  return parsed.body.innerHTML
}

function textToHtml(value: string): string {
  if (!value) return ''
  return `<div>${escapeHtml(value.replace(/\r\n?/g, '\n')).replace(/\n/g, '<br>')}</div>`
}

// Only interpret a completed, explicit plain-text draft block. Header lines are
// accepted only while each line matches a known label and valid email addresses.
export function parsePreview(text: string): { prose: string; preview?: Preview; partial?: boolean } {
  const match = /(?:^|\n)```onemail-draft[ \t]*\r?\n/i.exec(text)
  if (!match) return { prose: text }
  const prose = text.slice(0, match.index).trim()
  const rest = text.slice(match.index + match[0].length)
  const end = /\n```[ \t]*(?:\r?\n|$)/.exec(rest)
  if (!end) return { prose, partial: true }
  const raw = rest.slice(0, end.index).replace(/^\r?\n/, '').replace(/\r?\n$/, '')
  const lines = raw.split(/\r?\n/)
  const headers: Record<string, string> = {}
  let cursor = 0
  while (cursor < lines.length) {
    const header = /^(Subject|主题|To|收件人|Cc|抄送)[:：][ \t]*(.*)$/i.exec(lines[cursor])
    if (!header) break
    const key = header[1].toLowerCase()
    const canonical = key === 'subject' || key === '主题' ? 'subject' : key === 'to' || key === '收件人' ? 'to' : 'cc'
    if (canonical !== 'subject') {
      const value = cleanAddressList(header[2])
      const items = parseAddressText(value)
      if (value && items.length && items.every(item => EMAIL_HEADER.test(item.email))) {
        headers[canonical] = value
        cursor += 1
        continue
      }
      break
    }
    headers.subject = header[2].trim()
    cursor += 1
  }
  const body = lines.slice(cursor).join('\n').trim()
  return {
    prose: [prose, rest.slice(end.index + end[0].length).trim()].filter(Boolean).join('\n'),
    preview: body ? { subject: headers.subject ?? '', text: body, ...headers } : undefined
  }
}

function snapshotOf(draft: WorkingDraft): DraftSnapshot {
  return {
    subject: draft.subject,
    text: draft.text,
    to: draft.recipient,
    cc: draft.cc ?? '',
    bcc: draft.bcc ?? '',
    html: draft.html ?? textToHtml(draft.text),
    attachments: draft.attachments ?? []
  }
}

export function workingDraft(preview: Preview, accountId: string, current?: WorkingDraft): WorkingDraft {
  const to = preview.to !== undefined ? preview.to : current?.recipient ?? ''
  const cc = preview.cc !== undefined ? preview.cc : current?.cc ?? ''
  if (!current) {
    return {
      ...preview, accountId, recipient: to, cc, bcc: '', html: preview.html ?? textToHtml(preview.text),
      attachments: [], id: crypto.randomUUID()
    }
  }
  return {
    ...current,
    ...preview,
    recipient: to,
    cc,
    html: preview.html ?? (preview.text !== current.text ? textToHtml(preview.text) : current.html),
    subject: preview.subject || current.subject,
    previous: snapshotOf(current)
  }
}

function AttachmentChip({ attachment, onOpen, onRemove }: {
  attachment: DraftAttachment
  onOpen: () => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const [thumbnail, setThumbnail] = useState<string>()
  const isImage = attachment.contentType.startsWith('image/') || IMAGE_EXTENSION.test(attachment.filename)
  useEffect(() => {
    let active = true
    setThumbnail(undefined)
    if (!attachment.path || !isImage) return
    void window.onemail.previewLocalFile(attachment.path).then(preview => {
      if (active && preview.kind === 'image') setThumbnail(preview.content)
    }).catch(() => undefined)
    return () => { active = false }
  }, [attachment.id, attachment.path, attachment.contentType])
  return <div className="attachment-chip compose-attachment-chip draft-attachment-chip">
    <button type="button" className="compose-attachment-open" onClick={onOpen} title={t('compose.attach.preview', { filename: attachment.filename })}>
      {thumbnail ? <img className="attachment-thumb" src={thumbnail} alt="" draggable={false} /> : <FileText size={17} />}
      <span style={{ minWidth: 0 }}>
        <span className="name">{attachment.filename}</span>
        <span className="size">{formatBytes(attachment.size)}</span>
      </span>
    </button>
    <button type="button" className="icon-button" style={{ width: 24, height: 24 }} title={t('compose.attach.remove')} onClick={onRemove}>
      <X size={13} />
    </button>
  </div>
}

export function AgentDraft({ draft, accounts, originalId, sourceIds, onChange, onClose, onHandoff }: {
  draft: WorkingDraft
  accounts: Account[]
  originalId?: string
  sourceIds?: string[]
  onChange: (next: WorkingDraft) => void
  onClose: () => void
  onHandoff: () => void
}) {
  const { t, i18n } = useTranslation()
  const toast = useApp(state => state.toast)
  const settings = useApp(state => state.settings)
  const [saving, setSaving] = useState(false)
  const [sending, setSending] = useState(false)
  const [remoteDraft, setRemoteDraft] = useState({
    remoteDraftId: draft.reply?.remoteDraftId,
    remoteDraftUid: draft.reply?.remoteDraftUid,
    remoteDraftFolder: draft.reply?.remoteDraftFolder
  })
  const [contacts, setContacts] = useState<Contact[]>([])
  const [pickerField, setPickerField] = useState<'to' | 'cc' | 'bcc' | null>(null)
  const [showCc, setShowCc] = useState(Boolean(draft.cc || draft.bcc || draft.reply?.cc?.length || draft.reply?.bcc?.length))
  const [linkOpen, setLinkOpen] = useState(false)
  const [templateOpen, setTemplateOpen] = useState(false)
  const [toolbarMenu, setToolbarMenu] = useState<'emoji' | null>(null)
  const [attachmentPreview, setAttachmentPreview] = useState<{ attachment: DraftAttachment; preview: AttachmentPreview } | null>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const savedSelection = useRef<Range | null>(null)
  const phraseRange = useRef<Range | undefined>(undefined)
  const attachmentsRef = useRef<DraftAttachment[]>(draft.attachments ?? draft.reply?.attachments ?? [])
  const [attachments, setAttachmentsState] = useState<DraftAttachment[]>(attachmentsRef.current)
  const lastRendered = useRef<{ html: string; draftId: string }>({ html: '', draftId: '' })
  const latestDraftRef = useRef(draft)
  latestDraftRef.current = draft

  const account = accounts.find(item => item.id === draft.accountId) ?? accounts[0]
  const accountKey = accounts.map(item => item.id).join(',')
  const from = draft.from && account && (draft.from === account.email || account.aliases.includes(draft.from))
    ? draft.from : account?.email

  const setAttachments = (next: DraftAttachment[] | ((current: DraftAttachment[]) => DraftAttachment[])) => {
    const value = typeof next === 'function' ? next(attachmentsRef.current) : next
    attachmentsRef.current = value
    setAttachmentsState(value)
    onChange({ ...latestDraftRef.current, attachments: value })
  }

  const change = (patch: Partial<WorkingDraft>) => onChange({ ...draft, ...patch })

  useEffect(() => {
    let cancelled = false
    void loadContactOptions(accounts).then(items => {
      if (cancelled) return
      setContacts(current => {
        const map = new Map(current.map(item => [item.email.toLowerCase(), item]))
        for (const item of items) map.set(item.email.toLowerCase(), { ...map.get(item.email.toLowerCase()), ...item })
        return [...map.values()]
      })
    }).catch(() => undefined)
    return () => { cancelled = true }
  }, [accountKey])

  useEffect(() => {
    if (draft.cc || draft.bcc) setShowCc(true)
  }, [Boolean(draft.cc || draft.bcc)])

  useEffect(() => {
    const appendEvent = (event: Event) => {
      const incoming = (event as CustomEvent<DraftAttachment[]>).detail || []
      if (!incoming.length) return
      const existingPaths = new Set(attachmentsRef.current.map(item => item.path).filter(Boolean))
      setAttachments([...attachmentsRef.current, ...incoming.filter(item => !item.path || !existingPaths.has(item.path))])
    }
    window.addEventListener('onemail:append-draft-files', appendEvent)
    return () => window.removeEventListener('onemail:append-draft-files', appendEvent)
  }, [])

  useEffect(() => {
    if (!linkOpen && !attachmentPreview && !toolbarMenu && !templateOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      event.stopPropagation()
      if (linkOpen) setLinkOpen(false)
      else if (attachmentPreview) setAttachmentPreview(null)
      else if (toolbarMenu) setToolbarMenu(null)
      else if (templateOpen) setTemplateOpen(false)
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [linkOpen, attachmentPreview, toolbarMenu, templateOpen])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    const initialHtml = draft.html || textToHtml(draft.text)
    if (lastRendered.current.draftId !== draft.id || lastRendered.current.html !== initialHtml) {
      const focused = document.activeElement === editor
      if (!focused || lastRendered.current.draftId !== draft.id) {
        editor.innerHTML = unwrapEmailBodyHtml(initialHtml)
        void hydrateInlineImages()
      }
      lastRendered.current = { html: initialHtml, draftId: draft.id }
    }
  }, [draft.id, draft.html, draft.text])

  const hydrateInlineImages = async () => {
    const editor = editorRef.current
    if (!editor) return
    for (const image of Array.from(editor.querySelectorAll<HTMLImageElement>('img'))) {
      const cid = image.getAttribute('data-onemail-cid') || (image.src.startsWith('cid:') ? image.src.slice(4) : '')
      if (!cid) continue
      image.setAttribute('data-onemail-cid', cid)
      const attachment = attachmentsRef.current.find(item => item.contentId === cid)
      if (!attachment?.path) continue
      try {
        const preview = await window.onemail.previewLocalFile(attachment.path)
        if (preview.kind === 'image') image.setAttribute('src', preview.content)
      } catch {
        // Inline image may already be gone.
      }
    }
  }

  const saveSelection = () => {
    const selection = window.getSelection()
    if (!selection?.rangeCount) return
    const range = selection.getRangeAt(0)
    if (editorRef.current?.contains(range.commonAncestorContainer)) savedSelection.current = range.cloneRange()
  }

  const restoreSelection = () => {
    const editor = editorRef.current
    if (!editor) return
    editor.focus()
    if (savedSelection.current && editor.contains(savedSelection.current.commonAncestorContainer)) {
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(savedSelection.current)
    }
  }

  const exec = (command: string, value?: string) => {
    restoreSelection()
    if (!['undo', 'redo', 'insertText'].includes(command)) {
      document.execCommand('styleWithCSS', false, 'true')
    }
    document.execCommand(command, false, value)
    saveSelection()
    syncFromEditor()
  }

  const syncFromEditor = () => {
    const editor = editorRef.current
    if (!editor) return
    const inner = editor.innerHTML
    lastRendered.current = { html: inner, draftId: draft.id }
    onChange({
      ...latestDraftRef.current,
      text: editor.innerText.replace(/\u00a0/g, ' '),
      html: composeEmailBodyHtml(inner, COMPOSER_EMAIL_BODY_STYLE, 'compose')
    })
  }

  const outgoingHtml = () => {
    const clone = editorRef.current?.cloneNode(true) as HTMLDivElement | null
    if (!clone) return draft.html || textToHtml(draft.text)
    clone.querySelectorAll<HTMLImageElement>('img[data-onemail-cid]').forEach(image => {
      const cid = image.getAttribute('data-onemail-cid')
      if (cid) image.setAttribute('src', `cid:${cid}`)
      image.removeAttribute('data-onemail-cid')
    })
    return composeEmailBodyHtml(clone.innerHTML, COMPOSER_EMAIL_BODY_STYLE, 'compose')
  }

  const liveAttachments = (markup: string) => {
    const inlineIds = new Set(contentIdReferences(markup))
    return attachments.filter(item => !item.contentId || inlineIds.has(normalizeContentId(item.contentId)))
  }

  const insertInlineFiles = async (files: File[], savedRange?: Range) => {
    const editor = editorRef.current
    if (!editor) return
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue
      try {
        const dataUrl = await fileToDataUrl(file)
        const attachment = await window.onemail.saveInlineImage(dataUrl, file.name || `pasted-image-${Date.now()}.png`)
        setAttachments([...attachmentsRef.current, attachment])
        editor.focus()
        const selection = window.getSelection()
        if (savedRange && editor.contains(savedRange.commonAncestorContainer)) {
          selection?.removeAllRanges()
          selection?.addRange(savedRange)
        } else {
          const range = document.createRange()
          range.selectNodeContents(editor)
          range.collapse(false)
          selection?.removeAllRanges()
          selection?.addRange(range)
        }
        document.execCommand('insertHTML', false, `<img src="${dataUrl}" data-onemail-cid="${escapeHtml(attachment.contentId || '')}" alt="${escapeHtml(file.name || '')}" style="max-width:100%;height:auto">`)
        syncFromEditor()
      } catch (error) {
        toast('error', String(error))
      }
    }
  }

  const pasteClipboardFiles = async (files: File[], savedRange?: Range) => {
    const inlineImages: File[] = []
    const extras: DraftAttachment[] = []
    for (const file of files) {
      const localPath = window.onemail.filePath(file)
      const isImage = file.type.startsWith('image/')
      if (isImage && (!localPath || !IMAGE_EXTENSION.test(file.name))) {
        inlineImages.push(file)
      } else if (localPath) {
        extras.push({
          id: crypto.randomUUID(), filename: file.name,
          contentType: file.type || 'application/octet-stream', size: file.size, path: localPath
        })
      }
    }
    if (extras.length) setAttachments([...attachmentsRef.current, ...extras])
    if (inlineImages.length) await insertInlineFiles(inlineImages, savedRange)
  }

  const pickAttachments = async () => {
    const files = await window.onemail.pickAttachments()
    if (files.length) setAttachments([...attachmentsRef.current, ...files.filter(item => !attachmentsRef.current.some(existing => existing.path === item.path))])
  }

  const openAttachment = async (attachment: DraftAttachment) => {
    if (!attachment.path) return
    try {
      const preview = await window.onemail.previewLocalFile(attachment.path)
      if (preview.kind === 'other' || preview.kind === 'document') {
        const error = await window.onemail.openPath(attachment.path)
        if (error) toast('error', t('compose.attach.openFailed', { error }))
        return
      }
      setAttachmentPreview({ attachment, preview })
    } catch {
      const error = await window.onemail.openPath(attachment.path)
      if (error) toast('error', t('compose.attach.openFailed', { error }))
    }
  }

  const target = async (mode: 'reply' | 'replyAll' = 'reply') => {
    const targetId = originalId ?? sourceIds?.[0]
    if (!targetId) return
    try {
      const source = await window.onemail.getMessage(targetId)
      if (!accounts.some(accountItem => accountItem.id === source.accountId)) return
      const own = new Set(accounts.flatMap(item => [item.email, ...item.aliases]).map(email => email.toLowerCase()))
      const external = (list: Array<{ name: string; email: string }>) => list.filter(item => item.email && !own.has(item.email.toLowerCase()))
      const dedupe = (list: Array<{ name: string; email: string }>) => {
        const seen = new Set<string>()
        return list.filter(item => {
          const key = item.email.toLowerCase()
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })
      }
      const toList = mode === 'replyAll' ? dedupe([...external([source.from]), ...external(source.to)]) : dedupe(external(source.replyTo?.[0] ? [source.replyTo[0]] : [source.from]))
      const toKeys = new Set(toList.map(item => item.email.toLowerCase()))
      const ccList = mode === 'replyAll' ? dedupe(external(source.cc)).filter(item => !toKeys.has(item.email.toLowerCase())) : []
      const reply: Partial<Draft> = {
        mode, accountId: source.accountId, sourceId: source.id,
        to: toList, cc: ccList,
        inReplyTo: source.messageId,
        references: [...(source.references ?? []), source.messageId].filter(Boolean),
        attachments: source.attachments.filter(item => item.path && !item.inline).map(item => ({ ...item, path: item.path! }))
      }
      const toText = toList.map(addressLine).join(', ')
      const ccText = ccList.map(addressLine).join(', ')
      if (ccText) setShowCc(true)
      const incomingAttachments = reply.attachments as DraftAttachment[] | undefined
      if (incomingAttachments) attachmentsRef.current = incomingAttachments
      setAttachmentsState(incomingAttachments ?? [])
      onChange({
        ...draft,
        accountId: source.accountId,
        reply,
        subject: /^re:/i.test(draft.subject) ? draft.subject : (/^re:/i.test(source.subject) ? source.subject : `Re: ${source.subject}`),
        recipient: toText,
        cc: ccText,
        attachments: incomingAttachments ?? []
      })
    } catch (error) {
      toast('error', String(error))
    }
  }

  const recognizeAddresses = async () => {
    const ids = [originalId, ...(sourceIds ?? [])].filter((id): id is string => Boolean(id))
    const uniqueIds = [...new Set(ids)].slice(0, 5)
    const own = new Set(accounts.flatMap(item => [item.email, ...item.aliases]).map(email => email.toLowerCase()))
    const toMap = new Map<string, string>()
    const ccMap = new Map<string, string>()
    const add = (map: Map<string, string>, list: Array<{ name: string; email: string }>) => {
      for (const item of list) {
        const email = item.email?.trim()
        if (!email || own.has(email.toLowerCase()) || !EMAIL_HEADER.test(email)) continue
        map.set(email.toLowerCase(), item.name ? `${item.name} <${email}>` : email)
      }
    }
    for (const id of uniqueIds) {
      try {
        const mail = await window.onemail.getMessage(id)
        const replyTargets = mail.replyTo?.length ? mail.replyTo : [mail.from]
        add(toMap, replyTargets)
        if (!toMap.size) add(toMap, mail.to)
      } catch {
        // Skip unavailable source mail.
      }
    }
    const text = `${draft.subject}\n${draft.text}`
    const mentioned = [...text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)].map(match => match[0])
    if (!toMap.size) {
      for (const email of mentioned) {
        if (!own.has(email.toLowerCase())) toMap.set(email.toLowerCase(), email)
      }
    } else {
      for (const email of mentioned) {
        if (!own.has(email.toLowerCase()) && !toMap.has(email.toLowerCase())) ccMap.set(email.toLowerCase(), email)
      }
    }
    const toText = [...toMap.values()].join(', ')
    const ccText = [...ccMap.values()].join(', ')
    if (ccText) setShowCc(true)
    change({ recipient: toText || draft.recipient, cc: ccText || draft.cc || '' })
    if (!toMap.size && !ccMap.size) toast('info', t('workspace.agent.noRecipientDetected'))
  }

  const buildMessage = (requireRecipient = true): Draft | null => {
    if (!account || !accounts.some(item => item.id === account.id)) {
      toast('error', t('workspace.agent.pickAccount'))
      return null
    }
    const to = parseAddresses(draft.recipient.replace(/，/g, ', '))
    const cc = parseAddresses((draft.cc || '').replace(/，/g, ', '))
    const bcc = parseAddresses((draft.bcc || '').replace(/，/g, ', '))
    if (requireRecipient && !to.length && !cc.length && !bcc.length) {
      toast('error', t('compose.send.needRecipient'))
      return null
    }
    if (!validAddressText(draft.recipient) || !validAddressText(draft.cc || '') || !validAddressText(draft.bcc || '')) {
      toast('error', t('workspace.agent.invalidAddress'))
      return null
    }
    const markup = outgoingHtml()
    const text = (editorRef.current?.innerText ?? draft.text).replace(/\u00a0/g, ' ')
    if (!draft.subject.trim() && !text.trim() && !attachments.length) {
      toast('error', t('compose.send.empty'))
      return null
    }
    return {
      mode: draft.reply?.mode ?? 'new',
      references: draft.reply?.references ?? [],
      id: draft.id,
      accountId: account.id,
      to, cc, bcc,
      from: from || account.email,
      subject: draft.subject,
      text,
      html: markup,
      inReplyTo: draft.reply?.inReplyTo,
      sourceId: draft.reply?.sourceId,
      attachments: liveAttachments(markup),
      updatedAt: Date.now(),
      ...remoteDraft
    }
  }

  const save = async () => {
    if (saving) return
    const message = buildMessage(false)
    if (!message) return
    setSaving(true)
    try {
      await window.onemail.saveDraft(message)
      try {
        const published = await window.onemail.syncDraft(message)
        setRemoteDraft({
          remoteDraftId: published.remoteDraftId,
          remoteDraftUid: published.remoteDraftUid,
          remoteDraftFolder: published.remoteDraftFolder
        })
      } catch {
        // Local draft is already saved; remote sync failure is non-blocking.
      }
      toast('success', t('workspace.agent.saved'))
      void useApp.getState().loadMail()
    } catch (error) {
      toast('error', String(error))
    } finally {
      setSaving(false)
    }
  }

  const sendDirect = async () => {
    if (sending) return
    const message = buildMessage(true)
    if (!message) return
    setSending(true)
    try {
      await submitMessage({
        accountId: message.accountId, from: message.from, to: message.to, cc: message.cc, bcc: message.bcc,
        subject: message.subject, text: message.text, html: message.html,
        inReplyTo: message.inReplyTo, references: message.references, attachments: message.attachments
      }, message.id)
      onClose()
    } catch (error) {
      toast('error', String(error))
    } finally {
      setSending(false)
    }
  }

  const submitReview = () => {
    const message = buildMessage(true)
    if (!message) return
    useApp.getState().openComposer({
      ...draft.reply,
      id: message.id,
      accountId: message.accountId,
      mode: message.mode,
      to: message.to,
      cc: message.cc,
      bcc: message.bcc,
      from: message.from,
      subject: message.subject,
      text: message.text,
      html: message.html,
      attachments: message.attachments,
      updatedAt: message.updatedAt
    })
    onHandoff()
  }

  const accountProfiles = useMemo(() => {
    if (!account) return []
    const saved = settings?.signatureProfiles?.[account.id]
    if (saved?.length) return saved
    const legacy = settings?.signatures?.[account.id] || account.signature || ''
    return legacy ? [{ id: 'legacy', name: t('compose.signatures.defaultName', { defaultValue: '签名' }), text: legacy }] : []
  }, [account, settings, t])

  const chooseSignature = (id: string) => {
    const editor = editorRef.current
    const profile = accountProfiles.find(item => item.id === id)
    if (!editor || !profile) return
    const markup = `<div data-onemail-signature="${profile.id}"><br>--<br>${escapeHtml(profile.text || '').replace(/\n/g, '<br>')}</div>`
    const existing = editor.querySelector('[data-onemail-signature]')
    if (existing) existing.outerHTML = markup
    else editor.insertAdjacentHTML('beforeend', markup)
    syncFromEditor()
  }

  const insertTemplate = (value: string) => {
    const recipients = parseAddresses(draft.recipient)
    const recipient = recipients.length === 1 ? recipients[0] : undefined
    const contact = contacts.find(item => item.email.toLowerCase() === recipient?.email.toLowerCase())
    const vars: Record<string, string> = {
      name: recipient?.name || contact?.name || recipient?.email.split('@')[0] || '',
      email: recipient?.email || '',
      company: contact?.company || '',
      date: new Date().toLocaleDateString(i18n.language),
      sender: account?.fullName || account?.displayName || from || ''
    }
    const rendered = value.replace(/\{([^{}]+)\}/g, (_m, key: string) => vars[key] || '')
    restoreSelection()
    if (phraseRange.current && editorRef.current?.contains(phraseRange.current.commonAncestorContainer)) {
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(phraseRange.current)
    }
    document.execCommand('insertText', false, rendered)
    phraseRange.current = undefined
    setTemplateOpen(false)
    syncFromEditor()
  }

  const hasReplyTarget = Boolean(originalId || sourceIds?.length)

  return <section className="aw-letter agent-draft-editor" data-draft-id={draft.id}>
    <div className="aw-letter-head">
      <FileText size={17} /><b>{t('workspace.agent.draft')}</b>
      <span className="aw-space" />
      {draft.previous && <button className="agent-icon aw-undo-ai" title={t('workspace.agent.undoEdit')}
        onClick={() => {
          const prev = draft.previous!
          const html = prev.html || textToHtml(prev.text || '')
          if (editorRef.current) editorRef.current.innerHTML = unwrapEmailBodyHtml(html)
          lastRendered.current = { html, draftId: draft.id }
          const prevAttachments = prev.attachments || draft.attachments || []
          setAttachments(prevAttachments)
          onChange({
            ...draft,
            subject: prev.subject || '',
            text: prev.text || '',
            html,
            recipient: prev.to,
            cc: prev.cc,
            bcc: prev.bcc,
            attachments: prevAttachments,
            previous: undefined
          })
        }}><Undo2 size={16} /></button>}
      <button className="agent-icon aw-open-composer" title={t('workspace.agent.expandComposer')} onClick={submitReview}>
        <ExternalLink size={16} />
      </button>
      <button className="agent-icon aw-draft-close" title={t('workspace.common.close')} onClick={onClose}><X size={17} /></button>
    </div>
    <div className="aw-paper draft-paper">
      <div className="draft-fields">
        <label className="draft-field"><span>{t('workspace.agent.from')}</span>
          <select className="draft-from-select" value={draft.accountId} aria-label={t('workspace.agent.from')}
            onChange={e => change({ accountId: e.target.value, from: undefined, reply: draft.reply ? { ...draft.reply, accountId: e.target.value } : undefined })}>
            {accounts.map(a => <option key={a.id} value={a.id}>{a.email}</option>)}
          </select>
          {account && account.aliases.length > 0 ? (
            <select className="draft-alias-select" aria-label={t('compose.from')} value={from}
              onChange={e => change({ from: e.target.value })}>
              <option value={account.email}>{account.email}</option>
              {account.aliases.map(alias => <option key={alias} value={alias}>{alias}</option>)}
            </select>
          ) : null}
        </label>
        <div className="aw-to draft-recipient-wrap">
          <DraftRecipientField
            label={t('workspace.agent.to')}
            value={draft.recipient}
            fieldClass="draft-to-field"
            inputProps={{ 'data-field': 'to', 'aria-label': t('workspace.agent.to'), placeholder: t('workspace.agent.recipientHint') }}
            onChange={value => change({ recipient: value })}
            contacts={contacts}
            onPick={() => setPickerField('to')}
            extra={<div className="draft-recipient-tools">
              {hasReplyTarget ? <button type="button" className="draft-chip-btn draft-reply-target" title={t('workspace.agent.replyTarget')}
                onClick={() => void target('reply')}><Mail size={13} /></button> : null}
              <button type="button" className="draft-chip-btn draft-recognize-btn" title={t('workspace.agent.recognizeRecipients')}
                aria-label={t('workspace.agent.recognizeRecipients')} onClick={() => void recognizeAddresses()}><UserSearch size={14} /></button>
              <button type="button" className="draft-cc-toggle" aria-expanded={showCc} onClick={() => setShowCc(value => !value)}>
                {t('compose.ccBcc')}<ChevronDown size={11} />
              </button>
            </div>} />
        </div>
        {showCc ? <>
          <div className="draft-cc-row" data-field-row="cc">
            <DraftRecipientField label={t('compose.cc')} value={draft.cc || ''}
              inputProps={{ 'data-field': 'cc', 'aria-label': t('compose.cc'), placeholder: t('compose.optional') }}
              onChange={value => change({ cc: value })} contacts={contacts} onPick={() => setPickerField('cc')} />
          </div>
          <div className="draft-bcc-row" data-field-row="bcc">
            <DraftRecipientField label={t('compose.bcc')} value={draft.bcc || ''}
              inputProps={{ 'data-field': 'bcc', 'aria-label': t('compose.bcc'), placeholder: t('compose.optional') }}
              onChange={value => change({ bcc: value })} contacts={contacts} onPick={() => setPickerField('bcc')} />
          </div>
        </> : null}
        <label className="draft-field draft-subject-row">
          <span>{t('workspace.agent.subject')}</span>
          <input className="aw-subject" data-field="subject" placeholder={t('workspace.agent.subjectPlaceholder')} aria-label={t('workspace.agent.subject')}
            value={draft.subject} onChange={e => change({ subject: e.target.value })}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                editorRef.current?.focus()
              }
            }} />
        </label>
      </div>
      <div className="aw-body-wrap draft-body-stage"
        onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); event.stopPropagation() } }}
        onDrop={event => {
          const files = [...(event.dataTransfer?.files || [])]
          if (!files.length) return
          event.preventDefault()
          event.stopPropagation()
          const images = files.filter(file => file.type.startsWith('image/'))
          if (images.length) void insertInlineFiles(images)
          const extras: DraftAttachment[] = files.filter(file => !file.type.startsWith('image/')).flatMap(file => {
            const path = window.onemail.filePath(file)
            return path ? [{ id: crypto.randomUUID(), filename: file.name, contentType: file.type || 'application/octet-stream', size: file.size, path }] : []
          })
          if (extras.length) setAttachments([...attachmentsRef.current, ...extras])
        }}>
        <div
          ref={editorRef}
          className="aw-body composer-editor draft-rich-editor"
          contentEditable
          role="textbox"
          aria-multiline="true"
          aria-label={t('workspace.agent.body')}
          data-field="body"
          spellCheck
          suppressContentEditableWarning
          data-placeholder={t('workspace.agent.body')}
          onInput={() => syncFromEditor()}
          onKeyUp={saveSelection}
          onMouseUp={saveSelection}
          onBlur={saveSelection}
          onPaste={event => {
            const clipboardFiles = [...(event.clipboardData?.files || [])]
            if (clipboardFiles.length) {
              event.preventDefault()
              const selection = window.getSelection()
              const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : undefined
              void pasteClipboardFiles(clipboardFiles, range)
              return
            }
            event.preventDefault()
            const pastedHtml = event.clipboardData?.getData('text/html') || ''
            const plainText = event.clipboardData?.getData('text/plain') || ''
            const safe = pastedHtml ? safePasteHtml(pastedHtml) : `<div>${escapeHtml(plainText).replace(/\n/g, '<br>')}</div>`
            if (!safe) return
            document.execCommand('insertHTML', false, safe)
            saveSelection()
            syncFromEditor()
          }}
        />
      </div>
      {attachments.filter(item => !item.contentId).length ? (
        <div className="attachment-grid compose-attachment-grid draft-attachments">
          {attachments.filter(item => !item.contentId).map(attachment => (
            <AttachmentChip key={attachment.id} attachment={attachment}
              onOpen={() => void openAttachment(attachment)}
              onRemove={() => setAttachments(attachmentsRef.current.filter(item => item.id !== attachment.id))} />
          ))}
        </div>
      ) : null}
      <div className="format-bar draft-format-bar" onMouseDown={event => {
        if ((event.target as HTMLElement).closest('select,input')) return
        event.preventDefault()
      }}>
        <button type="button" className="icon-button" onClick={() => exec('undo')} title={t('compose.editor.undo')} aria-label={t('compose.editor.undo')}><Undo2 size={15} /></button>
        <button type="button" className="icon-button" onClick={() => exec('redo')} title={t('compose.editor.redo')} aria-label={t('compose.editor.redo')}><Redo2 size={15} /></button>
        <span className="separator" />
        <select className="toolbar-select draft-style-select" aria-label={t('compose.editor.style')} value=""
          onChange={event => { const value = event.target.value; event.target.value = ''; if (value) exec('formatBlock', value) }}>
          <option value="">{t('compose.editor.style')}</option>
          <option value="p">{t('compose.editor.paragraph')}</option>
          <option value="h2">{t('compose.editor.heading2')}</option>
          <option value="h3">{t('compose.editor.heading3')}</option>
          <option value="blockquote">{t('compose.editor.quote')}</option>
        </select>
        <button type="button" className="icon-button" onClick={() => exec('bold')} title={t('compose.formatting.bold')} aria-label={t('compose.formatting.bold')}><Bold size={15} /></button>
        <button type="button" className="icon-button" onClick={() => exec('italic')} title={t('compose.formatting.italic')} aria-label={t('compose.formatting.italic')}><Italic size={15} /></button>
        <button type="button" className="icon-button" onClick={() => exec('underline')} title={t('compose.editor.underline', { defaultValue: '下划线' })}><Underline size={15} /></button>
        <button type="button" className="icon-button" onClick={() => exec('strikeThrough')} title={t('compose.editor.strikethrough')}><Strikethrough size={15} /></button>
        <span className="separator" />
        <button type="button" className="icon-button" onClick={() => exec('justifyLeft')} title={t('compose.editor.alignLeft')}><AlignLeft size={15} /></button>
        <button type="button" className="icon-button" onClick={() => exec('justifyCenter')} title={t('compose.editor.alignCenter')}><AlignCenter size={15} /></button>
        <button type="button" className="icon-button" onClick={() => exec('justifyRight')} title={t('compose.editor.alignRight')}><AlignRight size={15} /></button>
        <span className="separator" />
        <button type="button" className="icon-button" onClick={() => exec('insertUnorderedList')} title={t('compose.formatting.bulletList')}><List size={15} /></button>
        <button type="button" className="icon-button" onClick={() => exec('insertOrderedList')} title={t('compose.formatting.numberedList')}><ListOrdered size={15} /></button>
        <button type="button" className="icon-button" onClick={() => exec('removeFormat')} title={t('compose.editor.clear')}><RemoveFormatting size={15} /></button>
        <button type="button" className="icon-button" title={t('compose.formatting.link')} aria-label={t('compose.link.title')} onClick={() => { saveSelection(); setLinkOpen(true) }}><Link2 size={15} /></button>
        <span className="separator" />
        <button type="button" className="icon-button" title={t('compose.formatting.emoji')} onClick={() => setToolbarMenu(value => value === 'emoji' ? null : 'emoji')}><Smile size={15} /></button>
        <button type="button" className="icon-button" title={t('compose.image.insert')} onClick={() => imageInputRef.current?.click()}><ImagePlus size={15} /></button>
        <input ref={imageInputRef} type="file" accept="image/*" multiple hidden onChange={event => {
          const files = [...(event.target.files || [])]
          event.target.value = ''
          void insertInlineFiles(files)
        }} />
        <button type="button" className="icon-button draft-attach-btn" data-action="attach" title={t('compose.attach.add')} onClick={() => void pickAttachments()}><Paperclip size={15} /></button>
        <button type="button" className="icon-button" title={t('compose.templates.title')} onClick={() => {
          saveSelection()
          phraseRange.current = savedSelection.current?.cloneRange()
          setTemplateOpen(value => !value)
        }}><FileText size={15} /></button>
        <span style={{ flex: 1 }} />
        {accountProfiles.length ? <select className="select signature-select draft-signature-select" aria-label={t('compose.signature.choose')}
          defaultValue="" onChange={event => { chooseSignature(event.target.value); event.target.value = '' }}>
          <option value="" disabled>{t('compose.signature.choose')}</option>
          {accountProfiles.map(profile => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
        </select> : null}
        {toolbarMenu === 'emoji' ? (
          <div className="format-popover emoji-popover" role="menu" aria-label={t('compose.formatting.emoji')}>
            {EMOJIS.map(emoji => <button type="button" key={emoji} onClick={() => { exec('insertText', emoji); setToolbarMenu(null) }}>{emoji}</button>)}
          </div>
        ) : null}
      </div>
      <div className="aw-letter-foot draft-footer">
        <button type="button" className="aw-link" disabled={saving || sending} onClick={() => void save()}>
          <Save size={15} />{t('workspace.agent.saveLocal')}
        </button>
        <button type="button" className="aw-link draft-review-link" disabled={saving || sending} title={t('workspace.agent.draftHelp')} onClick={submitReview}>
          {t('workspace.agent.handoff')}
        </button>
        <span className="aw-space" />
        <button type="button" className="aw-review draft-send-btn" disabled={saving || sending} onClick={() => void sendDirect()}>
          {sending ? <span className="spinner" /> : <Send size={14} />}{t('compose.send.label')}
        </button>
      </div>
      {templateOpen ? <QuickPhrases key={`${account?.id || ''}.${i18n.language}`} accountId={account?.id || 'default'} filter="" insert={insertTemplate} /> : null}
      {pickerField ? <ContactPickerModal field={pickerField} currentValue={pickerField === 'to' ? draft.recipient : pickerField === 'cc' ? draft.cc || '' : draft.bcc || ''}
        contacts={contacts} onClose={() => setPickerField(null)} onConfirm={value => {
          if (pickerField === 'to') change({ recipient: value })
          else if (pickerField === 'cc') change({ cc: value })
          else change({ bcc: value })
        }} /> : null}
      {linkOpen ? <PromptDialog title={t('compose.link.title')} placeholder={t('compose.link.placeholder')} initialValue="https://"
        submitLabel={t('compose.link.submit')} validate={value => /^https?:\/\//i.test(value.trim()) ? undefined : t('compose.link.invalid')}
        onCancel={() => setLinkOpen(false)} onSubmit={value => { exec('createLink', value.trim()); setLinkOpen(false) }} /> : null}
      {attachmentPreview ? <div className="modal-backdrop file-preview draft-file-preview" onMouseDown={event => {
        event.stopPropagation()
        if (event.target === event.currentTarget) setAttachmentPreview(null)
      }}>
        <div className="modal">
          <div className="modal-head">
            <b>{attachmentPreview.attachment.filename}</b>
            <span className="spacer" />
            {attachmentPreview.attachment.path ? <button type="button" className="btn" onClick={() => void window.onemail.openPath(attachmentPreview.attachment.path)}>
              <ExternalLink size={14} />{t('mail.attachments.open')}
            </button> : null}
            <button type="button" className="icon-button" title={t('mail.attachments.closePreview')} onClick={() => setAttachmentPreview(null)}><X size={16} /></button>
          </div>
          <AttachmentPreviewContent preview={attachmentPreview.preview} title={attachmentPreview.attachment.filename} />
        </div>
      </div> : null}
    </div>
  </section>
}

