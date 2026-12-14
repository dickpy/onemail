import { Archive, ArrowLeft, ArrowRight, Check, Clock3, Forward, Languages, MoreHorizontal, Plus, Reply, ShieldAlert, Star, Tag, Trash2, X, ChevronDown } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MessageDetail, MessageSummary, Draft, Attachment } from '../../../shared/types'
import { oneTimeCode, mailText } from '../../../shared/mailTasks'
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
  const [labelMenuOpen, setLabelMenuOpen] = useState(false)
  const [labelPromptOpen, setLabelPromptOpen] = useState(false)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const labelMenuRef = useRef<HTMLDivElement>(null)
  const allLabels = useApp((state) => state.labels)
  const accountLabels = useMemo(
    () => allLabels.filter((label) => label.accountId === message.accountId),
    [allLabels, message.accountId]
  )
  const blockImages = settings?.reading.loadRemoteImages !== 'always' && !remoteImages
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
  const srcDoc = useMemo(
    () => htmlDocument(message.html || `<div style="white-space:pre-wrap">${escapeHtml(message.text || '')}</div>`, {
      dark: Boolean(dark),
      blockImages,
      blockTrackers: Boolean(settings?.privacy.blockTrackers),
      fontSize: settings?.reading.textSize || 15
    }),
    [message.html,message.text,dark,blockImages,settings?.privacy.blockTrackers,settings?.reading.textSize]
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
        if (/^https?:/i.test(anchor.href)) void window.onemail.openExternal(anchor.href)
      }
      const quoteToggle = element.closest('.onemail-quote-toggle')
      if (quoteToggle) {
        const open = quoteToggle.nextElementSibling?.classList.toggle('open') ?? false
        quoteToggle.setAttribute('aria-expanded', String(open))
        quoteToggle.textContent = t(open ? 'mail.reader.hideQuoted' : 'mail.reader.showQuoted')
        layoutFrame()
      }
    }
    frame.style.height = '1px'
    frame.style.height = `${Math.max(120,doc.documentElement.scrollHeight+6)}px`
    if (source || quote) highlightQuote(frame,source || quote)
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
    observer.observe(frame)
    return () => observer.disconnect()
  },[translationMode])

  return (
    <section className="reader-pane">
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
          <span className="toolbar-sep" />
          <div className="reader-label-tools" ref={labelMenuRef}>
            <Tag size={14} className="reader-label-tools-icon" />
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
              className={cn('reader-label-add', labelMenuOpen && 'active')}
              title={message.labels.length ? t('mail.reader.addOrManageLabels') : t('mail.reader.addLabel')}
              onClick={(event) => {
                event.stopPropagation()
                setLabelMenuOpen((value) => !value)
              }}
            >
              <Plus size={12} /> {t('mail.reader.labels')}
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
      <div className="reader-scroll">
        {loading ? <div className="loading-bar" style={{ marginBottom: 12 }} /> : null}
        {threadMessages && threadMessages.length > 1 ? (
          <div className="thread-strip">
            <span className="faint">{t('mail.reader.conversationCount', { count: threadMessages.length })}</span>
            {threadMessages.slice(0, 8).map((item) => (
              <button
                key={item.id}
                className={cn('pill-button', item.id === message.id && 'primary')}
                onClick={() => onOpenThread?.(item.id)}
                title={item.subject}
              >
                {item.from.name || item.from.email} · {formatMessageDate(item.date)}
              </button>
            ))}
          </div>
        ) : null}
        {(blockImages && /<img/i.test(message.html)) || message.listUnsubscribe ? (
          <div className="banner reader-status">
            <ShieldAlert size={15} />
            <span>{trackerCount ? t('mail.reader.trackersBlocked', { count: trackerCount }) : blockImages && /<img/i.test(message.html) ? t('mail.reader.remoteImagesBlocked') : t('mail.reader.newsletter')}</span>
            <span className="spacer" />
            {blockImages && /<img/i.test(message.html) ? <button onClick={() => setRemoteImages(true)}>{t('mail.reader.showImages')}</button> : null}
            {message.listUnsubscribe ? (
              <button onClick={async () => {
                const result = await window.onemail.unsubscribe(message.id)
                toast(result.ok ? 'success' : 'error', result.message)
              }}>{t('mail.reader.unsubscribe')}</button>
            ) : null}
          </div>
        ) : null}
        {!translation && settings?.ai.allowMailContent && settings.ai.channels.length > 0 && !loginCode &&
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
          </div> : null
        )}
        <div ref={bodyRef} className={cn('reader-body-with-core', infoCard && 'has-core-info',(fixedBody || translation && translationMode==='compare') && 'full-width-body')}>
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
      <InlineReply message={message} />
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
