import { colorFor, cn, initials } from '../utils'

const avatarColors = ['#398b53', '#ab4542', '#6e429e', '#3c63a9', '#477e8d', '#9e6631', '#5c8541', '#41689c', '#ab445e']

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
  const tint = color ?? colorFor(email || name, avatarColors)
  return (
    <div
      className={cn('avatar', size === 'small' && 'small')}
      style={{ background: tint, color: '#fff' }}
      title={name || email}
    >
      {initials(name, email)}
      {unread ? <span className="unread-dot" /> : null}
    </div>
  )
}
