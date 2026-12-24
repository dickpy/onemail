export default {
  back: 'Back',
  setup: {
    title: 'Add mailbox', address: 'Enter your email address', continue: 'Continue', choose: 'Or choose a provider',
    more: 'More providers and manual setup', others: 'More providers', manual: 'Manual setup',
    connect: 'Connect {{provider}}', account: 'Account', server: 'Servers', profile: 'Sender details',
    verify: 'Verify and add', add: 'Add mailbox', password: 'Password', code: 'Authorization code',
    detect: 'Looking up servers…', missing: 'Enter both server addresses and valid ports.',
    integrated: 'Sign in with your Windows account. Change authentication under Servers.',
    close: 'Close', collapse: 'Show less', reveal: 'Show password', hide: 'Hide password'
  },
  aiStep: {
    title: 'Set up AI assistant',
    description: 'Choose an AI channel for {{email}}. You can skip this and configure it later in Settings.',
    addChannel: 'New AI channel',
    addChannelHint: 'Connect a new provider',
    skip: 'Skip for now',
    finish: 'Done',
    search: 'Search channels',
    empty: 'No AI channels yet. Add one to unlock summaries and drafting.',
    modelHint: 'Default model: {{model}}',
    hint: 'Each mailbox can use its own channel — change it anytime in Settings.'
  },
  titleAdd: 'Add account',
  titleEdit: 'Edit account',
  subtitleAdd: 'Choose a provider and onemail will find the server settings automatically.',
  subtitleEdit: 'Update the account settings. Leave the password blank to keep it unchanged.',
  chooseProvider: 'Choose your email',
  connectLead: 'Confirm the address and credentials — server settings are configured for you.',
  welcomeLead: 'Pick your mail provider — it takes seconds. onemail detects the server settings for you.',
  getStarted: 'Get started',
  home: {
    eyebrow: 'Welcome to onemail',
    title: 'Add an email account',
    lead: 'Sign in with a popular provider, or configure an IMAP / SMTP server manually. All credentials stay on this computer.'
  },
  methods: {
    login: 'Quick sign-in',
    loginHint: 'Authorize in your browser without entering server settings',
    providers: 'Choose a mail provider',
    providersHint: 'Personal mail, work accounts, and custom IMAP',
    manual: 'Configure servers manually',
    manualHint: 'Set custom IMAP / SMTP hosts, ports, and TLS for work or other providers',
    configure: 'Configure'
  },
  status: {
    pending: 'Not connected',
    connected: 'Connected'
  },
  privacyShort: 'Credentials stay on this computer, protected by Windows credential encryption.',
  calloutCodeTitle: 'Client authorization code required',
  calloutExchangeTitle: 'Connect corporate or self-hosted Exchange',
  calloutIntegratedTitle: 'Using Windows integrated authentication',
  oauthDescribe: 'Authorize in your browser. No password to type.',
  brief: {
    inboxTitle: 'One inbox',
    inboxText: 'Gmail, Outlook, iCloud, NetEase and QQ mail in a single place.',
    syncTitle: 'Live sync',
    syncText: 'New mail is pushed the moment it lands.',
    privacyTitle: 'Local first',
    privacyText: 'Sign-in credentials stay on this computer.'
  },
  onboarding: {
    headline: 'All your accounts, one inbox.',
    lead: 'Gmail, iCloud, Outlook, NetEase Mail, QQ Mail, and any IMAP account in one window. Instant new-mail alerts, with AI drafting and summaries on demand.',
    firstAccount: 'Add your first account',
    privacy: 'Passwords stay on this computer and are encrypted with Windows credential protection.'
  },
  providers: {
    outlook: 'Outlook',
    exchange: 'Exchange',
    netease: 'NetEase Mail',
    qq: 'QQ Mail',
    imap: 'Other IMAP'
  },
  providerHints: {
    gmail: 'Google sign-in or app password',
    outlook: 'Microsoft sign-in with Graph sync',
    icloud: 'App password · iCloud Mail',
    exchange: 'Self-hosted Exchange · EWS with Autodiscover',
    netease: 'Client authorization code · 163 / 126 / Yeah',
    qq: 'Client authorization code · QQ / Foxmail',
    yahoo: 'App password · Yahoo Mail',
    fastmail: 'App password · Fastmail',
    zoho: 'App password · Zoho Mail',
    aol: 'App password · AOL Mail',
    spacemail: 'IMAP password · SpaceMail',
    proton: 'Bridge / IMAP · Proton Mail',
    imap: 'Custom server, port, and TLS'
  },
  email: 'Email address',
  emailPlaceholder: 'you@example.com',
  autoDetect: 'Auto-detect',
  detected: {
    known: 'Known provider',
    dns: 'DNS lookup',
    auto: 'Auto-config',
    autodiscover: 'Exchange Autodiscover'
  },
  displayName: 'Display name',
  displayNamePlaceholder: 'Your name',
  fullName: 'Full name (sender)',
  fullNamePlaceholder: 'Optional',
  aliases: 'Other sending addresses / aliases',
  aliasesPlaceholder: 'One address per line',
  signature: 'Signature',
  signaturePlaceholder: 'Appears at the end of messages sent from this account',
  advancedSettings: 'Advanced settings',
  getAuthorizationCode: 'Get client authorization code',
  sync: 'Connection',
  password: 'Password / App password / Authorization code',
  passwordPlaceholderNew: 'Paste an app password or authorization code',
  passwordPlaceholderEdit: 'Leave blank to keep unchanged',
  hints: {
    exchange: 'Self-hosted Exchange connects over EWS by default: enter the EWS URL under server settings or let Autodiscover find it. Microsoft 365 uses Microsoft Graph; switch the connection mode if the server only allows IMAP / SMTP.',
    integrated: 'Uses your current Windows sign-in to access Exchange without an email password. Make sure the signed-in Windows account can access this mailbox.',
    netease: 'For NetEase Mail, enter the client authorization code and enable IMAP / SMTP in the web settings first.',
    qq: 'For QQ Mail, enter the client authorization code and enable IMAP / SMTP in the web settings first.',
    other: 'Gmail, iCloud, Yahoo, and Fastmail require an app password, not your account password.'
  },
  oauth: {
    microsoft: 'Sign in with Microsoft',
    google: 'Sign in with Google',
    imapNote: 'This account signs in with IMAP / SMTP and an authorization code. Google or Microsoft sign-in is not needed.',
    ready: 'OAuth acquired. Graph / Gmail API will be used after saving.',
    codeCopied: 'Microsoft sign-in code copied: {{code}}',
    codePrompt: 'Enter this code on the Microsoft sign-in page: {{code}}',
    microsoftSuccess: 'Signed in with Microsoft',
    googleSuccess: 'Signed in',
    cancelled: 'Microsoft sign-in cancelled',
    copied: 'Sign-in code copied',
    copyFailed: 'Copy failed. Enter the code manually.'
  },
  servers: {
    show: 'Set up servers manually',
    hide: 'Hide server settings',
    imap: 'IMAP server',
    smtp: 'SMTP server',
    port: 'Port',
    ewsUrl: 'EWS URL',
    ewsAuth: 'Authentication',
    ewsAuthIntegrated: 'Windows integrated (current user)',
    ewsAuthBasic: 'Basic',
    ewsAuthNtlm: 'NTLM',
    ewsUsername: 'Username (optional)',
    ewsUsernamePlaceholder: 'Leave blank to use your email address',
    ewsInsecure: 'Trust self-signed certificate',
    exchangeEws: 'Exchange · EWS',
    exchangeImap: 'IMAP · SMTP'
  },
  test: 'Test connection',
  saveEdit: 'Save changes',
  saveAdd: 'Add account',
  continueWith: 'Continue with {{provider}}',
  errors: {
    invalidEmail: 'Enter a complete email address',
    needCredential: 'Enter a password or sign in with OAuth',
    imapNeedsPassword: 'IMAP / SMTP accounts require a password, app password, or authorization code',
    oauthNeeded: 'Complete Google / Microsoft sign-in first, or switch the connection back to IMAP / SMTP',
    ewsUrlRequired: 'Enter the Exchange Web Services (EWS) URL, for example https://mail.example.com/EWS/Exchange.asmx',
    ewsAutodiscoverFailed: 'Autodiscover did not return an EWS endpoint. Enter the EWS URL manually or switch to IMAP / SMTP.'
  },
  toast: {
    updated: 'Account updated',
    added: 'Account added. Syncing now.'
  },
  device: {
    title: 'Finish Microsoft sign-in',
    description: 'The Microsoft sign-in page is open in your browser. Enter the code below and allow onemail to access mail; this window continues automatically when done.',
    copy: 'Copy code',
    reopen: 'Reopen sign-in page',
    waiting: 'Waiting for authorization… Code {{code}} is valid until {{time}}',
    cancel: 'Cancel sign-in'
  }
}
