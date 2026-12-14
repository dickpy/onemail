import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '../../utils'
import { IconTile } from '../ui/IconTile'

export function Toggle({ value, onChange, ariaLabel }: { value: boolean; onChange: (value: boolean) => void; ariaLabel?: string }) {
  return <button className={cn('switch', value && 'on')} onClick={() => onChange(!value)} aria-pressed={value} aria-label={ariaLabel} />
}

export function SettingsCard({
  icon,
  title,
  description,
  actions,
  children,
  className,
  tone
}: {
  icon?: LucideIcon
  title?: string
  description?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
  tone?: 'accent' | 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'neutral'
}) {
  return <section className={cn('sc-card', className)}>
    {(icon || title) && <header className="sc-card-head">
      {icon ? <IconTile icon={icon} size={30} tone={tone} /> : null}
      <div className="sc-card-copy">
        {title ? <h3>{title}</h3> : null}
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="sc-card-actions">{actions}</div> : null}
    </header>}
    <div className="sc-card-body">{children}</div>
  </section>
}

export function SettingsRow({
  title,
  description,
  children,
  control,
  className,
  onClick
}: {
  title?: string
  description?: string
  children?: ReactNode
  control?: ReactNode
  className?: string
  onClick?: () => void
}) {
  return <div className={cn('sc-row', className, onClick && 'clickable')} onClick={onClick}>
    <div className="sc-row-copy">
      {title ? <b>{title}</b> : null}
      {description ? <p>{description}</p> : null}
      {children}
    </div>
    {control ? <div className="sc-row-control">{control}</div> : null}
  </div>
}

export function SettingsField({
  label,
  description,
  children,
  className
}: {
  label?: ReactNode
  description?: ReactNode
  children: ReactNode
  className?: string
}) {
  return <div className={cn('sc-field', className)}>
    {label ? <span className="sc-field-label">{label}</span> : null}
    {children}
    {description ? <span className="sc-field-hint">{description}</span> : null}
  </div>
}

export interface SegmentOption<T extends string> {
  value: T
  label: ReactNode
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className
}: {
  value: T
  options: SegmentOption<T>[]
  onChange: (value: T) => void
  ariaLabel?: string
  className?: string
}) {
  return <div className={cn('sc-segmented', className)} role="group" aria-label={ariaLabel}>
    {options.map(option => <button key={option.value} type="button" aria-pressed={value === option.value}
      className={cn(value === option.value && 'active')} onClick={() => onChange(option.value)}>
      {option.label}
    </button>)}
  </div>
}

export function EmptyState({
  icon,
  title,
  description,
  action
}: {
  icon: LucideIcon
  title: string
  description?: string
  action?: ReactNode
}) {
  return <div className="sc-empty">
    <IconTile icon={icon} size={40} tone="neutral" />
    <b>{title}</b>
    {description ? <p>{description}</p> : null}
    {action}
  </div>
}
