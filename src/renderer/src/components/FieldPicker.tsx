import { useId, useRef, useState, type InputHTMLAttributes } from 'react'
import { useTranslation } from 'react-i18next'
import { addDays, addMonths, format, startOfMonth, startOfWeek } from 'date-fns'
import { CalendarDays, ChevronLeft, ChevronRight, Clock } from 'lucide-react'

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & {
  value: string
  onValue: (value: string) => void
}

const digits = (value: number) => String(value).padStart(2, '0')

export function DateField({ onValue, value, type, ...props }: FieldProps) {
  const { t, i18n } = useTranslation()
  const id = useId()
  const popup = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [month, setMonth] = useState(new Date())
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const first = startOfWeek(startOfMonth(month), { weekStartsOn: 1 })
  const dayLabel = new Intl.DateTimeFormat(i18n.language, { weekday: 'short' })
  const showDate = type !== 'time'
  const showTime = type !== 'date'
  const nextValue = type === 'date' ? date : type === 'time' ? time : date + 'T' + time

  function open() {
    const now = new Date()
    const start = showDate && value ? new Date(value.slice(0, 10) + 'T12:00') : now
    setMonth(start)
    setDate(format(start, 'yyyy-MM-dd'))
    setTime(value && showTime ? value.slice(-5) : format(now, 'HH:mm'))
  }

  return <span className="date-field">
    <input {...props} type={type} value={value} onChange={event => onValue(event.target.value)}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' && event.altKey) {
          event.preventDefault()
          trigger.current?.click()
        }
      }} />
    <button type="button" className="date-open" ref={trigger} popoverTarget={id} disabled={props.disabled}
      title={props['aria-label'] || t('work.chooseTime')} onClick={open}>
      {showDate ? <CalendarDays size={15}/> : <Clock size={15}/>}
    </button>
    <div ref={popup} id={id} popover="auto" className="field-popup" onClick={event => event.stopPropagation()}>
      {showDate && <>
        <div className="field-month">
          <button type="button" aria-label={t('workspace.calendar.prevMonth')} onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={15}/></button>
          <b>{month.toLocaleString(i18n.language, { year: 'numeric', month: 'long' })}</b>
          <button type="button" aria-label={t('workspace.calendar.nextMonth')} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={15}/></button>
        </div>
        <div className="field-days">
          {Array.from({ length: 7 }, (_, index) => <small key={index}>{dayLabel.format(addDays(first, index))}</small>)}
          {Array.from({ length: 42 }, (_, index) => {
            const day = addDays(first, index)
            const key = format(day, 'yyyy-MM-dd')
            return <button type="button" key={key} aria-label={key} aria-pressed={key === date}
              className={day.getMonth() === month.getMonth() ? '' : 'faint'}
              disabled={!!props.min && key < String(props.min).slice(0, 10)}
              onClick={() => setDate(key)}>{day.getDate()}</button>
          })}
        </div>
      </>}
      <div className="field-month">
        {showTime && <div className="field-time">
          <select aria-label={t('workspace.calendar.hour')} value={time.slice(0, 2)} onChange={event => setTime(event.target.value + time.slice(2))}>
            {Array.from({ length: 24 }, (_, index) => <option key={index}>{digits(index)}</option>)}
          </select>
          <span>:</span>
          <select aria-label={t('workspace.calendar.minute')} value={time.slice(3)} onChange={event => setTime(time.slice(0, 3) + event.target.value)}>
            {Array.from({ length: 60 }, (_, index) => <option key={index}>{digits(index)}</option>)}
          </select>
        </div>}
        <button type="button" className="btn primary" disabled={!!props.min && nextValue < String(props.min)}
          onClick={() => { onValue(nextValue); popup.current?.hidePopover() }}>{t('common.prompt.ok')}</button>
      </div>
    </div>
  </span>
}

const colors = ['#4b6bfb', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#64748b']

export function LabelColor({ id }: { id: string }) {
  const [color, setColor] = useState(colors[0])
  const [text, setText] = useState(color)
  const { t } = useTranslation()
  const popupId = useId()
  return <span className="label-color">
    <input type="hidden" id={id} value={color}/>
    <button type="button" aria-label={t('settings.labels.chooseColor')} popoverTarget={popupId} style={{ background: color }}/>
    <div className="field-popup" id={popupId} popover="auto">
      <div className="color-palette">
        {colors.map(value => <button type="button" key={value} aria-label={value} aria-pressed={value === color}
          style={{ background: value }} onClick={() => { setColor(value); setText(value) }}/>)}
      </div>
      <input type="color" className="label-picker-color" aria-label={t('settings.labels.color')} value={color}
        onChange={e=>{setColor(e.target.value);setText(e.target.value)}}/>
      <input className="input" aria-label="HEX"  value={text} maxLength={7} onBlur={() => setText(color)}
        onChange={event => {
          const next = event.target.value
          setText(next)
          if (/^#[0-9a-f]{6}$/i.test(next)) setColor(next)
        }}/>
    </div>
  </span>
}
