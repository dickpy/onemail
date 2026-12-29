import { useEffect, useState } from 'react'
import { BookOpen, Mail, Paperclip, Search, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { KbDocument, MailRange } from '../../../shared/types'
import { useApp } from '../store'

export interface Reference {
  id: string
  subject: string
  attachmentId?: string
}

export interface KbChoice {
  id: string
  name: string
  text: string
  ext: string
}

type Result = Reference & { detail: string; kb?: KbChoice }
type Kind = 'mailRef' | 'contactRef' | 'fileRef' | 'kbRef'

export function AgentReferences({ range, attached, kbIds = [], choose }: {
  range: MailRange
  attached: Reference[]
  kbIds?: string[]
  choose: (item: Reference, address?: string, kb?: KbChoice) => void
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
      if (kind === 'kbRef') {
        const data = await window.onemail.kbList()
        const needle = text.toLowerCase()
        return (data.docs as Array<KbDocument & { text?: string }>)
          .filter(doc => !needle || (doc.name + ' ' + (doc.category || '') + ' ' + (doc.tags || []).join(' ') + ' ' + (doc.text || '')).toLowerCase().includes(needle))
          .slice(0, 80)
          .map(doc => ({
            id: doc.id,
            subject: doc.name,
            detail: `${doc.category || '未分类'} · ${(doc.ext || '').toUpperCase()}`,
            kb: { id: doc.id, name: doc.name, text: doc.text || '', ext: doc.ext }
          }))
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
  const Icon = kind === 'mailRef' ? Mail : kind === 'fileRef' ? Paperclip : kind === 'kbRef' ? BookOpen : UserRound
  const limit = kind === 'mailRef' ? attached.filter(a => !a.attachmentId).length >= 12 :
    kind === 'fileRef' ? attached.filter(a => a.attachmentId).length >= 3 :
    kind === 'kbRef' ? kbIds.length >= 4 : false
  const labelFor: Record<Kind, string> = {
    mailRef: t('workspace.agent.mailRef'),
    contactRef: t('workspace.agent.contactRef'),
    fileRef: t('workspace.agent.fileRef'),
    kbRef: document.documentElement.lang === 'en-US' ? 'Library' : '知识库'
  }
  const placeholderFor: Record<Kind, string> = {
    mailRef: t('workspace.agent.mailRef'),
    contactRef: t('workspace.agent.contactRef'),
    fileRef: t('workspace.agent.fileRef'),
    kbRef: document.documentElement.lang === 'en-US' ? 'Search library documents' : '搜索知识库名称、分类或正文…'
  }
  return <div className="agent-pop agent-choices aw-refs" role="dialog" aria-label={t('workspace.agent.reference')}>
    <div className="agent-history-chips">
      {(['mailRef', 'contactRef', 'fileRef', 'kbRef'] as const).map(k =>
        <button className={'agent-history-chip' + (kind === k ? ' on' : '')} type="button" key={k}
          onClick={() => { setKind(k); setQuery('') }}>{labelFor[k]}</button>)}
    </div>
    <label className="agent-picker-search"><Search size={14}/>
      <input key={kind} autoFocus value={query} placeholder={placeholderFor[kind]} onChange={e => setQuery(e.target.value)} />
    </label>
    {kind === 'fileRef' && <p className="agent-pop-hint">{t('workspace.agent.fileHint')}</p>}
    {kind === 'kbRef' && <p className="agent-pop-hint">{document.documentElement.lang === 'en-US' ? 'Reference documents from your local library. Up to 4 files per conversation.' : '引用「文档与知识库」中的文件，最多同时引用 4 个，每个提取前 2 万字提供给助手。'}</p>}
    <div className="agent-choice-scroll">
      {results.map(item => <button className="agent-option" key={JSON.stringify([item.id, item.attachmentId])}
        disabled={(limit && !kbIds.includes(item.id)) || (kind !== 'kbRef' && attached.some(ref => ref.id === item.id && ref.attachmentId === item.attachmentId)) || (kind === 'kbRef' && kbIds.includes(item.id))}
        onClick={() => choose(item, kind === 'contactRef' ? item.detail : undefined, item.kb)}>
        <Icon size={15}/><span><b>{item.subject}</b><small>{item.detail}</small></span>
      </button>)}
      {!loading && !results.length && <div className="agent-pop-loading">{t('workspace.agent.refEmpty')}</div>}
    </div>
  </div>
}
