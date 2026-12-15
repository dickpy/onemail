import { useTranslation } from 'react-i18next'
import { Clock3 } from 'lucide-react'
import { useState } from 'react'
import { promiseText } from '../../../shared/mailTasks'
import { WhenPicker } from './WhenPicker'

export function FollowUpOptions({
  days,
  setDays,
  at,
  setAt,
  keep,
  setKeep,
  body
}: {
  days: number
  setDays: (value: number) => void
  at?: number
  setAt: (value?: number) => void
  keep: boolean
  setKeep: (value: boolean) => void
  body: string
}) {
  const { t } = useTranslation()
  const promise = promiseText(body)
  const [open, setOpen] = useState(false)
  return (
    <div className="follow-up-options">
      <label style={{ position: 'relative' }}>
        <Clock3 size={15} />
        {t('compose.send.follow')}
        <select value={at ? `at:${at}` : String(days)} onChange={(event) => {
          if (event.target.value === 'pick') { setOpen(true); return }
          setOpen(false)
          setAt(undefined)
          setDays(Number(event.target.value))
        }}>
          <option value={0}>{t('compose.send.noReminder')}</option>
          {[1, 2, 3, 7, 14].map((value) => (
            <option key={value} value={value}>
              {t('compose.send.followDays', { count: value })}
            </option>
          ))}
          {at ? <option value={`at:${at}`}>{new Date(at).toLocaleString()}</option> : null}
          <option value="pick">{t('common.when.pickCustom')}…</option>
        </select>
        {open ? <div style={{ position: 'absolute', bottom: '100%', left: 0, zIndex: 30 }}>
          <WhenPicker kind="remind" onPick={value => { setAt(value); setDays(0); setOpen(false) }} />
        </div> : null}
      </label>
      <label>
        <input type="checkbox" checked={keep} onChange={(event) => setKeep(event.target.checked)} />
        {promise ? t('compose.send.promised', { promise }) : t('compose.send.keepTask')}
      </label>
    </div>
  )
}
