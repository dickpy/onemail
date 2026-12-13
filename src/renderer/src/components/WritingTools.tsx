import { useEffect, useRef, useState } from 'react'
import { Sparkles, Undo2, X } from 'lucide-react'
import type { AIRequest } from '../../../shared/types'
import { report } from '../mailActions'

export type Revision = { original: string; next: string }

export function RevisionPreview({revision,apply,cancel}:{revision:Revision;apply:()=>void;cancel:()=>void}) {
  return <div className="revision-preview">
    <div><span>修改前</span><p>{revision.original || '空白草稿'}</p></div>
    <div><span>修改后</span><p>{revision.next}</p></div>
    <footer><button className="btn" onClick={cancel}>取消</button><button className="btn primary" onClick={apply}>采用修改</button></footer>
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
        setFailure('生成失败')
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
  return <>
    {available && <span className="composer-ai-label"><Sparkles size={13}/>AI</span>}
    {busy ? <button onClick={cancel}><X size={13}/>停止</button> : available && <>
      <button onClick={() => run('rewrite')}>改写</button>
      <button onClick={() => run('shorter')}>更短</button>
      <button onClick={() => run('formal')}>更正式</button>
      <button onClick={() => run('translate')}>翻译</button>
    </>}
    {undo && <button onClick={undo}><Undo2 size={12}/>还原</button>}
  </>
}
