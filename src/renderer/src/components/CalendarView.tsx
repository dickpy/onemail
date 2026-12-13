import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Plus,
  Trash2,
  X
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
  subMonths
} from 'date-fns'
import type { CalendarEvent } from '../../../shared/types'
import i18n from '../i18n'
import { useApp } from '../store'
import { cn } from '../utils'

export function CalendarView() {
  const { t } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-US' : 'zh-CN'
  const weekdays = i18n.language === 'en' ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['一', '二', '三', '四', '五', '六', '日']
  const setView = useApp((state) => state.setView)
  const toast = useApp((state) => state.toast)
  const [month, setMonth] = useState(new Date())
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [editing, setEditing] = useState<CalendarEvent | null>(null)

  const load = async () => setEvents(await window.onemail.listCalendar())
  useEffect(() => { void load() }, [])

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(month), { weekStartsOn: 1 })
    const end = endOfWeek(endOfMonth(month), { weekStartsOn: 1 })
    return eachDayOfInterval({ start, end })
  }, [month])

  const eventsFor = (date: Date) => events.filter((event) => isSameDay(new Date(event.start), date))

  const save = async (event: CalendarEvent) => {
    await window.onemail.saveEvent(event)
    await load()
    setEditing(null)
    toast('success', t('workspace.calendar.toasts.saved'))
  }

  const remove = async (event: CalendarEvent) => {
    await window.onemail.deleteEvent(event.id)
    await load()
    setEditing(null)
    toast('success', t('workspace.calendar.toasts.deleted'))
  }

  return (
    <div className="content">
      <div className="mail-toolbar">
        <div className="mail-title"><span>{t('workspace.calendar.title')}</span></div>
        <div className="toolbar-actions">
          <button className="icon-button" title={t('workspace.calendar.prevMonth')} onClick={() => setMonth((value) => subMonths(value, 1))}><ChevronLeft size={18} /></button>
          <button className="pill-button" onClick={() => setMonth(new Date())}>{t('workspace.calendar.today')}</button>
          <button className="icon-button" title={t('workspace.calendar.nextMonth')} onClick={() => setMonth((value) => addMonths(value, 1))}><ChevronRight size={18} /></button>
          <button className="icon-button" title={t('workspace.calendar.newEvent')} onClick={() => setEditing({
            id: crypto.randomUUID(),
            calendarName: t('workspace.calendar.defaultCalendar'),
            color: '#4b6bfb',
            title: '',
            start: new Date().setHours(9, 0, 0, 0),
            end: new Date().setHours(10, 0, 0, 0),
            allDay: false,
            attendees: [],
            status: 'confirmed'
          })}><Plus size={18} /></button>
        </div>
      </div>
      <div className="calendar-layout" style={{ borderTop: 0 }}>
        <aside className="calendar-side">
          <div className="section-label" style={{ color: 'var(--muted)' }}>{t('workspace.calendar.myCalendars')}</div>
          <div className="sidebar-row" style={{ color: 'var(--text)' }}><span className="label-dot" style={{ color: '#4b6bfb' }} />{t('workspace.calendar.personal')}</div>
          <div className="sidebar-row" style={{ color: 'var(--text)' }}><span className="label-dot" style={{ color: '#10b981' }} />{t('workspace.calendar.work')}</div>
          <div className="divider" />
          <div className="section-label" style={{ color: 'var(--muted)' }}>{t('workspace.calendar.todaySection')}</div>
          {events.filter((event) => isSameDay(new Date(event.start), new Date())).length === 0 ? (
            <p className="faint" style={{ fontSize: 12, padding: '4px 10px' }}>{t('workspace.calendar.noEventsToday')}</p>
          ) : (
            events.filter((event) => isSameDay(new Date(event.start), new Date())).map((event) => (
              <div key={event.id} className="sidebar-row" onClick={() => setEditing(event)}>
                <span className="label-dot" style={{ color: event.color }} />
                <span className="name">{event.title}</span>
                <span className="count">{format(new Date(event.start), 'HH:mm')}</span>
              </div>
            ))
          )}
          <button className="btn" style={{ width: '100%', marginTop: 18 }} onClick={() => setView('mail')}>{t('workspace.calendar.backToMail')}</button>
        </aside>
        <div className="calendar-main">
          <div className="calendar-head">
            <h2>{month.toLocaleDateString(locale, { year: 'numeric', month: 'long' })}</h2>
            <span className="count-pill">{events.filter((event) => isSameMonth(new Date(event.start), month)).length}</span>
            <span style={{ flex: 1 }} />
            <span className="faint" style={{ fontSize: 12 }}>{t('workspace.calendar.monthView')}</span>
          </div>
          <div className="calendar-grid">
            {weekdays.map((day) => <div className="calendar-dow" key={day}>{day}</div>)}
            {days.map((day) => (
              <div
                key={day.toISOString()}
                className={cn('calendar-cell', !isSameMonth(day, month) && 'other', isToday(day) && 'today')}
                onDoubleClick={() => setEditing({
                  id: crypto.randomUUID(),
                  calendarName: t('workspace.calendar.defaultCalendar'),
                  color: '#4b6bfb',
                  title: '',
                  start: new Date(day).setHours(9, 0, 0, 0),
                  end: new Date(day).setHours(10, 0, 0, 0),
                  allDay: false,
                  attendees: [],
                  status: 'confirmed'
                })}
              >
                <div className="calendar-day">{day.toLocaleDateString(locale, { day: 'numeric' })}</div>
                {eventsFor(day).slice(0, 3).map((event) => (
                  <div
                    key={event.id}
                    className="calendar-chip"
                    style={{ background: event.color }}
                    onClick={(click) => {
                      click.stopPropagation()
                      setEditing(event)
                    }}
                  >
                    {event.allDay ? '' : format(new Date(event.start), 'HH:mm ')}{event.title}
                  </div>
                ))}
                {eventsFor(day).length > 3 ? <span className="faint" style={{ fontSize: 10 }}>+{eventsFor(day).length - 3}</span> : null}
              </div>
            ))}
          </div>
        </div>
      </div>
      {editing ? <EventEditor event={editing} onSave={save} onDelete={remove} onClose={() => setEditing(null)} /> : null}
    </div>
  )
}

function EventEditor({
  event,
  onSave,
  onDelete,
  onClose
}: {
  event: CalendarEvent
  onSave: (event: CalendarEvent) => void
  onDelete: (event: CalendarEvent) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(event)
  const isNew = !event.title
  return (
    <div className="modal-backdrop">
      <div className="modal small">
        <div className="modal-head">
          <CalendarDays size={17} className="faint" />
          <h2>{isNew ? t('workspace.calendar.event.newTitle') : t('workspace.calendar.event.editTitle')}</h2>
          <span className="spacer" />
          <button className="icon-button" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="modal-body">
          <div className="field">
            <label>{t('workspace.calendar.event.title')}</label>
            <input className="input" value={draft.title} onChange={(value) => setDraft({ ...draft, title: value.target.value })} autoFocus />
          </div>
          <div className="row">
            <div className="field">
              <label>{t('workspace.calendar.event.start')}</label>
              <input className="input" type="datetime-local" value={format(new Date(draft.start), "yyyy-MM-dd'T'HH:mm")} onChange={(value) => setDraft({ ...draft, start: new Date(value.target.value).getTime() })} />
            </div>
            <div className="field">
              <label>{t('workspace.calendar.event.end')}</label>
              <input className="input" type="datetime-local" value={format(new Date(draft.end), "yyyy-MM-dd'T'HH:mm")} onChange={(value) => setDraft({ ...draft, end: new Date(value.target.value).getTime() })} />
            </div>
          </div>
          <div className="field">
            <label>{t('workspace.calendar.event.location')}</label>
            <div style={{ position: 'relative' }}>
              <MapPin size={14} className="faint" style={{ position: 'absolute', left: 10, top: 11 }} />
              <input className="input" value={draft.location ?? ''} onChange={(value) => setDraft({ ...draft, location: value.target.value })} style={{ paddingLeft: 30 }} />
            </div>
          </div>
          <div className="field">
            <label>{t('workspace.calendar.event.notes')}</label>
            <textarea className="textarea" value={draft.notes ?? ''} onChange={(value) => setDraft({ ...draft, notes: value.target.value })} />
          </div>
        </div>
        <div className="modal-foot">
          {!isNew ? <button className="btn danger" onClick={() => onDelete(draft)}><Trash2 size={14} /> {t('workspace.calendar.event.delete')}</button> : null}
          <span className="spacer" />
          <button className="btn" onClick={onClose}>{t('workspace.common.cancel')}</button>
          <button className="btn primary" onClick={() => onSave({ ...draft, title: draft.title || t('workspace.calendar.event.unnamed') })}>{t('workspace.calendar.event.save')}</button>
        </div>
      </div>
    </div>
  )
}
