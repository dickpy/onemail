export default {
  common: {
    allAccounts: 'All accounts',
    currentMail: 'Current email',
    cancel: 'Cancel',
    close: 'Close',
    noSubject: '(No subject)'
  },
  agent: {
    mailRef: 'Mail', contactRef: 'Contacts', fileRef: 'Files', refEmpty: 'No results', fileHint: 'Cached text, PDF and DOCX files only. The assistant receives up to 12,000 characters per file, three files maximum.',
    workspace: 'AI Assistant', full: 'Open in workspace', scope: 'Mail scope', greeting: 'What would you like to work on?', recent: 'Recent chats',
    write: 'Write email', editMail: 'Edit draft', draft: 'Email draft', draftHint: 'Tell the assistant what to change…',
    from: 'From', to: 'To', subject: 'Subject', body: 'Message', handoff: 'Review and send',
    draftHelp: 'Review in Compose before sending', saveLocal: 'Save draft', saved: 'Saved to local drafts',
    replace: 'Replace the current draft with this text?', unsaved: 'Leave without saving your draft?',
    drafting: 'Writing draft…', undoEdit: 'Undo AI edit', replyTarget: 'Reply to this email', recipientHint: 'Comma-separated email addresses',
      invalidAddress: 'Check the recipient, Cc, or Bcc address format', original: 'View original', manual: 'Use as email draft',
      recognizeRecipients: 'Detect To and Cc from linked mail and body',
      noRecipientDetected: 'No clear email address detected. Type one or use the contacts picker.',
      pickAccount: 'Choose a sender account',
      expandComposer: 'Open in full composer',
      subjectPlaceholder: 'Enter subject',
    pin: 'Pin', unpin: 'Unpin', rename: 'Rename conversation', remove: 'Delete conversation', confirmRemove: 'Delete this conversation and all its messages?',
    copy: 'Copy answer', copied: 'Copied', edit: 'Edit question', regenerate: 'Regenerate', unavailable: 'Message unavailable',
    moveRight: 'Move right', moveLeft: 'Move left',
    contextLimit: 'Select up to 12 messages per turn.',
    noMailMatches: 'No matches in the current list',
    reference: 'Reference mail', noModels: 'No matching models',
    title: 'Mail assistant',
    resize: 'Resize mail assistant',
    resizeHint: 'Drag to resize the mail assistant; double-click to reset',
    history: 'Session history',
    newSession: 'New session',
    unnamedSession: 'Untitled session',
    noHistory: 'No session history yet',
    searchSessions: 'Search conversations', noMatches: 'No matches', latest: 'Jump to latest',
    detach: 'Remove mail context', attach: 'Attach selected mail',
    blank: 'What needs handling?',
    peekBubble: 'Need a hand with this email?',
    contextReady: 'Current email attached',
    placeholder: 'Ask about your mail or type @ to attach a message…',
    permissionTitle: 'Permissions',
    permissionNote: 'Changes apply immediately. Scheduled tasks always stay read-only.',
    permission: {
      readonly: { label: 'Read-only', desc: 'Search, read and preview drafts; cannot send or change mail' },
      approval: { label: 'Ask before changes', desc: 'Sends, deletes and bulk changes ask for your approval every time' },
      full: { label: 'Full access', desc: 'Send and change mail without another confirmation' }
    },
    effortDefault: 'Default',
    modelMenu: 'Model',
    engineLabel: 'Engine',
    engineShort: { builtin: 'Built-in mail agent', codex: 'Local CLI', claude: 'Claude Code' },
    pickerTitle: 'Engine & model',
    pickerHint: 'Changes apply instantly',
    searchModels: 'Search models',
    modelsAvailable: '{{count}} available',
    pickInstant: 'Pick a model to apply and return to chat',
    channelSettings: 'Channel settings',
    tagReasoning: 'Reasoning',
    tagFast: 'Fast',
    tagRecommended: 'Recommended',
    sessionCount: '{{count}} conversations',
    allEngines: 'All',
    currentSession: 'Current',
    historyLocalHint: 'Conversations are stored only on this device',
    backToChat: 'Back to chat',
    effortShort: { low: 'Quick', medium: 'Balanced', high: 'Deep' },
    historyGroup: { pinned: 'Pinned', week: 'Previous 7 days', today: 'Today', yesterday: 'Yesterday', earlier: 'Earlier' },
    settings: 'Model & channel settings',
    reasoning: 'Thinking',
    steps: '{{count}} steps run',
    durationTaken: 'Worked for {{time}}',
    workingFor: 'Thinking and working ({{time}})',
    sourcesLabel: 'Sources',
    mailPreview: 'Mail preview',
    loadingMail: 'Loading message…',
    received: 'Received',
    attachments: 'Attachments · {{count}}',
    usageHint: 'Usage for this run',
    usage: {
      title: 'Usage details',
      total: 'Total',
      input: 'Input',
      output: 'Output',
      duration: 'Duration',
      provider: 'Channel',
      model: 'Model',
      effort: 'Reasoning effort',
      estimated: 'Token counts are estimated locally'
    },
    accounts: '{{count}} accounts',
    selectedCount: '{{count}} selected',
    mcpConnected: 'MCP connected',
    mcpDisabled: 'MCP off',
    mcpConnectedHint: 'Codex can use mail tools through MCP',
    mcpDisabledHint: 'Click to enable the MCP server',
    welcomeTitle: 'What should we tackle first?',
    welcomeText: 'Pick an email to ask about, or let me find, organize, and draft.',
    starters: {
      today: {
        title: "Today's to-dos",
        hint: 'Calendar and emails awaiting reply'
      },
      invoice: {
        title: 'Find recent invoices',
        hint: 'Amounts, issuers, and dates'
      },
      promotions: {
        title: 'Clean up promotions',
        hint: 'List first, confirm one by one'
      },
      summary: {
        title: 'Summarize this email'
      },
      review: {
        title: 'Review recent threads',
        hint: 'Agreements and open items'
      }
    },
    retry: 'Retry',
    toolRunning: 'Running…',
    sources: 'Referenced emails · {{count}}',
    suggestions: {
      summary: 'Summarize this',
      invoice: 'Find invoices',
      reply: 'Draft a reply'
    },
    contextCount: '{{count}} emails attached',
    inputPlaceholder: 'Message the mail assistant…',
    more: 'More',
    effortTitle: 'Reasoning effort',
    stop: 'Stop',
    send: 'Send',
    menu: {
      newSession: 'New session',
      history: 'Session history',
      aiSettings: 'AI & model settings'
    },
    localOnlyEngine: 'This account only allows on-device models',
    notInstalled: 'Not installed',
    cliMissingShort: 'CLI not found — install and sign in to use it',
    cliNotInstalled: '{{name}} CLI was not found on this computer',
    codexInstall: 'Codex CLI was not found. Install and sign in to Codex first.',
    claudeInstall: 'Claude Code CLI was not found. Install and sign in to Claude Code first.',
    engineUnavailable: '{{name}} CLI was not found; switched to the built-in onemail engine',
    modelsTitle: '{{name}} models',
    modelsLoading: 'Loading models…',
    modelsEmpty: 'Load models in settings',
    modelsLoadFailed: 'Could not load models',
    effortHead: 'Reasoning effort',
    footer: {
      localOnly: 'On-device models only',
      confirm: 'Sending, deleting, and similar actions ask for confirmation first'
    },
    state: {
      running: 'Running',
      ready: 'Ready'
    },
    status: {
      ready: 'Ready',
      waiting: 'Awaiting confirmation',
      searching: 'Searching',
      reading: 'Reading',
      working: 'Working',
      thinking: 'Thinking',
      analyzing: 'Analyzing',
      generating: 'Writing',
      done: 'Completed',
      failed: 'Failed',
      stopped: 'Stopped'
    },
    toasts: {
      selectMail: 'Select an email in the list first',
      selectReply: 'Select an email to reply to first'
    },
    model: {
      unconfigured: 'No model configured',
      default: 'Default model'
    },
    quickPrompts: {
      summary: 'Summarize the current email: key points, deadlines, and anything I need to do.',
      invoice: 'Find invoice emails from the last 14 days and list the amount, issuer, and date.',
      reply: 'Draft a reply to the current email. Give me 3 candidates with different strategies first; do not send.',
      today: "Combine today's calendar with action-needed and reply-needed emails, list what is unfinished today, and note the matching email.",
      promotions: 'Find promotional emails from the last seven days, list what should be archived, and submit one bulk archive for me to confirm one by one.',
      review: 'Organize my correspondence from the last month by time, noting agreements, open items, and the original emails.'
    },
    agents: {
      builtin: {
        desc: 'Built-in mail agent · follows the AI channel'
      },
      codex: {
        desc: 'Local Codex CLI · can use mail tools'
      },
      claude: {
        desc: 'Local Claude Code CLI'
      }
    },
    efforts: {
      none: { label: 'Off', desc: 'No extra reasoning' },
      minimal: { label: 'Minimal', desc: 'Shortest path to an answer' },
      low: { label: 'Low', desc: 'Fast answers, fewer tool calls' },
      medium: { label: 'Medium', desc: 'Balanced speed and depth' },
      high: { label: 'High', desc: 'Checks every email carefully' },
      xhigh: { label: 'Very high', desc: 'Longer reasoning chains' },
      max: { label: 'Max', desc: 'As deep as possible' },
      ultra: { label: 'Ultra', desc: 'Highest reasoning tier' },
      persistent: { label: 'Continuous', desc: 'Keeps going until done' }
    },
    tools: {
      list_mail: 'Search mail',
      search_mail: 'Search mail',
      read_mail: 'Read mail',
      get_mail: 'Read mail',
      list_calendar: 'View calendar',
      archive_mail: 'Archive mail',
      move_mail: 'Move mail',
      draft_mail: 'Draft mail',
      list_accounts: 'View accounts'
    }
  },
  aiMonitor: {
    title: 'AI monitor',
    kicker: 'Usage & cost',
    subtitle: 'Track AI cost, token usage, and time patterns by model.',
    refresh: 'Refresh',
    period: 'Last 28 days',
    overview: 'Overview',
    modelsTab: 'Models',
    trendsTab: 'Trends & time',
    details: 'Usage details',
    viewAllModels: 'All models',
    viewTrends: 'Trends & time',
    recordCount: '{{count}} records',
    spendSummary: '{{tokens}} tokens across {{count}} calls',
    stats: {
      totalSpend: 'Estimated spend · last 28 days',
      totalSpendHint: 'Estimated from list prices',
      todaySpend: 'Spent today',
      perActiveDay: 'Per active day',
      topModel: 'Top model',
      unpriced: '{{count}} models unpriced',
      tokens28: 'Total tokens',
      estimated: 'Includes estimates',
      returned: 'Reported by provider',
      calls: 'Calls',
      callsHint: 'AI requests that returned successfully',
      avgCost: 'Average per call',
      avgCostHint: 'Calculated for priced models',
      activeDays: 'Active days',
      activeDaysHint: 'Days with calls in the last 28 days'
    },
    models: {
      title: 'Spend by model',
      hint: 'Cost, tokens, and calls for each model. Select a card to view details.',
      priceTip: 'Costs use reference prices. Click a card to edit its rates.',
      callsUnit: 'calls',
      callsColumn: 'Calls',
      priceColumn: 'Reference price',
      priceShort: '{{input}} / {{output}}',
      unpriced: 'Unpriced',
      setPrice: 'Set price',
      editPrice: 'Edit price',
      priceNote: 'Input {{input}} · Output {{output}} / 1M'
    },
    board: {
      usage: 'Usage',
      share: 'Cost share'
    },
    priceDialog: {
      title: 'Set model price',
      hint: 'Enter the USD price per 1M tokens. Stored only on this device for cost estimates.',
      input: 'Input price',
      output: 'Output price',
      unit: 'USD / 1M tokens',
      invalid: 'Enter a valid price greater than or equal to 0',
      save: 'Save',
      cancel: 'Cancel',
      reset: 'Reset to reference'
    },
    trend: {
      title: 'Spend trend',
      hint: 'Last 14 days',
      aria: 'AI spend trend',
      cost: 'Cost',
      tokens: 'Tokens',
      unpricedHint: 'Unpriced models are excluded from cost. Switch to Tokens to see all usage.'
    },
    trends: {
      title: 'Trends & time',
      hint: 'Spend over the last 14 days and usage heatmap over the last 28 days'
    },
    kinds: {
      ask: 'AI chat',
      reply: 'Reply',
      draft: 'Draft',
      summary: 'Summary',
      translate: 'Translate',
      rewrite: 'Rewrite'
    },
    kind: {
      title: 'Spend by use',
      hint: 'Split by call type'
    },
    callsCount: '{{count}} calls',
    heat: {
      title: 'Usage heatmap',
      hint: 'Tokens by weekday and hour over the last 28 days',
      less: 'Less',
      more: 'More',
      cell: '{{day}} {{hour}}:00 · {{tokens}} tokens · {{count}} calls'
    },
    detail: {
      title: 'Usage details',
      hint: 'Model, tokens, cost, and duration for each AI call',
      allKinds: 'All types',
      allModels: 'All models',
      time: 'Time',
      kind: 'Type',
      model: 'Model / provider',
      input: 'Input',
      output: 'Output',
      total: 'Total',
      cost: 'Cost',
      duration: 'Duration',
      emptyTitle: 'No AI usage yet',
      emptyText: 'Details appear here after you use summary, translation, reply, or AI chat.'
    },
    emptyOverviewText: 'Trends and the heatmap update automatically after you use summary, translation, reply, or AI chat.'
  },
  contacts: {
    sortLabel: 'Sort',
    sortedByName: 'Name',
    sortedByCount: 'Most messaged',
    noMatches: 'No matching contacts',
    noMatchesHint: 'Try another name, email address, company or keyword.',
    title: 'Contacts',
    importVcard: 'Import vCard',
    importSummary: 'Read {{total}} contacts: {{added}} new and {{duplicates}} already present. Existing details are kept and only blank fields are filled.',
    importDuplicate: 'Keep existing',
    importNew: 'New',
    importConfirm: 'Import {{count}}',
    importDone: 'Imported {{count}} contacts',
    count: '{{count}} contacts',
    searchPlaceholder: 'Search name, email or company',
    newContact: 'New contact',
    filters: {
      all: 'All',
      vip: 'VIP',
      blocked: 'Blocked'
    },
    sortedByRecent: 'Sorted by recent activity',
    empty: {
      title: 'No contacts yet',
      text: 'Senders appear here automatically when you receive email.',
      action: 'New contact'
    },
    form: {
      title: 'New contact',
      name: 'Name',
      namePlaceholder: 'Optional',
      email: 'Email',
      save: 'Save contact'
    },
    select: {
      title: 'Select a contact',
      text: 'View correspondence, mark as VIP, or write a new email.'
    },
    actions: {
      write: 'Compose',
      unmarkVip: 'Remove VIP',
      markVip: 'Mark as VIP',
      unblock: 'Unblock',
      block: 'Block',
      delete: 'Delete'
    },
    stats: {
      messages: 'Received',
      recent: 'Recent threads',
      lastContact: 'Last contact',
      files: 'Files'
    },
    recentMail: 'Recent emails',
    direction: {
      sent: 'Sent',
      received: 'Received'
    },
    dateGroups: {
      today: 'Today',
      threeDays: 'Last 3 days',
      sevenDays: 'Last 7 days',
      month: 'Last month',
      earlier: 'Earlier'
    },
    viewAll: 'View all',
    noRecent: 'No emails with this contact in the current account.',
    removed: 'Contact removed'
  },
  calendar: {
    hour: 'Hour', minute: 'Minute',
    title: 'Calendar',
    prevMonth: 'Previous month',
    nextMonth: 'Next month',
    newEvent: 'New event',
    today: 'Today',
    myCalendars: 'My calendars',
    personal: 'Personal',
    work: 'Work',
    todaySection: 'Today',
    noEventsToday: 'No events today',
    backToMail: 'Back to mail',
    monthView: 'Month view',
    weekView: 'Week view',
    dayView: 'Day view',
    agendaView: 'Agenda',
    viewMode: 'Calendar view',
    allDay: 'All day',
    multiDay: 'Multi-day',
    noAgenda: 'No events in the next two months',
    openOriginal: 'Open original mail',
    defaultCalendar: 'Personal',
    event: {
      newTitle: 'New event',
      editTitle: 'Edit event',
      title: 'Title',
      start: 'Start',
      end: 'End',
      location: 'Location',
      notes: 'Notes',
      delete: 'Delete',
      save: 'Save',
      unnamed: 'Untitled event',
      endBeforeStart: 'End time must be later than start time',
      crossDayHint: 'Multi-day event: {{range}}'
    },
    toasts: {
      saved: 'Event saved',
      deleted: 'Event deleted'
    }
  },
  notes: {
    title: 'Notes',
    newNote: 'New note',
    empty: {
      title: 'No notes',
      text: 'Keep ideas, phone numbers, and to-dos here.',
      action: 'New note'
    },
    untitled: 'Untitled',
    dialog: {
      title: 'Note',
      titlePlaceholder: 'Title',
      textPlaceholder: 'Write something…',
      pin: 'Pin',
      delete: 'Delete',
      save: 'Save'
    },
    toasts: {
      saved: 'Note saved',
      deleted: 'Note deleted'
    }
  },
  ai: {
    greeting: 'I can read, summarize, and draft email. Ask about the current email, or have me write one.',
    subtitle: 'Email only',
    summarize: 'Summarize',
    reply: 'Reply',
    compose: 'Write email',
    inputPlaceholder: 'Ask about your email, or have me write one…',
    selectMail: 'Select an email first',
    close: 'Close',
    send: 'Send',
    dialog: {
      title: 'Have AI write an email',
      description: 'Describe the recipient, purpose, and tone, and AI will draft a new email.',
      placeholder: 'e.g. Write a short, polite delay notice to the client',
      submit: 'Start drafting'
    }
  },
  plugins: {
    title: 'Plugin market',
    subtitle: 'Install and manage plugins to unlock more in onemail.',
    searchPlaceholder: 'Search plugins, authors or features',
    upload: 'Upload plugin',
    sortWeekly: 'Trending this week',
    install: 'Install',
    uninstall: 'Uninstall',
    update: 'Update',
    updateTo: 'Update to v{{version}}',
    count: '{{count}} plugins',
    clearSearch: 'Clear search',
    sandboxNote: 'Plugins run in a sandbox and can only access data you explicitly allow',
    sync: 'Sync market',
    syncing: 'Syncing…',
    syncedAt: 'Synced · {{time}}',
    neverSynced: 'Not synced yet',
    syncHint: 'Pull the latest plugin list from the GitHub repository',
    builtin: 'Built-in',
    builtinUninstall: 'Disable built-in plugin',
    tabs: {
      market: 'Marketplace',
      installed: 'Installed',
      updates: 'Updates',
      mine: 'My plugins'
    },
    categories: {
      all: 'All',
      theme: 'Themes',
      office: 'Productivity',
      mail: 'Mail',
      model: 'Model providers',
      data: 'Data & reports',
      dev: 'Developer',
      life: 'Lifestyle'
    },
    groups: {
      featured: "Editor's pick",
      featuredHint: 'Hand-picked by the onemail team'
    },
    empty: {
      search: 'No plugins match your search',
      installed: 'No plugins installed yet',
      updates: 'All plugins are up to date',
      market: 'No plugins in the market yet, try Sync market'
    },
    mine: {
      title: 'You have not published any plugins',
      desc: 'Package and upload a plugin, and it will appear here once it passes review.',
      action: 'Package and upload'
    },
    toast: {
      installed: '{{name}} installed',
      uninstalled: '{{name}} uninstalled',
      updated: '{{name}} updated to v{{version}}',
      uploadSoon: 'Plugin publishing is coming soon'
    },
    host: {
      market: 'Plugin market',
      reload: 'Reload'
    }
  }
}
