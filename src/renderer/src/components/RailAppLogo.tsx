export type RailLogoKind = 'notes' | 'monitor' | 'plugins' | 'calendar'

export function pluginRailLogoKind(plugin: { id: string; icon?: string }): RailLogoKind | null {
  if (plugin.id === 'notes' || plugin.icon === 'notes') return 'notes'
  if (plugin.id === 'ai-monitor' || plugin.icon === 'activity') return 'monitor'
  return null
}

export function RailAppLogo({ kind }: { kind: RailLogoKind }) {
  const day = String(new Date().getDate())
  return <span className={`rail-logo rail-logo-${kind}`} aria-hidden="true">
    {kind === 'notes' && <svg viewBox="0 0 64 64" width="100%" height="100%">
      <rect x="11" y="12" width="35" height="41" rx="6" fill="#D98A26" transform="rotate(-7 28 32)"/>
      <path d="M17 11 H38 L48 21 V48 C48 50.2 46.2 52 44 52 H17 C14.8 52 13 50.2 13 48 V15 C13 12.8 14.8 11 17 11 Z" fill="#FFFBF2"/>
      <path d="M38 11 L48 21 H40.5 C39.1 21 38 19.9 38 18.5 Z" fill="#F2CF7E"/>
      <rect x="20" y="27" width="19" height="4.2" rx="2.1" fill="#E5A93B"/>
      <rect x="20" y="35" width="13" height="4.2" rx="2.1" fill="#E5A93B"/>
      <rect x="20" y="43" width="15" height="4.2" rx="2.1" fill="#E5A93B"/>
      <g transform="rotate(40 45 43)">
        <rect x="41.5" y="27" width="7.5" height="21" rx="2" fill="#2B63D9"/>
        <rect x="41.5" y="27" width="7.5" height="4.5" rx="2" fill="#F26B6B"/>
        <rect x="41.5" y="31.5" width="7.5" height="2.2" fill="#DCE8FF"/>
        <path d="M41.5 48 L45.25 55 L49 48 Z" fill="#F7D9A8"/>
        <path d="M43.6 51.6 L45.25 55 L46.9 51.6 Z" fill="#24325B"/>
      </g>
    </svg>}
    {kind === 'monitor' && <svg viewBox="0 0 64 64" width="100%" height="100%">
      <circle cx="32" cy="32" r="23" fill="#2563EB"/>
      <circle cx="32" cy="32" r="18.5" fill="#F4F8FF"/>
      <path d="M18 37 A14.5 14.5 0 1 1 46 37" fill="none" stroke="#C7DCFF" strokeWidth="5" strokeLinecap="round"/>
      <path d="M19.5 35 A14.5 14.5 0 0 1 42 22" fill="none" stroke="#2B6FE8" strokeWidth="5" strokeLinecap="round"/>
      <path d="M30.4 33.8 L41 22.5 L33.6 35 Z" fill="#E8533F"/>
      <circle cx="32" cy="33" r="3.8" fill="#1F4CC8"/>
      <rect x="23" y="43" width="18" height="3.6" rx="1.8" fill="#8FBFFA"/>
    </svg>}
    {kind === 'plugins' && <svg viewBox="0 0 64 64" width="100%" height="100%">
      <path d="M13 12 H25 C23.6 13.8 23.2 15.3 23.2 17 C23.2 20.8 26.4 24 30.2 24 C34 24 37.2 20.8 37.2 17 C37.2 15.3 36.8 13.8 35.4 12 H48 C50.2 12 52 13.8 52 16 V26.5 C50.2 25.5 48.8 25.2 47.2 25.2 C43.2 25.2 40.2 28.4 40.2 32.4 C40.2 36.4 43.2 39.6 47.2 39.6 C48.8 39.6 50.2 39.3 52 38.3 V49 C52 51.2 50.2 53 48 53 H13 C10.8 53 9 51.2 9 49 V16 C9 13.8 10.8 12 13 12 Z" fill="#FF7A45"/>
    </svg>}
    {kind === 'calendar' && <svg viewBox="0 0 64 64" width="100%" height="100%">
      <rect x="9" y="14" width="46" height="40" rx="9" fill="#E8DFCE"/>
      <rect x="9" y="11" width="46" height="39" rx="9" fill="#FFFDF8"/>
      <path d="M9 21 C9 15.5 13.5 11 19 11 H45 C50.5 11 55 15.5 55 21 V24 H9 Z" fill="#E5484D"/>
      <rect x="18" y="7.5" width="5.5" height="10" rx="2.75" fill="#B92E34"/>
      <rect x="40.5" y="7.5" width="5.5" height="10" rx="2.75" fill="#B92E34"/>
      <text x="32" y="45.5" textAnchor="middle" fontFamily="'Segoe UI', Arial, sans-serif" fontWeight="800" fontSize={day.length > 1 ? 25 : 27} fill="#2D2A26">{day}</text>
    </svg>}
  </span>
}
