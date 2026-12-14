import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import type { SearchQuery } from '../../../shared/types'
import { useApp, visibleAccounts } from '../store'
import { PromptDialog } from './PromptDialog'

type Editable = 'text' | 'from' | 'before' | 'after' | 'label'
function day(value: number) {
  const date = new Date(value)
  return new Date(value - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

export function SearchFilters({ query, original }: { query: SearchQuery; original: string }) {
  const { t } = useTranslation()
  const state = useApp()
  const [editing, setEditing] = useState<Editable>()
  const times = { after: query.after && day(query.after), before: query.before && day(query.before) }
  const date = editing === 'before' || editing === 'after'
  const active = visibleAccounts(state).filter(
    (account) =>
      (!query.accountIds || query.accountIds.includes(account.id)) &&
      (!query.accountId || query.accountId === account.id)
  )
  const change = (field: keyof SearchQuery, value?: string | number) => {
    const next = { ...query }
    if (value) Object.assign(next, { [field]: value })
    else if (field === 'text') next.text = ''
    else delete next[field]
    setEditing(undefined)
    state.setScope({ kind: 'search', text: original, query: next })
  }
  const fields: [Editable, string, string | undefined][] = [
    ['text', t('work.term'), query.text],
    ['from', t('mail.attachmentCenter.sender'), query.from],
    ['after', t('work.after'), times.after || undefined],
    ['before', t('work.before'), times.before || undefined],
    ['label', t('settings.rules.field.label'), query.label]
  ]
  return (
    <div className="search-chips result-filters">
      {active.length > 1 && (
        <select
          aria-label={t('mail.attachmentCenter.account')}
          value={query.accountId || ''}
          onChange={(event) => change('accountId', event.target.value)}
        >
          <option value="">{t('work.scope')}</option>
          {active.map((account) => (
            <option key={account.id} value={account.id}>
              {account.email}
            </option>
          ))}
        </select>
      )}
      {query.accountId && (
        <span>
          <button onClick={() => change('accountId')}>
            {active[0]?.email}
            <X size={12} />
          </button>
        </span>
      )}
      {fields.map(([field, label, value]) =>
        value ? (
          <span key={field}>
            <button title={label} onClick={() => setEditing(field)}>
              {field === 'text' ? value : `${label} ${value}`}
            </button>
            <button aria-label={`${t('work.close')} ${label}`} onClick={() => change(field)}>
              <X size={12} />
            </button>
          </span>
        ) : null
      )}
      {query.hasAttachment && (
        <span>
          <button onClick={() => change('hasAttachment')}>
            {t('work.attachments')}
            <X size={12} />
          </button>
        </span>
      )}
      {query.unread && (
        <span>
          <button onClick={() => change('unread')}>
            {t('work.unread')}
            <X size={12} />
          </button>
        </span>
      )}
      {query.task && (
        <span>
          <button onClick={() => change('task')}>
            {t(`mail.list.scope.${query.task}`)}
            <X size={12} />
          </button>
        </span>
      )}
      {editing && (
        <PromptDialog
          title={fields.find(([key]) => key === editing)?.[1] || ''}
          inputType={date ? 'date' : 'text'}
          initialValue={fields.find(([key]) => key === editing)?.[2]}
          onCancel={() => setEditing(undefined)}
          validate={(value) => {
            const stamp = Date.parse(`${value}T00:00:00`)
            if (
              value &&
              date &&
              (!Number.isFinite(stamp) ||
                (editing === 'after' && query.before && stamp >= query.before) ||
                (editing === 'before' && query.after && stamp <= query.after))
            )
              return t('work.badDates')
          }}
          onSubmit={(value) => change(editing, date && value ? Date.parse(`${value}T00:00:00`) : value.trim())}
        />
      )}
    </div>
  )
}
