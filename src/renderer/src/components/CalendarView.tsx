import { DateField } from './FieldPicker'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Mail,
  MapPin,
  Plus,
  Trash2,
  X
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths
} from 'date-fns'
import type { CalendarEvent } from '../../../shared/types'
import i18n from '../i18n'
import { useApp } from '../store'
import { cn } from '../utils'

const HOUR_HEIGHT = 56
const HOURS = Array.from({ length: 24 }, (_value, hour) => hour)

function eventCoverageEnd(event: CalendarEvent): number {
  return Math.max(event.start + 1, event.end)
}

function eventDisplayEnd(event: CalendarEvent): Date {
  const value = event.allDay ? Math.max(event.start, event.end - 1) : Math.max(event.start, event.end)
  return new Date(value)
}

function eventCoversDay(event: CalendarEvent, day: Date): boolean {
  const dayStart = startOfDay(day).getTime()
  const dayEnd = addDays(dayStart, 1).getTime()
  return event.start < dayEnd && eventCoverageEnd(event) > dayStart
}

function isMultiDayEvent(event: CalendarEvent): boolean {
  return !isSameDay(new Date(event.start), eventDisplayEnd(event))
}

function eventRangeLabel(event: CalendarEvent, allDayLabel: string): string {
  const start = new Date(event.start)
  const end = eventDisplayEnd(event)
  if (event.allDay) {
    return isSameDay(start, end) ? allDayLabel : `${format(start, 'M/d')} - ${format(end, 'M/d')}`
  }
  return isSameDay(start, end)
    ? `${format(start, 'HH:mm')} - ${format(end, 'HH:mm')}`
    : `${format(start, 'M/d HH:mm')} - ${format(end, 'M/d HH:mm')}`
}

function dayMinutes(date: Date): number {
  return date.getHours() * 60 + date.getMinutes()
}

function layoutTimedEvents(events: CalendarEvent[], day: Date) {
  const items = events
    .filter(event => !event.allDay && !isMultiDayEvent(event) && eventCoversDay(event, day))
    .sort((left, right) => left.start - right.start || right.end - left.end)
  const laneEnds: number[] = []
  const placed = items.map(event => {
    let lane = laneEnds.findIndex(end => end <= event.start)
    if (lane < 0) {
      lane = laneEnds.length
      laneEnds.push(event.end)
    } else laneEnds[lane] = event.end
    return { event, lane }
  })
  return placed.map(item => ({ ...item, total: Math.max(1, laneEnds.length) }))
}

function layoutSpanningEvents(events: CalendarEvent[], visibleDays: Date[]) {
  const placed = events.flatMap(event => {
    if (!event.allDay && !isMultiDayEvent(event)) return []
    const covered = visibleDays.flatMap((day, index) => eventCoversDay(event, day) ? [index] : [])
    if (!covered.length) return []
    return [{ event, start: Math.min(...covered), end: Math.max(...covered), lane: 0 }]
  }).sort((left, right) => left.start - right.start || right.end - left.end)
  const laneEnds: number[] = []
  for (const item of placed) {
    let lane = laneEnds.findIndex(end => end < item.start)
    if (lane < 0) {
      lane = laneEnds.length
      laneEnds.push(item.end)
    } else laneEnds[lane] = item.end
    item.lane = lane
  }
  return { items: placed, lanes: Math.max(1, laneEnds.length) }
}

function layoutMonthSpans(events: CalendarEvent[], days: Date[]) {
  const placed = events.flatMap(event => {
    if (!event.allDay && !isMultiDayEvent(event)) return []
    const covered = days.flatMap((day, index) => eventCoversDay(event, day) ? [index] : [])
    if (!covered.length) return []
    const start = Math.min(...covered)
    const end = Math.max(...covered)
    return [{
      event,
      start,
      end,
      lane: 0,
      continuesBefore: eventCoversDay(event, addDays(days[start], -1)),
      continuesAfter: eventCoversDay(event, addDays(days[end], 1))
    }]
  }).sort((left, right) => left.start - right.start || right.end - left.end)
  const laneEnds: number[] = []
  for (const item of placed) {
    let lane = laneEnds.findIndex(end => end < item.start)
    if (lane < 0) {
      lane = laneEnds.length
      laneEnds.push(item.end)
    } else laneEnds[lane] = item.end
    item.lane = lane
  }
  return { items: placed, lanes: Math.max(0, laneEnds.length) }
}

function weekRows(days: Date[]): Date[][] {
  const rows: Date[][] = []
  for (let index = 0; index < days.length; index += 7) rows.push(days.slice(index, index + 7))
  return rows
}

function rangeLabel(days: Date[], language: string): string {
  const first = days[0]
  const last = days[days.length - 1]
  if (language === 'en') {
    if (days.length === 1) return format(first, 'EEE, MMM d, yyyy')
    return isSameMonth(first, last)
      ? `${format(first, 'MMM d')} - ${format(last, 'd, yyyy')}`
      : `${format(first, 'MMM d')} - ${format(last, 'MMM d, yyyy')}`
  }
  if (days.length === 1) return `${format(first, 'yyyy年M月d日')} ${first.toLocaleDateString('zh-CN', { weekday: 'short' })}`
  if (isSameMonth(first, last)) return `${format(first, 'yyyy年M月d日')} - ${format(last, 'd日')}`
  if (first.getFullYear() === last.getFullYear()) {
    return `${format(first, 'yyyy年M月d日')} - ${format(last, 'M月d日')}`
  }
  return `${format(first, 'yyyy年M月d日')} - ${format(last, 'yyyy年M月d日')}`
}

export function CalendarView() {
  const { t } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-US' : 'zh-CN'
  const weekdayLabels = i18n.language === 'en' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  const miniWeekdays = i18n.language === 'en' ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] : ['日', '一', '二', '三', '四', '五', '六']
  const setView = useApp(state => state.setView)
  const toast = useApp(state => state.toast)
  const [month, setMonth] = useState(new Date())
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [editing, setEditing] = useState<CalendarEvent | null>(null)
  const [mode, setMode] = useState<'week' | 'day' | 'month' | 'agenda'>('month')
  const timeScrollRef = useRef<HTMLDivElement>(null)

  const load = async () => setEvents(await window.onemail.listCalendar())
  useEffect(() => { void load() }, [])

  const weekStart = startOfWeek(month, { weekStartsOn: 0 })
  const weekDays = useMemo(() => eachDayOfInterval({ start: weekStart, end: addDays(weekStart, 6) }), [weekStart.getTime()])
  const visibleDays = mode === 'day' ? [startOfDay(month)] : weekDays
  const miniDays = useMemo(() => eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn: 0 }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 0 })
  }), [month.getFullYear(), month.getMonth()])
  const monthDays = useMemo(() => eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn: 0 }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 0 })
  }), [month.getFullYear(), month.getMonth()])
  const dayBase = mode === 'agenda' ? month : new Date()
  const agendaStart = new Date(dayBase.getFullYear(), dayBase.getMonth(), dayBase.getDate())
  const agendaDays = eachDayOfInterval({ start: agendaStart, end: addDays(agendaStart, 60) })
    .filter(day => events.some(event => eventCoversDay(event, day)))
  const todayEvents = events.filter(event => eventCoversDay(event, new Date()))
  const spanning = layoutSpanningEvents(events, visibleDays)
  const monthWeeks = weekRows(monthDays)

  const heading = mode === 'week' || mode === 'day'
    ? rangeLabel(visibleDays, i18n.language)
    : mode === 'agenda'
      ? format(month, i18n.language === 'en' ? 'MMMM yyyy' : 'yyyy年M月')
      : month.toLocaleDateString(locale, { year: 'numeric', month: 'long' })
  const step = (direction: 1 | -1) => setMonth(value =>
    mode === 'week' ? addWeeks(value, direction)
      : mode === 'day' ? addDays(value, direction)
        : addMonths(value, direction))

  useEffect(() => {
    if (mode !== 'week' && mode !== 'day') return
    timeScrollRef.current?.scrollTo({ top: HOUR_HEIGHT * 7.5 })
  }, [mode, month.getTime()])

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

  const openNewEvent = (day = month) => setEditing({
    id: crypto.randomUUID(),
    calendarName: t('workspace.calendar.defaultCalendar'),
    color: '#4b6bfb',
    title: '',
    start: new Date(day).setHours(9, 0, 0, 0),
    end: new Date(day).setHours(10, 0, 0, 0),
    allDay: false,
    attendees: [],
    status: 'confirmed'
  })

  const eventsFor = (date: Date) => events.filter(event => eventCoversDay(event, date))
  const now = new Date()
  const nowOffset = (now.getHours() * 60 + now.getMinutes()) / 60 * HOUR_HEIGHT

  return (
    <div className="content calendar-content">
      <div className="mail-toolbar calendar-toolbar">
        <div className="mail-title"><span>{t('workspace.calendar.title')}</span></div>
        <div className="calendar-nav">
          <button className="pill-button calendar-today-button" onClick={() => setMonth(new Date())}>{t('workspace.calendar.today')}</button>
          <button className="icon-button" title={t('workspace.calendar.prevMonth')} onClick={() => step(-1)}><ChevronLeft size={18} /></button>
          <button className="icon-button" title={t('workspace.calendar.nextMonth')} onClick={() => step(1)}><ChevronRight size={18} /></button>
          <h2>{heading}</h2>
        </div>
        <span className="spacer" />
        <div className="calendar-mode-tabs" role="group" aria-label={t('workspace.calendar.viewMode')}>
          {(['week', 'day', 'month', 'agenda'] as const).map(value => <button key={value} className={cn(mode === value && 'active')}
            onClick={() => setMode(value)}>{t(`workspace.calendar.${value}View`)}</button>)}
        </div>
        <button className="btn primary calendar-new-button" title={t('workspace.calendar.newEvent')} onClick={() => openNewEvent()}>
          <Plus size={15} />{t('workspace.calendar.newEvent')}
        </button>
      </div>
      <div className="calendar-layout">
        <aside className="calendar-side">
          <div className="mini-calendar">
            <div className="mini-calendar-head">
              <b>{month.toLocaleDateString(locale, { year: 'numeric', month: 'long' })}</b>
              <span>
                <button className="icon-button" title={t('workspace.calendar.prevMonth')} onClick={() => setMonth(subMonths(month, 1))}><ChevronLeft size={15}/></button>
                <button className="icon-button" title={t('workspace.calendar.nextMonth')} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={15}/></button>
              </span>
            </div>
            <div className="mini-calendar-grid">
              {miniWeekdays.map((day, index) => <span className="mini-weekday" key={`${day}-${index}`}>{day}</span>)}
              {miniDays.map(day => {
                const inSelectedRange = (mode === 'week' || mode === 'day') && visibleDays.some(item => isSameDay(item, day))
                return <button key={day.toISOString()}
                  className={cn('mini-day', !isSameMonth(day, month) && 'other', inSelectedRange && 'in-range',
                    (mode === 'month' || mode === 'agenda' ? isSameDay(day, month) : isSameDay(day, month)) && 'selected', isToday(day) && 'today')}
                  data-date={format(day, 'yyyy-MM-dd')}
                  onClick={() => setMonth(day)}>
                  <span>{format(day, 'd')}</span>
                  {events.some(event => eventCoversDay(event, day)) ? <i/> : null}
                </button>
              })}
            </div>
          </div>
          <div className="divider" />
          <div className="section-label" style={{ color: 'var(--muted)' }}>{t('workspace.calendar.todaySection')}</div>
          {todayEvents.length === 0 ? (
            <p className="faint" style={{ fontSize: 12, padding: '4px 10px' }}>{t('workspace.calendar.noEventsToday')}</p>
          ) : todayEvents.map(event => (
            <div key={event.id} className="sidebar-row calendar-today-row" onClick={() => setEditing(event)}>
              <span className="label-dot" style={{ color: event.color }} />
              <span className="name">{event.title}</span>
              <span className="count">{isMultiDayEvent(event) ? t('workspace.calendar.multiDay') : event.allDay ? t('workspace.calendar.allDay') : format(new Date(event.start), 'HH:mm')}</span>
            </div>
          ))}
          <div className="calendar-side-links">
            <div className="section-label" style={{ color: 'var(--muted)' }}>{t('workspace.calendar.myCalendars')}</div>
            <div className="sidebar-row" style={{ color: 'var(--text)' }}><span className="label-dot" style={{ color: '#4b6bfb' }} />{t('workspace.calendar.personal')}</div>
            <div className="sidebar-row" style={{ color: 'var(--text)' }}><span className="label-dot" style={{ color: '#10b981' }} />{t('workspace.calendar.work')}</div>
          </div>
          <button className="btn calendar-back-button" onClick={() => setView('mail')}>{t('workspace.calendar.backToMail')}</button>
        </aside>
        <div className="calendar-main">
          {mode === 'week' || mode === 'day' ? <div className="calendar-time-view">
            <div className="calendar-day-head-row" style={{ '--days': visibleDays.length } as React.CSSProperties}>
              <div className="calendar-gmt-label">GMT+8</div>
              <div className="calendar-day-heads">
                {visibleDays.map(day => <button key={day.toISOString()}
                  className={cn('calendar-day-head', isToday(day) && 'today', isSameDay(day, month) && 'selected')}
                  onClick={() => setMonth(day)}>
                  <span>{day.toLocaleDateString(locale, { weekday: 'short' })}</span>
                  <b>{format(day, 'd')}</b>
                </button>)}
              </div>
            </div>
            <div className="calendar-allday-row">
              <div className="calendar-allday-label">{t('workspace.calendar.allDay')}</div>
              <div className="calendar-allday-track" style={{
                height: `${Math.max(1, spanning.lanes) * 30 + 8}px`
              }}>
                {spanning.items.map(({ event, start, end, lane }) => <button key={event.id}
                  className={cn('calendar-span-event', isMultiDayEvent(event) && 'multi-day')}
                  style={{
                    '--event-color': event.color,
                    left: `${start / visibleDays.length * 100}%`,
                    width: `${(end - start + 1) / visibleDays.length * 100}%`,
                    top: `${lane * 30 + 4}px`
                  } as React.CSSProperties}
                  title={`${event.title} · ${eventRangeLabel(event, t('workspace.calendar.allDay'))}`}
                  onClick={() => setEditing(event)}>
                  <b>{event.title}</b>
                  <span>{isMultiDayEvent(event) ? `${t('workspace.calendar.multiDay')} · ` : ''}{eventRangeLabel(event, t('workspace.calendar.allDay'))}</span>
                </button>)}
              </div>
            </div>
            <div className="calendar-time-scroll" ref={timeScrollRef}>
              <div className="calendar-time-grid" style={{ '--days': visibleDays.length } as React.CSSProperties}>
                <div className="calendar-time-gutter">
                  {HOURS.map(hour => <span key={hour} style={{ top: `${hour * HOUR_HEIGHT}px` }}>{format(new Date(2026, 0, 1, hour), 'HH:mm')}</span>)}
                </div>
                <div className="calendar-day-columns">
                  {visibleDays.map(day => {
                    const timed = layoutTimedEvents(events, day)
                    return <div key={day.toISOString()} className={cn('calendar-day-column', isToday(day) && 'today')}
                      data-date={format(day, 'yyyy-MM-dd')}>
                      {isToday(day) && <div className="calendar-now-line" style={{ top: `${nowOffset}px` }}><i/></div>}
                      {timed.map(({ event, lane, total }) => {
                        const dayStart = startOfDay(day).getTime()
                        const startMinutes = Math.max(0, Math.min(1440, (event.start - dayStart) / 60000))
                        const endMinutes = Math.max(startMinutes + 15, Math.min(1440, (eventDisplayEnd(event).getTime() - dayStart) / 60000))
                        const top = startMinutes / 60 * HOUR_HEIGHT
                        const height = Math.max(28, (endMinutes - startMinutes) / 60 * HOUR_HEIGHT)
                        return <button key={`${event.id}-${day.toISOString()}`}
                          className="calendar-time-event"
                          style={{
                            '--event-color': event.color,
                            top: `${top}px`,
                            height: `${height}px`,
                            left: `calc(${lane * 100 / total}% + 2px)`,
                            width: `calc(${100 / total}% - 4px)`
                          } as React.CSSProperties}
                          title={`${event.title} · ${eventRangeLabel(event, t('workspace.calendar.allDay'))}`}
                          onClick={() => setEditing(event)}>
                          <b>{event.title}</b>
                          <small>{format(new Date(event.start), 'HH:mm')} - {format(eventDisplayEnd(event), 'HH:mm')}</small>
                        </button>
                      })}
                    </div>
                  })}
                </div>
              </div>
            </div>
          </div> : mode === 'month' ? <div className="calendar-month-view">
            <div className="calendar-dow-row">{weekdayLabels.map(day => <div className="calendar-dow" key={day}>{day}</div>)}</div>
            <div className="calendar-month-grid">
              {monthWeeks.map((days, rowIndex) => {
                const spans = layoutMonthSpans(events, days)
                return <div key={`${rowIndex}-${days[0].toISOString()}`} className="calendar-month-week"
                  style={{ '--span-lanes': spans.lanes } as React.CSSProperties}>
                  {days.map(day => {
                    const singles = eventsFor(day).filter(event => event.allDay || !isMultiDayEvent(event))
                    const visibleLimit = Math.max(1, 3 - spans.lanes)
                    return <div key={day.toISOString()}
                      data-date={format(day, 'yyyy-MM-dd')}
                      className={cn('calendar-cell', !isSameMonth(day, month) && 'other', isToday(day) && 'today')}
                      onDoubleClick={() => openNewEvent(day)}>
                      <div className="calendar-day">{day.toLocaleDateString(locale, { day: 'numeric' })}</div>
                      <div className="calendar-cell-events">
                        {singles.slice(0, visibleLimit).map(event => (
                          <div key={event.id}
                            className="calendar-chip"
                            style={{ background: event.color }}
                            title={`${event.title} · ${eventRangeLabel(event, t('workspace.calendar.allDay'))}`}
                            onClick={click => { click.stopPropagation(); setEditing(event) }}>
                            <span className="calendar-chip-meta">
                              {event.allDay ? t('workspace.calendar.allDay') : format(new Date(event.start), 'HH:mm')}
                            </span>
                            <span className="calendar-chip-title">{event.title}</span>
                          </div>
                        ))}
                        {singles.length > visibleLimit ? <span className="calendar-more-events">+{singles.length - visibleLimit}</span> : null}
                      </div>
                    </div>
                  })}
                  {spans.items.length ? <div className="calendar-month-spans">
                    {spans.items.map(({ event, start, end, lane, continuesBefore, continuesAfter }) => (
                      <button key={event.id}
                        className={cn('calendar-month-span', isMultiDayEvent(event) && 'multi-day',
                          continuesBefore && 'continued-left', continuesAfter && 'continued-right')}
                        style={{
                          '--event-color': event.color,
                          left: `calc(${start / 7 * 100}% + ${continuesBefore ? 0 : 2}px)`,
                          width: `calc(${(end - start + 1) / 7 * 100}% - ${continuesBefore ? 0 : 2}px - ${continuesAfter ? 0 : 2}px)`,
                          top: `${lane * 21}px`
                        } as React.CSSProperties}
                        title={`${event.title} · ${eventRangeLabel(event, t('workspace.calendar.allDay'))}`}
                        onClick={() => setEditing(event)}>
                        <span className="calendar-span-kind">{isMultiDayEvent(event) ? t('workspace.calendar.multiDay') : t('workspace.calendar.allDay')}</span>
                        <b>{event.title}</b>
                        <small>{eventRangeLabel(event, t('workspace.calendar.allDay'))}</small>
                      </button>
                    ))}
                  </div> : null}
                </div>
              })}
            </div>
          </div> : <div className="calendar-agenda">
            {agendaDays.length ? agendaDays.map(day => <div className="calendar-agenda-day" key={day.toISOString()}>
              <h3>{day.toLocaleDateString(locale, { month: 'long', day: 'numeric', weekday: 'short' })}</h3>
              {eventsFor(day).sort((a, b) => a.start - b.start).map(event => <button key={event.id}
                className={cn('calendar-agenda-event', isMultiDayEvent(event) && 'multi-day')}
                title={eventRangeLabel(event, t('workspace.calendar.allDay'))} onClick={() => setEditing(event)}>
                <time>{isMultiDayEvent(event) ? t('workspace.calendar.multiDay') : event.allDay ? t('workspace.calendar.allDay') : `${format(new Date(event.start), 'HH:mm')} - ${format(eventDisplayEnd(event), 'HH:mm')}`}</time>
                <i className="label-dot" style={{ color: event.color }} /><b>{event.title}</b>
                {event.invitationMessageId ? <Mail size={12} className="faint" /> : null}
              </button>)}
            </div>) : <div className="today-empty"><CalendarDays size={26}/><b>{t('workspace.calendar.noAgenda')}</b></div>}
          </div>}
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
  const invalidRange = !Number.isFinite(draft.start) || !Number.isFinite(draft.end) || draft.end <= draft.start
  const crossDay = !invalidRange && isMultiDayEvent(draft)
  const rangeLabel = invalidRange ? '' : eventRangeLabel(draft, t('workspace.calendar.allDay'))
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
            <input className="input" value={draft.title} onChange={value => setDraft({ ...draft, title: value.target.value })} autoFocus />
          </div>
          <div className="row">
            <div className="field">
              <label>{t('workspace.calendar.event.start')}</label>
              <DateField className="input" type="datetime-local" value={format(new Date(draft.start), "yyyy-MM-dd'T'HH:mm")}
                onValue={nextValue => {
                  const next = new Date(nextValue).getTime()
                  if (Number.isFinite(next)) setDraft({ ...draft, start: next })
                }} />
            </div>
            <div className="field">
              <label>{t('workspace.calendar.event.end')}</label>
              <DateField className="input" type="datetime-local" value={format(new Date(draft.end), "yyyy-MM-dd'T'HH:mm")}
                onValue={nextValue => {
                  const next = new Date(nextValue).getTime()
                  if (Number.isFinite(next)) setDraft({ ...draft, end: next })
                }} />
            </div>
          </div>
          {invalidRange ? <p className="calendar-editor-warning error">{t('workspace.calendar.event.endBeforeStart')}</p>
            : crossDay ? <div className="calendar-cross-day-hint"><CalendarDays size={14}/><span>{t('workspace.calendar.event.crossDayHint', { range: rangeLabel })}</span></div>
              : null}
          <div className="field">
            <label>{t('workspace.calendar.event.location')}</label>
            <div style={{ position: 'relative' }}>
              <MapPin size={14} className="faint" style={{ position: 'absolute', left: 10, top: 11 }} />
              <input className="input" value={draft.location ?? ''} onChange={value => setDraft({ ...draft, location: value.target.value })} style={{ paddingLeft: 30 }} />
            </div>
          </div>
          <div className="field">
            <label>{t('workspace.calendar.event.notes')}</label>
            <textarea className="textarea" value={draft.notes ?? ''} onChange={value => setDraft({ ...draft, notes: value.target.value })} />
          </div>
        </div>
        <div className="modal-foot">
          {draft.invitationMessageId ? <button className="btn" onClick={() => {
            const state = useApp.getState()
            state.setView('mail')
            void state.openMessage(draft.invitationMessageId!)
            onClose()
          }}><Mail size={14}/>{t('workspace.calendar.openOriginal')}</button> : null}
          {!isNew ? <button className="btn danger" onClick={() => onDelete(draft)}><Trash2 size={14} /> {t('workspace.calendar.event.delete')}</button> : null}
          <span className="spacer" />
          <button className="btn" onClick={onClose}>{t('workspace.common.cancel')}</button>
          <button className="btn primary" disabled={invalidRange} onClick={() => onSave({ ...draft, title: draft.title || t('workspace.calendar.event.unnamed') })}>{t('workspace.calendar.event.save')}</button>
        </div>
      </div>
    </div>
  )
}
