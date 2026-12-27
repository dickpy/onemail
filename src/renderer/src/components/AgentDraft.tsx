import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FilePenLine, Mail, Save, Send, Undo2, X } from 'lucide-react'
import type { Account, Draft } from '../../../shared/types'
import { replyDraft } from '../mailActions'
import { useApp } from '../store'
import { escapeHtml } from '../utils'

export type Preview = Pick<Draft, 'subject' | 'text'>
export type WorkingDraft = Preview & {
  id: string
  accountId: string
  recipient: string
  reply?: Partial<Draft>
  previous?: Preview
}

// Only interpret a completed, explicit plain-text draft. Never treat model output as HTML or recipient metadata.
export function parsePreview(text: string) {
  const match = /(?:^|\n)```onemail-draft[ \t]*\r?\n/i.exec(text)
  if (!match) return { prose: text }
  const prose = text.slice(0, match.index).trim()
  const rest = text.slice(match.index + match[0].length)
  const end = /\n```[ \t]*(?:\r?\n|$)/.exec(rest)
  if (!end) return { prose, partial: true }
  const raw = rest.slice(0, end.index).trim()
  const header = /^(?:Subject|主题)[:：][ \t]*([^\n]*)\n/i.exec(raw)
  const body = raw.slice(header?.[0].length ?? 0).trim()
  return {
    prose: [prose, rest.slice(end.index + end[0].length).trim()].filter(Boolean).join('\n'),
    preview: body ? { subject: header?.[1].trim() ?? '', text: body } : undefined
  }
}

export function workingDraft(preview: Preview, accountId: string, current?: WorkingDraft): WorkingDraft {
  if (!current) return { ...preview, accountId, recipient: '', id: crypto.randomUUID() }
  return { ...current, ...preview, subject: preview.subject || current.subject,
    previous: { subject: current.subject, text: current.text } }
}

export function AgentDraft({ draft, accounts, originalId, onChange, onClose, onHandoff }: {
  draft: WorkingDraft
  accounts: Account[]
  originalId?: string
  onChange: (next: WorkingDraft) => void
  onClose: () => void
  onHandoff: () => void
}) {
  const { t } = useTranslation()
  const [saving, setSaving] = useState(false)
  const toast = useApp(state => state.toast)
  const change = (patch: Partial<WorkingDraft>) => onChange({ ...draft, ...patch })
  const target = async () => {
    if (!originalId) return
    try {
      const source = await window.onemail.getMessage(originalId)
      if (!accounts.some(account => account.id === source.accountId)) return
      const reply = replyDraft(source, 'reply', '')
      change({ accountId: source.accountId, reply, subject: reply.subject ?? draft.subject,
        recipient: reply.to?.map(item => item.email).join(', ') || '' })
    } catch (error) { toast('error', String(error)) }
  }
  const submit = async (review: boolean) => {
    if (saving || !accounts.some(account => account.id === draft.accountId)) return
    const addresses = draft.recipient.split(/[,;，；\n]/).map(value => value.trim()).filter(Boolean)
    if (addresses.some(value => !/^[^@\s<>]+@[^@\s<>]+$/.test(value))) {
      toast('error', t('workspace.agent.invalidAddress'))
      return
    }
    const message: Draft = {
      mode: 'new', references: [], attachments: [], cc: [], bcc: [], ...draft.reply,
      id: draft.id, accountId: draft.accountId,
      to: addresses.map(email => ({ name: '', email })), subject: draft.subject,
      text: draft.text, html: '<div>' + escapeHtml(draft.text).replace(/\n/g, '<br>') + '</div>',
      updatedAt: Date.now()
    }
    if (review) {
      useApp.getState().openComposer(message)
      onHandoff()
      return
    }
    setSaving(true)
    try {
      await window.onemail.saveDraft(message)
      toast('success', t('workspace.agent.saved'))
    } catch (error) { toast('error', String(error)) }
    finally { setSaving(false) }
  }
  return <section className="aw-letter">
    <div className="aw-letter-head">
      <FilePenLine size={17}/><b>{t('workspace.agent.draft')}</b>
      <span className="aw-space"/>
      {draft.previous && <button className="agent-icon" title={t('workspace.agent.undoEdit')}
        onClick={() => change({ ...draft.previous, previous: undefined })}><Undo2 size={16}/></button>}
      <button className="agent-icon" title={t('workspace.common.close')} onClick={onClose}><X size={17}/></button>
    </div>
    <div className="aw-paper">
      <label><span>{t('workspace.agent.from')}</span>
        <select value={draft.accountId} onChange={e => change({ accountId: e.target.value, reply: undefined })}>
          {accounts.map(a => <option key={a.id} value={a.id}>{a.email}</option>)}
        </select>
      </label>
      <div className="aw-to"><label><span>{t('workspace.agent.to')}</span>
        <input value={draft.recipient} placeholder={t('workspace.agent.recipientHint')} onChange={e => change({ recipient:e.target.value })}/>
      </label>
      {originalId && !draft.reply && <button className="aw-link" onClick={() => void target()}><Mail size={14}/>{t('workspace.agent.replyTarget')}</button>}
      </div>
      <input className="aw-subject" placeholder={t('workspace.agent.subject')} aria-label={t('workspace.agent.subject')}
        value={draft.subject} onChange={e => change({ subject: e.target.value })}/>
      <textarea className="aw-body" placeholder={t('workspace.agent.body')} aria-label={t('workspace.agent.body')}
        value={draft.text} onChange={e => change({ text: e.target.value })}/>
      <div className="aw-letter-foot">
        <button className="aw-link" disabled={saving} onClick={() => void submit(false)}><Save size={16}/>{t('workspace.agent.saveLocal')}</button>
        <span className="aw-space"/>
        <button className="aw-review" disabled={saving} title={t('workspace.agent.draftHelp')} onClick={() => void submit(true)}>
          <Send size={15}/>{t('workspace.agent.handoff')}
        </button>
      </div>
    </div>
  </section>
}
