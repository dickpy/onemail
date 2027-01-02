import { useState, type ReactNode } from 'react'
import {
  Star,
  Mail,
  MailOpen,
  Check,
  Pin,
  PinOff,
  Ellipsis,
  CircleCheck,
  Square,
  ListChecks,
  Paperclip,
  Search,
  PenLine,
  Trash2,
  ChevronRight,
  Reply,
  Settings2,
  CornerDownLeft,
  Clock3,
  ContactRound,
} from 'lucide-react'
import { Brand } from './Brands'
import { Avatar } from './Mail'
import { examples, DEMO, when, type Letter, type FileItem } from './data'

export const gestures = {
  todo: '待办',
  read: '已读 / 未读',
  pin: '置顶',
  star: '星标',
  ask: '问小邮',
  later: '稍后处理',
}
export type Quick = keyof typeof gestures
export type Pair = [Quick, Quick]
export type Command = Quick | 'more' | 'select' | 'sender' | 'reply' | 'vip'
type Action = { label: string; icon: ReactNode; color: string; run: () => void }
type Control = { revealed: string; reveal: (id: string) => void }
type MessageActions = {
  vip?: boolean
  due?: boolean
  message: Letter
  pinned: boolean
  exists: boolean
  act: (cmd: Command) => void
}

function SwipeRow({
  id,
  letter,
  actions,
  children,
  disabled,
  control,
}: {
  id: string
  letter?: string
  actions: Action[]
  children: ReactNode
  disabled?: boolean
  control: Control
}) {
  if (disabled) return <div className="select-wrap">{children}</div>
  const open = control.revealed === id
  return (
    <div
      className={'swipe-wrap count-' + actions.length}
      data-swipe={id}
      data-letter={letter}
      data-open={open}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') {
          control.reveal(id)
          e.preventDefault()
        }
        if (e.key === 'ArrowRight') {
          control.reveal('')
          e.preventDefault()
        }
      }}
    >
      <div className="swipe-content">{children}</div>
      <div className="action-rail" aria-hidden={!open} inert={!open}>
        {actions.map((a) => (
          <button
            key={a.label}
            className={'quick ' + a.color}
            onClick={() => {
              control.reveal('')
              a.run()
            }}
          >
            {a.icon}
            {a.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function actionsFor({
  message: m,
  vip,
  due,
  pinned,
  exists,
  act,
}: Omit<MessageActions, 'message'> & { message: Pick<Letter, 'star' | 'unread'> }): Record<Command, Action> {
  return {
    later: {
      label: due ? '处理完成' : '稍后处理',
      icon: <Clock3 />,
      color: 'honey',
      run: () => act('later'),
    },
    vip: {
      label: vip ? '取消重要联系人' : '设为重要联系人',
      icon: <ContactRound />,
      color: 'vip',
      run: () => act('vip'),
    },
    more: { label: '更多', icon: <Ellipsis />, color: 'slate', run: () => act('more') },
    todo: {
      label: exists ? '看待办' : '转待办',
      icon: <CircleCheck />,
      color: 'mint',
      run: () => act('todo'),
    },
    read: {
      label: m.unread ? '设已读' : '设未读',
      icon: m.unread ? <MailOpen /> : <Mail />,
      color: 'azure',
      run: () => act('read'),
    },
    pin: {
      label: pinned ? '取消置顶' : '置顶',
      icon: pinned ? <PinOff /> : <Pin />,
      color: 'violet',
      run: () => act('pin'),
    },
    star: {
      label: m.star ? '取消星标' : '星标',
      icon: <Star className={m.star ? 'gold' : ''} />,
      color: 'honey',
      run: () => act('star'),
    },
    ask: { label: '问小邮', icon: <img src="/xiaoyou.png" alt="" />, color: 'sky', run: () => act('ask') },
    select: { label: '多选', icon: <ListChecks />, color: 'slate', run: () => act('select') },
    sender: { label: '查找此人的邮件', icon: <Search />, color: 'slate', run: () => act('sender') },
    reply: { label: '回复', icon: <Reply />, color: 'azure', run: () => act('reply') },
  }
}
export function MessageMenu(props: MessageActions & { close: () => void }) {
  const a = actionsFor(props),
    m = props.message
  return (
    <div className="scrim" onClick={props.close}>
      <section
        className="sheet message-menu"
        role="dialog"
        aria-modal="true"
        aria-label="邮件操作"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-sender">
          <Avatar m={m} />
          <span>
            <b>{m.subject}</b>
            <small>
              {m.name} · {m.email}
            </small>
          </span>
        </div>
        <div className="menu-grid">
          {[a.reply, a.todo, a.star, a.ask].map((item) => (
            <button key={item.label} onClick={item.run}>
              <span className={'quick ' + item.color}>{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>
        {[a.later, a.read, a.pin, a.vip, a.sender, a.select].map((item) => (
          <button key={item.label} className="menu-line" onClick={item.run}>
            {item.icon}
            {item.label}
            <i />
            <ChevronRight />
          </button>
        ))}
        <button className="cancel" onClick={props.close}>
          取消
        </button>
      </section>
    </div>
  )
}

type RowProps = MessageActions & {
  compact: boolean
  hidden: boolean
  highlight?: string
  control: Control
  pair: Pair
  multi: boolean
  checked: boolean
  view: () => void
  attach: (f: FileItem) => void
}
function Mark({ text, term }: { text: string; term?: string }) {
  const q = term?.trim()
  if (!q) return <>{text}</>
  const lower = text.toLowerCase()
  const needle = q.toLowerCase()
  if (!needle || !lower.includes(needle)) return <>{text}</>
  const parts: ReactNode[] = []
  let at = 0
  let found = lower.indexOf(needle)
  while (found >= 0) {
    if (found > at) parts.push(text.slice(at, found))
    parts.push(<mark key={found}>{text.slice(found, found + needle.length)}</mark>)
    at = found + needle.length
    found = lower.indexOf(needle, at)
  }
  if (at < text.length) parts.push(text.slice(at))
  return <>{parts}</>
}
export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="mail-skeleton" role="status" aria-label="正在同步邮件">
      <span className="sr-only">正在同步邮件…</span>
      {Array.from({ length: rows }, (_, i) => (
        <div className="sk-row" key={i} aria-hidden="true">
          <span className="sk-avatar shimmer" />
          <span className="sk-copy">
            <i className="shimmer w36" />
            <i className="shimmer w78" />
            <i className="shimmer w52" />
          </span>
          <span className="sk-time shimmer" />
        </div>
      ))}
    </div>
  )
}
export function MessageRow(props: RowProps) {
  const { message: m, pinned, multi, checked, pair, control } = props
  const a = actionsFor(props)
  return (
    <SwipeRow
      id={'mail:' + m.id}
      letter={m.id}
      actions={[a.more, a[pair[0]], a[pair[1]]]}
      disabled={multi}
      control={control}
    >
      <div
        className={
          'letter ' + (m.unread ? 'unread ' : '') + (checked ? 'chosen ' : '') + (pinned ? 'pinned' : '')
        }
      >
        <div className="mail-text">
          <button
            className="letter-body"
            aria-pressed={multi ? checked : undefined}
            onClick={props.view}
            onContextMenu={(e) => {
              e.preventDefault()
              if (!multi && e.nativeEvent.button === 2) a.more.run()
            }}
          >
            {multi && <span className="row-check">{checked ? <CircleCheck /> : <Square />}</span>}
            <Avatar m={m} />
            <span className="lines">
              <strong>
                <Mark text={m.name} term={props.highlight} />
                {props.vip && <Star className="vip-tag" />}
                {props.due && <em className="due-tag">到时间了</em>}
                {(props.compact || props.hidden) && m.files.length > 0 && <Paperclip />}
              </strong>
              <span>
                <Mark text={m.subject} term={props.highlight} />
              </span>
              {!props.compact && !props.hidden && (
                <small>
                  <Mark text={m.body?.trim() || m.email} term={props.highlight} />
                </small>
              )}
            </span>
          </button>
          {!props.compact && !props.hidden && !multi && m.files.length > 0 && (
            <button className="file-tag" onClick={() => props.attach(m.files[0])}>
              <Paperclip />
              <span>
                <Mark text={m.files[0].name} term={props.highlight} />
              </span>
              {m.files.length > 1 && <b>+{m.files.length - 1}</b>}
            </button>
          )}
        </div>
        <div className="meta">
          <button
            className="more-time"
            aria-label={'更多操作 ' + m.name}
            disabled={multi}
            onClick={a.more.run}
          >
            {pinned && <Pin />}
            <time>{when(m.date)}</time>
          </button>
          <button disabled={multi} aria-label={m.star ? '取消星标' : '设为星标'} onClick={a.star.run}>
            <Star className={m.star ? 'gold' : ''} />
          </button>
        </div>
      </div>
    </SwipeRow>
  )
}

export function GestureEditor({ pair, save }: { pair: Pair; save: (v: Pair) => void }) {
  const [draft, set] = useState<Pair>(pair)
  const [index, choose] = useState(1)
  const a = actionsFor({
    message: { unread: true, star: false },
    pinned: false,
    exists: false,
    act: () => {},
  })
  return (
    <section className="gestures">
      <p>左滑一封邮件，点按要执行的操作。选择下方位置，再更换快捷功能。</p>
      <div className="rail-preview">
        <div>
          <span />
          <span />
          <span />
        </div>
        <span className="quick slate">
          <Ellipsis />
          更多
        </span>
        {draft.map((k, i) => (
          <button
            key={i}
            className={'quick ' + a[k].color}
            aria-label={i ? '右侧操作' : '中间操作'}
            aria-pressed={index === i}
            onClick={() => choose(i)}
          >
            {a[k].icon}
            {a[k].label}
          </button>
        ))}
      </div>
      <h4>{index ? '右侧操作' : '中间操作'}</h4>
      {(Object.keys(gestures) as Quick[]).map((k) => (
        <button
          className="menu-line"
          key={k}
          aria-pressed={draft[index] === k}
          onClick={() => {
            const next: Pair = [...draft]
            if (next[1 - index] === k) next[1 - index] = next[index]
            next[index] = k
            set(next)
          }}
        >
          <span className={'quick ' + a[k].color}>{a[k].icon}</span>
          {gestures[k]}
          <i />
          {draft[index] === k && <Check className="blue" />}
        </button>
      ))}
      <button className="primary" onClick={() => save(draft)}>
        保存
      </button>
      <button className="reset-pair" onClick={() => set(['todo', 'read'])}>
        恢复默认
      </button>
    </section>
  )
}

export function AccountRow({
  configure,
  email,
  current,
  alias,
  control,
  select,
  rename,
  remove,
}: {
  email: string
  current: boolean
  alias: string
  control: Control
  select: () => void
  configure: () => void
  rename: () => void
  remove: () => void
}) {
  const demo = examples && email === DEMO
  const actions: Action[] = [{ icon: <PenLine />, label: '改备注', color: 'azure', run: rename }]
  if (!demo)
    actions.push(
      { icon: <Settings2 />, label: '设置', color: 'honey', run: configure },
      { icon: <Trash2 />, label: '移除', color: 'red', run: remove },
    )
  const id = 'account:' + email
  return (
    <SwipeRow id={id} actions={actions} control={control}>
      <div className="account-row">
        <button className="account-pick" aria-current={current} onClick={select}>
          <Brand email={email} />
          <span>
            <b>{alias || (demo ? '体验账号' : email.split('@')[0])}</b>
            <small>{demo ? '示例邮件 · 仅模拟发送' : email}</small>
          </span>
          {current && <Check className="blue" />}
        </button>
        <button
          className="account-options"
          aria-label="邮箱操作"
          aria-expanded={control.revealed === id}
          onClick={() => control.reveal(control.revealed === id ? '' : id)}
        >
          <Ellipsis />
        </button>
      </div>
    </SwipeRow>
  )
}

export function RenameAccount({
  account,
  alias,
  save,
}: {
  account: string
  alias: string
  save: (name: string) => void
}) {
  const [value, set] = useState(alias)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save(value.trim())
      }}
    >
      <label>
        {examples && account === DEMO ? '体验账号' : account}
        <input
          autoFocus
          maxLength={24}
          placeholder="例如 工作邮箱"
          value={value}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <p>仅在本机显示。留空保存可恢复原名。</p>
      <button className="primary">
        <CornerDownLeft /> 保存备注
      </button>
    </form>
  )
}
