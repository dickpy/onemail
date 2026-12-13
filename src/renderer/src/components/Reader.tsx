import { Archive, ArrowLeft, ArrowRight, Check, Folder, Languages, MailOpen, MoreHorizontal, Plus, Reply, ReplyAll, ShieldAlert, Star, Tag, Trash2, X, ChevronDown } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { MessageDetail, MessageSummary, Draft, MailInsight } from '../../../shared/types'
import { oneTimeCode } from '../../../shared/mailTasks'
import { useApp } from '../store'
import { changeFlags, replyDraft as buildReply, report } from '../mailActions'
import { addressLine, cn, colorFor, displayLabel, escapeHtml, formatFullDate, formatMessageDate, htmlDocument, parseIcs } from '../utils'
import { Avatar } from './Avatar'
import { PromptDialog } from './PromptDialog'
import { Attachments } from './Attachments'
import { InlineReply } from './InlineReply'
import { MailInsights, highlightQuote } from './MailInsights'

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
  const settings = useApp((state) => state.settings)
  const [remoteImages,setRemoteImages] = useState(false)
  const [insight,setInsight] = useState<MailInsight | null>(null)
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
  const loginCode = oneTimeCode(message,message.text || '')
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
      toast('success', existing ? `已标记「${displayLabel(name)}」` : `已新建标签「${displayLabel(name)}」并标记`)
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
    doc.onclick = event => {
      const element = event.target as HTMLElement
      const anchor = element.closest('a')
      if (anchor) {
        event.preventDefault()
        if (/^https?:/i.test(anchor.href)) void window.onemail.openExternal(anchor.href)
      }
      const quoteToggle = element.closest('.onemail-quote-toggle')
      if (quoteToggle) {
        quoteToggle.nextElementSibling?.classList.toggle('open')
        layoutFrame()
      }
    }
    frame.style.height = '1px'
    frame.style.height = `${Math.max(84,doc.documentElement.scrollHeight+6)}px`
    if (source || quote) highlightQuote(frame,source || quote)
  }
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
          <button className="icon-button" onClick={onClose} title="返回列表">
            <X size={16} />
          </button>
          <button className="icon-button" title="上一封" disabled={!onPrev} onClick={onPrev}><ArrowLeft size={16}/></button>
          <button className="icon-button" title="下一封" disabled={!onNext} onClick={onNext}>
            <ArrowRight size={17} />
          </button>
          <span className="toolbar-sep" />
          <button className="icon-button" onClick={onArchive} title="归档">
            <Archive size={17} />
          </button>
          <button className="icon-button" onClick={onDelete} title="删除">
            <Trash2 size={17} />
          </button>
          <button className="icon-button" onClick={() => replyDraft('reply')} title="回复">
            <Reply size={17} />
          </button>
          <button className="icon-button" onClick={() => replyDraft('replyAll')} title="回复所有人">
            <ReplyAll size={17} />
          </button>
          <button className="icon-button" onClick={() => replyDraft('forward')} title="转发">
            <ArrowRight size={17} />
          </button>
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
                <button title="移除标签" onClick={() => toggleLabel(label)}>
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
              title={message.labels.length ? '添加或管理标签' : '添加标签'}
              onClick={(event) => {
                event.stopPropagation()
                setLabelMenuOpen((value) => !value)
              }}
            >
              <Plus size={12} /> 标签
            </button>
            {labelMenuOpen ? (
              <div className="label-popover" onClick={(event) => event.stopPropagation()}>
                <div className="label-popover-head"><Tag size={12} /> 标签</div>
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
                  }) : <div className="label-popover-empty">还没有标签</div>}
                </div>
                <div className="label-popover-sep" />
                <button
                  className="label-popover-action"
                  disabled={!message.labels.length}
                  onClick={removeAllLabels}
                >
                  取消所有标签
                </button>
                <div className="label-popover-sep" />
                <button className="label-popover-action" onClick={() => setLabelPromptOpen(true)}>
                  新建标签并标记
                </button>
                <button
                  className="label-popover-action"
                  onClick={() => {
                    setLabelMenuOpen(false)
                    useApp.getState().openSettings('labels')
                  }}
                >
                  管理标签
                </button>
              </div>
            ) : null}
          </div>
          <span className="spacer" />
          <button className={cn('icon-button',message.starred && 'starred')} title={message.starred?'取消星标':'加星标'} onClick={() => void changeFlags([message.id],{flagged:!message.starred}).catch(report)}><Star size={16} fill={message.starred?'currentColor':'none'}/></button>
          <button className="icon-button" title="移动到文件夹" onClick={(event) => onMore?.(event.clientX, event.clientY)}>
            <Folder size={16} />
          </button>
          <button className="icon-button" title="标为未读" onClick={async () => {
            await changeFlags([message.id],{seen:false})
            toast('success', '已标为未读')
          }}>
            <MailOpen size={16} />
          </button>
          <button className="icon-button" title="更多" onClick={(event) => onMore?.(event.clientX, event.clientY)}><MoreHorizontal size={17} /></button>
        </div>
        <h1 className="reader-subject">{message.subject || '（无主题）'}</h1>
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
              收件人：{message.to.length <= 1 ? account?.email || '我' : message.to.map((item) => item.name || item.email).join(', ')}
            </div>
          </div>
          <div className="reader-date">{formatFullDate(message.date)}</div>
        </div>
        {showDetails ? (
          <div className="banner" style={{ display: 'block', marginTop: 10, marginBottom: 0 }}>
            <div><b>发件人：</b>{addressLine(message.from)}</div>
            <div><b>收件人：</b>{message.to.map(addressLine).join(', ') || message.accountId}</div>
            {message.cc.length ? <div><b>抄送：</b>{message.cc.map(addressLine).join(', ')}</div> : null}
            <div className="mono" style={{ marginTop: 6, fontSize: 10.5 }}>{message.messageId}</div>
          </div>
        ) : null}
      </div>
      <div className="reader-scroll">
        {loading ? <div className="loading-bar" style={{ marginBottom: 12 }} /> : null}
        {message.calendarText ? (
          <div className="reader-ai-strip">
            <button className="pill-button" onClick={async () => {
              const parsed = parseIcs(message.calendarText ?? '')
              if (!parsed) {
                toast('error', '无法读取这个日历邀请')
                return
              }
              await window.onemail.saveEvent({
                id: crypto.randomUUID(),
                accountId: message.accountId,
                calendarName: '邀请',
                color: '#10b981',
                title: parsed.title,
                start: parsed.start,
                end: parsed.end,
                allDay: false,
                attendees: [message.from],
                location: parsed.location,
                notes: parsed.notes,
                invitationMessageId: message.id,
                status: 'confirmed'
              })
              toast('success', '已添加到日历')
            }}>添加到日历</button>
          </div>
        ) : null}
        {threadMessages && threadMessages.length > 1 ? (
          <div className="thread-strip">
            <span className="faint">对话 {threadMessages.length} 封</span>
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
        {!loginCode && <MailInsights message={message} onResult={setInsight} onLocate={locate} />}
        {(blockImages && /<img/i.test(message.html)) || message.listUnsubscribe ? (
          <div className="banner reader-status">
            <ShieldAlert size={15} />
            <span>{trackerCount ? `已阻止 ${trackerCount} 个跟踪器。` : blockImages && /<img/i.test(message.html) ? '已拦截远程图片。' : '这是一封订阅邮件。'}</span>
            <span className="spacer" />
            {blockImages && /<img/i.test(message.html) ? <button onClick={() => setRemoteImages(true)}>显示图片</button> : null}
            {message.listUnsubscribe ? (
              <button onClick={async () => {
                const result = await window.onemail.unsubscribe(message.id)
                toast(result.ok ? 'success' : 'error', result.message)
              }}>取消订阅</button>
            ) : null}
          </div>
        ) : null}
        {loginCode ? (
          <div className="banner" style={{ borderColor: 'color-mix(in srgb, var(--green) 40%, var(--border))' }}>
            <span className="mono" style={{ fontSize: 18, fontWeight: 700, letterSpacing: '0.12em', color: 'var(--green)' }}>{loginCode}</span>
            <span>登录验证码</span>
            <button onClick={() => void navigator.clipboard.writeText(loginCode)}>复制</button>
          </div>
        ) : null}
        {!translation && settings?.ai.allowMailContent && settings.ai.channels.length > 0 && !loginCode ? (
          <div className="reader-ai-strip">
            <button className="pill-button" onClick={() => {
              if (!translationBusy) return void translateMail()
              window.onemail.cancelAI(translationId.current)
              translationId.current = ''
              setTranslationBusy(false)
            }}>
              {translationBusy ? <span className="spinner" style={{ width: 12, height: 12 }} /> : <Languages size={13} />}
              {translationBusy ? '停止翻译' : '翻译正文'}
            </button>
          </div>
        ) : (
          translation ? <div className="translation-toolbar">
            <span className="translation-title"><Languages size={14} /> 译文</span>
            <div className="translation-modes" role="group" aria-label="译文显示方式">
              <button className={cn(translationMode === 'compare' && 'active')} onClick={() => setTranslationMode('compare')}>对照</button>
              <button className={cn(translationMode === 'translated' && 'active')} onClick={() => setTranslationMode('translated')}>仅译文</button>
              <button className={cn(translationMode === 'original' && 'active')} onClick={() => setTranslationMode('original')}>仅原文</button>
            </div>
            <span className="spacer" />
            <button className="translation-link" disabled={translationBusy} onClick={() => void translateMail()}>
              {translationBusy ? '翻译中…' : '重新翻译'}
            </button>
            <button className="translation-link" onClick={() => { setTranslation(null); setTranslationMode('compare') }}>还原</button>
          </div> : null
        )}
        <div className={cn('translation-body-wrap', translation && translationMode === 'compare' && 'dual')}>
          {translationMode !== 'translated' ? (
            <div className="translation-pane">
              {translation && translationMode === 'compare' ? <div className="translation-label">原文</div> : null}
              <iframe
                ref={frameRef}
                className="html-frame"
                sandbox="allow-same-origin allow-popups"
                srcDoc={srcDoc}
                title="邮件正文"
                onLoad={layoutFrame}
              />
            </div>
          ) : null}
          {translation && translationMode !== 'original' ? (
            <div className="translation-pane">
              {translationMode === 'compare' ? <div className="translation-label">译文</div> : null}
              <div className="translation-body">{translation}</div>
            </div>
          ) : null}
        </div>
        <Attachments message={message}/>
      </div>
      <InlineReply message={message} insight={insight} />
      {labelPromptOpen ? (
        <PromptDialog
          title="新建标签并标记"
          description={`为「${message.subject || '（无主题）'}」新建一个标签，并立即添加到这封邮件。`}
          placeholder="标签名称，例如：工作、客户、账单"
          submitLabel="新建并标记"
          validate={(value) => value.trim() ? undefined : '请输入标签名称'}
          onSubmit={(value) => createAndApplyLabel(value)}
          onCancel={() => setLabelPromptOpen(false)}
        />
      ) : null}
    </section>
  )
}
