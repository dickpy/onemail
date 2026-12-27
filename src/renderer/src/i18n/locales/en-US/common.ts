export default {
  app: {
    dropTitle: 'Drop to compose',
    dropHint: 'Files will be added as attachments to a new email'
  },
  window: {
    minimize: 'Minimize',
    maximize: 'Maximize',
    close: 'Close'
  },
  titlebar: {
    toggleSidebar: 'Show or hide sidebar',
    showSidebar: 'Show sidebar', hideSidebar: 'Hide sidebar',
    searchMail: 'Search mail',
    searchPlaceholder: 'Search this mailbox or run a command',
    notifications: 'Notifications',
    assistant: 'Mail assistant',
    aiTitle: 'onemail AI'
  },
  nav: {
    pinFolder: 'Pin folder',
    unpinFolder: 'Unpin folder',
    today: 'Today',
    attachments: 'Attachments',
    outbox: 'Outbox',
    cleanup: 'Cleanup',
    projects: 'Projects',
    savedSearches: 'Smart views',
    inbox: 'Inbox',
    needsReply: 'Needs reply',
    action: 'Action needed',
    waiting: 'Waiting on others',
    snoozed: 'Snoozed',
    important: 'Important',
    starred: 'Starred',
    drafts: 'Drafts',
    sent: 'Sent',
    archive: 'Archive',
    vip: 'VIP contacts',
    spam: 'Spam',
    trash: 'Trash',
    all: 'All mail',
    contacts: 'Contacts',
    calendar: 'Calendar',
    notes: 'Notes',
    groupTasks: 'Tasks',
    groupFolders: 'Folders',
    groupSmart: 'Smart views',
    groupTools: 'Tools',
    groupMore: 'More',
    newFolder: 'New folder',
    newLabel: 'New label',
    enterName: 'Enter a name',
    collapseTags: 'Fewer labels',
    allFolders: 'View all {{count}} folders',
    noFolders: 'No custom folders yet',
    allTags: 'View all {{count}} labels',
    noTags: 'No labels yet',
    aiMonitor: 'AI usage',
    plugins: 'Plugin market',
    compose: 'Compose',
    newMessage: 'New message',
    moreFolders: 'More folders',
    collapseFolders: 'Fewer folders',
    manageFolders: 'Manage folders',
    smartFolders: 'Smart folders',
    manageRules: 'Manage rules',
    tags: 'Labels',
    manageTags: 'Manage labels',
    toggleTheme: 'Toggle theme',
    settings: 'Settings',
    folder: 'Folder'
    ,searchFolders: 'Find folder or label'
    ,moveUp: 'Move up'
    ,moveDown: 'Move down'
    ,rename: 'Rename'
  },
  common: {
    save: 'Save',
    cancel: 'Cancel',
    delete: 'Delete',
    remove: 'Remove',
    close: 'Close',
    clear: 'Clear',
    confirm: 'Confirm',
    back: 'Back',
    add: 'Add',
    edit: 'Edit',
    done: 'Done',
    loading: 'Loading…',
    search: 'Search',
    copy: 'Copy',
    copied: 'Copied',
    retry: 'Retry',
    open: 'Open',
    none: 'None',
    yes: 'Yes',
    no: 'No',
    today: 'Today',
    yesterday: 'Yesterday',
    custom: 'Custom',
    name: 'Name',
    color: 'Color',
    icon: 'Icon',
    optional: 'Optional',
    more: 'More',
    event: 'Event'
  },
  toast: {
    undo: 'Undo',
    dismiss: 'Dismiss'
  },
  lock: {
    title: 'onemail is locked',
    hint: 'Enter your PIN to unlock',
    placeholder: 'PIN',
    unlock: 'Unlock',
    wrong: 'Incorrect PIN',
    checking: 'Unlocking…',
    hello: 'Use Windows Hello',
    helloFailed: 'Windows Hello verification failed',
    canceled: 'Canceled'
  },
  prompt: {
    ok: 'OK',
    cancel: 'Cancel'
  },
  mcp: {
    title: 'MCP tool request',
    subtitle: 'An external client is requesting an onemail tool.',
    tool: 'Tool',
    arguments: 'Arguments',
    approve: 'Allow',
    deny: 'Deny',
    remember: 'Remember this choice for the tool',
    risk: 'Risk',
    selected: 'Selected {{selected}} of {{total}}',
    noSubject: '(No subject)',
    details: 'Request details',
    tools: {
      archive_mail: 'Archive mail',
      delete_mail: 'Delete mail',
      mark_read: 'Mark as read',
      star_mail: 'Star mail',
      pin_mail: 'Pin mail',
      label_mail: 'Change labels',
      snooze_mail: 'Snooze mail',
      send_mail: 'Send mail'
    }
  },
  category: {
    Primary: 'Primary',
    Updates: 'Updates',
    Promotions: 'Promotions',
    Social: 'Social',
    Newsletters: 'Newsletters',
    Receipts: 'Receipts',
    Forums: 'Forums'
  },
  label: {
    work: 'Work',
    newsletters: 'Newsletters',
    receipts: 'Receipts'
  },
  provider: {
    outlook: 'Outlook',
    microsoft365: 'Microsoft 365',
    exchange: 'Exchange',
    netease: 'NetEase Mail',
    neteaseEnterprise: 'NetEase Enterprise Mail',
    qq: 'QQ Mail',
    exmail: 'Tencent Exmail',
    feishu: 'Feishu Mail',
    aliyun: 'Alibaba Mail',
    mail189: '189 Mail'
  },
  yesterday: 'Yesterday',
  event: 'Event',
  when: {
    snoozeTitle: 'Snooze until', sendTitle: 'Send later', remindTitle: 'Remind me at',
    laterToday: 'Later today', tomorrow: 'Tomorrow morning', weekend: 'Weekend morning', nextWeek: 'Next Monday morning',
    tomorrowMorning: 'Tomorrow morning', tomorrowAfternoon: 'Tomorrow afternoon', mondayMorning: 'Monday morning',
    threeDays: 'In 3 days', pickCustom: 'Use selected time'
  },
  tabs: {
    pin: 'Pin tab', unpin: 'Unpin tab', duplicate: 'Duplicate tab', closeOthers: 'Close other tabs', closeLeft: 'Close tabs to the left', closeRight: 'Close tabs to the right', reopen: 'Reopen closed tab',
    lastTab: 'Keep at least one tab open',
    label: 'Mail tabs', newTab: 'New tab', closeTab: 'Close tab'
  },
  rail: {
    label: 'Mailboxes',
    allMailboxes: 'All mailboxes · {{count}} unread',
    unread: '{{count}} unread',
    accounts: '{{count}} mailboxes',
    addAccount: 'Add mailbox',
    openPlugin: 'Open {{name}}',
    morePlugins: 'More plugins',
    allPlugins: 'All plugins · {{count}}',
    opened: 'Open',
    browsePlugins: 'Browse plugin market'
    ,syncError: '{{email}} sync failed. Click to see why and retry.'
  },
  store: {
    untitledDraft: 'Untitled draft',
    noRecipient: 'No recipient',
    switchAccount: 'Switch to the account that owns this message.',
    syncing: 'Syncing…',
    syncDone: 'Sync complete'
  },
  action: {
    archiveLater: '{{count}} message(s) will be archived in 7 seconds',
    trashLater: '{{count}} message(s) will be moved to Trash in 7 seconds',
    updated: 'Updated {{count}} message(s)',
    sameAccount: 'Choose a folder or label from the same account.'
  }
}
