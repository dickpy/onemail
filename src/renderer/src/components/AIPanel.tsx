import { ArrowUp, Mail, Sparkles, Wand2, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../store'
import { cn } from '../utils'
import { PromptDialog } from './PromptDialog'

interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
}

export function AIPanel() {
  const { t } = useTranslation()
  const open = useApp((state) => state.aiOpen)
  const setOpen = useApp((state) => state.setAiOpen)
  const selected = useApp((state) => state.selectedMessage)
  const messages = useApp((state) => state.messages)
  const openComposer = useApp((state) => state.openComposer)
  const toast = useApp((state) => state.toast)
  const [chat, setChat] = useState<ChatMessage[]>([])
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
      toast('info', t('workspace.ai.selectMail'))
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
          <span>{t('workspace.ai.subtitle')}</span>
        </div>
        <button className="icon-button" title={t('workspace.ai.close')} onClick={() => setOpen(false)}><X size={16} /></button>
      </div>
      <div className="ai-quick">
        <button onClick={() => void summarize()}><Wand2 size={13} /> {t('workspace.ai.summarize')}</button>
        <button onClick={() => void reply()}><Mail size={13} /> {t('workspace.ai.reply')}</button>
        <button onClick={() => setComposeOpen(true)}><Sparkles size={13} /> {t('workspace.ai.compose')}</button>
      </div>
      <div className="ai-chat">
        <div className="ai-message assistant">{t('workspace.ai.greeting')}</div>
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
          placeholder={t('workspace.ai.inputPlaceholder')}
          rows={3}
        />
        <button className="icon-button" title={t('workspace.ai.send')} onClick={() => void ask(input)} disabled={busy}>
          <ArrowUp size={16} />
        </button>
      </div>
      {composeOpen ? (
        <PromptDialog
          title={t('workspace.ai.dialog.title')}
          description={t('workspace.ai.dialog.description')}
          placeholder={t('workspace.ai.dialog.placeholder')}
          multiline
          submitLabel={t('workspace.ai.dialog.submit')}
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
