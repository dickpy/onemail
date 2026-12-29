import {
  Bell, Bot, CalendarClock, Cloud, Database, Eye, Folder, Info, Inbox, Keyboard, ListFilter,
  Palette, PenLine, Plug, Server, Shield, SlidersHorizontal, Star, Tag, Users, type LucideIcon
} from 'lucide-react'

export interface SettingsTab {
  id: string
  icon: LucideIcon
  fields: string[]
}

interface SettingsGroup {
  heading: string
  tabs: SettingsTab[]
}

// Field keys also identify the controls to reveal when a search result is selected.
export const settingsGroups: SettingsGroup[] = [
  {
    heading: '',
    tabs: [
      { id: 'general', icon: SlidersHorizontal, fields: [
        'general.language', 'general.sendUndoSeconds', 'general.launchAtLogin',
        'general.closeToTray', 'general.checkUpdates', 'general.appLock'
      ] },
      { id: 'appearance', icon: Palette, fields: [
        'appearance.theme', 'appearance.accent', 'appearance.readingPane', 'appearance.density',
        'appearance.showAvatars', 'appearance.accountColorInList', 'appearance.messageList',
        'appearance.interfaceScale', 'appearance.corners', 'appearance.reducedMotion', 'appearance.sidebarWidth'
      ] },
      { id: 'notifications', icon: Bell, fields: [
        'notifications.allow', 'notifications.onlyVip', 'notifications.showPreview', 'notifications.sound',
        'notifications.badge', 'notifications.floatingPanel', 'notifications.position',
        'notifications.quietHours', 'center.perAccount', 'sounds.title', 'sounds.newMail',
        'sounds.sent', 'sounds.error', 'sounds.volume'
      ] },
      { id: 'shortcuts', icon: Keyboard, fields: [] }
    ]
  },
  {
    heading: 'intelligence',
    tabs: [
      { id: 'ai', icon: Server, fields: [
        'ai.channels', 'ai.baseUrl', 'ai.apiKey', 'ai.defaultModel', 'ai.summaryModel', 'ai.draftModel',
        'ai.options.classificationModel', 'ai.options.analysisModel', 'ai.options.dailyBudget', 'ai.options.maxConcurrency'
      ] },
      { id: 'assistant', icon: Bot, fields: [
        'ai.options.autoInsights', 'ai.allowMailContent', 'ai.localOnly', 'ai.options.privacyAndStyle', 'ai.options.tone', 'ai.options.learnSnippets'
      ] },
      { id: 'smart-inbox', icon: Inbox, fields: ['smartInbox.enabled', 'smartInbox.vipOnly', 'ai.smartCategory', 'center.categories'] },
      { id: 'im', icon: Plug, fields: [] },
      { id: 'mcp', icon: Plug, fields: [
        'mcp.enable', 'mcp.requireApproval', 'mcp.readOnly', 'mcp.port', 'mcp.configureCodex',
        'mcp.folderTitle', 'mcp.activityTitle'
      ] }
    ]
  },
  {
    heading: 'accounts',
    tabs: [
      { id: 'accounts', icon: Users, fields: ['accounts.add', 'autoreply.title'] },
      { id: 'sync', icon: Cloud, fields: [
        'sync.syncOnLaunch', 'sync.idle', 'sync.downloadAttachments', 'sync.interval', 'sync.windowDays',
        'sync.deviceSync', 'sync.localLink', 'sync.joinHeading', 'sync.localPort', 'sync.pairKey', 'sync.peerAddress'
      ] },
      { id: 'folders', icon: Folder, fields: ['folders.visibilityTitle', 'folders.newName'] }
    ]
  },
  {
    heading: 'mail',
    tabs: [
      { id: 'reading', icon: Eye, fields: [
        'reading.markReadOnOpen', 'reading.markReadDelay', 'reading.conversationView',
        'reading.textSize', 'reading.translationTarget', 'reading.cards'
      ] },
      { id: 'signatures', icon: PenLine, fields: [] },
      { id: 'rules', icon: ListFilter, fields: ['rules.create', 'rules.generate'] },
      { id: 'labels', icon: Tag, fields: [] },
      { id: 'vip', icon: Star, fields: [] },
      { id: 'scheduled', icon: CalendarClock, fields: [] }
    ]
  },
  {
    heading: 'system',
    tabs: [
      { id: 'privacy', icon: Shield, fields: [
        'privacy.blockTrackers', 'privacy.stripPixels', 'privacy.proxyLinks', 'privacy.readReceipts',
        'privacy.trackingBaseUrl', 'oauth.title', 'oauth.microsoftClientId', 'oauth.googleClientId',
        'oauth.redirectPort', 'oauth.microsoftTenant'
      ] },
      { id: 'transfer', icon: Database, fields: ['storage.title', 'center.data', 'general.exportData', 'general.importData', 'transfer.title', 'transfer.importHeading'] },
    ]
  }
]

export const settingsPinnedTabs: SettingsTab[] = [
  { id: 'about', icon: Info, fields: [
    'about.checkUpdate', 'about.updateStatus', 'general.checkUpdates', 'general.autoUpdate',
    'general.updateSource', 'about.notes', 'about.projectFeedback'
  ] }
]

export const settingsTabs = [
  ...settingsGroups.flatMap(group => group.tabs),
  ...settingsPinnedTabs
]
