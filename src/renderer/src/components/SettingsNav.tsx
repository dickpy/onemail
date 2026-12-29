import { BrandMark } from './Brand'
import { Search, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { settingsGroups, settingsPinnedTabs, settingsTabs } from './settings/nav'

export function SettingsNav({ tab, onSelect }: {
  tab: string
  onSelect: (tab: string, field?: string) => void
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [cursor, setCursor] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const query = search.trim().toLowerCase()
  const terms = query.split(/\s+/)
  const results = query ? settingsTabs.flatMap(item => {
    const page = t(`settings.nav.${item.id}`)
    const matches = (text: string) => terms.every(term => text.toLowerCase().includes(term))
    const fields = item.fields.map(field => ({ item, page, field, label: t(`settings.${field}`) }))
      .filter(result => matches(result.label))
    const pageMatch = matches(page)
    if (!pageMatch && (fields.length || !matches(`${item.id} ${t(`settings.search.${item.id}`)}`))) return fields
    return [{ item, page, field: '', label: page }, ...fields.filter(result => result.label !== page)]
  }).sort((a, b) => Number(b.label.toLowerCase() === query) - Number(a.label.toLowerCase() === query)) : []
  const selected = Math.min(cursor, results.length - 1)

  useLayoutEffect(() => {
    const active = list.current?.querySelector(query ? '[aria-selected="true"]' : '[aria-current="page"]')
    active?.scrollIntoView({ block: 'nearest' })
  }, [query, selected, tab])

  const update = (value: string) => {
    setSearch(value)
    setCursor(0)
    if (list.current) list.current.scrollTop = 0
  }
  const select = (id: string, field?: string) => {
    if (search) update('')
    onSelect(id, field)
  }

  return <aside className="settings-nav" onKeyDown={event => {
    if (event.key === 'Escape' && search && !event.nativeEvent.isComposing) {
      event.preventDefault()
      update('')
      input.current?.focus()
    }
  }}>
    <div className="settings-identity"><BrandMark size={24}/>{t('common.nav.settings')}</div>
    <div className="settings-search">
      <Search size={15} />
      <input ref={input} value={search} aria-label={t('settings.nav.search')} placeholder={t('settings.nav.search')}
        role="combobox" aria-expanded={!!query} aria-controls={query ? 'settings-results' : undefined}
        aria-activedescendant={selected >= 0 ? `settings-result-${selected}` : undefined}
        onChange={event => update(event.target.value)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || !results.length) return
          if (event.key === 'Enter') {
            event.preventDefault()
            const match = results[selected]
            select(match.item.id, match.field)
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setCursor((selected + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
          }
        }} />
      {search ? <button aria-label={t('common.common.clear')} onClick={() => { update(''); input.current?.focus() }}>
        <X size={14} />
      </button> : <kbd>Ctrl F</kbd>}
    </div>
    <nav aria-label={t('common.nav.settings')}>
      <div ref={list} className="settings-nav-scroll">
        {query ? <div id="settings-results" className="settings-nav-results" role="listbox">
          {results.map(({ item, page, label, field }, index) => (
            <button key={`${item.id}-${field}`} role="option" id={`settings-result-${index}`} aria-selected={index === selected}
              onClick={() => select(item.id, field)}>
              <item.icon size={16} />
              <span>{label}{field && label !== page ? <small>{page}</small> : null}</span>
            </button>
          ))}
          {!results.length && <p className="settings-nav-empty">{t('settings.nav.noMatch')}</p>}
        </div> : <div className="settings-nav-groups">
          {settingsGroups.map(group => <div key={group.heading}>
            {group.heading && <h2>{t(`settings.nav.group.${group.heading}`)}</h2>}
            {group.tabs.map(item => (
              <button key={item.id} aria-current={tab === item.id ? 'page' : undefined} data-tab={item.id}
                onClick={() => select(item.id)}>
                <item.icon size={16} />
                <span>{t(`settings.nav.${item.id}`)}</span>
              </button>
            ))}
          </div>)}
        </div>}
      </div>
      {!query && <div className="settings-nav-pinned">
        {settingsPinnedTabs.map(item => (
          <button key={item.id} aria-current={tab === item.id ? 'page' : undefined} data-tab={item.id}
            onClick={() => select(item.id)}>
            <item.icon size={16} />
            <span>{t(`settings.nav.${item.id}`)}</span>
          </button>
        ))}
      </div>}
    </nav>
  </aside>
}
