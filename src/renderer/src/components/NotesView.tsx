import { Check, Plus, StickyNote, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Note } from '../../../shared/types'
import { useApp } from '../store'
import { formatMessageDate, cn } from '../utils'

const noteColors = ['#fff4c2', '#d9f3ff', '#e4f8dd', '#ffe0e6', '#e9e2ff', '#ffe9c7']

export function NotesView() {
  const { t } = useTranslation()
  const setView = useApp((state) => state.setView)
  const toast = useApp((state) => state.toast)
  const [notes, setNotes] = useState<Note[]>([])
  const [editing, setEditing] = useState<Note | null>(null)

  const load = async () => setNotes(await window.onemail.listNotes())
  useEffect(() => { void load() }, [])

  const create = () => {
    setEditing({
      id: crypto.randomUUID(),
      title: '',
      text: '',
      color: noteColors[notes.length % noteColors.length],
      pinned: false,
      createdAt: Date.now(),
      updatedAt: Date.now()
    })
  }

  const save = async (note: Note) => {
    await window.onemail.saveNote(note)
    await load()
    setEditing(null)
    toast('success', t('workspace.notes.toasts.saved'))
  }

  const remove = async (note: Note) => {
    await window.onemail.deleteNote(note.id)
    await load()
    setEditing(null)
    toast('success', t('workspace.notes.toasts.deleted'))
  }

  return (
    <div className="content">
      <div className="mail-toolbar">
        <div className="mail-title"><span>{t('workspace.notes.title')}</span><span className="count-pill">{notes.length}</span></div>
        <div className="toolbar-actions">
          <button className="icon-button" title={t('workspace.notes.newNote')} onClick={create}><Plus size={18} /></button>
        </div>
      </div>
      <div className="notes-grid">
        {notes.length === 0 ? (
          <div className="empty-state" style={{ gridColumn: '1 / -1', height: 400 }}>
            <div className="inner">
              <div className="icon-wrap"><StickyNote size={28} /></div>
              <h3>{t('workspace.notes.empty.title')}</h3>
              <p>{t('workspace.notes.empty.text')}</p>
              <button className="btn primary" style={{ marginTop: 14 }} onClick={create}><Plus size={14} /> {t('workspace.notes.empty.action')}</button>
            </div>
          </div>
        ) : notes
          .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)
          .map((note) => (
            <div key={note.id} className="note-card" style={{ background: note.color }} onClick={() => setEditing(note)}>
              <h4>{note.title || t('workspace.notes.untitled')}</h4>
              <p>{note.text}</p>
              <time>{formatMessageDate(note.updatedAt)}</time>
            </div>
          ))}
      </div>
      {editing ? (
        <div className="modal-backdrop">
          <div className="modal small" style={{ background: editing.color, color: '#2b2414' }}>
            <div className="modal-head" style={{ borderColor: 'rgba(0,0,0,.1)' }}>
              <StickyNote size={16} />
              <h2>{t('workspace.notes.dialog.title')}</h2>
              <span className="spacer" />
              <button className="icon-button" onClick={() => setEditing(null)}><X size={16} /></button>
            </div>
            <div className="modal-body">
              <input
                className="input"
                style={{ background: 'transparent', border: 0, fontSize: 20, fontWeight: 700, paddingLeft: 0 }}
                placeholder={t('workspace.notes.dialog.titlePlaceholder')}
                value={editing.title}
                onChange={(event) => setEditing({ ...editing, title: event.target.value })}
              />
              <textarea
                className="textarea"
                style={{ background: 'transparent', border: 0, minHeight: 260, paddingLeft: 0 }}
                placeholder={t('workspace.notes.dialog.textPlaceholder')}
                value={editing.text}
                onChange={(event) => setEditing({ ...editing, text: event.target.value })}
              />
              <div className="row" style={{ marginTop: 8 }}>
                {noteColors.map((color) => (
                  <button key={color} style={{ height: 26, borderRadius: 13, background: color, border: editing.color === color ? '2px solid #2b2414' : '1px solid rgba(0,0,0,.15)' }} onClick={() => setEditing({ ...editing, color })} />
                ))}
              </div>
            </div>
            <div className="modal-foot" style={{ borderColor: 'rgba(0,0,0,.1)' }}>
              <button className="btn" onClick={() => setEditing({ ...editing, pinned: !editing.pinned })}>
                {editing.pinned ? <Check size={14} /> : null} {t('workspace.notes.dialog.pin')}
              </button>
              <button className="btn danger" onClick={() => void remove(editing)}><Trash2 size={14} /> {t('workspace.notes.dialog.delete')}</button>
              <span className="spacer" />
              <button className="btn primary" onClick={() => void save({ ...editing, updatedAt: Date.now() })}>{t('workspace.notes.dialog.save')}</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
