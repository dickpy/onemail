import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pencil, Plus, Trash2 } from 'lucide-react'

interface Phrase {
  id: string
  name: string
  text: string
}

export function QuickPhrases({
  accountId,
  insert,
  filter
}: {
  accountId: string
  insert: (text: string) => void
  filter: string
}) {
  const { t, i18n } = useTranslation()
  const storageKey = `onemail.phrases.${accountId}.${i18n.language}`
  const [phrases, setPhrases] = useState<Phrase[]>(() => {
    const saved = localStorage.getItem(storageKey)
    if (saved) return JSON.parse(saved)
    return ['received', 'review', 'meeting', 'invoice', 'quote'].map((id) => ({
      id,
      name: t(`compose.templates.${id}`),
      text: t(`compose.templates.${id}Text`)
    }))
  })
  const [editing, setEditing] = useState<Phrase>()
  const update = (items: Phrase[]) => {
    localStorage.setItem(storageKey, JSON.stringify(items))
    setPhrases(items)
    setEditing(undefined)
  }
  return (
    <div
      className="composer-template-menu"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && editing) {
          event.stopPropagation()
          setEditing(undefined)
        }
      }}
    >
      {editing ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (!editing.name.trim() || !editing.text.trim()) return
            const exists = phrases.some((item) => item.id === editing.id)
            update(exists ? phrases.map((item) => (item.id === editing.id ? editing : item)) : [...phrases, editing])
          }}
        >
          <input
            className="input"
            required
            autoFocus
            placeholder={t('work.templateName')}
            value={editing.name}
            onChange={(event) => setEditing({ ...editing, name: event.target.value })}
          />
          <textarea
            className="textarea"
            required
            rows={4}
            value={editing.text}
            onChange={(event) => setEditing({ ...editing, text: event.target.value })}
          />
          <small>{t('work.templateBody')}</small>
          <div className="rule-buttons">
            <button type="button" className="btn" onClick={() => setEditing(undefined)}>
              {t('settings.common.cancel')}
            </button>
            <button type="submit" className="btn primary">
              {t('work.save')}
            </button>
          </div>
        </form>
      ) : (
        <>
          {phrases
            .filter((item) => `${item.id} ${item.name}`.toLowerCase().includes(filter.toLowerCase()))
            .map((item) => (
              <div className="phrase-item" key={item.id}>
                <button onMouseDown={(event) => event.preventDefault()} onClick={() => insert(item.text)}>
                  <b>{item.name}</b>
                  <span>{item.text}</span>
                </button>
                <button className="icon-button" title={t('work.edit')} onClick={() => setEditing(item)}>
                  <Pencil size={13} />
                </button>
                <button
                  className="icon-button"
                  title={t('common.common.delete')}
                  onClick={() => update(phrases.filter((other) => other.id !== item.id))}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          <button className="new-phrase" onClick={() => setEditing({ id: crypto.randomUUID(), name: '', text: '' })}>
            <Plus size={14} />
            {t('work.newTemplate')}
          </button>
        </>
      )}
    </div>
  )
}
