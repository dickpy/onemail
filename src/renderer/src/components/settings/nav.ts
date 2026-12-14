import {
  Bell,
  Bot,
  CalendarClock,
  CreditCard,
  Database,
  Eye,
  Folder,
  Info,
  Keyboard,
  KeyRound,
  Mail,
  Palette,
  PenLine,
  Plug,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Users,
  Volume2,
  Wand2,
  type LucideIcon
} from 'lucide-react'

export type SettingsGroupId = 'general' | 'appearance' | 'accounts' | 'mail' | 'intelligence' | 'security'

export interface SettingsTab {
  id: string
  labelKey: string
  icon: LucideIcon
}

export interface SettingsGroup {
  id: SettingsGroupId
  titleKey: string
  subtitleKey: string
  icon: LucideIcon
  tabs: SettingsTab[]
}

export const settingsGroups: SettingsGroup[] = [
  {
    id: 'general',
    titleKey: 'settings.center.general.title',
    subtitleKey: 'settings.center.general.subtitle',
    icon: SlidersHorizontal,
    tabs: [
      { id: 'general', labelKey: 'settings.nav.general', icon: SlidersHorizontal },
      { id: 'notifications', labelKey: 'settings.nav.notifications', icon: Bell },
      { id: 'sounds', labelKey: 'settings.nav.sounds', icon: Volume2 },
      { id: 'shortcuts', labelKey: 'settings.nav.shortcuts', icon: Keyboard }
    ]
  },
  {
    id: 'appearance',
    titleKey: 'settings.center.appearance.title',
    subtitleKey: 'settings.center.appearance.subtitle',
    icon: Palette,
    tabs: [{ id: 'appearance', labelKey: 'settings.nav.appearance', icon: Palette }]
  },
  {
    id: 'accounts',
    titleKey: 'settings.center.accounts.title',
    subtitleKey: 'settings.center.accounts.subtitle',
    icon: Users,
    tabs: [
      { id: 'accounts', labelKey: 'settings.nav.accounts', icon: Users },
      { id: 'sync', labelKey: 'settings.nav.sync', icon: Mail },
      { id: 'transfer', labelKey: 'settings.nav.transfer', icon: Database }
    ]
  },
  {
    id: 'mail',
    titleKey: 'settings.center.mail.title',
    subtitleKey: 'settings.center.mail.subtitle',
    icon: Mail,
    tabs: [
      { id: 'reading', labelKey: 'settings.nav.reading', icon: Eye },
      { id: 'signatures', labelKey: 'settings.nav.signatures', icon: PenLine },
      { id: 'scheduled', labelKey: 'settings.nav.scheduled', icon: CalendarClock },
      { id: 'folders', labelKey: 'settings.nav.folders', icon: Folder },
      { id: 'labels', labelKey: 'settings.nav.labels', icon: Tag },
      { id: 'vip', labelKey: 'settings.nav.vip', icon: Sparkles }
    ]
  },
  {
    id: 'intelligence',
    titleKey: 'settings.center.intelligence.title',
    subtitleKey: 'settings.center.intelligence.subtitle',
    icon: Sparkles,
    tabs: [
      { id: 'ai', labelKey: 'settings.nav.ai', icon: Sparkles },
      { id: 'smart-inbox', labelKey: 'settings.nav.smartInbox', icon: Bot },
      { id: 'rules', labelKey: 'settings.nav.rules', icon: Wand2 },
      { id: 'mcp', labelKey: 'settings.nav.mcp', icon: Plug }
    ]
  },
  {
    id: 'security',
    titleKey: 'settings.center.security.title',
    subtitleKey: 'settings.center.security.subtitle',
    icon: Shield,
    tabs: [
      { id: 'privacy', labelKey: 'settings.nav.privacy', icon: Shield },
      { id: 'oauth', labelKey: 'settings.nav.oauth', icon: KeyRound },
      { id: 'license', labelKey: 'settings.nav.license', icon: CreditCard },
      { id: 'about', labelKey: 'settings.nav.about', icon: Info }
    ]
  }
]

export const settingsTabs = settingsGroups.flatMap(group => group.tabs)

export function groupForTab(tab: string): SettingsGroup {
  return settingsGroups.find(group => group.tabs.some(item => item.id === tab)) ?? settingsGroups[0]
}
