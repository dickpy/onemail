import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { LucideIcon } from 'lucide-react'
import { cn } from '../../utils'
import { IconTile } from '../ui/IconTile'

export function Toggle({ value, onChange, ariaLabel }: { value: boolean; onChange: (value: boolean) => void; ariaLabel?: string }) {
  return <button type="button" role="switch" className={cn('switch', value && 'on')}
    onClick={() => onChange(!value)} aria-checked={value} aria-label={ariaLabel} />
}

export function SettingsCard({
  icon: Icon,
  setting,
  title,
  description,
  actions,
  children,
  className
}: {
  icon?: LucideIcon
  setting?: string
  title?: string
  description?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  const { t } = useTranslation()
  const heading = title ?? (setting && t(`settings.${setting}`))
  return <section className={cn('sc-card', className)} data-setting={setting}>
    {(heading || description || actions) && <header className="sc-card-head">
      {Icon && <Icon size={16} />}
      <div className="sc-card-copy">
        {heading ? <h3>{heading}</h3> : null}
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="sc-card-actions">{actions}</div> : null}
    </header>}
    <div className="sc-card-body">{children}</div>
  </section>
}

export function SettingsRow({
  setting,
  title,
  description,
  children,
  control,
  className,
  onClick
}: {
  setting?: string
  title?: string
  description?: string
  children?: ReactNode
  control?: ReactNode
  className?: string
  onClick?: () => void
}) {
  const { t } = useTranslation()
  const label = title ?? (setting && t(`settings.${setting}`))
  return <div className={cn('sc-row', className, onClick && 'clickable')} onClick={onClick} data-setting={setting}>
    <div className="sc-row-copy">
      {label ? <b>{label}</b> : null}
      {description ? <p>{description}</p> : null}
      {children}
    </div>
    {control ? <div className="sc-row-control">{control}</div> : null}
  </div>
}

export function SettingsField({
  setting,
  label,
  description,
  children,
  className
}: {
  setting?: string
  label?: ReactNode
  description?: ReactNode
  children: ReactNode
  className?: string
}) {
  const { t } = useTranslation()
  const id = useId()
  const caption = label ?? (setting && t(`settings.${setting}`))
  return <div className={cn('sc-field', className)} data-setting={setting} role="group" aria-labelledby={caption ? id : undefined}>
    {caption ? <span id={id} className="sc-field-label">{caption}</span> : null}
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
