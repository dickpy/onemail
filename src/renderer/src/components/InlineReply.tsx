import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Maximize2, Reply, Send, Sparkles, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Draft, MessageDetail, ReplyCandidate } from '../../../shared/types'
import { oneTimeCode } from '../../../shared/mailTasks'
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
  const [custom,setCustom] = useState(false)
  const [instruction,setInstruction] = useState('')
  const [revision,setRevision] = useState<Revision>()
  const [original,setOriginal] = useState<string>()
  const [candidates,setCandidates] = useState<ReplyCandidate[]>([])
  const [suggesting,setSuggesting] = useState(false)
  const candidateId = useRef('')
  const editor = useRef<HTMLTextAreaElement>(null)
  const dirty = useRef(false)
  const latest = useRef<Draft | undefined>(undefined)
  const {request,busy,cancel} = useWriting(message.accountId)
  const ready = !!settings?.ai.allowMailContent && !!settings.ai.channels.length && !oneTimeCode(message,message.text)
  const reply = replyDraft(message, 'reply', '')
  const replyProfiles = (() => {
    const saved = settings?.signatureProfiles?.[message.accountId]
    if (saved?.length) return saved
    const legacy = settings?.signatures[message.accountId] || account?.signature || ''
    return legacy ? [{ id: 'legacy', name: 'Default', text: legacy }] : []
  })()
  const replyDefault = settings?.defaultSignatures?.[message.accountId]?.reply
  const replyProfile = replyProfiles.find(item => item.id === replyDefault)
    || replyProfiles.find(item => item.identity && item.identity === reply.from)
    || replyProfiles.find(item => item.identity === account?.email)
    || replyProfiles[0]
  const signature = replyProfile?.text || settings?.signatures[message.accountId] || account?.signature || ''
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
    useApp.setState({replyId:''})
  }
  function save() {
    const payload = latest.current
    if (!dirty.current || !payload || !payload.text.trim()) return
    dirty.current = false
    return window.onemail.saveDraft(payload).then(() => {
      if (useApp.getState().selectedMessage?.id === message.id) setDraft(payload)
    }).catch(error => {
      dirty.current = true
      report(error)
    })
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
    let active = true
    void window.onemail.listDrafts().then(items => {
      if (!active || dirty.current) return
      const found = items.find(item => item.sourceId === message.id && item.mode === 'reply' && item.accountId === message.accountId)
      setDraft(found)
      latest.current = found
      setText(found?.text || '')
    })
    return () => {active = false}
  },[message.id,composer])
  useEffect(() => {
    if (!editing) return
    const timer = setTimeout(save,650)
    return () => clearTimeout(timer)
  },[text,editing])
  useEffect(() => {
    if (editing && !recipient) {
      openComposer(draft || replyDraft(message,'reply'))
      toast('info',t('compose.send.chooseRecipient'))
      finish()
    } else if (editing) editor.current?.focus()
    else void save()
  },[editing])
  useEffect(() => () => {
    void save()
    if (candidateId.current) window.onemail.cancelAI(candidateId.current)
  },[])
  const start = (body?:string) => {
    if (draft && (draft.attachments.length || draft.cc.length || draft.bcc.length || draft.remoteDraftId || draft.remoteDraftUid ||
      draft.calendarReply || draft.to[0]?.email !== recipient?.email || draft.to.length !== 1 || draft.html.includes('<blockquote'))) {
      openComposer(draft)
      return
    }
    if (body !== undefined) write(body + (signature ? `\n\n${signature}` : ''))
    setCustom(false)
    setCandidates([])
    useApp.setState({replyId:message.id})
  }
  async function generate(intent:string) {
    const next = await request({kind:'reply',messageIds:[message.id],instruction:`My decision: ${intent}. Use the incoming language. No invented commitments or signature.`})
    if (!next) return
    if (latest.current?.text.trim()) {
      start()
      setRevision({original:latest.current.text,next})
    } else start(next)
  }
  async function suggest() {
    const id = crypto.randomUUID()
    candidateId.current = id
    setSuggesting(true)
    try {
      const list = await window.onemail.suggestReplies(message.id,id)
      if (id === candidateId.current) setCandidates(list)
    } catch (error) {
      if (id === candidateId.current) report(error)
    } finally { if (id === candidateId.current) setSuggesting(false) }
  }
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
      await window.onemail.saveDraft(payload)
      await submitMessage({...payload,followUpDays,followUpAt,keepTask},payload.id)
      latest.current = undefined
      setText('')
      setDraft(undefined)
      finish()
    } catch (error) { report(error) } finally { setSending(false) }
  }
  if (editing) return <div className="inline-compose">
    <header><Reply size={15}/><b>{t('mail.reply.replyTo', { recipient: recipient?.name || recipient?.email })}</b><small>{latest.current?.from || reply.from || account?.email}</small><span className="spacer"/>
      <button className="icon-button" title={t('mail.reply.openFullComposer')} disabled={sending} onClick={() => {
        const payload = latest.current || makeDraft(text)
        void save()
        finish()
        openComposer(payload)
      }}><Maximize2 size={15}/></button>
      <button className="icon-button" title={t('mail.reply.discardDraft')} disabled={sending} onClick={async () => {
        dirty.current = false
        const old = latest.current
        if (old) await window.onemail.deleteDraft(old.id)
        latest.current = undefined
        setText('')
        setDraft(undefined)
        finish()
        if (old) toast('info',t('mail.toast.draftDiscarded'),() => {
          void window.onemail.saveDraft(old).then(() => {
            if (useApp.getState().selectedMessage?.id === message.id) {
              latest.current = old
              setDraft(old)
              setText(old.text)
            }
          })
        })
      }}><Trash2 size={15}/></button>
      <button className="icon-button" title={t('mail.reply.collapseAndSave')} disabled={sending} onClick={() => {void save();finish()}}><X size={16}/></button>
    </header>
    {review ? <div className="inline-review"><b>{t('mail.reply.sendPreview')}</b>
      <p>{t('mail.reply.senderLabel')}　{latest.current?.from || account?.email}<br/>{t('mail.reply.recipientLabel')}　{latest.current?.to.map(item => item.email).join(t('mail.common.listSeparator'))}<br/>{t('mail.reply.subjectLabel')}　{latest.current?.subject}</p>
      <p>{text}</p>
      <FollowUpOptions days={followUpDays} setDays={setFollowUpDays} at={followUpAt} setAt={setFollowUpAt} keep={keepTask} setKeep={setKeepTask} body={text}/>
      {/附件|attach/i.test(text) && <span className="deadline">{t('mail.reply.attachmentHint')}</span>}
      {deliveryWarnings(message.accountId,latest.current?.from || account?.email || '',latest.current?.to || [],latest.current?.subject || '',text,message.id)
        .map(warning=><p className="deadline" key={warning}>{warning}</p>)}
      <footer><button className="btn" disabled={sending} onClick={() => setReview(false)}>{t('mail.reply.backToEdit')}</button>
        <button className="btn primary" disabled={sending} onClick={() => void send()}><Send size={14}/>{sending?t('mail.reply.sending'):t('mail.reply.confirmSend')}</button></footer>
    </div> : <>
      {revision ? <RevisionPreview revision={revision} cancel={() => setRevision(undefined)} apply={() => {write(revision.next);setOriginal(revision.original)}}/> :
        <textarea ref={editor} value={text} aria-label={t('mail.reply.bodyAria')} placeholder={t('mail.reply.placeholder')} onChange={event => write(event.target.value)}
          onKeyDown={event => {if (event.ctrlKey && event.key === 'Enter' && text.trim()) {event.preventDefault();setReview(true)}}}/>}
      {!revision && <div className="composer-ai-bar">
        <WritingBar run={mode => void revise(mode)} busy={busy} cancel={cancel} available={!!settings?.ai.channels.length}
          undo={original !== undefined ? () => write(original) : undefined}/>
        <span className="spacer"/>
        <button onClick={() => {void save();finish()}}>{t('mail.reply.saveDraft')}</button>
        <button className="btn primary" disabled={!text.trim() || busy} onClick={() => setReview(true)}>{t('mail.reply.sendPreview')}</button>
      </div>}
    </>}
  </div>
  return <div className="reply-dock">
    {candidates.length > 0 && <div className="reply-options">
      {candidates.map((item,index) => <button className="reply-candidate" key={index} onClick={() => start(item.text)}>
        <b>{item.label}</b><span>{item.text}</span></button>)}
      <button onClick={() => {setCandidates([]);useApp.getState().setAiOpen(true)}}>{t('mail.reply.continueInAssistant')} <ArrowUpRight size={13}/></button>
      <button onClick={() => setCandidates([])}>{t('mail.common.close')}</button>
    </div>}
    {custom && <form className="custom-intent" onSubmit={event => {event.preventDefault(); if (instruction.trim()) void generate(instruction)}}>
      <input className="input" autoFocus placeholder={t('mail.reply.intentPlaceholder')} value={instruction} onChange={event => setInstruction(event.target.value)}/>
      <button className="btn" disabled={busy || !instruction.trim()}>{t('mail.reply.draft')}</button><button type="button" onClick={() => setCustom(false)}><X size={15}/></button>
    </form>}
    <div className="reply-actions">
      {busy || suggesting ? <button onClick={() => {
        cancel()
        if (candidateId.current) window.onemail.cancelAI(candidateId.current)
        candidateId.current = ''
        setSuggesting(false)
      }}><span className="spinner"/>{t('mail.reply.stopGenerating')}</button> : ready && !draft && <>
        <button className="quick-reply-mark" title={t('mail.reply.suggestTitle')} onClick={() => void suggest()}><Sparkles size={15}/>{t('mail.reply.helpWrite')}</button>
        <button className="intent" onClick={() => setCustom(!custom)}>{t('mail.reply.custom')}</button>
      </>}
      <span className="spacer"/>
      <button className="btn primary" disabled={busy || suggesting} onClick={() => start()}><Reply size={15}/>{draft?t('mail.reply.continueEditing'):t('mail.reply.reply')}</button>
    </div>
  </div>
}
