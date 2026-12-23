import { Archive, ArrowLeft, ArrowRight, Check, Clock3, Contrast, Forward, Languages, Maximize2, MoreHorizontal, Type, Reply, Search, ShieldAlert, Sparkles, Star, Tag, Trash2, X, ChevronDown, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MessageDetail, MessageSummary, Draft, Attachment } from '../../../shared/types'
import { oneTimeCode, mailText, redactCodes } from '../../../shared/mailTasks'
import { useApp } from '../store'
import { changeFlags, moveOut, replyDraft as buildReply, report } from '../mailActions'
import { addressLine, cn, colorFor, displayLabel, escapeHtml, formatFullDate, formatMessageDate, htmlDocument } from '../utils'
import { Avatar } from './Avatar'
import { PromptDialog } from './PromptDialog'
import { Attachments } from './Attachments'
import { InlineReply } from './InlineReply'
import { highlightQuote } from './MailInsights'
import { CoreInfoCard } from './CoreInfoCard'
import { cardCandidates } from '../../../shared/mailInfo'
import { imageSources } from '../../../shared/inlineImages'

function guessLanguage(text: string): string {
  const sample = text.slice(0, 5000)
  if (/[\u3040-\u30ff]/.test(sample)) return 'ja'
  if (/[\uac00-\ud7af]/.test(sample)) return 'ko'
  if (/[\u4e00-\u9fff]/.test(sample)) return 'zh-CN'
  if (/[\u0400-\u04ff]/.test(sample)) return 'ru'
  if (/[\u0600-\u06ff]/.test(sample)) return 'ar'
  return 'en'
}

export function Reader({
  message,
  loading,
  onPrev,
  onClose,
  onArchive,
  onDelete,
  onCompose,
  toast,
  onMore,
  threadMessages,
  onOpenThread,
  onNext
}: {
  message: MessageDetail
  loading: boolean
  onPrev?: () => void
  onClose: () => void
  onArchive: () => void
  onDelete: () => void
  onCompose: (draft: Partial<Draft>) => void
  toast: (kind: 'info' | 'success' | 'error', text: string) => void
  onMore?: (x: number, y: number) => void
  threadMessages?: MessageSummary[]
  onOpenThread?: (id: string) => void
  onNext?: () => void
}) {
  const { t, i18n } = useTranslation()
  const settings = useApp((state) => state.settings)
  const [remoteImages,setRemoteImages] = useState(false)
  const [dark,setDark] = useState(document.documentElement.dataset.theme === 'dark')
  const [source,setSource] = useState('')
  const quote = useApp(state => state.sourceQuote)
  const translationId = useRef('')
  const account = useApp(state => state.accounts.find(item => item.id === message.accountId))
  useEffect(() => {
    const update = () => setDark(document.documentElement.dataset.theme === 'dark')
    window.addEventListener('onemail:theme',update)
    return () => {
      window.removeEventListener('onemail:theme',update)
      if (translationId.current) {
        window.onemail.cancelAI(translationId.current)
        translationId.current = ''
      }
    }
  },[])
  const [showDetails, setShowDetails] = useState(false)
  const [translation, setTranslation] = useState<string | null>(null)
  const [translationMode, setTranslationMode] = useState<'compare' | 'translated' | 'original'>('compare')
  const [translationBusy, setTranslationBusy] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findPosition, setFindPosition] = useState(0)
  const [findCount, setFindCount] = useState(0)
  const displayId = useId()
  const [zoom, setZoom] = useState(100)
  const [originalColors, setOriginalColors] = useState(false)
  const [thread, setThread] = useState<MessageSummary[]>(threadMessages?.length ? threadMessages : [message])
  const [threadDetails, setThreadDetails] = useState<Record<string, MessageDetail>>({})
  const [expandedThread, setExpandedThread] = useState<Set<string>>(new Set())
  const [tucked, setTucked] = useState(false)
  const [selectionAsk, setSelectionAsk] = useState<{ x: number; y: number; text: string } | null>(null)
  const [selectionAnswer, setSelectionAnswer] = useState<{ text: string; busy: boolean; title: string } | null>(null)
  const [threadSummary, setThreadSummary] = useState<{ text: string; busy: boolean; count: number } | null>(null)
  const [linkWarning, setLinkWarning] = useState<{ url: string; label: string } | null>(null)
  const askRequest = useRef('')
  const autoTranslateTried = useRef('')
  const [labelMenuOpen, setLabelMenuOpen] = useState(false)
  const [labelPromptOpen, setLabelPromptOpen] = useState(false)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const readerScrollSaveTimer = useRef<number | undefined>(undefined)
  const pendingReaderScroll = useRef<{ tabId: string; top: number } | undefined>(undefined)
  const lastScroll = useRef(0)
  const labelMenuRef = useRef<HTMLDivElement>(null)
  const allLabels = useApp((state) => state.labels)
  const accountLabels = useMemo(
    () => allLabels.filter((label) => label.accountId === message.accountId),
    [allLabels, message.accountId]
  )
  const blockImages = settings?.reading.loadRemoteImages !== 'always' && !remoteImages
  const sourceLanguage = useMemo(() => guessLanguage(`${message.subject} ${message.text}`), [message.subject, message.text])
  const translationPref = settings?.translationPreferences?.[sourceLanguage]
  const loginCode = oneTimeCode(message,mailText(message))
  const [part,setPart]=useState<Attachment>()
  const [fixedWidth,setFixedWidth]=useState(0)
  const [bodyWidth,setBodyWidth]=useState(0)
  const bodyRef=useRef<HTMLDivElement>(null)
  const fixedBody=fixedWidth>0 && bodyWidth<fixedWidth+236
  const [hidden,setHidden]=useState(()=>sessionStorage.getItem(`card:${message.id}`)==='hidden')
  const candidates=useMemo(()=>Array.from(cardCandidates(message)),[message])
  const detected=candidates.find(item=>item.kind===message.cardPreference) || candidates[0]
  const permitted=detected?.kind==='otp' && !settings?.reading.hiddenCards?.includes(detected.kind) &&
    !settings?.reading.cardDisabledAccounts?.includes(message.accountId)
  const dismissed=detected?.kind==='otp' && message.cardPreference==='none'
  const infoCard=permitted && !hidden && !dismissed && !(translation && detected.kind==='foreign') ? detected : undefined
  const chooseCard = async (kind: MessageSummary['cardPreference'])=>{
    try {
      const updated=await window.onemail.chooseCard(message.id,message.messageId,kind)
      useApp.setState(state=>({
        messages:state.messages.map(item=>item.id===updated.id?{...item,...updated}:item),
        selectedMessage:state.selectedMessage?.id===updated.id?{...state.selectedMessage,...updated}:state.selectedMessage
      }))
    } catch (error) {report(error)}
  }
  const toggleCard=()=>{
    if (!hidden) sessionStorage.setItem(`card:${message.id}`,'hidden')
    else sessionStorage.removeItem(`card:${message.id}`)
    setHidden(!hidden)
  }
  const trackerCount = useMemo(() => {
    const tracker = /(\/open\.(gif|png|php|aspx|jsp)|pixel\.|mailtrack\.io|gmass\.co|lemlist\.com|mixmax\.com|sidekickopen|\/track\/open|\/tracking\/pixel|\/trk\/open)/i
    return [...message.html.matchAll(/<img\b[^>]*\bsrc\s*=\s*(["'])(.*?)\1[^>]*>/gi)]
      .filter((match) => tracker.test(match[2])).length
  }, [message.html])
  const remoteImageCount = useMemo(() => imageSources(message.html)
    .filter((src) => !/^(?:data:|cid:|blob:)/i.test(src)).length, [message.html])
  const srcDoc = useMemo(
    () => htmlDocument(message.html || `<div style="white-space:pre-wrap">${escapeHtml(message.text || '')}</div>`, {
      dark: Boolean(dark),
      blockImages,
      blockTrackers: Boolean(settings?.privacy.blockTrackers),
      fontSize: settings?.reading.textSize || 15,
      preserveColors: originalColors
    }),
    [message.html,message.text,dark,blockImages,settings?.privacy.blockTrackers,settings?.reading.textSize,originalColors]
  )

  useEffect(() => {
    if (!labelMenuOpen) return
    const handler = (event: MouseEvent) => {
      if (labelMenuRef.current && !labelMenuRef.current.contains(event.target as Node)) setLabelMenuOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [labelMenuOpen])

  const updateMessageLabels = (next: string[]) => {
    useApp.setState((state) => ({
      selectedMessage: state.selectedMessage?.id === message.id
        ? { ...state.selectedMessage, labels: next }
        : state.selectedMessage,
      messages: state.messages.map((item) => item.id === message.id ? { ...item, labels: next } : item)
    }))
  }

  const labelIsActive = (name: string) => message.labels.some((label) => label.toLowerCase() === name.toLowerCase())

  const applyLabelChange = async (names: string[], add: boolean) => {
    if (!names.length) return
    const previous = message.labels
    const next = new Set(previous)
    for (const name of names) {
      if (add) next.add(name)
      else {
        for (const existing of previous) {
          if (existing.toLowerCase() === name.toLowerCase()) next.delete(existing)
        }
      }
    }
    updateMessageLabels([...next])
    try {
      await window.onemail.setLabels([message.id], names, add)
    } catch (error) {
      updateMessageLabels(previous)
      toast('error', error instanceof Error ? error.message : String(error))
    }
  }

  const toggleLabel = (labelName: string) => {
    const active = message.labels.find((label) => label.toLowerCase() === labelName.toLowerCase())
    void applyLabelChange([active ?? labelName], !active)
  }

  const removeAllLabels = () => {
    void applyLabelChange([...message.labels], false)
  }

  const createAndApplyLabel = async (value: string) => {
    const name = value.trim()
    if (!name) return
    try {
      const existing = accountLabels.find((label) => label.name.toLowerCase() === name.toLowerCase())
      if (existing) {
        if (!labelIsActive(existing.name)) await applyLabelChange([existing.name], true)
      } else {
        const created = await window.onemail.createLabel(message.accountId, name, colorFor(name))
        useApp.setState((state) => ({
          labels: [...state.labels.filter((label) => label.id !== created.id), created]
        }))
        await applyLabelChange([created.name], true)
      }
      setLabelPromptOpen(false)
      setLabelMenuOpen(false)
      toast('success', existing
        ? t('mail.toast.labelApplied', { label: displayLabel(name) })
        : t('mail.toast.labelCreated', { label: displayLabel(name) }))
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    }
  }

  const translateMail = async () => {
    setTranslationBusy(true)
    const requestId = crypto.randomUUID()
    translationId.current = requestId
    try {
      const result = await window.onemail.ai({
        kind: 'translate',requestId,force:!!translation,
        messageIds: [message.id],
        language: settings?.reading.translationTarget
      })
      if (requestId !== translationId.current) return
      setTranslation(result.text.trim())
      setTranslationMode('compare')
    } catch (error) {
      if (requestId === translationId.current) report(error)
    } finally {
      if (requestId === translationId.current) setTranslationBusy(false)
    }
  }
  const saveTranslationPref = async (value: 'always' | 'never') => {
    const current = useApp.getState().settings
    if (!current) return
    const next = { ...current, translationPreferences: { ...(current.translationPreferences || {}), [sourceLanguage]: value } }
    useApp.getState().setSettings(next)
    await window.onemail.saveSettings(next)
    toast('success', t('mail.reader.translationPrefSaved'))
  }
  useEffect(() => {
    if (translationPref !== 'always' || translation || translationBusy || autoTranslateTried.current === message.id) return
    if (!settings?.ai.allowMailContent || !settings.ai.channels.length) return
    autoTranslateTried.current = message.id
    void translateMail()
  }, [translationPref, message.id])

  function replyDraft(mode:'reply'|'replyAll'|'forward') {
    if (mode === 'reply') useApp.setState({replyId:message.id})
    else onCompose(buildReply(message,mode))
  }
  function locate(text:string) {
    if (translationMode === 'translated') setTranslationMode('compare')
    setSource(text)
    if (frameRef.current) highlightQuote(frameRef.current,text)
  }
  useEffect(() => { if (quote) locate(quote) },[quote])
  function layoutFrame() {
    const frame = frameRef.current
    const doc = frame?.contentDocument
    if (!frame || !doc?.body) return
    const quotes = [...doc.querySelectorAll('blockquote')].filter((quote, index, all) =>
      !quote.closest('.onemail-quoted') &&
      !all.some((other, otherIndex) => otherIndex !== index && other.contains(quote)))
    for (const quote of quotes) {
      if (quote.dataset.onemailPrepared === 'true' || !quote.closest('body')) continue
      if ((quote.textContent?.trim().length ?? 0) < 120) continue
      quote.dataset.onemailPrepared = 'true'
      quote.classList.add('onemail-quoted')
      const toggle = doc.createElement('button')
      toggle.type = 'button'
      toggle.className = 'onemail-quote-toggle'
      toggle.textContent = t('mail.reader.showQuoted')
      toggle.setAttribute('aria-expanded', 'false')
      quote.parentNode?.insertBefore(toggle, quote)
    }
    if (doc.documentElement.scrollWidth>frame.clientWidth+5 && frame.clientWidth>0) setFixedWidth(doc.documentElement.scrollWidth)
    doc.onclick = event => {
      const element = event.target as HTMLElement
      const anchor = element.closest('a')
      if (anchor) {
        event.preventDefault()
        if (/^https?:/i.test(anchor.href)) openCheckedLink(anchor.href, anchor.textContent || anchor.getAttribute('href') || '')
      }
      const quoteToggle = element.closest('.onemail-quote-toggle')
      if (quoteToggle) {
        const open = quoteToggle.nextElementSibling?.classList.toggle('open') ?? false
        quoteToggle.setAttribute('aria-expanded', String(open))
        quoteToggle.textContent = t(open ? 'mail.reader.hideQuoted' : 'mail.reader.showQuoted')
        layoutFrame()
      }
    }
    const height = Math.ceil(doc.body.getBoundingClientRect().height)
    frame.style.height = `${Math.max(60, height, doc.body.scrollHeight) + 4}px`
    if (source || quote) highlightQuote(frame,source || quote)
    doc.onmouseup = () => {
      window.setTimeout(() => {
        const selected = doc.getSelection()?.toString().trim() || ''
        if (!selected || selected.length > 5000) { setSelectionAsk(null); return }
        const rect = frame.getBoundingClientRect()
        const range = doc.getSelection()?.rangeCount ? doc.getSelection()!.getRangeAt(0).getBoundingClientRect() : null
        setSelectionAsk({
          x: Math.min(window.innerWidth - 190, Math.max(12, rect.left + (range?.left || 0))),
          y: Math.min(window.innerHeight - 90, Math.max(12, rect.top + (range?.bottom || 0) + 8)),
          text: selected
        })
      }, 0)
    }
  }
  useEffect(()=>{
    const row=bodyRef.current
    if (!row) return
    const observer=new ResizeObserver(([item])=>setBodyWidth(item.contentRect.width))
    observer.observe(row)
    return ()=>observer.disconnect()
  },[])
  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    let width = 0
    const observer = new ResizeObserver(entries => {
      if (entries[0].contentRect.width !== width) {
        width = entries[0].contentRect.width
        layoutFrame()
      }
    })
    const content = new ResizeObserver(() => layoutFrame())
    const observeBody = () => {
      content.disconnect()
      const body = frame.contentDocument?.body
      if (body) content.observe(body)
    }
    observer.observe(frame)
    observeBody()
    frame.addEventListener('load', observeBody)
    return () => {
      frame.removeEventListener('load', observeBody)
      observer.disconnect()
      content.disconnect()
    }
  }, [translationMode, srcDoc])

  useEffect(() => {
    const node = scrollRef.current
    if (!node) return
    const state = useApp.getState()
    const saved = state.tabs.find(tab => tab.id === state.activeTabId)?.readerScrollTop ?? 0
    const frame = window.requestAnimationFrame(() => {
      if (scrollRef.current !== node) return
      node.scrollTop = Math.min(saved, Math.max(0, node.scrollHeight - node.clientHeight))
      lastScroll.current = node.scrollTop
      setTucked(node.scrollTop > 70)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [message.id, loading])

  useEffect(() => () => {
    if (readerScrollSaveTimer.current) window.clearTimeout(readerScrollSaveTimer.current)
    const pending = pendingReaderScroll.current
    if (pending) useApp.getState().updateTab(pending.tabId, { readerScrollTop: pending.top })
  }, [])

  useEffect(() => {
    let active = true
    void window.onemail.listThread(message.id).then(items => {
      if (active && items.length) setThread(items)
    }).catch(() => {})
    return () => { active = false }
  }, [message.id, message.threadId])

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && linkWarning) { event.preventDefault(); setLinkWarning(null) }
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [linkWarning])

  useEffect(() => () => {
    if (askRequest.current) window.onemail.cancelAI(askRequest.current)
  }, [])

  const openCheckedLink = (url: string, label: string) => {
    try {
      const parsed = new URL(url)
      const host = parsed.hostname.toLowerCase()
      const textUrl = label.trim().match(/(?:https?:\/\/)?([a-z0-9.-]+\.[a-z]{2,})/i)?.[1]?.toLowerCase()
      const mismatch = textUrl && textUrl !== host && !host.endsWith(`.${textUrl}`) && !textUrl.endsWith(`.${host}`)
      const numeric = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)
      if (mismatch || numeric) {
        setLinkWarning({ url, label: textUrl || label || host })
        return
      }
    } catch { /* unsupported scheme */ }
    void window.onemail.openExternal(url)
  }

  const applyFind = (position = findPosition) => {
    const frame = frameRef.current
    const doc = frame?.contentDocument
    if (!frame || !doc?.body) return
    for (const mark of [...doc.querySelectorAll('mark.onemail-find-hit')]) {
      mark.replaceWith(doc.createTextNode(mark.textContent || ''))
    }
    doc.body.normalize()
    const needle = findQuery.trim()
    let marks: HTMLElement[] = []
    if (needle) {
      const nodes: Text[] = []
      const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const parent = node.parentElement
          return parent && !parent.closest('script,style,button') && node.textContent?.trim()
            ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
        }
      })
      while (walker.nextNode()) nodes.push(walker.currentNode as Text)
      const lower = needle.toLowerCase()
      for (const node of nodes) {
        const value = node.textContent || ''
        const lowerValue = value.toLowerCase()
        let index = lowerValue.indexOf(lower)
        if (index < 0) continue
        const fragment = doc.createDocumentFragment()
        let cursor = 0
        while (index >= 0) {
          if (index > cursor) fragment.appendChild(doc.createTextNode(value.slice(cursor, index)))
          const mark = doc.createElement('mark')
          mark.className = 'onemail-find-hit'
          mark.style.background = '#ffd54f'
          mark.style.color = '#171717'
          mark.style.borderRadius = '2px'
          mark.textContent = value.slice(index, index + needle.length)
          fragment.appendChild(mark)
          marks.push(mark)
          cursor = index + needle.length
          index = lowerValue.indexOf(lower, cursor)
        }
        if (cursor < value.length) fragment.appendChild(doc.createTextNode(value.slice(cursor)))
        node.replaceWith(fragment)
      }
    }
    setFindCount(marks.length)
    if (marks.length) {
      const bounded = ((position % marks.length) + marks.length) % marks.length
      if (position !== bounded) setFindPosition(bounded)
      marks[bounded]?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
    layoutFrame()
  }

  useEffect(() => {
    if (!findOpen) return
    const timer = window.setTimeout(() => applyFind(0), 60)
    return () => window.clearTimeout(timer)
  }, [findQuery, findOpen, srcDoc, translationMode])

  const askSelection = async (text: string, title: string) => {
    const requestId = crypto.randomUUID()
    askRequest.current = requestId
    setSelectionAnswer({ text: '', busy: true, title })
    try {
      const result = await window.onemail.ai({
        kind: 'ask', requestId, messageIds: [message.id], text,
        instruction: title === t('mail.reader.askTranslate') ? `Translate this excerpt into ${settings?.reading.translationTarget || 'zh-CN'}.` : 'Explain this excerpt in plain language, keeping facts and figures accurate.'
      })
      if (requestId === askRequest.current) setSelectionAnswer({ text: result.text, busy: false, title })
    } catch (error) {
      if (requestId === askRequest.current) {
        setSelectionAnswer(null)
        report(error)
      }
    }
  }

  const toggleThreadMessage = async (id: string) => {
    if (id === message.id) return
    setExpandedThread(current => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    if (!threadDetails[id]) {
      try {
        const detail = await window.onemail.getMessage(id)
        setThreadDetails(current => ({ ...current, [id]: detail }))
      } catch (error) { report(error) }
    }
  }

  const summarizeThread = async () => {
    setThreadSummary({ text: '', busy: true, count: Math.min(thread.length, 20) })
    try {
      const result = await window.onemail.ai({
        kind: 'summary', thread: true, requestId: crypto.randomUUID(),
        messageIds: thread.slice(-20).map(item => item.id)
      })
      setThreadSummary({ text: result.text, busy: false, count: Math.min(thread.length, 20) })
    } catch (error) {
      setThreadSummary(null)
      report(error)
    }
  }

  return (
    <section className={cn('reader-pane', tucked && 'heading-tucked')}>
      <div className="reader-head">
        <div className="reader-actions">
          <button className="icon-button" onClick={onClose} title={t('mail.reader.backToList')}>
            <X size={16} />
          </button>
          <button className="icon-button" title={t('mail.reader.previous')} disabled={!onPrev} onClick={onPrev}><ArrowLeft size={16}/></button>
          <button className="icon-button" title={t('mail.reader.next')} disabled={!onNext} onClick={onNext}>
            <ArrowRight size={17} />
          </button>
          <span className="toolbar-sep" />
          <button className="icon-button" onClick={onArchive} title={t('mail.reader.archive')}>
            <Archive size={17} />
          </button>
          <button className="icon-button" onClick={onDelete} title={t('mail.reader.delete')}>
            <Trash2 size={17} />
          </button>
          <button className="icon-button" onClick={() => replyDraft('reply')} title={t('mail.reader.reply')}>
            <Reply size={17} />
          </button>
          <button className="icon-button" onClick={() => replyDraft('forward')} title={t('mail.reader.forward')}>
            <Forward size={17} />
          </button>
          <button className="icon-button" onClick={()=>moveOut([message.id],'snooze',Date.now()+3600000)} title={t('mail.core.remindHour')}><Clock3 size={16}/></button>
          <button className={cn('icon-button', findOpen && 'active')} title={t('mail.reader.find')} onClick={() => setFindOpen(value => !value)}><Search size={16}/></button>
          <button className="icon-button reader-display-trigger" popoverTarget={displayId} title={t('mail.reader.display')}>
            <Type size={17} />
          </button>
          <div id={displayId} className="reader-display" popover="auto" aria-label={t('mail.reader.display')}>
            <div className="reader-zoom">
              <button className="icon-button" title={t('mail.reader.zoomOut')} disabled={zoom <= 60} onClick={() => setZoom(value => value - 10)}><ZoomOut size={16}/></button>
              <button className="reader-zoom-value" title={t('mail.reader.zoomReset')} onClick={() => setZoom(100)}>{zoom}%</button>
              <button className="icon-button" title={t('mail.reader.zoomIn')} disabled={zoom >= 180} onClick={() => setZoom(value => value + 10)}><ZoomIn size={16}/></button>
            </div>
            <button className="reader-colors" aria-pressed={originalColors} onClick={() => setOriginalColors(value => !value)}>
              <Contrast size={16}/>{t('mail.reader.originalColors')}{originalColors && <Check size={15}/>}
            </button>
          </div>
          <span className="toolbar-sep" />
          <div className="reader-label-tools" ref={labelMenuRef}>
            {message.labels.slice(0, 2).map((label) => (
              <span
                key={label}
                className="reader-label-chip"
                style={{ '--label-color': accountLabels.find((item) => item.name === label)?.color ?? colorFor(label) } as React.CSSProperties}
              >
                <span className="reader-label-swatch" />
                {displayLabel(label)}
                <button title={t('mail.reader.removeLabel')} onClick={() => toggleLabel(label)}>
                  <X size={10} />
                </button>
              </span>
            ))}
            {message.labels.length > 2 ? (
              <button className="reader-label-more" onClick={() => setLabelMenuOpen(true)}>
                +{message.labels.length - 2}
              </button>
            ) : null}
            <button
              className={cn('icon-button reader-label-add', labelMenuOpen && 'active')}
              title={message.labels.length ? t('mail.reader.addOrManageLabels') : t('mail.reader.addLabel')}
              onClick={(event) => {
                event.stopPropagation()
                setLabelMenuOpen((value) => !value)
              }}
            >
              <Tag size={16} />
            </button>
            {labelMenuOpen ? (
              <div className="label-popover" onClick={(event) => event.stopPropagation()}>
                <div className="label-popover-head"><Tag size={12} /> {t('mail.reader.labels')}</div>
                <div className="label-popover-list">
                  {accountLabels.length ? accountLabels.map((label) => {
                    const checked = message.labels.some((item) => item.toLowerCase() === label.name.toLowerCase())
                    return (
                      <button key={label.id} className="label-popover-item" onClick={() => toggleLabel(label.name)}>
                        <span className={cn('label-checkbox', checked && 'checked')}>
                          {checked ? <Check size={11} /> : null}
                        </span>
                        <span className="label-color-square" style={{ background: label.color }} />
                        <span className="label-popover-name">{displayLabel(label.name)}</span>
                      </button>
                    )
                  }) : <div className="label-popover-empty">{t('mail.reader.noLabels')}</div>}
                </div>
                <div className="label-popover-sep" />
                <button
                  className="label-popover-action"
                  disabled={!message.labels.length}
                  onClick={removeAllLabels}
                >
                  {t('mail.reader.clearAllLabels')}
                </button>
                <div className="label-popover-sep" />
                <button className="label-popover-action" onClick={() => setLabelPromptOpen(true)}>
                  {t('mail.reader.newLabelAndApply')}
                </button>
                <button
                  className="label-popover-action"
                  onClick={() => {
                    setLabelMenuOpen(false)
                    useApp.getState().openSettings('labels')
                  }}
                >
                  {t('mail.reader.manageLabels')}
                </button>
              </div>
            ) : null}
          </div>
          <span className="spacer" />
          <button className={cn('icon-button',message.starred && 'starred')} title={message.starred?t('mail.reader.unstar'):t('mail.reader.star')} onClick={() => void changeFlags([message.id],{flagged:!message.starred}).catch(report)}><Star size={16} fill={message.starred?'currentColor':'none'}/></button>
          {(hidden || dismissed) && permitted && <button className="pill-button" onClick={()=>dismissed ? void chooseCard(undefined) : toggleCard()}>{t('mail.core.show')}</button>}
          <button className="icon-button" title={t('mail.reader.openWindow')} onClick={() => void window.onemail.openConversationWindow(message.id)}><Maximize2 size={16}/></button>
          <button className="icon-button" title={t('mail.reader.more')} onClick={(event) => onMore?.(event.clientX, event.clientY)}><MoreHorizontal size={17} /></button>
        </div>
        <h1 className="reader-subject">{message.subject || t('mail.common.noSubject')}</h1>
        <div className="reader-sender-row">
          <Avatar name={message.from.name} email={message.from.email} />
          <div className="sender-info">
            <div className="sender-name">
              <span className="sender-name-text">{message.from.name || message.from.email}</span>
              <button className="sender-email" onClick={() => setShowDetails((value) => !value)}>
                {message.from.email}
                <ChevronDown size={11} />
              </button>
            </div>
            <div className="sender-recipient">
              {t('mail.reader.toLabel')}{message.to.map(addressLine).join(', ') || account?.email || t('mail.common.me')}
            </div>
          </div>
          <div className="reader-date">{formatFullDate(message.date)}</div>
        </div>
        {showDetails ? (
          <div className="banner" style={{ display: 'block', marginTop: 10, marginBottom: 0 }}>
            <div><b>{t('mail.reader.fromLabel')}</b>{addressLine(message.from)}</div>
            <div><b>{t('mail.reader.toLabel')}</b>{message.to.map(addressLine).join(', ') || message.accountId}</div>
            {message.cc.length ? <div><b>{t('mail.reader.ccLabel')}</b>{message.cc.map(addressLine).join(', ')}</div> : null}
            <div className="mono" style={{ marginTop: 6, fontSize: 10.5 }}>{message.messageId}</div>
          </div>
        ) : null}
      </div>
      <div className="reader-scroll" ref={scrollRef} tabIndex={-1} onScroll={event => {
        const top = event.currentTarget.scrollTop
        const previous = lastScroll.current
        lastScroll.current = top
        const tabId = useApp.getState().activeTabId
        pendingReaderScroll.current = { tabId, top }
        if (readerScrollSaveTimer.current) window.clearTimeout(readerScrollSaveTimer.current)
        readerScrollSaveTimer.current = window.setTimeout(() => {
          const pending = pendingReaderScroll.current
          pendingReaderScroll.current = undefined
          if (pending) useApp.getState().updateTab(pending.tabId, { readerScrollTop: pending.top })
        }, 160)
        if (top > previous + 2 && top > 70) setTucked(true)
        else if (top < 28 || top < previous - 12) setTucked(false)
      }}>
        {loading ? <div className="loading-bar" style={{ marginBottom: 12 }} /> : null}
        {findOpen ? <div className="reader-find-bar">
          <Search size={14}/><input autoFocus value={findQuery} onChange={event => { setFindQuery(event.target.value); setFindPosition(0) }}
            onKeyDown={event => {
              if (event.key === 'Enter') { event.preventDefault(); applyFind(findPosition + (event.shiftKey ? -1 : 1)) }
              if (event.key === 'Escape') { setFindOpen(false); setFindQuery(''); applyFind(0) }
            }} placeholder={t('mail.reader.findPlaceholder')} />
          <span>{findQuery ? (findCount ? `${findPosition + 1} / ${findCount}` : t('mail.reader.findNone')) : ''}</span>
          <button className="icon-button" title={t('mail.reader.findPrevious')} disabled={!findCount} onClick={() => applyFind(findPosition - 1)}><ArrowLeft size={14}/></button>
          <button className="icon-button" title={t('mail.reader.findNext')} disabled={!findCount} onClick={() => applyFind(findPosition + 1)}><ArrowRight size={14}/></button>
          <button className="icon-button" onClick={() => { setFindOpen(false); setFindQuery(''); applyFind(0) }}><X size={14}/></button>
        </div> : null}
        {thread.length > 1 ? <div className="thread-timeline">
          <div className="thread-summary-head"><span className="faint">{t('mail.reader.conversationCount', { count: thread.length })}</span>
            <span className="spacer"/><button className="pill-button" onClick={() => void summarizeThread()}><Sparkles size={12}/>{t('mail.reader.summarizeThread')}</button></div>
          {threadSummary ? <div className="thread-summary-card">
            <div><Sparkles size={13}/><b>{t('mail.reader.summaryScope', { count: threadSummary.count })}</b><span className="spacer"/>
              <button className="icon-button" onClick={() => setThreadSummary(null)}><X size={13}/></button></div>
            {threadSummary.busy ? <span className="spinner"/> : <p>{threadSummary.text}</p>}
          </div> : null}
          {thread.map(item => {
            const current = item.id === message.id
            const open = current || expandedThread.has(item.id)
            const detail = threadDetails[item.id]
            return <div className={cn('thread-item', current && 'current')} key={item.id}>
              <button className="thread-item-head" onClick={() => void toggleThreadMessage(item.id)}>
                <span className="thread-who">{item.from.name || item.from.email}</span>
                <span className="thread-summary">{current ? t('mail.reader.currentMessage') : redactCodes(item.snippet || '')}</span>
                <span className="thread-time">{formatMessageDate(item.date)}</span>
                {current ? <Check size={13}/> : <ChevronDown size={13} style={{ transform: open ? 'rotate(180deg)' : undefined }}/>}
              </button>
              {!current ? <button className="thread-open" onClick={() => onOpenThread?.(item.id)} title={t('mail.reader.openInstead')}>{t('mail.reader.openInstead')}</button> : null}
              {open && !current ? <div className="thread-item-body">
                {detail ? <ThreadBody detail={detail} dark={dark} fontSize={settings?.reading.textSize || 15} blockImages={blockImages} /> : <span className="spinner"/>}
              </div> : null}
            </div>
          })}
        </div> : null}
        {(blockImages && remoteImageCount > 0) || message.listUnsubscribe ? (
          <div className="banner reader-status">
            <ShieldAlert size={15} />
            <span>{trackerCount ? t('mail.reader.trackersBlocked', { count: trackerCount }) : blockImages && remoteImageCount > 0 ? t('mail.reader.remoteImagesBlocked') : t('mail.reader.newsletter')}</span>
            <span className="spacer" />
            {blockImages && remoteImageCount > 0 ? <button onClick={() => setRemoteImages(true)}>{t('mail.reader.showImages')}</button> : null}
            {message.listUnsubscribe ? (
              <button onClick={async () => {
                const result = await window.onemail.unsubscribe(message.id)
                toast(result.ok ? 'success' : 'error', result.message)
              }}>{t('mail.reader.unsubscribe')}</button>
            ) : null}
          </div>
        ) : null}
        {!translation && translationPref !== 'never' && settings?.ai.allowMailContent && settings.ai.channels.length > 0 && !loginCode &&
          (!infoCard || infoCard.kind==='request' || /[a-z]{4,}\s+[a-z]{3,}/i.test(message.text)) && infoCard?.kind!=='foreign' ? (
          <div className="reader-ai-strip">
            <button className="pill-button" onClick={() => {
              if (!translationBusy) return void translateMail()
              window.onemail.cancelAI(translationId.current)
              translationId.current = ''
              setTranslationBusy(false)
            }}>
              {translationBusy ? <span className="spinner" style={{ width: 12, height: 12 }} /> : <Languages size={13} />}
              {translationBusy ? t('mail.reader.stopTranslation') : t('mail.reader.translateBody')}
            </button>
          </div>
        ) : (
          translation ? <div className="translation-toolbar">
            <span className="translation-title"><Languages size={14} /> {t('mail.reader.translationTitle')}</span>
            <div className="translation-modes" role="group" aria-label={t('mail.reader.translationDisplayAria')}>
              <button className={cn(translationMode === 'compare' && 'active')} onClick={() => setTranslationMode('compare')}>{t('mail.reader.compare')}</button>
              <button className={cn(translationMode === 'translated' && 'active')} onClick={() => setTranslationMode('translated')}>{t('mail.reader.translatedOnly')}</button>
              <button className={cn(translationMode === 'original' && 'active')} onClick={() => setTranslationMode('original')}>{t('mail.reader.originalOnly')}</button>
            </div>
            <span className="spacer" />
            <button className="translation-link" disabled={translationBusy} onClick={() => void translateMail()}>
              {translationBusy ? t('mail.reader.translating') : t('mail.reader.retranslate')}
            </button>
            <button className="translation-link" onClick={() => { setTranslation(null); setTranslationMode('compare') }}>{t('mail.reader.restore')}</button>
            <button className="translation-link" onClick={() => void saveTranslationPref('always')}>{t('mail.reader.alwaysTranslate', { language: sourceLanguage })}</button>
            <button className="translation-link" onClick={() => void saveTranslationPref('never')}>{t('mail.reader.neverTranslate')}</button>
          </div> : null
        )}
        <div ref={bodyRef} className={cn('reader-body-with-core', infoCard && 'has-core-info',(fixedBody || translation && translationMode==='compare') && 'full-width-body')}
          style={{ zoom: zoom / 100 } as React.CSSProperties}>
          <div className={cn('translation-body-wrap', translation && translationMode === 'compare' && 'dual')}>
            {translationMode !== 'translated' ? (
              <div className="translation-pane">
                {translation && translationMode === 'compare' ? <div className="translation-label">{t('mail.reader.originalLabel')}</div> : null}
                <iframe
                  ref={frameRef}
                  className="html-frame"
                  sandbox="allow-same-origin allow-popups"
                  srcDoc={srcDoc}
                  title={t('mail.reader.bodyFrameTitle')}
                  onLoad={layoutFrame}
                />
              </div>
            ) : null}
            {translation && translationMode !== 'original' ? (
              <div className="translation-pane">
                {translationMode === 'compare' ? <div className="translation-label">{t('mail.reader.translatedLabel')}</div> : null}
                <div className="translation-body">{translation}</div>
              </div>
            ) : null}
          </div>
          {infoCard && <CoreInfoCard key={infoCard.kind} message={message} info={infoCard} hide={toggleCard} preview={setPart}
            alternatives={[]} choose={chooseCard}
            locate={locate} translate={()=>void translateMail()} translating={translationBusy} insight={null}/>}
        </div>
        <Attachments message={message} part={part} setPart={setPart} covered={infoCard?.attachmentIds.length===1 ? infoCard.attachmentIds:[]}/>
      </div>
      <InlineReply key={message.id} message={message} />
      {selectionAsk ? <div className="selection-ask" style={{ left: selectionAsk.x, top: selectionAsk.y }}>
        <button onMouseDown={event => event.preventDefault()} onClick={() => { void askSelection(selectionAsk.text, t('mail.reader.askExplain')); setSelectionAsk(null) }}><Sparkles size={12}/>{t('mail.reader.askExplain')}</button>
        <button onMouseDown={event => event.preventDefault()} onClick={() => { void askSelection(selectionAsk.text, t('mail.reader.askTranslate')); setSelectionAsk(null) }}><Languages size={12}/>{t('mail.reader.askTranslate')}</button>
      </div> : null}
      {selectionAnswer ? <div className="selection-ai-card">
        <div><Sparkles size={14}/><b>{selectionAnswer.title}</b><span className="spacer"/>
          <button className="icon-button" onClick={() => { if (askRequest.current) window.onemail.cancelAI(askRequest.current); setSelectionAnswer(null) }}><X size={14}/></button></div>
        {selectionAnswer.busy ? <div className="selection-ai-busy"><span className="spinner"/><span>{t('mail.reader.asking')}</span></div> : <p>{selectionAnswer.text}</p>}
      </div> : null}
      {linkWarning ? <div className="modal-backdrop">
        <div className="modal small link-warning-dialog">
          <div className="modal-head"><ShieldAlert size={17}/><b>{t('mail.reader.linkWarningTitle')}</b><span className="spacer"/><button className="icon-button" onClick={() => setLinkWarning(null)}><X size={15}/></button></div>
          <div className="modal-body">
            <p>{t('mail.reader.linkWarningBody')}</p>
            <div className="link-warning-target"><span>{t('mail.reader.linkShown')}</span><code>{linkWarning.label}</code></div>
            <div className="link-warning-target"><span>{t('mail.reader.linkActual')}</span><code>{linkWarning.url}</code></div>
          </div>
          <div className="modal-foot"><button className="btn" onClick={() => setLinkWarning(null)}>{t('mail.reader.linkCancel')}</button>
            <button className="btn primary" onClick={() => { const url = linkWarning.url; setLinkWarning(null); void window.onemail.openExternal(url) }}>{t('mail.reader.linkContinue')}</button></div>
        </div>
      </div> : null}
      {labelPromptOpen ? (
        <PromptDialog
          title={t('mail.reader.newLabelTitle')}
          description={t('mail.reader.newLabelDescription', { subject: message.subject || t('mail.common.noSubject') })}
          placeholder={t('mail.reader.newLabelPlaceholder')}
          submitLabel={t('mail.reader.newLabelSubmit')}
          validate={(value) => value.trim() ? undefined : t('mail.reader.labelRequired')}
          onSubmit={(value) => createAndApplyLabel(value)}
          onCancel={() => setLabelPromptOpen(false)}
        />
      ) : null}
    </section>
  )
}

function ThreadBody({ detail, dark, fontSize, blockImages }: { detail: MessageDetail; dark: boolean; fontSize: number; blockImages: boolean }) {
  const doc = useMemo(() => htmlDocument(detail.html || escapeHtml(detail.text || ''), { dark, fontSize, blockImages, blockTrackers: true }), [detail, dark, fontSize, blockImages])
  return <iframe title={detail.subject} sandbox="allow-same-origin" srcDoc={doc} onLoad={event => {
    const frame = event.currentTarget
    frame.style.height = `${Math.max(120, frame.contentDocument?.documentElement.scrollHeight || 120)}px`
  }} />
}
