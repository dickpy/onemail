import { cn } from '../utils'
import appIconLight from '../assets/brand/app-icon-light.png'
import appIconDark from '../assets/brand/app-icon-dark.png'
import wordmarkLight from '../assets/brand/wordmark-light.png'
import wordmarkDark from '../assets/brand/wordmark-dark.png'

export const PRODUCT_NAME = 'onemail'

export function BrandMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn('brand-mark', className)}
      style={{ width: size, height: size, borderRadius: Math.max(6, Math.round(size * 0.28)) }}
      aria-hidden="true"
    >
      <img className="brand-mark-light" src={appIconLight} width={size} height={size} alt="" draggable={false} />
      <img className="brand-mark-dark" src={appIconDark} width={size} height={size} alt="" draggable={false} />
    </span>
  )
}

export function BrandWordmark({ size = 24, subtitle }: { size?: number; subtitle?: string }) {
  return (
    <span className="brand-wordmark">
      <img className="brand-wordmark-light" src={wordmarkLight} height={size} alt={PRODUCT_NAME} draggable={false} />
      <img className="brand-wordmark-dark" src={wordmarkDark} height={size} alt={PRODUCT_NAME} draggable={false} />
      <span className="brand-copy">
        {subtitle ? <small>{subtitle}</small> : null}
      </span>
    </span>
  )
}
