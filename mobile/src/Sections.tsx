import { useState } from 'react'
import {
  CalendarDays,
  ChevronRight,
  Circle,
  CircleCheck,
  Flag,
  Inbox,
  Mail,
  Paperclip,
  PenLine,
  Plus,
  Star,
  Trash2,
  Zap,
} from 'lucide-react'
import { day, testRule, type Rule, type Letter, type Task } from './data'
const unique = () => Date.now().toString(36) + Math.random().toString(36).slice(2)
function Segments({
  values,
  active,
  select,
}: {
  values: string[]
  active: number
  select: (i: number) => void
}) {
  return (
    <div className="segments">
      {values.map((v, i) => (
        <button key={v} aria-pressed={active === i} onClick={() => select(i)}>
          {v}
        </button>
      ))}
    </div>
  )
}
function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <Inbox />
      {text}
    </div>
  )
}
type Items<T> = {
  items: T[]
  edit: (t: T) => void
  remove: (t: T) => void
  save: (list: T[]) => void
  mails: Letter[]
}
export function Tasks({
  items,
  edit,
  remove,
  toggle,
  tab,
  set,
  mails,
  view,
}: Omit<Items<Task>, 'save'> & {
  tab: number
  set: (n: number) => void
  toggle: (t: Task) => void
  view: (m: Letter) => void
}) {
  const today = day()
  const done = items.filter((t) => t.done).length
  const list = items.filter((t) => (tab === 2 ? t.done : !t.done && (tab === 0 || (t.due && t.due <= today))))
  const late = items.filter((t) => !t.done && t.due && t.due < today).length
  list.sort((a, b) => {
    const dueA = a.due && a.due <= today,
      dueB = b.due && b.due <= today
    if (dueA || dueB)
      return (a.due || '9999').localeCompare(b.due || '9999') || Number(!!b.priority) - Number(!!a.priority)
    return Number(!!b.priority) - Number(!!a.priority) || (a.due || '9999').localeCompare(b.due || '9999')
  })
  const progress = done / Math.max(1, items.length)
  return (
    <>
      <section className="progress-block">
        <div>
          <b>{new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}</b>
          <p>
            {items.length && done === items.length
              ? '今天的清单已完成'
              : (late
                  ? late + ' 件逾期 · '
                  : items.filter((t) => t.priority && !t.done).length + ' 件重要事项 · ') +
                items.filter((t) => t.due === today && !t.done).length +
                ' 件今天到期'}
          </p>
        </div>
        <div
          className="ring"
          aria-label={'已完成 ' + done + ' 件'}
          style={{ background: 'conic-gradient(var(--blue) ' + progress * 360 + 'deg, #ffffffcc 0)' }}
        >
          <b>
            {done}/{items.length}
          </b>
        </div>
      </section>
      <Segments values={['待处理', '今天及逾期', '已完成']} active={tab} select={set} />
      {list.map((t) => {
        const m = mails.find((m) => m.id === t.source)
        return (
          <div className={'todo-item ' + (t.done ? 'complete' : '')} key={t.id}>
            <button aria-label={t.done ? '重新打开' : '完成待办'} onClick={() => toggle(t)}>
              {t.done ? <CircleCheck className="checked" /> : <Circle />}
            </button>
            <div>
              <button className="todo-name" onClick={() => edit(t)}>
                {t.priority && <Flag />}
                {t.title}
              </button>
              <div className="subline">
                {t.due && (
                  <small className={t.due < today && !t.done ? 'late' : ''}>
                    <CalendarDays />
                    {!t.done && t.due < today
                      ? '已逾期 · ' + t.due
                      : t.due === today
                        ? '今天'
                        : t.due === day(1)
                          ? '明天'
                          : t.due.slice(5).replace('-', '月') + '日'}
                  </small>
                )}
                {m && (
                  <button onClick={() => view(m)}>
                    <Mail />
                    {m.name}
                    <ChevronRight />
                  </button>
                )}
              </div>
            </div>
            <button aria-label="删除待办" onClick={() => remove(t)}>
              <Trash2 />
            </button>
          </div>
        )
      })}
      {!list.length && <Empty text={['暂无待办', '今天没有到期的待办', '还没有已完成的待办'][tab]} />}
    </>
  )
}
export function TaskEditor({ item, save }: { item: Task; save: (t: Task) => void }) {
  const [draft, set] = useState(item)
  return (
    <form
      className="editor"
      data-dirty={
        draft.title !== item.title ||
        (draft.due || '') !== (item.due || '') ||
        !!draft.priority !== !!item.priority
      }
      onSubmit={(e) => {
        e.preventDefault()
        if (!draft.title.trim()) return
        save({ ...draft, title: draft.title.trim(), id: draft.id || unique() })
      }}
    >
      <label>
        事项
        <input
          autoFocus
          required
          placeholder="待办内容"
          pattern=".*\S.*"
          title="请输入待办内容"
          value={draft.title}
          onChange={(e) => set({ ...draft, title: e.target.value })}
        />
      </label>
      <label>
        截止日期
        <input type="date" value={draft.due || ''} onChange={(e) => set({ ...draft, due: e.target.value })} />
      </label>
      <div className="shortcuts">
        {['今天', '明天', '不设期限'].map((s, i) => (
          <button key={s} type="button" onClick={() => set({ ...draft, due: i === 2 ? '' : day(i) })}>
            {s}
          </button>
        ))}
      </div>
      <div className="row">
        <Flag />
        <span>标为重要</span>
        <button
          type="button"
          role="switch"
          aria-label="标为重要"
          aria-checked={!!draft.priority}
          onClick={() => set({ ...draft, priority: !draft.priority })}
        />
      </div>
      <button className="primary" disabled={!draft.title.trim()}>
        保存
      </button>
    </form>
  )
}
const actions = ['添加到待办', '标为星标', '待办和星标']
const keys = ['todo', 'star', 'both'] as const
const fields = { all: '主题或发件人', name: '发件人', subject: '主题' }
export function Rules({ items, edit, save, remove, mails, apply }: Items<Rule> & { apply: () => void }) {
  function create(word = '', action: Rule['action'] = 'todo') {
    edit({ id: '', word, action, enabled: true })
  }
  return (
    <>
      <h4>同步新邮件时执行 · {items.filter((r) => r.enabled).length} 条已开启</h4>
      {items.map((r) => (
        <section className="rule" key={r.id}>
          <div className="row">
            <button className="rule-main" onClick={() => edit(r)}>
              <span className="glyph">
                <Zap />
              </span>
              <span>
                {fields[r.field || 'all']}包含「{r.word}」{r.attachments ? '且有附件' : ''}
                <small>{actions[keys.indexOf(r.action)]}</small>
              </span>
            </button>
            <button
              aria-label="启用规则"
              role="switch"
              aria-checked={r.enabled}
              onClick={() => save(items.map((x) => (x === r ? { ...x, enabled: !x.enabled } : x)))}
            />
          </div>
          <div className="rule-foot">
            <small>当前匹配 {mails.filter((m) => testRule(r, m)).length} 封</small>
            <i />
            <button onClick={() => edit(r)}>
              <PenLine />
              编辑
            </button>
            <button aria-label="删除规则" onClick={() => remove(r)}>
              <Trash2 />
            </button>
          </div>
        </section>
      ))}
      {!!items.length && (
        <button className="secondary" disabled={!items.some((r) => r.enabled)} onClick={apply}>
          对现有邮件执行
        </button>
      )}
      <h4>从常用场景开始</h4>
      <button className="row" onClick={() => create('会议')}>
        <CalendarDays />
        <span>会议邀请转待办</span>
        <Plus />
      </button>
      <button className="row" onClick={() => create('合同', 'star')}>
        <Star />
        <span>给合同邮件加星</span>
        <Plus />
      </button>
    </>
  )
}
export function RuleEditor({ item, mails, save }: { item: Rule; mails: Letter[]; save: (r: Rule) => void }) {
  const [draft, set] = useState(item)
  const hits = mails.filter((m) => testRule(draft, m))
  return (
    <form
      className="editor"
      data-dirty={
        draft.word !== item.word ||
        draft.enabled !== item.enabled ||
        draft.action !== item.action ||
        (draft.field || 'all') !== (item.field || 'all') ||
        !!draft.attachments !== !!item.attachments
      }
      onSubmit={(e) => {
        e.preventDefault()
        if (!draft.word.trim()) return
        save({ ...draft, id: draft.id || unique(), word: draft.word.trim() })
      }}
    >
      <label>
        当新邮件满足
        <select
          value={draft.field || 'all'}
          onChange={(e) => set({ ...draft, field: e.target.value as Rule['field'] })}
        >
          {Object.entries(fields).map(([k, name]) => (
            <option value={k} key={k}>
              {name}包含
            </option>
          ))}
        </select>
      </label>
      <input
        autoFocus
        required
        placeholder="发件人或主题包含…"
        pattern=".*\S.*"
        title="请输入匹配关键词"
        value={draft.word}
        onChange={(e) => set({ ...draft, word: e.target.value })}
      />
      <div className="row">
        <Paperclip />
        <span>仅匹配有附件的邮件</span>
        <button
          type="button"
          role="switch"
          aria-label="仅匹配有附件的邮件"
          aria-checked={!!draft.attachments}
          onClick={() => set({ ...draft, attachments: !draft.attachments })}
        />
      </div>
      <label>
        自动执行
        <select
          value={draft.action}
          onChange={(e) => set({ ...draft, action: e.target.value as Rule['action'] })}
        >
          {keys.map((k, i) => (
            <option value={k} key={k}>
              {actions[i]}
            </option>
          ))}
        </select>
      </label>
      <section className="matches">
        <b>匹配预览 · {hits.length} 封</b>
        {hits.slice(0, 3).map((m) => (
          <small key={m.id}>
            {m.name}　{m.subject}
          </small>
        ))}
        <small>保存后只对新邮件生效，可手动处理现有邮件。</small>
      </section>
      <button className="primary" disabled={!draft.word.trim()}>
        保存
      </button>
    </form>
  )
}
