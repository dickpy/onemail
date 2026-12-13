import { cn } from '../utils'

export const PRODUCT_NAME = 'onemail'

export function BrandMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn('brand-mark', className)}
      style={{ width: size, height: size, borderRadius: Math.max(6, Math.round(size * 0.28)) }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" width={size} height={size}>
        <defs>
          <linearGradient id="onemail-brand" x1="4" y1="2" x2="29" y2="31" gradientUnits="userSpaceOnUse">
            <stop stopColor="#7aa2ff" />
            <stop offset="0.55" stopColor="#5b6df8" />
            <stop offset="1" stopColor="#9a63ff" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="9" fill="url(#onemail-brand)" />
        <path
          d="M7.5 11.2c0-1.2 1-2.2 2.2-2.2h12.6c1.2 0 2.2 1 2.2 2.2v9.6c0 1.2-1 2.2-2.2 2.2H9.7c-1.2 0-2.2-1-2.2-2.2v-9.6Z"
          fill="none"
          stroke="#fff"
          strokeWidth="1.9"
        />
        <path d="m8.4 11.4 7.6 5.6 7.6-5.6" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="24.6" cy="8.2" r="2.5" fill="#fff" opacity=".92" />
      </svg>
    </span>
  )
}

export function BrandWordmark({ size = 24, subtitle }: { size?: number; subtitle?: string }) {
  return (
    <span className="brand-wordmark">
      <BrandMark size={size} />
      <span className="brand-copy">
        <b>{PRODUCT_NAME}</b>
        {subtitle ? <small>{subtitle}</small> : null}
      </span>
    </span>
  )
}
