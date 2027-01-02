import { useEffect, useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Bell,
  CalendarClock,
  Check,
  ChevronRight,
  Circle,
  Clock3,
  ContactRound,
  Inbox,
  Mail,
  Moon,
  Sun,
  Sunrise,
  X,
  type LucideIcon,
} from 'lucide-react'
import { dueLabel, day, when, type Letter, type Task } from './data'
import { Avatar } from './Mail'

export type DisplayPrefs = { compact: boolean; hide: boolean; digest: boolean; autoFold: boolean }
export const defaults: DisplayPrefs = { compact: false, hide: false, digest: true, autoFold: true }
export type Later = Record<string, number>
export function useClock() {
  const [now, tick] = useState(() => Date.now())
  useEffect(() => {
    const update = () => tick(Date.now())
    const timer = setInterval(update, 30000)
    document.addEventListener('visibilitychange', update)
    window.addEventListener('focus', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('focus', update)
    }
  }, [])
  return now
}
export function reason(m: Letter, vip: string[], pins: string[], later: Later, now: number) {
  if (later[m.id] > now) return ''
  if (later[m.id]) return '已到时间'
  if (pins.includes(m.id)) return '已置顶'
  if (m.star) return '星标'
  if (!m.unread) return ''
  if (vip.includes(m.email.toLowerCase())) return '重要联系人'
  const signal = m.subject.match(/确认|截止|审批|评审|紧急|待回复|付款|到期|urgent|action required|deadline/i)
  return signal ? '主题含「' + signal[0] + '」' : ''
}
export function focusData(
  mails: Letter[],
  tasks: Task[],
  vip: string[],
  pins: string[],
  later: Later,
  now: number,
) {
  const waiting = mails.filter((m) => later[m.id] > now).sort((a, b) => later[a.id] - later[b.id])
  const urgent = mails
    .filter((m) => reason(m, vip, pins, later, now))
    .sort((a, b) => Number(!!later[b.id]) - Number(!!later[a.id]))
  const due = tasks
    .filter((t) => !t.done && t.due && t.due <= day())
    .sort((a, b) => a.due!.localeCompare(b.due!) || Number(!!b.priority) - Number(!!a.priority))
  return { urgent, due, waiting, now, reasonFor: (m: Letter) => reason(m, vip, pins, later, now) }
}
type Overview = ReturnType<typeof focusData>
export function Daily({ data, open }: { data: Overview; open: () => void }) {
  const date = new Date(data.now)
  const late = data.due.filter((t) => t.due! < day()).length
  const text = [
    late ? late + ' 件逾期' : '',
    data.urgent.length ? data.urgent.length + ' 封重点' : '',
    data.due.length > late ? data.due.length - late + ' 件今天到期' : '',
  ].filter(Boolean)
  if (data.waiting.length) text.push(data.waiting.length + ' 封稍后')
  return (
    <button className="daily" onClick={open} aria-label="今日简报">
      <span className="date-leaf">
        <small>{'周' + '日一二三四五六'[date.getDay()]}</small>
        <b>{date.getDate()}</b>
      </span>
      <span>
        <b>今日简报</b>
        <small>{text.join(' · ') || '暂无重点来信和到期事项'}</small>
      </span>
      <ArrowUpRight />
    </button>
  )
}

export function Briefing({
  data,
  later,
  view,
  task,
  done,
  resume,
  initial,
  choose,
}: {
  choose: (i: number) => void
  data: Overview
  later: Later
  view: (m: Letter) => void
  task: (t: Task) => void
  done: (t: Task) => void
  resume: (m: Letter) => void
  initial: number
}) {
  const [tab, set] = useState(initial)
  const list = tab === 0 ? data.urgent : data.waiting
  const d = new Date(data.now)
  return (
    <section className="briefing">
      <h2>{d.getMonth() + 1 + ' 月 ' + d.getDate() + ' 日'}</h2>
      <div className="segments">
        {['重点邮件', '到期待办', '稍后处理'].map((s, i) => (
          <button
            key={s}
            aria-pressed={tab === i}
            onClick={() => {
              set(i)
              choose(i)
            }}
          >
            {s}
            <span>{[data.urgent.length, data.due.length, data.waiting.length][i]}</span>
          </button>
        ))}
      </div>
      {tab !== 1
        ? list.map((m) => (
            <div key={m.id} className="brief-row">
              <button className="brief-email" onClick={() => view(m)}>
                <Avatar m={m} />
                <span>
                  <small>
                    {m.name}
                    <time>{when(m.date)}</time>
                  </small>
                  <b>{m.subject}</b>
                  <em>{tab === 2 ? dueLabel(later[m.id]) : data.reasonFor(m)}</em>
                </span>
              </button>
              {later[m.id] ? (
                <button className="link-btn" onClick={() => resume(m)}>
                  {tab === 2 ? '移回' : '完成'}
                </button>
              ) : (
                <ChevronRight />
              )}
            </div>
          ))
        : data.due.map((t) => (
            <div className="brief-row" key={t.id}>
              <button aria-label="完成此待办" className="done-btn" onClick={() => done(t)}>
                <Circle />
              </button>
              <button className="brief-email" onClick={() => task(t)}>
                <span>
                  <b>{t.title}</b>
                  <em>{t.due === day() ? '今天到期' : '已逾期 · ' + t.due}</em>
                </span>
                <ChevronRight />
              </button>
            </div>
          ))}
      {(tab === 1 ? !data.due.length : !list.length) && (
        <div className="empty">
          <Check />
          {['暂时没有重点来信', '今天的到期事项已处理完', '没有延后处理的邮件'][tab]}
        </div>
      )}
      <p>
        {
          [
            '根据已加载邮件的置顶、星标、到期时间、重要联系人和未读主题在本机整理。',
            '包含今天到期和已经逾期的未完成待办。',
            '到时会在本机收件箱优先显示。未开启系统通知。',
          ][tab]
        }
      </p>
    </section>
  )
}
export function LaterSheet({
  m,
  until,
  save,
  close,
}: {
  m: Letter
  until?: number
  save: (t: number) => void
  close: () => void
}) {
  const [custom, set] = useState('')
  const [error, failed] = useState('')
  const now = new Date()
  function next(days: number, hour: number) {
    const value = new Date()
    value.setDate(value.getDate() + days)
    value.setHours(hour, 0, 0, 0)
    return value.getTime()
  }
  const times: [string, LucideIcon, number][] = [
    ['1 小时后', Clock3, now.getTime() + 3600000],
    ...(now.getHours() < 18 ? [['今天傍晚', Moon, next(0, 18)] as [string, LucideIcon, number]] : []),
    ['明天上午', Sunrise, next(1, 9)],
    ['下周一', Sun, next(8 - (now.getDay() || 7), 9)],
  ]
  return (
    <div className="scrim" onClick={close}>
      <section
        role="dialog"
        aria-label="稍后处理"
        className="sheet later-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>稍后处理</h2>
        <p>{m.subject}</p>
        {times.map(([label, Icon, time]) => (
          <button key={label} className="menu-line" onClick={() => save(time)}>
            <Icon />
            {label}
            <i />
            <small>{dueLabel(time)}</small>
          </button>
        ))}
        <label>
          <CalendarClock />
          自定时间
          <input
            aria-label="自定时间"
            type="datetime-local"
            value={custom}
            onChange={(e) => {
              failed('')
              set(e.target.value)
            }}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        {custom && (
          <button
            className="primary"
            onClick={() => {
              const t = new Date(custom).getTime()
              if (t > Date.now()) save(t)
              else failed('请选择未来的时间')
            }}
          >
            确定时间
          </button>
        )}
        {until && (
          <button className="menu-line" onClick={() => save(0)}>
            <Inbox />
            取消延后
            <i />
            <small>{dueLabel(until)}</small>
          </button>
        )}
        <button className="cancel" onClick={close}>
          取消
        </button>
      </section>
    </div>
  )
}

export function ReadingPrefs({
  prefs,
  save,
  vip,
  remove,
}: {
  prefs: DisplayPrefs
  save: (p: DisplayPrefs) => void
  vip: string[]
  remove: (address: string) => void
}) {
  const items: [keyof DisplayPrefs, string, string, ReactNode][] = [
    ['digest', '今日简报', '在收件箱顶部显示重点来信和到期事项', <Sunrise />],
    ['autoFold', '滚动时收起底栏', '上滑时切换为快捷筛选，下滑恢复导航', <Inbox />],
    ['compact', '紧凑列表', '只看发件人和主题，附件用图标表示', <Mail />],
    ['hide', '隐藏摘要和附件名', '列表不展示邮件正文和附件名称', <Bell />],
  ]
  return (
    <>
      <h4>阅读偏好</h4>
      {items.map(([key, label, detail, icon]) => (
        <div className="row pref" key={key}>
          {icon}
          <span>
            {label}
            <small>{detail}</small>
          </span>
          <button
            role="switch"
            aria-label={label}
            aria-checked={prefs[key]}
            onClick={() => save({ ...prefs, [key]: !prefs[key] })}
          />
        </div>
      ))}
      <h4>重要联系人 · {vip.length}</h4>
      {vip.map((a) => (
        <div className="row" key={a}>
          <ContactRound />
          <span>{a}</span>
          <button aria-label={'移除 ' + a} onClick={() => remove(a)}>
            <X />
          </button>
        </div>
      ))}
      <p>左滑邮件，打开「更多」可将发件人设为重要联系人。该账号下来自他们的未读邮件会进入简报。</p>
    </>
  )
}
