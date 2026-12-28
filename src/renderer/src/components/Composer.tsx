import { confirmAction } from './PromptDialog'
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  Check,
  ChevronDown,
  ExternalLink,
  Feather,
  FileText,
  Highlighter,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Languages,
  Maximize2,
  Mic,
  Minimize2,
  Minus,
  Paperclip,
  PenLine,
  Quote,
  Redo2,
  RemoveFormatting,
  Search,
  Send,
  Sparkles,
  Smile,
  Star,
  Strikethrough,
  Trash2,
  Undo2,
  Underline,
  Unlink,
  Users,
  X
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Address, AttachmentPreview, Contact, Draft, DraftAttachment, MessageSummary } from '../../../shared/types'
import { contentIdReferences, normalizeContentId } from '../../../shared/inlineImages'
import { useApp } from '../store'
import { addressLine, cn, escapeHtml, fileToDataUrl, formatBytes, htmlDocument, parseAddresses } from '../utils'
import { useWriting } from './WritingTools'
import { ComposerAIWritingStatus } from './ComposerAi'
import { deliveryWarnings, report, submitMessage } from '../mailActions'
import { FollowUpOptions } from './FollowUpOptions'
import { WhenPicker } from './WhenPicker'
import { QuickPhrases } from './QuickPhrases'
import { Avatar } from './Avatar'
import { PromptDialog } from './PromptDialog'
import { AttachmentPreviewContent } from './ui/AttachmentPreviewContent'
import { RichPreviewFrame } from './ui/RichPreviewFrame'

const IMAGE_EXTENSION = /\.(png|jpe?g|gif|webp|bmp)$/i
const VALID_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const TEXT_COLORS = ['#111827', '#374151', '#6b7280', '#dc2626', '#ea580c', '#d97706', '#16a34a', '#0d9488', '#2563eb', '#7c3aed', '#db2777', '#ffffff']
const HIGHLIGHT_COLORS = ['transparent', '#fef08a', '#bbf7d0', '#bfdbfe', '#fbcfe8', '#fed7aa', '#e9d5ff', '#fecaca']
const EMOJIS = ['😀', '😄', '😊', '😉', '😍', '🤝', '👍', '🙏', '🎉', '✅', '📎', '📅', '⏰', '💡', '❤️', '😂', '🙂', '😅', '🔥', '⭐', '📌', '📝']
const COMPOSER_TAB = '    '

type ComposeAIMode = 'draft' | 'rewrite' | 'translate'
type ComposeAIScope = 'insert' | 'selection' | 'body'
type SlashAction = ComposeAIMode | 'templates'

interface SlashState {
  query: string
  range: Range
  left: number
  top: number
}

interface SlashOption {
  id: string
  label: string
  description: string
  icon: ReactNode
  action: SlashAction
  instruction?: string
  language?: string
  badge?: string
}

function generatedTextHtml(value: string): string {
  const blocks = value.trim().split(/\r?\n\s*\r?\n/).filter(Boolean)
  return blocks.map((block) => {
    const lines = block.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    if (lines.length && lines.every(line => /^(?:[-*•]\s+)/.test(line))) {
      return `<ul>${lines.map(line => `<li>${escapeHtml(line.replace(/^(?:[-*•]\s+)/, ''))}</li>`).join('')}</ul>`
    }
    if (lines.length && lines.every(line => /^\d+[.)]\s+/.test(line))) {
      return `<ol>${lines.map(line => `<li>${escapeHtml(line.replace(/^\d+[.)]\s+/, ''))}</li>`).join('')}</ol>`
    }
    return `<p>${lines.map(line => escapeHtml(line)).join('<br>')}</p>`
  }).join('')
}

const AI_WRITE_MARKER = '[data-onemail-ai-write]'

function createAIWriteMarker(): HTMLSpanElement {
  const marker = document.createElement('span')
  marker.className = 'composer-ai-inline-caret'
  marker.setAttribute('data-onemail-ai-write', '')
  marker.setAttribute('aria-hidden', 'true')
  marker.contentEditable = 'false'
  return marker
}

function removeAIWriteMarkers(root: ParentNode): void {
  root.querySelectorAll(AI_WRITE_MARKER).forEach((node) => node.remove())
}

function appendAIStreamText(marker: HTMLSpanElement, value: string): boolean {
  const parent = marker.parentNode
  if (!parent) return false
  const fragment = document.createDocumentFragment()
  const lines = value.replace(/\r\n?/g, '\n').split('\n')
  lines.forEach((line, index) => {
    if (line) fragment.appendChild(document.createTextNode(line))
    if (index < lines.length - 1) fragment.appendChild(document.createElement('br'))
  })
  parent.insertBefore(fragment, marker)
  return true
}

function writingCount(value: string): number {
  const cjk = value.match(/[\u3400-\u9fff]/g)?.length ?? 0
  const words = value.replace(/[\u3400-\u9fff]/g, ' ').match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length ?? 0
  return cjk + words
}

const PASTE_TAGS = new Set([
  'P', 'DIV', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'A', 'UL', 'OL', 'LI',
  'BLOCKQUOTE', 'H1', 'H2', 'H3', 'HR', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH'
])

function safePasteHtml(raw: string): string {
  const parsed = new DOMParser().parseFromString(raw, 'text/html')
  parsed.querySelectorAll('script,style,meta,link,object,embed,iframe,svg,canvas,button,input,select,textarea,img').forEach(node => node.remove())
  for (const element of Array.from(parsed.body.querySelectorAll('*'))) {
    if (!element.isConnected) continue
    const tag = element.tagName.toUpperCase()
    if (!PASTE_TAGS.has(tag)) {
      const fragment = parsed.createDocumentFragment()
      while (element.firstChild) fragment.appendChild(element.firstChild)
      element.replaceWith(fragment)
      continue
    }
    const href = tag === 'A' ? element.getAttribute('href')?.trim() ?? '' : ''
    const colspan = tag === 'TD' || tag === 'TH' ? element.getAttribute('colspan') ?? '' : ''
    const rowspan = tag === 'TD' || tag === 'TH' ? element.getAttribute('rowspan') ?? '' : ''
    for (const attribute of Array.from(element.attributes)) element.removeAttribute(attribute.name)
    if (tag === 'A' && /^(?:https?:|mailto:)/i.test(href)) element.setAttribute('href', href)
    if (/^\d{1,2}$/.test(colspan)) element.setAttribute('colspan', colspan)
    if (/^\d{1,2}$/.test(rowspan)) element.setAttribute('rowspan', rowspan)
  }
  return parsed.body.innerHTML
}

function isImageAttachment(attachment: DraftAttachment): boolean {
  return attachment.contentType.startsWith('image/') || IMAGE_EXTENSION.test(attachment.filename)
}

function attachmentCid(image: HTMLImageElement): string | undefined {
  const stored = image.getAttribute('data-onemail-cid')
  if (stored) return stored
  const source = image.getAttribute('src') || ''
  return source.startsWith('cid:') ? source.slice(4) : undefined
}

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
    .filter((contact) => !query || contact.name.toLowerCase().includes(query) || contact.email.toLowerCase().includes(query) ||
      contact.company?.toLowerCase().includes(query))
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
                  <small>{contact.email}{contact.company ? ` · ${contact.company}` : ''}</small>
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

function ComposeAttachmentChip({
  attachment,
  onOpen,
  onRemove
}: {
  attachment: DraftAttachment
  onOpen: () => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const [thumbnail, setThumbnail] = useState<string>()
  useEffect(() => {
    let active = true
    setThumbnail(undefined)
    if (!attachment.path || !isImageAttachment(attachment)) return
    void window.onemail.previewLocalFile(attachment.path).then((preview) => {
      if (active && preview.kind === 'image') setThumbnail(preview.content)
    }).catch(() => {})
    return () => { active = false }
  }, [attachment.id, attachment.path, attachment.contentType])
  return (
    <div className="attachment-chip compose-attachment-chip">
      <button
        type="button"
        className="compose-attachment-open"
        onClick={onOpen}
        title={t('compose.attach.preview', { filename: attachment.filename })}
      >
        {thumbnail
          ? <img className="attachment-thumb" src={thumbnail} alt="" draggable={false} />
          : <FileText size={17} />}
        <span style={{ minWidth: 0 }}>
          <span className="name">{attachment.filename}</span>
          <span className="size">{formatBytes(attachment.size)}</span>
        </span>
      </button>
      <button
        type="button"
        className="icon-button"
        style={{ width: 24, height: 24 }}
        title={t('compose.attach.remove')}
        onClick={onRemove}
      >
        <X size={13} />
      </button>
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
  const [phraseFilter,setPhraseFilter]=useState('')
  const phraseRange = useRef<Range | undefined>(undefined)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const {request,busy:aiBusy,cancel} = useWriting(accountId)
  const [streamWriting,setStreamWriting] = useState(false)
  const writingActive = aiBusy || streamWriting
  const streamStopRef = useRef<(() => void) | null>(null)
  const [beforeAI,setBeforeAI] = useState<string>()
  const [slash,setSlash] = useState<SlashState | null>(null)
  const [slashIndex,setSlashIndex] = useState(0)
  const slashSelected = useRef<{ text: string; beforeHtml?: string } | null>(null)
  const [writingStats,setWritingStats] = useState({ words: 0, characters: 0 })
  const [intent, setIntent] = useState<{ at?: number; preview: boolean }>({ preview: false, at: draft?.sendAt })
  const { preview, at: scheduledAt } = intent
  const backToEditor = () => setIntent(current => ({ ...current, preview: false }))
  const [followUpDays,setFollowUpDays] = useState(draft?.followUpDays || 0)
  const [followUpAt,setFollowUpAt] = useState<number | undefined>(draft?.followUpAt)
  const [keepTask,setKeepTask] = useState(draft?.keepTask ?? false)
  const sendingNow = useRef(false)
  const publishing = useRef(false)
  const [draftId] = useState(() => draft?.id || crypto.randomUUID())
  const [checkItems, setCheckItems] = useState<{ ok: boolean; text: string; action?: 'subject' | 'attachment' }[]>([])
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
  const [pickerActive, setPickerActive] = useState(0)
  const pickerListRef = useRef<HTMLDivElement>(null)
  const pickerSearchRef = useRef<HTMLInputElement>(null)
  const [dialog, setDialog] = useState<'link' | 'schedule' | null>(null)
  const [dictating, setDictating] = useState(false)
  const [selectedSignatureId, setSelectedSignatureId] = useState<string>()
  const [dictationText, setDictationText] = useState('')
  const editorRef = useRef<HTMLDivElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const dictationRef = useRef<{ stop: () => void } | null>(null)
  const lastSaved = useRef('')
  const attachmentsRef = useRef(attachments)
  const [attachmentPreview, setAttachmentPreview] = useState<{
    attachment: DraftAttachment
    preview: AttachmentPreview
  }>()
  const [expanded, setExpanded] = useState(false)
  const [toolbarMenu, setToolbarMenu] = useState<'textColor' | 'highlight' | 'emoji' | null>(null)
  const [selectedImage, setSelectedImage] = useState<HTMLImageElement | null>(null)
  const [imageBounds, setImageBounds] = useState<{ top: number; left: number; width: number; height: number } | null>(null)
  const editorStageRef = useRef<HTMLDivElement>(null)
  const savedSelection = useRef<Range | null>(null)
  const account = accounts.find((item) => item.id === accountId)

  const refreshWritingStats = () => {
    const value = editorRef.current?.innerText.replace(/\u00a0/g, ' ') ?? ''
    setWritingStats({ words: writingCount(value), characters: value.replace(/\s/g, '').length })
  }

  useEffect(() => {
    attachmentsRef.current = attachments
  }, [attachments])

  useEffect(() => () => {
    streamStopRef.current?.()
  }, [])

  useEffect(() => {
    if (!toolbarMenu) return
    const close = (event: PointerEvent) => {
      if (!(event.target as HTMLElement | null)?.closest('.format-bar')) setToolbarMenu(null)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [toolbarMenu])

  useEffect(() => {
    const next = accounts.find((item) => item.id === accountId)
    if (!next) return
    if (!next.aliases.includes(from) && from !== next.email) setFrom(next.email)
  }, [accountId, accounts, from])

  const accountProfiles = (() => {
    const saved = settings?.signatureProfiles?.[accountId]
    if (saved?.length) return saved
    const legacy = settings?.signatures[accountId] || account?.signature || ''
    return legacy ? [{ id: 'legacy', name: 'Default', text: legacy }] : []
  })()
  const signatureMode = draft?.mode === 'reply' || draft?.mode === 'replyAll' ? 'reply' : 'new'
  const signatureDefaults = settings?.defaultSignatures?.[accountId] || {}
  const rankedSignatures = [
    ...accountProfiles.filter(item => item.identity === from),
    ...accountProfiles.filter(item => item.identity !== from)
  ]
  const signatureProfile = rankedSignatures.find(item => item.id === selectedSignatureId)
    || rankedSignatures.find(item => item.id === signatureDefaults[signatureMode])
    || rankedSignatures[0]
  const signatureHtml = (profile: typeof signatureProfile) => `<div data-onemail-signature="${profile?.id || 'legacy'}"><br>--<br>${escapeHtml(profile?.text || '').replace(/\n/g, '<br>')}</div>`

  const hydrateInlineImages = async (): Promise<void> => {
    const editor = editorRef.current
    if (!editor) return
    for (const image of Array.from(editor.querySelectorAll<HTMLImageElement>('img'))) {
      const cid = attachmentCid(image)
      if (!cid) continue
      image.setAttribute('data-onemail-cid', cid)
      const attachment = attachmentsRef.current.find((item) => item.contentId === cid)
      if (!attachment?.path) continue
      try {
        const preview = await window.onemail.previewLocalFile(attachment.path)
        if (preview.kind === 'image') image.setAttribute('src', preview.content)
      } catch {
        // The temporary inline image may already be gone.
      }
    }
  }

  const closeAttachmentPreview = () => setAttachmentPreview(undefined)

  const openAttachment = async (attachment: DraftAttachment) => {
    if (!attachment.path) return
    try {
      const error = await window.onemail.openPath(attachment.path)
      if (error) toast('error', t('compose.attach.openFailed', { error }))
    } catch (error) {
      report(error)
    }
  }

  const saveSelection = () => {
    const selection = window.getSelection()
    if (!selection?.rangeCount) return
    const range = selection.getRangeAt(0)
    if (editorRef.current?.contains(range.commonAncestorContainer)) {
      savedSelection.current = range.cloneRange()
    }
  }

  const restoreSelection = () => {
    const editor = editorRef.current
    if (!editor) return
    editor.focus()
    const range = savedSelection.current
    if (!range || !editor.contains(range.commonAncestorContainer)) return
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  }

  const syncImageBounds = (image: HTMLImageElement | null = selectedImage) => {
    const editor = editorRef.current
    const stage = editorStageRef.current
    if (!editor || !stage || !image) {
      setImageBounds(null)
      return
    }
    if (!image.isConnected) {
      setSelectedImage(null)
      setImageBounds(null)
      return
    }
    const imageRect = image.getBoundingClientRect()
    const editorRect = editor.getBoundingClientRect()
    if (imageRect.bottom <= editorRect.top + 2 || imageRect.top >= editorRect.bottom - 2) {
      setImageBounds(null)
      return
    }
    const stageRect = stage.getBoundingClientRect()
    setImageBounds({
      top: imageRect.top - stageRect.top,
      left: imageRect.left - stageRect.left,
      width: imageRect.width,
      height: imageRect.height
    })
  }

  useEffect(() => {
    if (!selectedImage) {
      setImageBounds(null)
      return
    }
    syncImageBounds(selectedImage)
    const update = () => syncImageBounds(selectedImage)
    window.addEventListener('resize', update)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    if (observer && editorStageRef.current) observer.observe(editorStageRef.current)
    return () => {
      window.removeEventListener('resize', update)
      observer?.disconnect()
    }
  }, [selectedImage])

  const selectImage = (image: HTMLImageElement) => {
    setSelectedImage(image)
    setToolbarMenu(null)
    requestAnimationFrame(() => syncImageBounds(image))
  }

  const openInlineImagePreview = (image: HTMLImageElement, cid = attachmentCid(image)) => {
    if (!cid) return
    const attachment = attachmentsRef.current.find((item) => item.contentId === cid) ?? {
      id: `inline-${cid}`,
      filename: image.alt || t('compose.image.alt'),
      contentType: 'image/*',
      size: 0,
      path: '',
      contentId: cid
    }
    setAttachmentPreview({ attachment, preview: { kind: 'image', content: image.src } })
  }

  const resizeSelectedImage = (ratio: number) => {
    const image = selectedImage
    const editor = editorRef.current
    if (!image || !editor) return
    const contentWidth = Math.max(160, editor.clientWidth - 40)
    image.style.width = `${Math.max(48, Math.round(contentWidth * ratio))}px`
    image.style.height = 'auto'
    syncImageBounds(image)
  }

  const startImageResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const image = selectedImage
    const editor = editorRef.current
    if (!image || !editor) return
    event.preventDefault()
    event.stopPropagation()
    const startX = event.clientX
    const startWidth = image.getBoundingClientRect().width
    const maxWidth = Math.max(48, editor.clientWidth - 40)
    const move = (moveEvent: PointerEvent) => {
      const width = Math.max(48, Math.min(maxWidth, startWidth + moveEvent.clientX - startX))
      image.style.width = `${Math.round(width)}px`
      image.style.height = 'auto'
      syncImageBounds(image)
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      saveSelection()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  const exec = (command: string, value?: string) => {
    restoreSelection()
    editorRef.current?.focus()
    if (!['undo', 'redo', 'insertText'].includes(command)) {
      document.execCommand('styleWithCSS', false, 'true')
    }
    document.execCommand(command, false, value)
    saveSelection()
    if (selectedImage && !selectedImage.isConnected) {
      setSelectedImage(null)
      setImageBounds(null)
    }
  }

  const applyFontSize = (size: number) => {
    restoreSelection()
    editorRef.current?.focus()
    document.execCommand('styleWithCSS', false, 'false')
    document.execCommand('fontSize', false, '7')
    editorRef.current?.querySelectorAll('font[size="7"]').forEach((font) => {
      const span = document.createElement('span')
      span.style.fontSize = `${size}px`
      while (font.firstChild) span.appendChild(font.firstChild)
      font.replaceWith(span)
    })
    saveSelection()
  }

  const toggleBlockquote = () => {
    restoreSelection()
    const current = String(document.queryCommandValue('formatBlock') || '').toLowerCase().replace(/[<>]/g, '')
    exec('formatBlock', current === 'blockquote' ? 'p' : 'blockquote')
  }

  const clearFormatting = () => {
    restoreSelection()
    editorRef.current?.focus()
    document.execCommand('removeFormat')
    document.execCommand('formatBlock', false, 'p')
    document.execCommand('unlink')
    saveSelection()
  }

  useEffect(() => {
    const onSelectionChange = () => saveSelection()
    document.addEventListener('selectionchange', onSelectionChange)
    return () => document.removeEventListener('selectionchange', onSelectionChange)
  }, [])

  useEffect(() => {
    if (!editorRef.current) return
    const initialHtml = draft?.html || (draft?.text ? escapeHtml(draft.text).replace(/\n/g, '<br>') : '')
    editorRef.current.innerHTML = initialHtml
    if (!draft?.updatedAt && signatureProfile?.text && !editorRef.current.querySelector('[data-onemail-signature]')) {
      const markup = signatureHtml(signatureProfile)
      const quote = editorRef.current.querySelector('blockquote')
      if (quote) quote.insertAdjacentHTML('beforebegin', markup)
      else editorRef.current.insertAdjacentHTML('beforeend', markup)
    }
    if (!initialHtml) editorRef.current.focus()
    void hydrateInlineImages()
    refreshWritingStats()
    const append = (event:Event) => setAttachments(items => [...items,...(event as CustomEvent<DraftAttachment[]>).detail])
    window.addEventListener('onemail:append-files',append)
    return () => window.removeEventListener('onemail:append-files',append)
  }, [])

  useEffect(() => {
    void Promise.all([
      window.onemail.listContacts(),
      window.onemail.listMessages({ limit: -1, newestFirst: true })
    ]).then(([contacts, messages]) => {
      setSavedContacts(contacts)
      setContactMessages(messages)
    })
  }, [])

  const contactOptions = useMemo(() => {
    const own = new Set(accounts.flatMap((item) => [item.email, ...(item.aliases || [])]).map((email) => email.toLowerCase()))
    const map = new Map<string, Contact>()
    for (const message of contactMessages) {
      const fromOwn = own.has((message.from?.email || '').trim().toLowerCase())
      const people = fromOwn ? [...(message.to || []), ...(message.cc || [])] : [message.from]
      const unique = new Map<string, typeof message.from>()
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
            id: `mail:${key}`,
            name: person.name || email,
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
        existing.accountIds = contact.accountIds ?? existing.accountIds
        if (!existing.lastSeenAt) existing.lastSeenAt = contact.lastSeenAt
      } else {
        map.set(key, { ...contact })
      }
    }
    return [...map.values()].filter(contact => VALID_EMAIL.test(contact.email)).sort((left, right) =>
      (right.lastSeenAt ?? 0) - (left.lastSeenAt ?? 0) || left.name.localeCompare(right.name, 'zh-CN')
    )
  }, [accounts, contactMessages, savedContacts])

  const pickerExisting = new Set(parseAddresses(
    pickerField === 'to' ? to : pickerField === 'cc' ? cc : pickerField === 'bcc' ? bcc : ''
  ).map(address => address.email.toLowerCase()))
  const pickerSelectedContacts = [...pickerSelected]
    .map(email => contactOptions.find(contact => contact.email.toLowerCase() === email))
    .filter((contact): contact is Contact => Boolean(contact))
  const pickerContacts = useMemo(() => {
    const tokens = pickerQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return contactOptions
      .map((contact, index) => {
        const name = contact.name.toLowerCase()
        const email = contact.email.toLowerCase()
        const company = contact.company?.toLowerCase() || ''
        const haystack = `${name} ${email} ${company} ${contact.notes?.toLowerCase() || ''}`
        if (tokens.some(token => !haystack.includes(token))) return null
        const exact = tokens.length > 0 && tokens.every(token => token === name || token === email)
        const prefix = tokens.length > 0 && tokens.every(token => name.startsWith(token) || email.startsWith(token))
        const score = exact ? 0 : prefix ? 1 : contact.vip ? 2 : company && tokens.some(token => company.includes(token)) ? 3 : 4
        return { contact, score, index }
      })
      .filter((item): item is { contact: Contact; score: number; index: number } => Boolean(item))
      .sort((left, right) => left.score - right.score || left.index - right.index)
      .map(item => item.contact)
  }, [contactOptions, pickerQuery])
  const pickerSelectable = pickerContacts.filter(contact => !pickerExisting.has(contact.email.toLowerCase()))

  useEffect(() => {
    if (!pickerField) return
    pickerListRef.current?.querySelector<HTMLElement>('.contact-pick-row.active')?.scrollIntoView({ block: 'nearest' })
  }, [pickerActive, pickerField, pickerContacts.length])

  const html = () => {
    const editor = editorRef.current
    if (!editor) return ''
    const clone = editor.cloneNode(true) as HTMLDivElement
    removeAIWriteMarkers(clone)
    clone.querySelectorAll<HTMLImageElement>('img[data-onemail-cid]').forEach((image) => {
      const cid = image.getAttribute('data-onemail-cid')
      if (cid) image.setAttribute('src', `cid:${cid}`)
      image.removeAttribute('data-onemail-cid')
    })
    return clone.innerHTML
  }
  const text = () => editorRef.current?.innerText ?? ''

  const liveAttachments = (markup = html()) => {
    const inlineIds = new Set(contentIdReferences(markup))
    return attachments.filter((attachment) => !attachment.contentId ||
      inlineIds.has(normalizeContentId(attachment.contentId)))
  }

  const previewBody = () => {
    const editor = editorRef.current
    if (!editor) return escapeHtml(text()).replace(/\n/g, '<br>')
    const clone = editor.cloneNode(true) as HTMLDivElement
    removeAIWriteMarkers(clone)
    clone.querySelectorAll<HTMLImageElement>('img[data-onemail-cid]').forEach(image => image.removeAttribute('data-onemail-cid'))
    return clone.innerHTML
  }

  const runChecks = () => {
    const editor=editorRef.current?.cloneNode(true) as HTMLDivElement | undefined
    editor?.querySelectorAll('blockquote').forEach(quote=>quote.remove())
    const body=editor?.textContent || ''
    const items: { ok: boolean; text: string; action?: 'subject' | 'attachment' }[] = [
      { ok: Boolean(to.trim()), text: t('compose.checks.recipient') },
      { ok: Boolean(subject.trim()), text: t('compose.checks.subject'), action: 'subject' },
      { ok: Boolean(body.trim()), text: t('compose.checks.body') }
    ]
    const mentionsAttachment = /(附件|attach(?:ed|ment)?|enclosed|见附件|随信附上|\.(?:pdf|docx?|xlsx?|pptx?|zip|rar|png|jpe?g)\b)/i.test(body)
    items.push({
      ok: !mentionsAttachment || attachments.length > 0,
      text: mentionsAttachment && !attachments.length ? t('compose.checks.attachmentMissing') : t('compose.checks.attachmentOk'),
      action: 'attachment'
    })
    const mentionsDeadline = /(截止|deadline|之前|by\s|due)/i.test(body)
    const hasDate = /(\d{1,2}\s*[月/.-]\s*\d{1,2})|(周[一二三四五六日])|(今天|明天|后天|本周|下周)/.test(body)
    items.push({
      ok: !mentionsDeadline || hasDate,
      text: mentionsDeadline && !hasDate ? t('compose.checks.dateMissing') : t('compose.checks.dateOk')
    })
    const warnings=deliveryWarnings(accountId,from,[...parseAddresses(to),...parseAddresses(cc)],subject,body,draft?.sourceId)
    return [...items,...warnings.map(text=>({ok:false,text}))]
  }

  const editorBodyText = () => {
    const editor = editorRef.current
    if (!editor) return ''
    const clone = editor.cloneNode(true) as HTMLDivElement
    clone.querySelectorAll('[data-onemail-signature]').forEach(node => node.remove())
    if (draft?.sourceId) clone.querySelectorAll('blockquote').forEach(node => node.remove())
    return (clone.innerText || clone.textContent || '').replace(/\u00a0/g, ' ').trim()
  }

  const prepareAIWriteTarget = (scope: ComposeAIScope, range?: Range): HTMLSpanElement | null => {
    const editor = editorRef.current
    if (!editor) return null
    removeAIWriteMarkers(editor)
    const marker = createAIWriteMarker()
    if (scope !== 'body') {
      if (!range || !editor.contains(range.commonAncestorContainer)) return null
      range.insertNode(marker)
      return marker
    }
    const isPreserved = (node: ChildNode) => node instanceof HTMLElement &&
      (node.matches('[data-onemail-signature]') || (Boolean(draft?.sourceId) && node.matches('blockquote')))
    const preserved = Array.from(editor.childNodes).find(isPreserved)
    const images = Array.from(editor.querySelectorAll<HTMLImageElement>('img[data-onemail-cid]'))
      .filter(image => !image.closest('[data-onemail-signature],blockquote'))
    for (const child of Array.from(editor.childNodes)) {
      if (child === preserved) break
      child.remove()
    }
    editor.insertBefore(marker, editor.firstChild)
    if (images.length) {
      const before = preserved ?? null
      editor.insertBefore(document.createElement('br'), before)
      for (const image of images) editor.insertBefore(image, before)
    }
    return marker
  }

  const removeSlashFromEditor = (state: SlashState, restoreText = ''): Range => {
    const editor = editorRef.current
    const selection = window.getSelection()
    if (!editor || !selection) return document.createRange()
    editor.focus()
    selection.removeAllRanges()
    selection.addRange(state.range)
    if (restoreText) document.execCommand('insertText', false, restoreText)
    else document.execCommand('delete', false)
    let caret = selection.rangeCount ? selection.getRangeAt(0).cloneRange() : document.createRange()
    if (!restoreText) {
      const container = caret.startContainer
      const block = (container.nodeType === Node.TEXT_NODE ? container.parentElement : container instanceof Element ? container : null)
        ?.closest<HTMLElement>('div,p,h1,h2,h3,li,blockquote')
      if (block?.parentElement === editor && !block.textContent?.trim() && !block.querySelector('img') && editor.childNodes.length > 1) {
        const previous = block.previousSibling
        block.remove()
        caret = document.createRange()
        if (previous) {
          caret.selectNodeContents(previous)
          caret.collapse(false)
        } else {
          caret.setStart(editor, 0)
          caret.collapse(true)
        }
      } else if (!editor.textContent?.trim() && !editor.querySelector('img')) {
        editor.innerHTML = ''
        caret = document.createRange()
        caret.setStart(editor, 0)
        caret.collapse(true)
      }
      selection.removeAllRanges()
      selection.addRange(caret)
    }
    return caret
  }

  const detectSlash = (): SlashState | null => {
    const editor = editorRef.current
    const stage = editorStageRef.current
    const selection = window.getSelection()
    if (!editor || !stage || !selection?.rangeCount) return null
    const range = selection.getRangeAt(0)
    if (!range.collapsed || !editor.contains(range.startContainer) || range.startContainer.nodeType !== Node.TEXT_NODE) return null
    const node = range.startContainer as Text
    const before = node.textContent?.slice(0, range.startOffset) ?? ''
    const start = before.lastIndexOf('/')
    if (start < 0) return null
    const query = before.slice(start + 1)
    const previous = start > 0 ? before[start - 1] : ''
    if (query.length > 160 || query.includes('/') || query.includes('\n') || /[A-Za-z0-9:/._%+-]/.test(previous)) return null
    const trigger = document.createRange()
    trigger.setStart(node, start)
    trigger.setEnd(node, range.startOffset)
    const rect = trigger.getBoundingClientRect()
    const stageRect = stage.getBoundingClientRect()
    const width = Math.min(430, Math.max(260, stageRect.width - 24))
    const estimatedHeight = Math.min(380, 128 + query.trim().split(/\s+/).filter(Boolean).length * 2)
    const left = Math.max(12, Math.min(rect.left - stageRect.left, stageRect.width - width - 12))
    const below = rect.bottom - stageRect.top + 8
    const above = rect.top - stageRect.top - estimatedHeight - 8
    const top = below + estimatedHeight <= stageRect.height || above < 8 ? below : above
    return { query, range: trigger, left, top }
  }

  const cancelSlash = () => {
    if (!slash) return
    const restore = slashSelected.current?.text ?? ''
    removeSlashFromEditor(slash, restore)
    slashSelected.current = null
    setSlash(null)
    setSlashIndex(0)
    saveSelection()
  }

  const slashOptionsFor = (query: string): SlashOption[] => {
    const defaultTarget = i18n.language.startsWith('zh') ? 'English' : 'Simplified Chinese'
    const commands: (SlashOption & { aliases: string[] })[] = [
      {
        id: 'generate', aliases: ['ai ', 'generate ', '写一封', '写邮件', '帮我写', '起草'],
        label: t('compose.ai.slash.generate'), description: t('compose.ai.slash.generateHint'),
        icon: <PenLine size={15} />, action: 'draft', instruction: ''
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
      },
      {
        id: 'templates', aliases: ['模板', '快捷短语', 'template', 'templates'],
        label: t('compose.ai.slash.templates'), description: t('compose.ai.slash.templatesHint'),
        icon: <FileText size={15} />, action: 'templates'
      }
    ]
    const trimmed = query.trim()
    const normalized = trimmed.toLowerCase()
    if (!trimmed) return commands.filter(command => ['polish', 'translate', 'templates'].includes(command.id))
    const aliasMatch = commands
      .flatMap(command => command.aliases.map(alias => ({ command, alias })))
      .sort((left, right) => right.alias.length - left.alias.length)
      .find(({ alias }) => normalized.startsWith(alias.toLowerCase()))
    if (aliasMatch) {
      const remainder = trimmed.slice(aliasMatch.alias.length).trim()
      const command = { ...aliasMatch.command }
      if (command.action === 'draft') command.instruction = remainder || trimmed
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
      .map(command => ({ ...command, instruction: command.action === 'draft' ? trimmed : command.instruction }))
    matching.push({
      id: 'generate-request', aliases: [],
      label: t('compose.ai.slash.generateWith', { query: trimmed }),
      description: t('compose.ai.slash.generateFreeHint'),
      icon: <PenLine size={15} />, action: 'draft', instruction: trimmed
    })
    return matching
  }

  const runSlashOption = async (option: SlashOption) => {
    if (!slash || writingActive) return
    const currentSlash = slash
    const selected = slashSelected.current
    const selectedUndoHtml = selected?.beforeHtml
    setSlash(null)
    setSlashIndex(0)
    const caret = removeSlashFromEditor(currentSlash, option.action === 'templates' ? selected?.text ?? '' : '')
    slashSelected.current = null
    if (option.action === 'templates') {
      saveSelection()
      phraseRange.current = caret.cloneRange()
      setPhraseFilter('')
      setTemplateMenu(true)
      return
    }
    const mode = option.action
    const source = mode === 'draft' ? selected?.text ?? '' : selected?.text || editorBodyText()
    if (mode !== 'draft' && !source.trim()) {
      toast('info', t('compose.ai.empty'))
      return
    }
    const editor = editorRef.current
    if (!editor) return
    const undoHtml = selectedUndoHtml ?? editor.innerHTML
    const scope: ComposeAIScope = mode === 'draft' ? 'insert' : selected?.text ? 'selection' : 'body'
    const targetRange = scope === 'body' ? undefined : caret.cloneRange()
    const tone = settings?.ai.writing[accountId]?.tone || 'natural'
    let input: Parameters<typeof request>[0]
    if (mode === 'draft') {
      const context = [
        to.trim() ? `Recipient: ${to.trim()}` : '',
        subject.trim() ? `Subject: ${subject.trim()}` : '',
        `Sender: ${from || account?.email || ''}`,
        source.trim() ? `Selected text: ${source.trim()}` : '',
        `User request: ${option.instruction ?? ''}`
      ].filter(Boolean).join('\n')
      input = { kind: 'draft', instruction: context, tone }
    } else if (mode === 'translate') {
      input = { kind: 'translate', text: source, language: option.language }
    } else {
      input = { kind: 'rewrite', text: source, instruction: option.instruction }
    }
    let marker: HTMLSpanElement | null = null
    let prepared = false
    let firstChunk = true
    let received = ''
    let queued = ''
    let shown = ''
    let timer = 0
    let networkDone = false
    let aborted = false
    let finished = false
    let lastStatsAt = 0
    let resolveDrain: (() => void) | undefined
    const drained = new Promise<void>((resolve) => { resolveDrain = resolve })
    let stop: () => void = () => {}

    const finish = (options: { error?: boolean; stopped?: boolean } = {}) => {
      if (finished) return
      finished = true
      if (timer) {
        window.clearTimeout(timer)
        timer = 0
      }
      queued = ''
      const hasText = Boolean(shown.trim())
      let caretAfter: Range | null = null
      if (marker?.parentNode) {
        caretAfter = document.createRange()
        caretAfter.setStartBefore(marker)
        caretAfter.collapse(true)
        marker.remove()
      }
      marker = null
      if (streamStopRef.current === stop) streamStopRef.current = null
      if (!editor.isConnected) {
        resolveDrain?.()
        return
      }
      setStreamWriting(false)
      if (!hasText) {
        editor.innerHTML = undoHtml
        setBeforeAI(undefined)
        setSelectedImage(null)
        setImageBounds(null)
        refreshWritingStats()
        if (options.error && !options.stopped) toast('error', t('mail.writing.generateFailed'))
        resolveDrain?.()
        return
      }
      setBeforeAI(undoHtml)
      refreshWritingStats()
      const follow = firstChunk || editor.scrollHeight - editor.clientHeight - editor.scrollTop < 120
      requestAnimationFrame(() => {
        editor.focus({ preventScroll: true })
        if (caretAfter && editor.contains(caretAfter.startContainer)) {
          const selection = window.getSelection()
          selection?.removeAllRanges()
          selection?.addRange(caretAfter)
        }
        if (follow && caretAfter) {
          const caretRect = caretAfter.getBoundingClientRect()
          const editorRect = editor.getBoundingClientRect()
          if (caretRect.bottom > editorRect.bottom - 12) {
            editor.scrollTop += caretRect.bottom - editorRect.bottom + 20
          } else if (caretRect.top < editorRect.top + 12) {
            editor.scrollTop -= editorRect.top - caretRect.top + 20
          }
        }
      })
      if (options.error && !options.stopped) toast('error', t('mail.writing.generateFailed'))
      resolveDrain?.()
    }

    const appendChunk = (value: string) => {
      if (!marker) return
      const follow = firstChunk || editor.scrollHeight - editor.clientHeight - editor.scrollTop < 120
      if (!appendAIStreamText(marker, value)) return
      shown += value
      firstChunk = false
      const now = performance.now()
      if (now - lastStatsAt > 90) {
        lastStatsAt = now
        refreshWritingStats()
      }
      if (follow) {
        const markerRect = marker.getBoundingClientRect()
        const editorRect = editor.getBoundingClientRect()
        if (markerRect.bottom > editorRect.bottom - 12) {
          editor.scrollTop += markerRect.bottom - editorRect.bottom + 20
        } else if (markerRect.top < editorRect.top + 12) {
          editor.scrollTop -= editorRect.top - markerRect.top + 20
        }
      }
    }

    const pump = () => {
      if (finished || aborted || timer) return
      if (!queued) {
        if (networkDone) resolveDrain?.()
        return
      }
      if (!prepared) {
        prepared = true
        marker = prepareAIWriteTarget(scope, targetRange)
        if (!marker) {
          aborted = true
          networkDone = true
          cancel()
          finish({ error: true })
          return
        }
      }
      const backlog = queued.length
      const take = backlog <= 3 ? 1
        : backlog <= 10 ? 2
          : backlog <= 28 ? 4
            : Math.ceil(backlog / 10)
      let cut = Math.min(take, queued.length)
      if (cut > 0 && cut < queued.length) {
        const high = queued.charCodeAt(cut - 1)
        const low = queued.charCodeAt(cut)
        if (high >= 0xd800 && high <= 0xdbff && low >= 0xdc00 && low <= 0xdfff) cut += 1
      }
      const piece = queued.slice(0, cut)
      queued = queued.slice(cut)
      appendChunk(piece)
      const pause = /[。！？；：.!?;:]/.test(piece.slice(-1)) && !queued ? 58 : 20
      timer = window.setTimeout(() => {
        timer = 0
        pump()
      }, pause)
    }

    stop = () => {
      if (finished) return
      aborted = true
      networkDone = true
      if (timer) {
        window.clearTimeout(timer)
        timer = 0
      }
      queued = ''
      cancel()
      finish({ stopped: true })
    }

    streamStopRef.current = stop
    setBeforeAI(undefined)
    setSelectedImage(null)
    setImageBounds(null)
    setStreamWriting(true)
    let next: string | undefined
    try {
      next = await request(input, (streamed) => {
        if (finished || aborted || streamed.length <= received.length) return
        queued += streamed.slice(received.length)
        received = streamed
        pump()
      })
    } catch (error) {
      report(error)
    }
    if (aborted || finished) return
    networkDone = true
    if (next && !received) {
      received = next
      queued += next
    } else if (next && next.length > received.length && next.startsWith(received)) {
      queued += next.slice(received.length)
      received = next
    }
    pump()
    await drained
    if (!aborted && !finished) finish({ error: !next })
  }

  const stopAIWriting = () => {
    if (streamStopRef.current) {
      streamStopRef.current()
      return
    }
    if (aiBusy) cancel()
  }

  const openPicker = (field: 'to' | 'cc' | 'bcc') => {
    setPickerField(field)
    setPickerQuery('')
    setPickerSelected(new Set())
    setPickerActive(0)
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
    const chosen = [...pickerSelected]
      .map(email => contactOptions.find(contact => contact.email.toLowerCase() === email))
      .filter((contact): contact is Contact => Boolean(contact))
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
    const markup = html()
    const outgoingAttachments = liveAttachments(markup)
    const payload: Draft = {
      id: draftId,
      sendAt: scheduledAt,
      sourceId:draft?.sourceId,
      calendarReply:draft?.calendarReply, followUpDays, followUpAt, keepTask,
      accountId,
      mode: draft?.mode ?? 'new',
      to: parseAddresses(to),
      cc: parseAddresses(cc),
      bcc: parseAddresses(bcc),
      from,
      subject,
      text: text(),
      html: markup,
      inReplyTo: draft?.inReplyTo,
      references: draft?.references ?? [],
      attachments: outgoingAttachments,
      updatedAt: Date.now(),
      ...remoteDraft
    }
    if (!draft?.updatedAt && !to.trim() && !subject.trim() && !payload.text.trim() && !outgoingAttachments.length) return
    if (outgoingAttachments.length !== attachments.length) {
      attachmentsRef.current = outgoingAttachments
      setAttachments(outgoingAttachments)
    }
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
      const snapshot = JSON.stringify([accountId,from,to,cc,bcc,subject,html(),attachments,followUpDays,followUpAt,keepTask,scheduledAt])
      if (snapshot !== lastSaved.current && accountId && !sendingNow.current && !publishing.current) {
        lastSaved.current = snapshot
        void save().catch(report)
      }
    }, 1400)
    return () => clearInterval(timer)
  }, [to, cc, bcc, subject, attachments, accountId, from, remoteDraft,followUpDays,followUpAt,keepTask,scheduledAt])

  const send = async (at?: number) => {
    if (writingActive || sendingNow.current || publishing.current) return
    setSendMenu(false)
    const targetTime = at ?? scheduledAt
    if (targetTime != null && targetTime <= Date.now()) {
      backToEditor()
      toast('error',t('compose.schedule.invalid'))
      return
    }
    if (!accountId) {
      toast('error', t('compose.send.pickAccount'))
      return
    }
    if (!parseAddresses(to).length) {
      toast('error', t('compose.send.needRecipient'))
      return
    }
    if (!subject.trim() && !html().trim()) {
      toast('error', t('compose.send.empty'))
      return
    }
    const items = runChecks()
    setCheckItems(items)
    if (!preview) {
      setIntent({ at: targetTime, preview: true })
      return
    }
    sendingNow.current = true
    setSending(true)
    try {
      const markup = html()
      const outgoingAttachments = liveAttachments(markup)
      await submitMessage({
        accountId,
        from, mode:draft?.mode, sourceId:draft?.sourceId, calendarReply:draft?.calendarReply,
        followUpDays, followUpAt, keepTask, sendAt:targetTime,
        to: parseAddresses(to),
        cc: parseAddresses(cc),
        bcc: parseAddresses(bcc),
        subject,
        text: text(),
        html: markup,
        inReplyTo: draft?.inReplyTo,
        references: draft?.references ?? [],
        attachments: outgoingAttachments,
        trackOpens: true
      },draftId)
      close()
    } catch (error) {
      toast('error', t('compose.send.failed', { error: error instanceof Error ? error.message : String(error) }))
    } finally {
      sendingNow.current = false
      setSending(false)
    }
  }

  const insertTemplate = (value: string) => {
    const recipients = parseAddresses(to)
    const recipient = recipients.length===1 ? recipients[0] : undefined
    const contact = savedContacts.find(item=>item.email.toLowerCase()===recipient?.email.toLowerCase() &&
      (!item.accountIds?.length || item.accountIds.includes(accountId)))
    const vars:Record<string,string|undefined> = {
      name:recipient?.name || contact?.name || recipient?.email.split('@')[0], email:recipient?.email,company:contact?.company,
      date:new Date().toLocaleDateString(i18n.language), sender:account?.fullName || account?.displayName || from
    }
    const missing = [...value.matchAll(/\{([^{}]+)\}/g)].find(match=>!Object.hasOwn(vars,match[1]) || !vars[match[1]])
    if (missing) {toast('info',t('work.missingValue',{value:missing[0]}));return}
    editorRef.current?.focus()
    const range = phraseRange.current
    if (range && editorRef.current?.contains(range.startContainer)) {
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
    }
    document.execCommand('insertText', false, value.replace(/\{([^{}]+)\}/g,(_,key)=>vars[key] || ''))
    phraseRange.current=undefined
    setTemplateMenu(false)
  }

  const pickAttachments = async () => {
    const files = await window.onemail.pickAttachments()
    setAttachments((current) => [...current, ...files])
  }

  const insertInlineFiles = async (files: File[], savedRange?: Range) => {
    const editor = editorRef.current
    if (!editor) return
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue
      try {
        const dataUrl = await fileToDataUrl(file)
        const attachment = await window.onemail.saveInlineImage(dataUrl, file.name || `pasted-image-${Date.now()}.png`)
        setAttachments(current => [...current, attachment])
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
        document.execCommand('insertHTML', false, `<img src="${dataUrl}" data-onemail-cid="${escapeHtml(attachment.contentId || '')}" alt="${escapeHtml(file.name || t('compose.image.alt'))}" style="max-width:100%;height:auto">`)
      } catch (error) { report(error) }
    }
  }

  const chooseSignature = (id: string) => {
    const editor = editorRef.current
    const profile = accountProfiles.find(item => item.id === id)
    if (!editor || !profile) return
    const markup = signatureHtml(profile)
    const existing = editor.querySelector('[data-onemail-signature]')
    if (existing) existing.outerHTML = markup
    else {
      const quote = editor.querySelector('blockquote')
      if (quote) quote.insertAdjacentHTML('beforebegin', markup)
      else if (profile.text) editor.insertAdjacentHTML('beforeend', markup)
    }
    setSelectedSignatureId(id)
  }

  const focusBodyEnd = () => {
    const editor = editorRef.current
    if (!editor) return
    editor.focus()
    const range = document.createRange()
    range.selectNodeContents(editor)
    range.collapse(false)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  }

  const indentSelection = (outdent = false) => {
    const editor = editorRef.current
    const selection = window.getSelection()
    if (!editor || !selection?.rangeCount) return
    const range = selection.getRangeAt(0)
    if (outdent) {
      if (!range.collapsed) range.collapse(true)
      const node = range.startContainer
      if (node.nodeType !== Node.TEXT_NODE) return
      const textNode = node as Text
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
      document.execCommand('insertText', false, COMPOSER_TAB)
    }
    saveSelection()
    refreshWritingStats()
    setBeforeAI(undefined)
  }

  const applyMarkdownShortcut = () => {
    const selection = window.getSelection()
    if (!selection?.rangeCount || !selection.isCollapsed) return false
    const range = selection.getRangeAt(0)
    if (range.startContainer.nodeType !== Node.TEXT_NODE) return false
    const node = range.startContainer as Text
    const before = node.textContent?.slice(0, range.startOffset) ?? ''
    const match = before.match(/(?:^|\n)(#{1,3}|[-*+]|\d+[.)]|>)$/)
    if (!match) return false
    const markerRange = document.createRange()
    markerRange.setStart(node, range.startOffset - match[1].length)
    markerRange.setEnd(node, range.startOffset)
    selection.removeAllRanges()
    selection.addRange(markerRange)
    document.execCommand('delete', false)
    if (match[1].startsWith('#')) document.execCommand('formatBlock', false, `h${match[1].length}`)
    else if (match[1] === '>') document.execCommand('formatBlock', false, 'blockquote')
    else if (/^\d/.test(match[1])) document.execCommand('insertOrderedList', false)
    else document.execCommand('insertUnorderedList', false)
    saveSelection()
    refreshWritingStats()
    return true
  }

  const handleEditorKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === '/' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      const selection = window.getSelection()
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null
      slashSelected.current = range && !range.collapsed && event.currentTarget.contains(range.commonAncestorContainer)
        ? { text: range.toString(), beforeHtml: event.currentTarget.innerHTML }
        : null
    }
    const options = slash ? slashOptionsFor(slash.query) : []
    if (slash && options.length) {
      const selected = Math.min(slashIndex, options.length - 1)
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setSlashIndex((selected + 1) % options.length)
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setSlashIndex((selected - 1 + options.length) % options.length)
        return
      }
      if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault()
        void runSlashOption(options[selected])
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        cancelSlash()
        return
      }
    }
    if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault()
      indentSelection(event.shiftKey)
      return
    }
    if (event.key === ' ' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      const range = window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0) : null
      const atBlockStart = range?.startContainer.nodeType === Node.TEXT_NODE &&
        /(?:^|\n)(#{1,3}|[-*+]|\d+[.)]|>)$/.test((range.startContainer.textContent ?? '').slice(0, range.startOffset))
      if (atBlockStart && applyMarkdownShortcut()) {
        event.preventDefault()
        return
      }
    }
    if (!templateMenu || event.key !== 'Enter' || event.ctrlKey) return
    const selected = event.currentTarget.closest('.composer-body')?.querySelector<HTMLButtonElement>('.phrase-item button')
    if (!selected) return
    event.preventDefault()
    selected.click()
  }

  const handleEditorInput = () => {
    if (slash) {
      const next = detectSlash()
      if (!next) {
        setSlash(null)
        setSlashIndex(0)
        slashSelected.current = null
      } else {
        if (next.query !== slash.query) setSlashIndex(0)
        setSlash(next)
      }
    } else {
      const next = detectSlash()
      if (next) {
        setSlash(next)
        setSlashIndex(0)
        if (templateMenu) setTemplateMenu(false)
      }
    }
    setBeforeAI(undefined)
    if (checkItems.length) setCheckItems(runChecks())
    if (selectedImage) requestAnimationFrame(() => syncImageBounds(selectedImage))
    refreshWritingStats()
  }

  const closeSaved = () => {
    if (publishing.current || sendingNow.current) return
    void save(true).then(() => {close(); void useApp.getState().loadMail()}).catch(report)
  }
  useEffect(() => {
    if (!slash) return
    const outside = (event: PointerEvent) => {
      if ((event.target as Element | null)?.closest('.composer-slash-menu')) return
      cancelSlash()
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [slash])
  useEffect(() => {
    const handle = (event:KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || pickerField || dialog) return
      if (event.key === 'Escape') {
        event.preventDefault()
        if (slash) cancelSlash()
        else if (attachmentPreview) closeAttachmentPreview()
        else if (toolbarMenu) setToolbarMenu(null)
        else if (selectedImage) { setSelectedImage(null); setImageBounds(null) }
        else if (templateMenu) setTemplateMenu(false)
        else if (writingActive) stopAIWriting()
        else if (preview) backToEditor()
        else closeSaved()
      } else if (event.ctrlKey && event.key === 'Enter' && !writingActive && !preview && !templateMenu && !slash) {
        event.preventDefault()
        void send()
      }
    }
    document.addEventListener('keydown',handle)
    return () => document.removeEventListener('keydown',handle)
  })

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
      if (finalText && editorRef.current) {
        editorRef.current.innerText += finalText
        refreshWritingStats()
      }
      setDictating(false)
      setDictationText('')
    }
    dictationRef.current = recognition
    setDictationText('')
    setDictating(true)
    recognition.start()
  }

  if (!draft) return null
  const slashOptions = slash ? slashOptionsFor(slash.query) : []

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) closeSaved()
    }}>
      <div className={cn('modal composer', expanded && 'expanded')} onMouseDown={(event) => event.stopPropagation()}>
        <div className="composer-head" onDoubleClick={(event) => {
          if ((event.target as HTMLElement).closest('button,select,input')) return
          setExpanded((value) => !value)
        }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>
            {draft.mode === 'reply' ? t('compose.title.reply') : draft.mode === 'replyAll' ? t('compose.title.replyAll') : draft.mode === 'forward' ? t('compose.title.forward') : t('compose.title.new')}
          </div>
          {savedAt ? <span className="faint" style={{ fontSize: 10.5 }}>{t('compose.draft.saved')}</span> : null}
          <span style={{ flex: 1 }} />
          <button className="icon-button" onClick={() => void save(false,true).catch(report)} title={t('compose.draft.save')}>
            <FileText size={16} />
          </button>
          <button className="icon-button" onClick={() => setExpanded((value) => !value)}
            title={t(expanded ? 'compose.window.restore' : 'compose.window.maximize')}
            aria-label={t(expanded ? 'compose.window.restore' : 'compose.window.maximize')}>
            {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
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
              setSelectedSignatureId(undefined)
            }}
          >
            {accounts.filter(item => item.enabled && !item.hidden).map((item) => (
              <option key={item.id} value={item.id}>{item.aliases.length ? item.displayName || item.email : `${item.fullName || item.displayName} <${item.email}>`}</option>
            ))}
          </select>
          {account?.aliases.length ? (
            <select className="select" value={from || account.email} onChange={(event) => { setFrom(event.target.value); setSelectedSignatureId(undefined) }}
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
          <input
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && !event.shiftKey) {
                event.preventDefault()
                focusBodyEnd()
              }
            }}
            placeholder={t('compose.subjectPlaceholder')}
          />
        </div>
        <div className="composer-body">
          <div className="composer-editor-stage" ref={editorStageRef}>
            <div
              ref={editorRef}
              className={cn('composer-editor', writingActive && 'ai-writing')}
              contentEditable={!writingActive}
              role="textbox"
              aria-multiline="true"
              aria-busy={writingActive}
              spellCheck
              autoCapitalize="sentences"
              data-placeholder={t('compose.bodyPlaceholder')}
              suppressContentEditableWarning
              onKeyDown={handleEditorKeyDown}
              onCompositionEnd={handleEditorInput}
              onKeyUp={saveSelection}
              onMouseUp={saveSelection}
              onBlur={saveSelection}
              onScroll={() => { if (selectedImage) syncImageBounds(selectedImage) }}
              onPaste={event => {
                const files = [...(event.clipboardData?.files || [])].filter(file => file.type.startsWith('image/'))
                event.preventDefault()
                const selection = window.getSelection()
                const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : undefined
                if (files.length) {
                  void insertInlineFiles(files, range)
                  return
                }
                const pastedHtml = event.clipboardData?.getData('text/html') || ''
                const plainText = event.clipboardData?.getData('text/plain') || ''
                const safe = pastedHtml ? safePasteHtml(pastedHtml) : generatedTextHtml(plainText)
                if (!safe) return
                document.execCommand('insertHTML', false, safe)
                saveSelection()
                refreshWritingStats()
              }}
              onClick={event => {
                setToolbarMenu(null)
                if (event.target instanceof HTMLImageElement) {
                  event.preventDefault()
                  selectImage(event.target)
                  return
                }
                setSelectedImage(null)
                setImageBounds(null)
              }}
              onDoubleClick={event => {
                if (!(event.target instanceof HTMLImageElement)) return
                const cid = attachmentCid(event.target)
                if (!cid) return
                event.preventDefault()
                openInlineImagePreview(event.target, cid)
              }}
              onDrop={event => {
                const files = [...(event.dataTransfer?.files || [])]
                if (!files.some(file => file.type.startsWith('image/'))) return
                event.preventDefault()
                event.stopPropagation()
                const selection = window.getSelection()
                const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : undefined
                void insertInlineFiles(files.filter(file => file.type.startsWith('image/')), range)
                const extra = files.filter(file => !file.type.startsWith('image/')).flatMap(file => {
                  const path = window.onemail.filePath(file)
                  return path ? [{ id: crypto.randomUUID(), filename: file.name, contentType: file.type || 'application/octet-stream', size: file.size, path }] : []
                })
                if (extra.length) setAttachments(current => [...current, ...extra])
              }}
              onInput={(event) => {
                if ((event.nativeEvent as InputEvent).isComposing) return
                handleEditorInput()
              }}
            />
            {writingActive ? <ComposerAIWritingStatus label={t('compose.ai.writingBody')} onStop={stopAIWriting} /> : null}
            {selectedImage && imageBounds ? (
              <>
                <div className="composer-image-outline" style={{ top: imageBounds.top, left: imageBounds.left, width: imageBounds.width, height: imageBounds.height }} />
                <div className="composer-image-toolbar" onMouseDown={event => event.preventDefault()} style={{
                  top: Math.max(4, imageBounds.top - 34),
                  left: Math.max(4, Math.min(imageBounds.left, Math.max(4, (editorRef.current?.clientWidth ?? 600) - 250)))
                }}>
                  <span>{Math.round(imageBounds.width)}px</span>
                  {[0.25, 0.5, 0.75, 1].map(ratio => (
                    <button type="button" key={ratio} onClick={() => resizeSelectedImage(ratio)}>{Math.round(ratio * 100)}%</button>
                  ))}
                  {attachmentCid(selectedImage) ? (
                    <button type="button" onClick={() => openInlineImagePreview(selectedImage)}>{t('compose.image.preview')}</button>
                  ) : null}
                </div>
                <button type="button" className="composer-image-handle"
                  style={{ top: imageBounds.top + imageBounds.height - 7, left: imageBounds.left + imageBounds.width - 7 }}
                  onMouseDown={event => event.preventDefault()} onPointerDown={startImageResize}
                  aria-label={t('compose.image.resize')} title={t('compose.image.resize')} />
              </>
            ) : null}
            {slash && slashOptions.length ? (
              <div
                className="composer-slash-menu"
                style={{ left: slash.left, top: slash.top }}
                role="listbox"
                aria-label={t('compose.ai.slash.title')}
                onMouseDown={event => event.preventDefault()}
              >
                <header className="composer-slash-head">
                  <span>{t('compose.ai.slash.title')}</span>
                  <small>{t('compose.ai.slash.hint')}</small>
                </header>
                <div className="composer-slash-list">
                  {slashOptions.map((option, index) => {
                    const active = index === Math.min(slashIndex, slashOptions.length - 1)
                    return (
                      <button
                        type="button"
                        key={option.id}
                        role="option"
                        aria-selected={active}
                        className={cn('composer-slash-row', active && 'active')}
                        onMouseEnter={() => setSlashIndex(index)}
                        onClick={() => void runSlashOption(option)}
                      >
                        <span className="composer-slash-icon">{option.icon}</span>
                        <span className="composer-slash-copy">
                          <b>{option.label}</b>
                          <small>{option.description}</small>
                        </span>
                        <kbd>↵</kbd>
                      </button>
                    )
                  })}
                </div>
                <footer>{t('compose.ai.slash.footer')}</footer>
              </div>
            ) : null}
          </div>
          {attachments.some(item => !item.contentId) ? (
            <div className="attachment-grid compose-attachment-grid">
              {attachments.filter(item => !item.contentId).map((attachment) => (
                <ComposeAttachmentChip
                  key={attachment.id}
                  attachment={attachment}
                  onOpen={() => void openAttachment(attachment)}
                  onRemove={() => setAttachments((current) => current.filter((item) => item.id !== attachment.id))}
                />
              ))}
            </div>
          ) : null}
          <div className={cn('format-bar', writingActive && 'ai-disabled')} onMouseDown={event => {
            if ((event.target as HTMLElement).closest('select,input')) return
            event.preventDefault()
          }}>
            {beforeAI !== undefined && !writingActive ? (
              <button className="composer-ai-undo" type="button" onClick={() => {
                if (editorRef.current) {
                  removeAIWriteMarkers(editorRef.current)
                  editorRef.current.innerHTML = beforeAI
                }
                setBeforeAI(undefined)
                setSelectedImage(null)
                setImageBounds(null)
                refreshWritingStats()
              }}><Undo2 size={13}/>{t('compose.ai.undo')}</button>
            ) : null}
            <button className="icon-button" onClick={() => exec('undo')} title={t('compose.editor.undo')} aria-label={t('compose.editor.undo')}><Undo2 size={15} /></button>
            <button className="icon-button" onClick={() => exec('redo')} title={t('compose.editor.redo')} aria-label={t('compose.editor.redo')}><Redo2 size={15} /></button>
            <span className="separator" />
            <select className="toolbar-select" aria-label={t('compose.editor.style')} title={t('compose.editor.style')} value=""
              onChange={event => { const value = event.target.value; event.target.value = ''; if (value) exec('formatBlock', value) }}>
              <option value="">{t('compose.editor.style')}</option>
              <option value="p">{t('compose.editor.paragraph')}</option>
              <option value="h1">{t('compose.editor.heading1')}</option>
              <option value="h2">{t('compose.editor.heading2')}</option>
              <option value="h3">{t('compose.editor.heading3')}</option>
              <option value="blockquote">{t('compose.editor.quote')}</option>
            </select>
            <select className="toolbar-select" aria-label={t('compose.editor.font')} title={t('compose.editor.font')} value=""
              onChange={event => { const value = event.target.value; event.target.value = ''; if (value) exec('fontName', value) }}>
              <option value="">{t('compose.editor.font')}</option>
              <option value="Microsoft YaHei">微软雅黑</option>
              <option value="SimSun">宋体</option>
              <option value="KaiTi">楷体</option>
              <option value="Arial">Arial</option>
              <option value="Georgia">Georgia</option>
              <option value="Times New Roman">Times New Roman</option>
              <option value="Courier New">Courier New</option>
            </select>
            <select className="toolbar-select toolbar-size" aria-label={t('compose.editor.fontSize')} title={t('compose.editor.fontSize')} value=""
              onChange={event => { const value = event.target.value; event.target.value = ''; if (value) applyFontSize(Number(value)) }}>
              <option value="">{t('compose.editor.fontSize')}</option>
              {[12, 14, 16, 18, 20, 24, 28, 32].map(size => <option key={size} value={size}>{size}</option>)}
            </select>
            <span className="separator" />
            <button className="icon-button" onClick={() => exec('bold')} title={t('compose.formatting.bold')}><Bold size={15} /></button>
            <button className="icon-button" onClick={() => exec('italic')} title={t('compose.formatting.italic')}><Italic size={15} /></button>
            <button className="icon-button" onClick={() => exec('underline')} title={t('compose.formatting.underline')}><Underline size={15} /></button>
            <button className="icon-button" onClick={() => exec('strikeThrough')} title={t('compose.editor.strikethrough')}><Strikethrough size={15} /></button>
            <span className="separator" />
            <button className="icon-button" onClick={() => setToolbarMenu(value => value === 'textColor' ? null : 'textColor')}
              title={t('compose.editor.textColor')} aria-label={t('compose.editor.textColor')}><Baseline size={15} /></button>
            <button className="icon-button" onClick={() => setToolbarMenu(value => value === 'highlight' ? null : 'highlight')}
              title={t('compose.editor.highlight')} aria-label={t('compose.editor.highlight')}><Highlighter size={15} /></button>
            <span className="separator" />
            <button className="icon-button" onClick={() => exec('justifyLeft')} title={t('compose.editor.alignLeft')}><AlignLeft size={15} /></button>
            <button className="icon-button" onClick={() => exec('justifyCenter')} title={t('compose.editor.alignCenter')}><AlignCenter size={15} /></button>
            <button className="icon-button" onClick={() => exec('justifyRight')} title={t('compose.editor.alignRight')}><AlignRight size={15} /></button>
            <button className="icon-button" onClick={() => exec('justifyFull')} title={t('compose.editor.alignJustify')}><AlignJustify size={15} /></button>
            <span className="separator" />
            <button className="icon-button" onClick={() => exec('insertUnorderedList')} title={t('compose.formatting.bulletList')}><List size={15} /></button>
            <button className="icon-button" onClick={() => exec('insertOrderedList')} title={t('compose.formatting.numberedList')}><ListOrdered size={15} /></button>
            <button className="icon-button" onClick={() => exec('outdent')} title={t('compose.editor.outdent')}><IndentDecrease size={15} /></button>
            <button className="icon-button" onClick={() => exec('indent')} title={t('compose.editor.indent')}><IndentIncrease size={15} /></button>
            <button className="icon-button" onClick={toggleBlockquote} title={t('compose.editor.blockquote')}><Quote size={15} /></button>
            <button className="icon-button" onClick={() => exec('insertHorizontalRule')} title={t('compose.editor.rule')}><Minus size={15} /></button>
            <button className="icon-button" onClick={clearFormatting} title={t('compose.editor.clear')}><RemoveFormatting size={15} /></button>
            <span className="separator" />
            <button className="icon-button" title={t('compose.formatting.link')} onClick={() => { saveSelection(); setDialog('link') }}><Link2 size={15} /></button>
            <button className="icon-button" title={t('compose.editor.unlink')} onClick={() => exec('unlink')}><Unlink size={15} /></button>
            <button className="icon-button" title={t('compose.formatting.emoji')}
              onClick={() => setToolbarMenu(value => value === 'emoji' ? null : 'emoji')}><Smile size={15} /></button>
            <span className="separator" />
            <button className="icon-button" onClick={() => imageInputRef.current?.click()} title={t('compose.image.insert')}><ImagePlus size={15} /></button>
            <input ref={imageInputRef} type="file" accept="image/*" multiple hidden onChange={event => {
              const files = [...(event.target.files || [])]
              event.target.value = ''
              void insertInlineFiles(files)
            }} />
            <button className="icon-button" onClick={() => void pickAttachments()} title={t('compose.attach.add')}><Paperclip size={15} /></button>
            <button className="icon-button" onClick={() => {
              saveSelection()
              const selection=window.getSelection()
              phraseRange.current=selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : undefined
              setPhraseFilter('')
              setTemplateMenu(value=>!value)
            }} title={t('compose.templates.title')}><FileText size={15} /></button>
            <button className="icon-button" onClick={dictate} title={t('compose.voice.dictate')}><Mic size={15} /></button>
            <span style={{ flex: 1 }} />
            {accountProfiles.length ? <select className="select signature-select" aria-label={t('compose.signature.choose')}
              value={signatureProfile?.id || ''} onChange={event => chooseSignature(event.target.value)}>
              {accountProfiles.map(profile => <option key={profile.id} value={profile.id}>{profile.name}{profile.identity && profile.identity !== account?.email ? ` · ${profile.identity}` : ''}</option>)}
            </select> : null}
            {toolbarMenu === 'textColor' ? (
              <div className="format-popover color-popover" role="menu" aria-label={t('compose.editor.textColor')}>
                {TEXT_COLORS.map(color => (
                  <button type="button" key={color} className="color-swatch" style={{ background: color }} title={color} aria-label={color}
                    onClick={() => { exec('foreColor', color); setToolbarMenu(null) }} />
                ))}
              </div>
            ) : null}
            {toolbarMenu === 'highlight' ? (
              <div className="format-popover color-popover" role="menu" aria-label={t('compose.editor.highlight')}>
                {HIGHLIGHT_COLORS.map(color => (
                  <button type="button" key={color} className={cn('color-swatch', color === 'transparent' && 'none')}
                    style={{ background: color === 'transparent' ? undefined : color }}
                    title={color === 'transparent' ? t('compose.editor.highlightNone') : color}
                    aria-label={color === 'transparent' ? t('compose.editor.highlightNone') : color}
                    onClick={() => { exec('hiliteColor', color); setToolbarMenu(null) }} />
                ))}
              </div>
            ) : null}
            {toolbarMenu === 'emoji' ? (
              <div className="format-popover emoji-popover" role="menu" aria-label={t('compose.formatting.emoji')}>
                {EMOJIS.map(emoji => (
                  <button type="button" key={emoji} onClick={() => { exec('insertText', emoji); setToolbarMenu(null) }}>{emoji}</button>
                ))}
              </div>
            ) : null}
          </div>
          {templateMenu && <QuickPhrases key={`${accountId}.${i18n.language}`} accountId={accountId} filter={phraseFilter} insert={insertTemplate}/>}
        </div>
        {checkItems.length ? (
          <div className="send-checks">
            <div className="send-checks-head">
              <span>{t('compose.checks.title')}</span>
              <em>{t('compose.checks.pending', { count: checkItems.filter((item) => !item.ok).length })}</em>
              <button onClick={() => { setCheckItems([]) }}>{t('compose.checks.hide')}</button>
            </div>
            {checkItems.map((item, index) => (
              <div key={index} className={cn('send-check', item.ok ? 'ok' : 'warn')}>
                <span className="send-check-icon">{item.ok ? '✓' : '!'}</span>
                {item.text}
                {!item.ok && item.action === 'subject' ? <button className="check-action" onClick={() => document.querySelector<HTMLInputElement>('.composer-field input')?.focus()}>{t('compose.checks.fixSubject')}</button> : null}
                {!item.ok && item.action === 'attachment' ? <button className="check-action" onClick={() => void pickAttachments()}>{t('compose.checks.fixAttachment')}</button> : null}
              </div>
            ))}
          </div>
        ) : null}
        <div className="composer-foot">
          <div className="send-wrap">
            <button className="btn primary" disabled={sending || writingActive} onClick={() => void send()}>
              {sending ? <span className="spinner" /> : <Send size={15} />}
              {sending ? t('compose.send.sending') : scheduledAt ? new Date(scheduledAt).toLocaleString(i18n.language,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}) : t('compose.send.label')}
            </button>
            <button className="btn primary send-caret" disabled={writingActive} onClick={() => setSendMenu((value) => !value)} title={t('compose.send.later')}>
              <ChevronDown size={14} />
            </button>
            {sendMenu ? (
              <div className="send-menu">
                {scheduledAt && <button onClick={() => {setIntent({preview:false}); setSendMenu(false)}}>{t('work.clearSchedule')}</button>}
                <button onClick={() => void send(Date.now() + 60 * 60 * 1000)}>{t('compose.schedule.inOneHour')}</button>
                <button onClick={() => {
                  const date = new Date()
                  date.setHours(18, 0, 0, 0)
                  if (date.getTime() <= Date.now()) date.setDate(date.getDate() + 1)
                  void send(date.getTime())
                }}>{t(new Date().getHours() >= 18 ? 'compose.schedule.nextEvening':'compose.schedule.todayAt')}</button>
                <button onClick={() => {
                  const date = new Date()
                  date.setDate(date.getDate() + 1)
                  date.setHours(9, 0, 0, 0)
                  void send(date.getTime())
                }}>{t('compose.schedule.tomorrowAt')}</button>
                <button onClick={() => {
                  setDialog('schedule')
                }}>{t('compose.schedule.custom')}</button>
              </div>
            ) : null}
          </div>
          <button
            type="button"
            className={cn('composer-check-trigger', checkItems.length > 0 && 'active')}
            title={t('compose.checks.description')}
            onClick={() => setCheckItems(runChecks())}
          >
            <Check size={14}/><span>{t('compose.checks.title')}</span>
            {checkItems.some(item => !item.ok) ? <i>{checkItems.filter(item => !item.ok).length}</i> : null}
          </button>
          <button className="icon-button" title={t('compose.draft.discard')} onClick={async () => {
            if (!await confirmAction(t('compose.draft.discardConfirm'))) return
            sendingNow.current = true
            void window.onemail.deleteDraft(draftId).then(() => {close(); void useApp.getState().loadMail()}).catch(report)
          }}><Trash2 size={16} /></button>
          <span className="spacer" />
          <span className="composer-writing-meta" title={t('compose.preview.shortcut')}>
            <span>{t('compose.stats.words', { count: writingStats.words })}</span>
            <span>{t('compose.stats.characters', { count: writingStats.characters })}</span>
            <kbd>Ctrl ↵</kbd>
          </span>
        </div>
        {preview && <div className="modal-backdrop send-preview"><div className="modal small">
          <div className="modal-head"><b>{t('compose.preview.title')}</b></div>
          <div className="modal-body">
            <p>{t('compose.preview.from')}　{from || account?.email}</p><p>{t('compose.preview.to')}　{to}</p>
            {draft.calendarReply && <div className="banner">{t('work.inviteReview',{address:from,organizer:to,
              choice:t(`work.${draft.calendarReply.response==='ACCEPTED'?'accept':draft.calendarReply.response==='DECLINED'?'decline':'maybe'}`)})}</div>}
            {cc && <p>{t('compose.preview.cc')}　{cc}</p>}{bcc && <p>{t('compose.preview.bcc')}　{bcc}</p>}
            <h3>{subject || t('compose.preview.noSubject')}</h3>
            <RichPreviewFrame
              className="send-preview-frame"
              srcDoc={htmlDocument(previewBody(), {
                dark: false,
                blockImages: false,
                blockTrackers: false,
                fontSize: settings?.reading.textSize || 15,
                preserveColors: true,
                foldQuotes: false
              })}
              title={t('compose.preview.title')}
            />
            {attachments.filter(file => !file.contentId).map(file => <div key={file.id}>{file.filename} · {formatBytes(file.size)}</div>)}
            {checkItems.filter(item => !item.ok).map(item => <p key={item.text} className="deadline">{item.text}</p>)}
            {scheduledAt && <p className="deadline">{t('compose.send.scheduled',{date:new Date(scheduledAt).toLocaleString(i18n.language)})}</p>}
            {!draft.calendarReply && <FollowUpOptions days={followUpDays} setDays={setFollowUpDays} at={followUpAt} setAt={setFollowUpAt} keep={keepTask} setKeep={setKeepTask} body={text()}/>}
          </div><div className="modal-foot"><button className="btn" disabled={sending} onClick={() => backToEditor()}>{t('compose.preview.back')}</button>
          <button className="btn primary" disabled={sending} onClick={() => void send()}>{t('compose.preview.confirm')}</button></div>
        </div></div>}
        {attachmentPreview ? (
          <div className="modal-backdrop file-preview compose-file-preview" onMouseDown={event => {
            event.stopPropagation()
            if (event.target === event.currentTarget) closeAttachmentPreview()
          }}>
            <div className="modal">
              <div className="modal-head">
                <b>{attachmentPreview.attachment.filename}</b>
                <span className="spacer" />
                {attachmentPreview.attachment.path ? (
                  <button className="btn" onClick={() => void window.onemail.openPath(attachmentPreview.attachment.path).then(error => {
                    if (error) toast('error', t('compose.attach.openFailed', { error }))
                  }).catch(report)}>
                    <ExternalLink size={14} />{t('mail.attachments.open')}
                  </button>
                ) : null}
                <button className="icon-button" title={t('mail.attachments.closePreview')} onClick={closeAttachmentPreview}>
                  <X size={16} />
                </button>
              </div>
              <AttachmentPreviewContent preview={attachmentPreview.preview} title={attachmentPreview.attachment.filename} />
            </div>
          </div>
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
          <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setDialog(null) }}>
            <div className="modal small">
              <div className="modal-head"><b>{t('compose.schedule.title')}</b><span className="spacer"/><button className="icon-button" onClick={() => setDialog(null)}><X size={15}/></button></div>
              <div className="modal-body">
                <WhenPicker kind="send" onPick={at => { setDialog(null); void send(at) }} />
              </div>
            </div>
          </div>
        ) : null}
        {pickerField ? (
          <div className="contact-picker-backdrop" onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPickerField(null)
          }}>
            <div className="contact-picker" role="dialog" aria-modal="true" aria-label={t('compose.picker.title')}
              onMouseDown={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return
                if (event.key === 'Escape') {
                  event.preventDefault()
                  event.stopPropagation()
                  setPickerField(null)
                } else if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  event.stopPropagation()
                  setPickerActive(index => Math.min(Math.max(0, pickerContacts.length - 1), index + 1))
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault()
                  event.stopPropagation()
                  setPickerActive(index => Math.max(0, index - 1))
                } else if (event.key === 'Enter') {
                  if ((event.target as HTMLElement).closest('button')) return
                  event.preventDefault()
                  event.stopPropagation()
                  if (event.ctrlKey || event.metaKey) {
                    if (pickerSelected.size) addPicked()
                  } else {
                    const contact = pickerContacts[pickerActive]
                    const email = contact?.email.toLowerCase()
                    if (email && !pickerExisting.has(email)) {
                      togglePicked(email)
                      pickerSearchRef.current?.focus()
                    }
                  }
                }
              }}>
              <div className="contact-picker-head">
                <b>{t('compose.picker.title')}</b>
                <span className="contact-picker-field-tag">{pickerField === 'to' ? t('compose.picker.to') : pickerField === 'cc' ? t('compose.picker.cc') : t('compose.picker.bcc')}</span>
                <span className="spacer" />
                <button className="icon-button" aria-label={t('compose.picker.cancel')} onClick={() => setPickerField(null)}><X size={15} /></button>
              </div>
              <div className="contact-picker-search">
                <Search size={15} />
                <input
                  ref={pickerSearchRef}
                  autoFocus
                  value={pickerQuery}
                  onChange={(event) => { setPickerQuery(event.target.value); setPickerActive(0) }}
                  placeholder={t('compose.picker.search')}
                />
                {pickerQuery ? <button type="button" className="contact-picker-clear" aria-label={t('compose.picker.clearSearch')}
                  onClick={() => { setPickerQuery(''); setPickerActive(0) }}><X size={13}/></button> : null}
              </div>
              <div className="contact-picker-meta">
                <span>{t('compose.picker.scope')}</span>
                <span className="contact-picker-meta-right">
                  {pickerSelectable.length > 1 ? <button type="button" className="contact-picker-selectall"
                    onClick={() => setPickerSelected(new Set(pickerSelectable.map(contact => contact.email.toLowerCase())))}>
                    {t('compose.picker.selectAll')}
                  </button> : null}
                  <span className="contact-picker-count">{t('compose.picker.results', { count: pickerContacts.length })}</span>
                </span>
              </div>
              {pickerSelectedContacts.length > 0 ? <div className="contact-picker-selected">
                <span>{t('compose.picker.selected', { count: pickerSelected.size })}</span>
                <div className="contact-picker-chips">
                  {pickerSelectedContacts.map(contact => <button type="button" key={contact.email} className="contact-picker-chip"
                    onClick={() => togglePicked(contact.email.toLowerCase())}>
                    <span>{contact.name || contact.email}</span><X size={12}/>
                  </button>)}
                  <button type="button" className="contact-picker-clear-all" onClick={() => setPickerSelected(new Set())}>{t('compose.picker.clearSelection')}</button>
                </div>
              </div> : null}
              <div className="contact-picker-list" role="listbox" aria-multiselectable="true" ref={pickerListRef}>
                {pickerContacts.length === 0 ? <div className="contact-picker-empty">
                  <Search size={22}/><b>{t('compose.picker.empty')}</b><span>{t('compose.picker.emptyHint')}</span>
                </div> : null}
                {pickerContacts.map((contact, index) => {
                  const email = contact.email.toLowerCase()
                  const alreadyAdded = pickerExisting.has(email)
                  const checked = pickerSelected.has(email)
                  return (
                    <button
                      type="button"
                      key={contact.email}
                      role="option"
                      tabIndex={-1}
                      aria-selected={checked || alreadyAdded}
                      disabled={alreadyAdded}
                      className={cn('contact-pick-row', (checked || alreadyAdded) && 'selected', alreadyAdded && 'already-added', index === pickerActive && 'active')}
                      onMouseEnter={() => setPickerActive(index)}
                      onClick={() => { togglePicked(email); pickerSearchRef.current?.focus() }}
                    >
                      <Avatar name={contact.name} email={contact.email} size="small" />
                      <span className="meta">
                        <b>{contact.name || contact.email}</b>
                        <small>{contact.email}</small>
                        {contact.company ? <em>{contact.company}</em> : null}
                      </span>
                      {contact.vip ? <Star size={12} className="vip-star" fill="currentColor" /> : null}
                      {alreadyAdded ? <span className="already-added-label">{t('compose.picker.alreadyAdded')}</span> : null}
                      <span className={cn('tick', (checked || alreadyAdded) && 'checked')}>{(checked || alreadyAdded) ? <Check size={13} /> : null}</span>
                    </button>
                  )
                })}
              </div>
              <div className="contact-picker-foot">
                <span className="contact-picker-keyboard">{t('compose.picker.keyboardHint')}</span>
                <span className="spacer" />
                <button className="btn" onClick={() => setPickerField(null)}>{t('compose.picker.cancel')}</button>
                <button className="btn primary" disabled={!pickerSelected.size} onClick={addPicked}>
                  {t('compose.picker.addCount', { count: pickerSelected.size })}
                </button>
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
