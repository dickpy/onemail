export default {
  title: {
    new: 'New Message',
    reply: 'Reply',
    replyAll: 'Reply All',
    forward: 'Forward'
  },
  from: 'From',
  to: 'To',
  cc: 'Cc',
  bcc: 'Bcc',
  ccBcc: 'Cc/Bcc',
  subject: 'Subject',
  subjectPlaceholder: 'Email subject',
  optional: 'Optional',
  bodyPlaceholder: 'Write something…',
  contactPickerTitle: 'Choose from contacts',
  close: 'Close',
  draft: {
    saved: 'Draft saved',
    save: 'Save draft',
    savedToast: 'Draft saved',
    syncFailed: 'Draft not synced to server: {{error}}',
    discard: 'Discard draft',
    discardConfirm: 'Discard this draft?'
  },
  attach: {
    add: 'Add attachment'
  },
  formatting: {
    bold: 'Bold',
    italic: 'Italic',
    underline: 'Underline',
    bulletList: 'Bulleted list',
    numberedList: 'Numbered list',
    link: 'Link',
    emoji: 'Emoji'
  },
  ai: {
    draft: 'Draft with AI',
    empty: 'Write something first, or select the text you want to change',
    stale: 'The draft has changed. Please generate again.'
  },
  signature: {
    insert: 'Insert signature'
  },
  templates: {
    title: 'Quick phrases',
    received: 'Confirm receipt',
    receivedText: 'Hello, I have received your message. Thank you.',
    review: 'Follow up later',
    reviewText: 'Hello, I have received your message and will follow up as soon as possible.',
    meeting: 'Confirm meeting',
    meetingText: 'Hello, that time works for me. I look forward to meeting you.',
    invoice: 'Request invoice',
    invoiceText: 'Hello, please send the invoice for this request when convenient. Thank you.'
  },
  checks: {
    title: 'Pre-send check',
    pending: '{{count}} to review',
    hide: 'Hide',
    recipient: 'Recipient added',
    subject: 'Subject added',
    body: 'Body is not empty',
    attachmentMissing: 'Body mentions an attachment, but none is attached',
    attachmentOk: 'Attachments match the body',
    dateMissing: 'Body mentions a deadline, but no specific date',
    dateOk: 'Time reference includes a specific date',
    prompt: 'The pre-send check has warnings. Click Send again to confirm.'
  },
  send: {
    label: 'Send',
    sending: 'Sending…',
    anyway: 'Send anyway',
    later: 'Send later',
    success: 'Message sent',
    failed: 'Failed to send: {{error}}',
    pickAccount: 'Choose a sending account',
    needRecipient: 'Add at least one recipient',
    empty: 'The message is empty',
    scheduled: 'Scheduled for {{date}}',
    undoWindow: 'This message will be sent in {{seconds}} seconds',
    undo: 'Undo send'
  },
  schedule: {
    inOneHour: 'In 1 hour',
    todayAt: 'Today at 18:00',
    tomorrowAt: 'Tomorrow at 09:00',
    custom: 'Custom…',
    title: 'Custom send time',
    description: 'Enter a local time, for example 2026-12-13T09:00.',
    submit: 'Schedule send',
    invalid: 'Invalid time format'
  },
  preview: {
    title: 'Send preview',
    from: 'From',
    to: 'To',
    cc: 'Cc',
    bcc: 'Bcc',
    noSubject: 'No subject',
    back: 'Back to editing',
    confirm: 'Confirm send',
    shortcut: 'Ctrl+Enter to preview'
  },
  aiDraft: {
    title: 'Draft with AI',
    description: 'Describe what the email should say, then preview and edit the result.',
    placeholder: 'e.g. Thank them and confirm the meeting on Friday afternoon',
    submit: 'Generate draft'
  },
  link: {
    title: 'Insert link',
    placeholder: 'https://example.com',
    submit: 'Insert',
    invalid: 'Enter an http:// or https:// link'
  },
  picker: {
    title: 'Choose from contacts',
    to: 'To',
    cc: 'Cc',
    bcc: 'Bcc',
    search: 'Search by name or email',
    empty: 'No matching contacts',
    selected: '{{count}} selected',
    cancel: 'Cancel',
    add: 'Add'
  },
  voice: {
    dictate: 'Voice dictation',
    unsupported: 'Voice dictation is not supported on this system',
    failed: "Didn't catch that. Please try again.",
    listening: 'Listening',
    prompt: 'Start speaking…',
    stop: 'Stop'
  },
  palette: {
    ariaLabel: 'Search and commands',
    placeholder: 'Search mail, type a request, or run a command',
    newMail: 'New message',
    goInbox: 'Go to Inbox',
    needsReply: 'Needs reply',
    syncAll: 'Sync all accounts',
    calendar: 'Open calendar',
    notes: 'Open notes',
    contacts: 'Open contacts',
    settings: 'Settings',
    addAccount: 'Add account',
    archiveThis: 'Archive this message',
    deleteThis: 'Delete this message',
    starThis: 'Star',
    unstarThis: 'Remove star',
    serverMatches: '{{count}} found on server',
    searchFor: 'Search "{{text}}"',
    local: 'Local',
    understand: 'Understand and search',
    naturalLanguage: 'Natural language',
    remoteServers: 'Search server mailboxes ({{count}})',
    noSubject: 'No subject',
    empty: 'No matching results',
    accounts: '{{count}} accounts',
    hints: '↑↓ to select · Enter to run'
  },
  contextMenu: {
    reply: 'Reply',
    replyAll: 'Reply all',
    archive: 'Archive',
    spam: 'Move to spam',
    delete: 'Delete',
    markUnread: 'Mark as unread',
    star: 'Star',
    unstar: 'Remove star',
    pin: 'Pin',
    unpin: 'Unpin',
    snoozeOneHour: 'Snooze 1 hour',
    snoozeTomorrow: 'Snooze until tomorrow',
    categorize: 'Categorize as',
    markVip: 'Mark as important contact',
    block: 'Block sender',
    copyMarkdown: 'Copy as Markdown',
    exportEml: 'Export as .eml',
    moveToFolder: 'Move to folder',
    labels: 'Labels',
    category: {
      primary: 'Primary',
      updates: 'Updates',
      promotions: 'Promotions',
      social: 'Social',
      newsletters: 'Newsletters',
      receipts: 'Receipts',
      forums: 'Forums'
    }
  }
}
