import { ArrowUp, Mail, Sparkles, Wand2, X } from 'lucide-react'
import { useState } from 'react'
import { useApp } from '../store'
import { cn } from '../utils'
import { PromptDialog } from './PromptDialog'

interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
}

export function AIPanel() {
  const open = useApp((state) => state.aiOpen)
  const setOpen = useApp((state) => state.setAiOpen)
  const selected = useApp((state) => state.selectedMessage)
  const messages = useApp((state) => state.messages)
  const openComposer = useApp((state) => state.openComposer)
  const toast = useApp((state) => state.toast)
  const [chat, setChat] = useState<ChatMessage[]>([
    { role: 'assistant', text: '我可以读取、总结和起草邮件。问我关于当前邮件的问题，或让我写一封。' }
  ])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [composeOpen, setComposeOpen] = useState(false)

  if (!open) return null

  const ask = async (text: string) => {
    if (!text.trim() || busy) return
    setChat((current) => [...current, { role: 'user', text }])
    setInput('')
    setBusy(true)
    try {
      const result = await window.onemail.ai({
        kind: 'ask',
        instruction: text,
        messageIds: selected ? [selected.id] : messages.slice(0, 5).map((message) => message.id)
      })
      setChat((current) => [...current, { role: 'assistant', text: result.text }])
    } catch (error) {
      setChat((current) => [...current, { role: 'assistant', text: error instanceof Error ? error.message : String(error) }])
    } finally {
      setBusy(false)
    }
  }

  const reply = async () => {
    if (!selected) {
      toast('info', '先选择一封邮件')
      return
    }
    setBusy(true)
    try {
      const result = await window.onemail.ai({ kind: 'reply', messageIds: [selected.id] })
      openComposer({
        mode: 'reply',
        accountId: selected.accountId,
        to: [selected.from],
        subject: selected.subject.startsWith('Re:') ? selected.subject : `Re: ${selected.subject}`,
        text: result.text,
        html: `<p>${result.text.replace(/\n/g, '<br>')}</p>`,
        inReplyTo: selected.messageId,
        references: [...selected.references, selected.messageId].filter(Boolean)
      })
      setOpen(false)
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const summarize = async () => {
    if (!selected && !messages.length) return
    setBusy(true)
    try {
      const ids = selected ? [selected.id] : messages.slice(0, 4).map((message) => message.id)
      const result = await window.onemail.ai({ kind: 'summary', messageIds: ids })
      setChat((current) => [...current, { role: 'assistant', text: result.text }])
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const compose = async (instruction: string) => {
    if (!instruction.trim()) return
    setBusy(true)
    try {
      const result = await window.onemail.ai({ kind: 'draft', instruction })
      openComposer({ mode: 'new', text: result.text, html: `<p>${result.text.replace(/\n/g, '<br>')}</p>` })
      setOpen(false)
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ai-panel">
      <div className="ai-head">
        <span className="ai-mark"><Sparkles size={16} /></span>
        <div>
          <b>onemail AI</b>
          <span>只处理邮件</span>
        </div>
        <button className="icon-button" onClick={() => setOpen(false)}><X size={16} /></button>
      </div>
      <div className="ai-quick">
        <button onClick={() => void summarize()}><Wand2 size={13} /> 摘要</button>
        <button onClick={() => void reply()}><Mail size={13} /> 回复</button>
        <button onClick={() => setComposeOpen(true)}><Sparkles size={13} /> 写邮件</button>
      </div>
      <div className="ai-chat">
        {chat.map((message, index) => (
          <div key={index} className={cn('ai-message', message.role)}>
            {message.text}
          </div>
        ))}
        {busy ? <div className="ai-message assistant"><span className="spinner" /></div> : null}
      </div>
      <div className="ai-input">
        <textarea
          value={input}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              void ask(input)
            }
          }}
          onChange={(event) => setInput(event.target.value)}
          placeholder="问关于邮件的问题，或让我写一封…"
          rows={3}
        />
        <button className="icon-button" onClick={() => void ask(input)} disabled={busy}>
          <ArrowUp size={16} />
        </button>
      </div>
      {composeOpen ? (
        <PromptDialog
          title="让 AI 写一封邮件"
          description="说明收件人、目的和语气，AI 会起草一封新邮件。"
          placeholder="例如：给客户写一封简短的延期说明，语气礼貌"
          multiline
          submitLabel="开始起草"
          onCancel={() => setComposeOpen(false)}
          onSubmit={async (instruction) => {
            setComposeOpen(false)
            await compose(instruction)
          }}
        />
      ) : null}
    </div>
  )
}
