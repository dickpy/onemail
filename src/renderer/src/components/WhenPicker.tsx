import { DateField } from './FieldPicker'
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { format } from 'date-fns'

export function whenPresets(kind: 'snooze' | 'remind' | 'send', now = new Date()) {
  const result: { key: string; at: number }[] = []
  const add = (key: string, date: Date) => { if (date.getTime() > now.getTime()) result.push({ key, at: date.getTime() }) }
  if (kind === 'snooze') {
    if (now.getHours() < 17) {
      const at = new Date(now); at.setHours(17, 0, 0, 0); add('laterToday', at)
    }
    const tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(9, 0, 0, 0); add('tomorrow', tomorrow)
    const weekend = new Date(now); const daysToSaturday = (6 - weekend.getDay() + 7) % 7 || 7
    weekend.setDate(weekend.getDate() + daysToSaturday); weekend.setHours(9, 0, 0, 0); add('weekend', weekend)
    const week = new Date(now); const daysToMonday = (8 - week.getDay()) % 7 || 7
    week.setDate(week.getDate() + daysToMonday); week.setHours(9, 0, 0, 0); add('nextWeek', week)
  } else if (kind === 'send') {
    const morning = new Date(now); morning.setDate(morning.getDate() + 1); morning.setHours(9, 0, 0, 0); add('tomorrowMorning', morning)
    const afternoon = new Date(now); afternoon.setDate(afternoon.getDate() + 1); afternoon.setHours(14, 0, 0, 0); add('tomorrowAfternoon', afternoon)
    const monday = new Date(now); const daysToMonday = (8 - monday.getDay()) % 7 || 7
    monday.setDate(monday.getDate() + daysToMonday); monday.setHours(9, 0, 0, 0); add('mondayMorning', monday)
  } else {
    const tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(9, 0, 0, 0); add('tomorrow', tomorrow)
    const threeDays = new Date(now); threeDays.setDate(threeDays.getDate() + 3); threeDays.setHours(9, 0, 0, 0); add('threeDays', threeDays)
    const week = new Date(now); week.setDate(week.getDate() + 7); week.setHours(9, 0, 0, 0); add('nextWeek', week)
  }
  return result
}

export function WhenPicker({ kind, onPick }: { kind: 'snooze' | 'remind' | 'send'; onPick: (at: number) => void }) {
  const { t } = useTranslation()
  const [custom, setCustom] = useState('')
  const presets = whenPresets(kind)
  return <div className="picker-popover when-picker" onClick={event => event.stopPropagation()}>
    <div className="picker-title">{t(`common.when.${kind}Title`)}</div>
    <div className="picker-grid">
      {presets.map(preset => <button key={preset.key} onClick={() => onPick(preset.at)}>
        <b>{t(`common.when.${preset.key}`)}</b><br/><small>{format(new Date(preset.at), 'MMM d HH:mm')}</small>
      </button>)}
    </div>
    <DateField type="datetime-local" value={custom} min={format(new Date(), "yyyy-MM-dd'T'HH:mm")} onValue={nextValue => setCustom(nextValue)} />
    <div className="picker-grid" style={{ marginTop: 5 }}>
      <button disabled={!custom || Date.parse(custom) <= Date.now()} onClick={() => onPick(Date.parse(custom))}>{t('common.when.pickCustom')} →</button>
    </div>
  </div>
}
