import { useTranslation } from 'react-i18next'
import { Clock3 } from 'lucide-react'
import { promiseText } from '../../../shared/mailTasks'

export function FollowUpOptions({
  days,
  setDays,
  keep,
  setKeep,
  body
}: {
  days: number
  setDays: (value: number) => void
  keep: boolean
  setKeep: (value: boolean) => void
  body: string
}) {
  const { t } = useTranslation()
  const promise = promiseText(body)
  return (
    <div className="follow-up-options">
      <label>
        <Clock3 size={15} />
        {t('compose.send.follow')}
        <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
          <option value={0}>{t('compose.send.noReminder')}</option>
          {[1, 2, 3, 7, 14].map((value) => (
            <option key={value} value={value}>
              {t('compose.send.followDays', { count: value })}
            </option>
          ))}
        </select>
      </label>
      <label>
        <input type="checkbox" checked={keep} onChange={(event) => setKeep(event.target.checked)} />
        {promise ? t('compose.send.promised', { promise }) : t('compose.send.keepTask')}
      </label>
    </div>
  )
}
