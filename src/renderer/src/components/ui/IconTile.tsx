import type { LucideIcon } from 'lucide-react'
import { cn } from '../../utils'

type Tone = 'accent' | 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'neutral'

export function IconTile({
  icon: Icon,
  size = 32,
  iconSize,
  tone = 'accent',
  className
}: {
  icon: LucideIcon
  size?: number
  iconSize?: number
  tone?: Tone
  className?: string
}) {
  return (
    <span
      className={cn('icon-tile', `tone-${tone}`, className)}
      style={{ width: size, height: size, borderRadius: Math.max(8, Math.round(size * 0.3)) }}
      aria-hidden="true"
    >
      <Icon size={iconSize ?? Math.max(15, Math.round(size * 0.52))} />
    </span>
  )
}
