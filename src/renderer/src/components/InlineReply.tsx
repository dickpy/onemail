import { useEffect, useRef, useState } from 'react'
import { Check, Eye, Maximize2, Paperclip, Reply, Send, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Draft, MessageDetail, DraftAttachment } from '../../../shared/types'
import { useApp } from '../store'
import { deliveryWarnings, replyDraft, report, submitMessage } from '../mailActions'
import { FollowUpOptions } from './FollowUpOptions'
import { escapeHtml } from '../utils'
import { RevisionPreview, styles, useWriting, WritingBar, type Revision } from './WritingTools'

export function InlineReply({message}:{message:MessageDetail}) {
  const { t } = useTranslation()
  const settings = useApp(state => state.settings)
  const account = useApp(state => state.accounts.find(item => item.id === message.accountId))
  const editing = useApp(state => state.replyId === message.id)
  const composer = useApp(state => state.composer)
  const {openComposer,toast} = useApp.getState()
  const [draft,setDraft] = useState<Draft>()
  const [text,setText] = useState('')
  const [review,setReview] = useState(false)
  const [sending,setSending] = useState(false)
  const [followUpDays,setFollowUpDays] = useState(0)
  const [followUpAt,setFollowUpAt] = useState<number | undefined>()
  const [keepTask,setKeepTask] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const [revision,setRevision] = useState<Revision>()
  const [original,setOriginal] = useState<string>()
  const [attachments, setAttachments] = useState<DraftAttachment[]>([])
  const editor = useRef<HTMLTextAreaElement>(null)
  const dirty = useRef(false)
  const latest = useRef<Draft | undefined>(undefined)
  const {request,busy,cancel} = useWriting(message.accountId)
  const reply = replyDraft(message, 'reply', '')
  const recipient = reply.to?.[0]
  const makeDraft = (body:string):Draft => ({
    to:[],cc:[],bcc:[],subject:'',attachments:[],references:[],text:body,html:'',
    ...replyDraft(message,'reply',body),id:draft?.id || crypto.randomUUID(),
    accountId:message.accountId,mode:'reply',updatedAt:Date.now()
  })
  const finish = () => {
    setReview(false)
    setRevision(undefined)
    setOriginal(undefined)
    if (useApp.getState().replyId === message.id) useApp.setState({replyId:''})
  }
  const pending = useRef(Promise.resolve())
  function save() {
    const payload = latest.current
    if (!dirty.current || !payload) return pending.current
    dirty.current = false
    setSaving(true)
    pending.current = pending.current.then(async () => {
      const empty = !payload.text.trim() && !payload.attachments.length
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
  function updateFiles(files: DraftAttachment[]) {
    latest.current = { ...(latest.current ?? makeDraft(text)), attachments: files, updatedAt: Date.now() }
    dirty.current = true
    setAttachments(files)
  }
  async function attach() {
    try {
      const chosen = await window.onemail.pickAttachments()
      if (chosen.length && useApp.getState().replyId === message.id) updateFiles([...(latest.current?.attachments ?? []), ...chosen])
    } catch (error) { report(error) }
  }
  function write(body:string) {
    const next = {...(latest.current || makeDraft(body)), text:body,html:`<div>${escapeHtml(body).replace(/\n/g,'<br>')}</div>`,updatedAt:Date.now()}
    latest.current = next
    dirty.current = true
    setText(body)
    setReview(false)
    setRevision(undefined)
    setOriginal(undefined)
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
    }).catch(report).finally(() => { if (active) setLoaded(true) })
    return () => {active = false}
  },[message.id,composer])
  useEffect(() => {
    if (!editing) return
    const timer = setTimeout(save,650)
    return () => clearTimeout(timer)
  },[text,attachments,editing])
  useEffect(() => {
    if (!editing) {
      setReview(false)
      setRevision(undefined)
      void save()
      return
    }
    if (!loaded) return
    if (!recipient || (draft && (draft.cc.length || draft.bcc.length || draft.remoteDraftId || draft.remoteDraftUid ||
      draft.calendarReply || draft.to[0]?.email !== recipient.email || draft.to.length !== 1 || draft.html.includes('<blockquote') ||
      draft.attachments.some(item => item.contentId)))) {
      openComposer(draft || replyDraft(message, 'reply'))
      if (!recipient) toast('info',t('compose.send.chooseRecipient'))
      finish()
      return
    }
    editor.current?.focus()
  }, [editing, loaded])
  useEffect(() => () => { void save() }, [])
  const revise = async (mode:keyof typeof styles) => {
    if (!editor.current || !text.trim()) return
    const {selectionStart,selectionEnd} = editor.current
    const selected = selectionEnd > selectionStart
    const source = selected ? text.slice(selectionStart,selectionEnd) : text
    const next = await request({kind:mode === 'translate' ? 'translate':'rewrite',text:source,
      instruction:styles[mode],language:settings?.reading.translationTarget})
    if (next && latest.current?.text === text) {
      setRevision({original:text,next:selected ? text.slice(0,selectionStart)+next+text.slice(selectionEnd) : next})
    }
  }
  async function send() {
    const payload = latest.current
    if (!payload?.text.trim() || sending || !review) return
    setSending(true)
    try {
      dirty.current = false
      await pending.current
      await window.onemail.saveDraft(payload)
      await submitMessage({...payload,followUpDays,followUpAt,keepTask},payload.id)
      latest.current = undefined
      setText('')
      setAttachments([])
      setDraft(undefined)
      finish()
    } catch (error) { report(error) } finally { setSending(false) }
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
      finish()
      if (old) toast('info', t('mail.toast.draftDiscarded'), () => {
        if (latest.current) return
        void window.onemail.saveDraft(old).then(() => {
          if (latest.current) return
          latest.current = old
          setDraft(old)
          setText(old.text)
          setAttachments(old.attachments)
        }).catch(report)
      })
    } catch (error) { report(error) } finally { setDiscarding(false) }
  }
  if (!editing || !loaded) return <div className="reply-dock">
    <div className="reply-actions">
      <button className="btn primary" disabled={!loaded} onClick={() => useApp.setState({replyId:message.id})}>
        <Reply size={15}/>{draft ? t('mail.reply.continueEditing') : t('mail.reply.reply')}
      </button>
    </div>
  </div>
  const sender = latest.current?.from || reply.from || account?.email || ''
  const subject = latest.current?.subject || reply.subject || ''
  const preview = review ? t('mail.reply.sendPreview') : t('mail.reply.replyTo', {recipient:recipient?.name || recipient?.email})
  return <aside className="inline-compose" inert={discarding} aria-label={preview} onKeyDown={event => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (sending) return
    if (review) setReview(false)
    else if (revision) setRevision(undefined)
    else void close()
  }}>
    <header>
      {review ? <Eye size={18}/> : <Reply size={18}/>}
      <b>{preview}</b><span className="spacer"/>
      <button className="icon-button" title={t('mail.reply.openFullComposer')} disabled={sending} onClick={async () => {
        await save()
        if (dirty.current || useApp.getState().replyId !== message.id) return
        finish()
        openComposer(latest.current || makeDraft(text))
      }}><Maximize2 size={16}/></button>
      <button className="icon-button" title={t('mail.reply.discardDraft')} disabled={sending} onClick={() => void discard()}><Trash2 size={16}/></button>
      <button className="icon-button" title={t('mail.reply.collapseAndSave')} disabled={sending} onClick={() => void close()}><X size={18}/></button>
    </header>
    <div className="reply-details">
      <span>{t('mail.reply.senderLabel')}</span><b>{sender}</b>
      <span>{t('mail.reply.recipientLabel')}</span><b>{recipient?.email}</b>
      <span>{t('mail.reply.subjectLabel')}</span><b title={subject}>{subject}</b>
    </div>
    {attachments.length > 0 && <div className="reply-files">
      {attachments.map(file => <span key={file.id}><Paperclip size={13}/><b title={file.filename}>{file.filename}</b>
        {!review && <button title={t('mail.reply.removeFile')} onClick={() => updateFiles(attachments.filter(item => item.id !== file.id))}><X size={13}/></button>}
      </span>)}
    </div>}
    {review ? <div className="inline-review">
      <div className="reply-review-body">
        <p>{text}</p>
        <FollowUpOptions days={followUpDays} setDays={setFollowUpDays} at={followUpAt} setAt={setFollowUpAt} keep={keepTask} setKeep={setKeepTask} body={text}/>
        {!attachments.length && /附件|attach/i.test(text) && <span className="deadline">{t('mail.reply.attachmentHint')}</span>}
        {deliveryWarnings(message.accountId,sender,latest.current?.to || [],subject,text,message.id)
          .map(warning => <p className="deadline" key={warning}>{warning}</p>)}
      </div>
      <footer><button className="btn" disabled={sending} onClick={() => setReview(false)}>{t('mail.reply.backToEdit')}</button>
        <button className="btn primary" disabled={sending} onClick={() => void send()}><Send size={14}/>{sending?t('mail.reply.sending'):t('mail.reply.confirmSend')}</button></footer>
    </div> : <>
      {revision ? <RevisionPreview revision={revision} cancel={() => setRevision(undefined)} apply={() => {write(revision.next);setOriginal(revision.original)}}/> : <>
        <textarea ref={editor} value={text} aria-label={t('mail.reply.bodyAria')} placeholder={t('mail.reply.placeholder')} onChange={event => write(event.target.value)}
          onKeyDown={event => {if (event.ctrlKey && event.key === 'Enter' && !event.nativeEvent.isComposing && text.trim() && !busy) {event.preventDefault();setReview(true)}}}/>
        <div className="composer-ai-bar">
          <button title={t('compose.attach.add')} onClick={() => void attach()}><Paperclip size={17}/></button>
          <WritingBar run={mode => void revise(mode)} busy={busy} cancel={cancel} available={!!settings?.ai.channels.length}
            undo={original !== undefined ? () => write(original) : undefined}/>
        </div>
        <footer>
          {draft && !dirty.current && !saving && <small><Check size={13}/>{t('mail.reply.saved')}</small>}
          <span className="spacer"/>
          <button className="btn" onClick={() => void close()}>{t('mail.reply.saveDraft')}</button>
          <button className="btn primary" disabled={!text.trim() || busy} onClick={() => setReview(true)}><Eye size={15}/>{t('mail.reply.sendPreview')}</button>
        </footer>
      </>}
    </>}
  </aside>
}
