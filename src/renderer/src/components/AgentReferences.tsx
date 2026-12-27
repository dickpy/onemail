import { useEffect, useState } from 'react'
import { Mail, Paperclip, Search, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { MailRange } from '../../../shared/types'
import { useApp } from '../store'

export interface Reference {
  id: string
  subject: string
  attachmentId?: string
}

type Result = Reference & { detail: string }
type Kind = 'mailRef' | 'contactRef' | 'fileRef'

export function AgentReferences({ range, attached, choose }: {
  range: MailRange
  attached: Reference[]
  choose: (item: Reference, address?: string) => void
}) {
  const { t } = useTranslation()
  const [kind, setKind] = useState<Kind>('mailRef')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Result[]>([])
  const [loading, setLoading] = useState(true)
  const accountId = range.accountIds?.[0]
  useEffect(() => {
    let cancelled = false
    const text = query.trim()
    const search = async (): Promise<Result[]> => {
      if (kind === 'contactRef') {
        const contacts = await window.onemail.listContacts()
        return contacts.filter(c => !c.blocked && (!accountId || c.accountIds?.includes(accountId)) &&
          (c.name + ' ' + c.email).toLowerCase().includes(text.toLowerCase()))
          .slice(0, 50).map(c => ({ id: c.id, subject: c.name || c.email, detail: c.email }))
      }
      if (kind === 'fileRef') {
        const files = await window.onemail.listAttachmentItems({ ...range, text, limit: 150 })
        return files.filter(({ attachment: f }) => f.path && f.size <= 10 * 1024 * 1024 &&
          /\.(txt|csv|log|md|json|xml|html?|pdf|docx)$/i.test(f.filename))
          .map(f => ({ id: f.messageId, attachmentId: f.attachment.id, subject: f.attachment.filename, detail: f.subject }))
      }
      const params = { ...range, limit: 50 }
      const messages = text ? await window.onemail.searchMessages({ ...params, text }) :
        await window.onemail.listMessages({ ...params, unified: 'inbox' })
      return messages.filter(m => !m.localDraftId).map(m => ({
        id: m.id, subject: m.subject || t('mail.common.noSubject'), detail: m.from.name || m.from.email
      }))
    }
    setLoading(true)
    setResults([])
    const timer = setTimeout(() => {
      void search().then(items => { if (!cancelled) setResults(items) })
        .catch(error => { if (!cancelled) useApp.getState().toast('error', String(error)) })
        .finally(() => { if (!cancelled) setLoading(false) })
    }, text ? 170 : 0)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [kind, query, accountId, t])
  const Icon = kind === 'mailRef' ? Mail : kind === 'fileRef' ? Paperclip : UserRound
  const limit = kind === 'mailRef' ? attached.filter(a => !a.attachmentId).length >= 12 :
    kind === 'fileRef' && attached.filter(a => a.attachmentId).length >= 3
  return <div className="agent-pop agent-choices aw-refs" role="dialog" aria-label={t('workspace.agent.reference')}>
    <div className="agent-history-chips">
      {(['mailRef', 'contactRef', 'fileRef'] as const).map(k =>
        <button className={'agent-history-chip' + (kind === k ? ' on' : '')} type="button" key={k}
          onClick={() => { setKind(k); setQuery('') }}>{t('workspace.agent.' + k)}</button>)}
    </div>
    <label className="agent-picker-search"><Search size={14}/>
      <input key={kind} autoFocus value={query} placeholder={t('workspace.agent.' + kind)} onChange={e => setQuery(e.target.value)} />
    </label>
    {kind === 'fileRef' && <p className="agent-pop-hint">{t('workspace.agent.fileHint')}</p>}
    <div className="agent-choice-scroll">
      {results.map(item => <button className="agent-option" key={JSON.stringify([item.id, item.attachmentId])}
        disabled={limit || attached.some(ref => ref.id === item.id && ref.attachmentId === item.attachmentId)}
        onClick={() => choose(item, kind === 'contactRef' ? item.detail : undefined)}>
        <Icon size={15}/><span><b>{item.subject}</b><small>{item.detail}</small></span>
      </button>)}
      {!loading && !results.length && <div className="agent-pop-loading">{t('workspace.agent.refEmpty')}</div>}
    </div>
  </div>
}
