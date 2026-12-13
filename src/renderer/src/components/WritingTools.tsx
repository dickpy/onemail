import { useEffect, useRef, useState } from 'react'
import { Sparkles, Undo2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AIRequest } from '../../../shared/types'
import i18n from '../i18n'
import { report } from '../mailActions'

export type Revision = { original: string; next: string }

export function RevisionPreview({revision,apply,cancel}:{revision:Revision;apply:()=>void;cancel:()=>void}) {
  const { t } = useTranslation()
  return <div className="revision-preview">
    <div><span>{t('mail.writing.before')}</span><p>{revision.original || t('mail.writing.emptyDraft')}</p></div>
    <div><span>{t('mail.writing.after')}</span><p>{revision.next}</p></div>
    <footer><button className="btn" onClick={cancel}>{t('mail.common.cancel')}</button><button className="btn primary" onClick={apply}>{t('mail.writing.apply')}</button></footer>
  </div>
}

export const styles = {
  rewrite:'Rewrite it to be clear and natural.',
  shorter:'Make it noticeably shorter. Remove repetition and retain every deadline and figure.',
  formal:'Make it more formal and polite. Use a professional register.',
  translate:'Translate the text.'
}

export function useWriting(accountId:string) {
  const [busy,setBusy] = useState(false)
  const [failure,setFailure] = useState('')
  const current = useRef('')
  function cancel() {
    if (current.current) window.onemail.cancelAI(current.current)
    current.current = ''
    setBusy(false)
  }
  useEffect(() => {
    setBusy(false)
    setFailure('')
    return () => {
      if (current.current) window.onemail.cancelAI(current.current)
      current.current = ''
    }
  },[accountId])
  async function request(input:AIRequest) {
    cancel()
    const id = crypto.randomUUID()
    current.current = id
    setBusy(true)
    setFailure('')
    try {
      const result = await window.onemail.ai({...input,accountId,requestId:id})
      if (current.current === id) return result.text.trim()
    } catch (error) {
      if (current.current === id) {
        setFailure(i18n.t('mail.writing.generateFailed'))
        report(error)
      }
    } finally {
      if (current.current === id) setBusy(false)
    }
  }
  return {busy,request,cancel,failure}
}

export function WritingBar({run,busy,cancel,undo,available=true}:{
  run:(mode:keyof typeof styles)=>void; busy:boolean; cancel:()=>void; undo?:()=>void; available?:boolean
}) {
  const { t } = useTranslation()
  return <>
    {available && <span className="composer-ai-label"><Sparkles size={13}/>AI</span>}
    {busy ? <button onClick={cancel}><X size={13}/>{t('mail.writing.stop')}</button> : available && <>
      <button onClick={() => run('rewrite')}>{t('mail.writing.rewrite')}</button>
      <button onClick={() => run('shorter')}>{t('mail.writing.shorter')}</button>
      <button onClick={() => run('formal')}>{t('mail.writing.formal')}</button>
      <button onClick={() => run('translate')}>{t('mail.writing.translate')}</button>
    </>}
    {undo && <button onClick={undo}><Undo2 size={12}/>{t('mail.writing.restore')}</button>}
  </>
}
