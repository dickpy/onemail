import type { ReactNode } from 'react'
import { cn } from '../utils'
import i18n from '../i18n'
import qqMailLogo from '../assets/qqmail.png'
import neteaseMailLogo from '../assets/netease-mail.png'

export type ProviderKey =
  | 'gmail'
  | 'outlook'
  | 'exchange'
  | 'icloud'
  | 'yahoo'
  | 'fastmail'
  | 'zoho'
  | 'aol'
  | 'spacemail'
  | 'proton'
  | 'netease'
  | 'qq'
  | 'generic'

export function providerKeyFor(email: string, provider?: string): ProviderKey {
  const domain = email.split('@')[1]?.toLowerCase() ?? ''
  if (domain === 'gmail.com' || domain === 'googlemail.com') return 'gmail'
  if (['outlook.com', 'hotmail.com', 'live.com', 'msn.com'].includes(domain)) return 'outlook'
  if (['icloud.com', 'me.com', 'mac.com'].includes(domain)) return 'icloud'
  if (['yahoo.com', 'ymail.com', 'rocketmail.com'].includes(domain)) return 'yahoo'
  if (domain === 'fastmail.com') return 'fastmail'
  if (['zoho.com', 'zohomail.com'].includes(domain)) return 'zoho'
  if (domain === 'aol.com') return 'aol'
  if (domain === 'spacemail.com') return 'spacemail'
  if (['proton.me', 'protonmail.com', 'pm.me'].includes(domain)) return 'proton'
  if (['163.com', '126.com', 'yeah.net', '188.com', 'vip.163.com', 'vip.126.com'].includes(domain)) return 'netease'
  if (['qq.com', 'foxmail.com', 'vip.qq.com', 'vip.foxmail.com'].includes(domain)) return 'qq'
  if (provider === 'outlook' || provider === 'exchange') return 'outlook'
  if (provider === 'gmail') return 'gmail'
  if (provider === 'icloud') return 'icloud'
  if (provider === 'yahoo') return 'yahoo'
  if (provider === 'fastmail') return 'fastmail'
  if (provider === 'zoho') return 'zoho'
  if (provider === 'aol') return 'aol'
  if (provider === 'spacemail') return 'spacemail'
  if (provider === 'netease') return 'netease'
  if (provider === 'qq') return 'qq'
  if (provider === 'proton') return 'proton'
  return 'generic'
}

export function providerName(key: ProviderKey): string {
  return {
    gmail: 'Gmail',
    outlook: i18n.t('common.provider.outlook'),
    exchange: i18n.t('common.provider.outlook'),
    icloud: 'iCloud',
    yahoo: 'Yahoo',
    fastmail: 'Fastmail',
    zoho: 'Zoho',
    aol: 'AOL',
    spacemail: 'Spacemail',
    proton: 'Proton Mail',
    netease: i18n.t('common.provider.netease'),
    qq: i18n.t('common.provider.qq'),
    generic: 'IMAP'
  }[key]
}

function GmailMark() {
  return (
    <svg viewBox="0 0 32 32" width="100%" height="100%">
      <rect width="32" height="32" rx="7" fill="#fff" />
      <path d="M6 10.4v12.4h3.7V14l6.3 4.7 6.3-4.7v8.8H26V10.4c0-1.4-1.6-2.2-2.7-1.4L16 14.7 8.7 9c-1.1-.8-2.7 0-2.7 1.4Z" fill="#EA4335" />
      <path d="M6 10.4v12.4h3.7V14L6 11.3Z" fill="#4285F4" />
      <path d="M22.3 14v8.8H26V10.4l-3.7 3.6Z" fill="#34A853" />
      <path d="m6 10.4 3.7 3.6V9.8L8.1 8.7C6.8 7.7 6 8.5 6 10.4Z" fill="#FBBC05" />
      <path d="m26 10.4-3.7 3.6V9.8l1.6-1.1c1.3-1 2.1-.2 2.1 1.7Z" fill="#EA4335" />
    </svg>
  )
}

function OutlookMark() {
  return (
    <svg viewBox="0 0 32 32" width="100%" height="100%">
      <rect width="32" height="32" rx="7" fill="#0F6CBD" />
      <rect x="13.5" y="9.5" width="11.5" height="13" rx="1.4" fill="#fff" opacity=".96" />
      <path d="m14 11 5.4 4.1 5.3-4.1" fill="none" stroke="#0F6CBD" strokeWidth="1.5" strokeLinejoin="round" />
      <ellipse cx="11.6" cy="16" rx="5.1" ry="5.9" fill="#fff" opacity=".98" />
      <ellipse cx="11.6" cy="16" rx="2.2" ry="3.4" fill="#0F6CBD" />
    </svg>
  )
}

function ICloudMark() {
  return (
    <svg viewBox="0 0 32 32" width="100%" height="100%">
      <defs>
        <linearGradient id="onemail-icloud" x1="4" y1="4" x2="28" y2="29" gradientUnits="userSpaceOnUse">
          <stop stopColor="#58b7ff" />
          <stop offset="1" stopColor="#1f7ae0" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="7" fill="url(#onemail-icloud)" />
      <path d="M10.6 22.5h11.7a3.9 3.9 0 0 0 .5-7.8 6 6 0 0 0-11.4-1.4 4.6 4.6 0 0 0-.8 9.2Z" fill="#fff" />
    </svg>
  )
}

function YahooMark() {
  return (
    <svg viewBox="0 0 32 32" width="100%" height="100%">
      <rect width="32" height="32" rx="7" fill="#6001D2" />
      <path d="m8 10 5.2 8.3-1.7 7.2h3.5l1.2-6.1L21 10h-3.7l-2.7 6-2.8-6H8Z" fill="#fff" />
      <path d="M22.5 11.4h2.3l-1.1 10.9h-2.3l1.1-10.9Z" fill="#fff" />
      <circle cx="23.4" cy="9" r="1.4" fill="#fff" />
    </svg>
  )
}

function LetterMark({ bg, fg = '#fff', text, small }: { bg: string; fg?: string; text: string; small?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" width="100%" height="100%">
      <rect width="32" height="32" rx="7" fill={bg} />
      <text
        x="16"
        y={small ? 20.6 : 21}
        textAnchor="middle"
        fill={fg}
        fontFamily="Segoe UI, Arial, sans-serif"
        fontSize={small ? 9.5 : 12}
        fontWeight="700"
      >
        {text}
      </text>
    </svg>
  )
}

function QQMailMark() {
  return (
    <img
      src={qqMailLogo}
      alt=""
      draggable={false}
      style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain' }}
    />
  )
}

function NeteaseMailMark() {
  return (
    <img
      src={neteaseMailLogo}
      alt=""
      draggable={false}
      style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain' }}
    />
  )
}

export function ProviderLogo({
  email,
  provider,
  size = 20,
  className,
  title
}: {
  email: string
  provider?: string
  size?: number
  className?: string
  title?: string
}) {
  const key = providerKeyFor(email, provider)
  let mark: ReactNode
  if (key === 'gmail') mark = <GmailMark />
  else if (key === 'outlook') mark = <OutlookMark />
  else if (key === 'icloud') mark = <ICloudMark />
  else if (key === 'yahoo') mark = <YahooMark />
  else if (key === 'fastmail') mark = <LetterMark bg="#1F5EFF" text="F" />
  else if (key === 'zoho') mark = <LetterMark bg="#E42527" text="Z" />
  else if (key === 'aol') mark = <LetterMark bg="#000000" text="AOL" small />
  else if (key === 'spacemail') mark = <LetterMark bg="#121826" text="S" />
  else if (key === 'proton') mark = <LetterMark bg="#6D4AFF" text="P" />
  else if (key === 'netease') mark = <NeteaseMailMark />
  else if (key === 'qq') mark = <QQMailMark />
  else mark = <LetterMark bg="#5B6472" text="@" />

  return (
    <span
      className={cn('provider-logo', className)}
      style={{ width: size, height: size, borderRadius: Math.max(4, Math.round(size * 0.26)) }}
      title={title ?? providerName(key)}
    >
      {mark}
    </span>
  )
}
