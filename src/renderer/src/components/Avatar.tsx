import { colorFor, cn, initials } from '../utils'

export function Avatar({
  name,
  email,
  color,
  size = 'normal',
  unread
}: {
  name: string
  email?: string
  color?: string
  size?: 'normal' | 'small'
  unread?: boolean
}) {
  return (
    <div
      className={cn('avatar', size === 'small' && 'small')}
      style={{ background: color ?? colorFor(email || name) }}
      title={name || email}
    >
      {initials(name, email)}
      {unread ? <span className="unread-dot" /> : null}
    </div>
  )
}
