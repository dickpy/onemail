export type ProviderId =
  | 'gmail'
  | 'cloudmail'
  | 'icloud'
  | 'outlook'
  | 'exchange'
  | 'yahoo'
  | 'fastmail'
  | 'zoho'
  | 'aol'
  | 'spacemail'
  | 'netease'
  | 'netease-enterprise'
  | 'qq'
  | 'exmail'
  | 'feishu'
  | 'aliyun'
  | 'mail189'
  | 'proton'
  | 'imap'

export type AuthKind = 'password' | 'oauth'
export type SyncKind = 'imap' | 'gmail' | 'graph' | 'ews' | 'cloudmail'
export type EwsAuth = 'integrated' | 'basic' | 'ntlm'
export type FolderKind = 'inbox' | 'sent' | 'drafts' | 'trash' | 'spam' | 'archive' | 'all' | 'flagged' | 'custom'

export interface ServerSettings {
  host: string
  port: number
  secure: boolean
  starttls?: boolean
  username?: string
}

export interface EwsSettings {
  url: string
  fallbackUrls?: string[]
  auth?: EwsAuth
  username?: string
  insecureTls?: boolean
}

export type ImapOAuthProvider = 'fastmail' | 'yahoo' | 'aol' | 'zoho'
export interface OAuthTokens {
  mailProvider?: ImapOAuthProvider
  accessToken: string
  refreshToken?: string
  expiresAt?: number
  scope?: string
  tokenType?: string
}

export interface OAuthDeviceCode {
  sessionId: string
  provider: 'microsoft'
  userCode: string
  verificationUri: string
  qr?: string
  expiresAt: number
  interval: number
}

export interface Account {
  mailProxy?: string
  id: string
  email: string
  displayName: string
  fullName: string
  provider: ProviderId
  cloudUrl?: string
  color: string
  avatar?: string
  auth: AuthKind
  sync: SyncKind
  imap: ServerSettings
  smtp: ServerSettings
  ews?: EwsSettings
  oauth?: OAuthTokens
  signature: string
  aliases: string[]
  enabled: boolean
  hidden: boolean
  notifications: boolean
  createdAt: number
  lastSyncAt?: number
  lastError?: string
  syncSince?: number
  sharedMailboxOwnerId?: string
}

export interface AccountSecret {
  password?: string
}

export interface Folder {
  accountId: string
  path: string
  name: string
  delimiter: string
  kind: FolderKind
  specialUse?: string
  total: number
  unread: number
  uidValidity?: string
  uidNext?: number
  highestModseq?: string
  parentPath?: string
}

export interface Label {
  id: string
  accountId: string
  name: string
  color: string
  serverName: string
  kind: 'label' | 'folder'
}

export interface Attachment {
  id: string
  filename: string
  contentType: string
  size: number
  contentId?: string
  inline?: boolean
  path?: string
  dataUrl?: string
}

export interface Address {
  name: string
  email: string
}

export interface MessageSummary {
  id: string
  accountId: string
  folderPath: string
  uid: number
  remoteId?: string
  messageId: string
  threadId?: string
  subject: string
  from: Address
  to: Address[]
  cc: Address[]
  date: number
  snippet: string
  unread: boolean
  starred: boolean
  answered: boolean
  draft: boolean
  hasAttachments: boolean
  labels: string[]
  category?: string
  categorySource?: CategorySource
  pinned?: boolean
  snoozedUntil?: number
  size?: number
  listUnsubscribe?: string
  threadCount?: number
  attachmentTotal?: number
  firstAttachment?: Attachment
  accountColor?: string
  accountLabel?: string
  accountEmail?: string
  deadline?: string
  dueAt?: number
  completed?: boolean
  cardHint?: Pick<CoreInfoData, 'kind' | 'value' | 'details'> & {
    start?: number
    allDay?: boolean
    cancelled?: boolean
  }
  cardPreference?: CoreInfoKind | 'none'
  task?: 'reply' | 'action' | 'other'
  important?: boolean
  localDraftId?: string
  attachments?: Attachment[]
}

export interface MessageDetail extends MessageSummary {
  to: Address[]
  cc: Address[]
  bcc: Address[]
  replyTo: Address[]
  text: string
  html: string
  rawHeaders: Record<string, string>
  attachments: Attachment[]
  inReplyTo?: string
  references: string[]
  listUnsubscribe?: string
  listUnsubscribePost?: string
  calendarText?: string
  remoteImagesBlocked: boolean
}

export type CoreInfoKind = 'otp' | 'invoice' | 'meeting' | 'parcel' | 'request' | 'contract' | 'digest' | 'foreign'

export interface CoreInfoData {
  kind: CoreInfoKind
  value: string
  details: string[]
  copyValue?: string
  codes?: string[]
  expiresAt?: number
  quote?: string
  invoiceNumber?: string
  invoiceDate?: string
  attachmentIds: string[]
  links: string[]
  event?: {
    title: string
    start: number
    end: number
    location?: string
    organizer?: Address
    invitationId?: string
    recurrenceId?: string
    sequence: number
    allDay: boolean
    invitees: string[]
    method?: string
    uncertain?: boolean
    timeZone?: string
    cancelled?: boolean
  }
  confidence: number
}

export interface MailAttachmentItem {
  messageId: string
  accountId: string
  accountEmail: string
  subject: string
  sender: Address
  date: number
  attachment: Attachment
  contentIndexed?: boolean
  match?: { excerpt: string; page?: number }
  invoice?: {
    amount?: string
    invoiceNumber?: string
    date?: string
    issuer?: string
    settled?: boolean
    key: string
    legacyKey?: string
    review?: boolean
  }
  digest?: string
}

export type FlowItemKind = 'reply' | 'action' | 'waiting' | 'promise' | 'manual'
export type FlowItemStatus = 'open' | 'done' | 'snoozed'

export interface FlowItem {
  id: string
  kind: FlowItemKind
  status: FlowItemStatus
  title: string
  description: string
  accountId?: string
  messageId?: string
  threadId?: string
  createdAt: number
  dueAt?: number
  snoozedUntil?: number
  counterpart?: string
  pendingRecipients?: string[]
  recipients?: Address[]
  sentId?: string
  incomingId?: string
  sentSubject?: string
  notified?: boolean
  source: 'mail' | 'manual'
}

export interface FlowList {
  items: FlowItem[]
  counts: Record<FlowItemStatus, number>
}

export interface AttachmentQuery extends MailRange {
  text?: string
  sender?: string
  reviewOnly?: boolean
  searchId?: string
  person?: string
  after?: number
  before?: number
  accountId?: string
  kind?: 'all' | 'invoice' | 'document' | 'image' | 'archive' | 'other'
  limit?: number
  offset?: number
}

export interface SavedSearch {
  id: string
  name: string
  text: string
  query?: SearchQuery
  createdAt: number
}

export interface DraftAttachment {
  id: string
  filename: string
  contentType: string
  size: number
  path: string
  contentId?: string
}

export interface MailBodyStyle {
  fontSize: number
  lineHeight: number
  fontFamily: 'sans' | 'serif' | 'mono'
  textAlign: 'left' | 'center' | 'right'
}

export interface Draft {
  id: string
  accountId: string
  mode: 'new' | 'reply' | 'replyAll' | 'forward'
  to: Address[]
  cc: Address[]
  bcc: Address[]
  from?: string
  subject: string
  text: string
  html: string
  inReplyTo?: string
  references: string[]
  attachments: DraftAttachment[]
  bodyStyle?: MailBodyStyle
  updatedAt: number
  sendAt?: number
  remoteDraftUid?: number
  remoteDraftFolder?: string
  remoteDraftId?: string
  sourceId?: string
  followUpDays?: number
  followUpAt?: number
  calendarReply?: CalendarReply
  keepTask?: boolean
}

export interface CalendarReply {
  messageId: string
  response: 'ACCEPTED' | 'TENTATIVE' | 'DECLINED'
}

export interface SendRequest {
  accountId: string
  from?: string
  to: Address[]
  cc: Address[]
  bcc: Address[]
  subject: string
  text: string
  html: string
  inReplyTo?: string
  references: string[]
  attachments: DraftAttachment[]
  trackOpens?: boolean
  wrapLinks?: boolean
  sendAt?: number
  sourceId?: string
  followUpDays?: number
  followUpAt?: number
  calendarReply?: CalendarReply
  keepTask?: boolean
  draftId?: string
  mode?: Draft['mode']
}

export interface ScheduledSend {
  id: string
  sendAt: number
  subject: string
  to: Address[]
  request: SendRequest
  attempts?: number
  lastError?: string
  status?: 'queued' | 'sending' | 'failed' | 'uncertain'
}

export interface RuleCondition {
  field: 'from' | 'to' | 'subject' | 'body' | 'account' | 'hasAttachment' | 'label' | 'unread' | 'starred' | 'date'
  operator: 'contains' | 'is' | 'notContains' | 'before' | 'after' | 'isTrue' | 'oneOf'
  value: string
}

export interface RuleAction {
  type: 'move' | 'label' | 'category' | 'markRead' | 'star' | 'notify' | 'delete' | 'spam' | 'archive' | 'pin' | 'saveInvoice'
  value?: string
  groupByMonth?: boolean
}

export interface RuleMatch extends MessageSummary {
  destinations?: string[]
  skip?: 'done' | 'missingDate' | 'missingFile' | 'duplicateInvoice'
}

export interface Rule {
  id: string
  name: string
  enabled: boolean
  match: 'all' | 'any'
  conditions: RuleCondition[]
  actions: RuleAction[]
  enabledAt?: number
  accountIds?: string[]
}

export interface RuleResult {
  id: string
  ruleId: string
  messageId: string
  subject: string
  time: number
  status: 'done' | 'failed' | 'undone'
  error?: string
  canUndo?: boolean
  files: string[]
  destinations?: string[]
  completed: number
  actions: RuleAction[]
  internetId: string
  previous?: { unread: boolean; starred: boolean; pinned: boolean; labels: string[] }
}

export interface Contact {
  id: string
  name: string
  email: string
  avatar?: string
  vip: boolean
  blocked: boolean
  lastSeenAt?: number
  messageCount: number
  notes?: string
  company?: string
  accountIds?: string[]
}

export interface CalendarEvent {
  id: string
  accountId?: string
  calendarName: string
  color: string
  title: string
  location?: string
  notes?: string
  start: number
  end: number
  allDay: boolean
  attendees: Address[]
  organizer?: Address
  invitationMessageId?: string
  invitationKey?: string
  sequence?: number
  invitationDate?: number
  status?: 'confirmed' | 'tentative' | 'declined' | 'cancelled'
  recurrence?: string
}

export interface Note {
  id: string
  title: string
  text: string
  color: string
  pinned: boolean
  createdAt: number
  updatedAt: number
}

export type AIProvider = 'openai' | 'anthropic' | 'groq' | 'openrouter' | 'local' | 'apple'

export type MailCategory = 'Primary' | 'Updates' | 'Promotions' | 'Social' | 'Newsletters' | 'Receipts' | 'Forums'
export type CategorySource = 'rule' | 'llm' | 'user'

export type ModelAssignments = Pick<AISettings, 'model' | 'summaryModel' | 'draftModel' | 'classificationModel' | 'analysisModel'>

export interface ModelProfile {
  context?: number
  output?: number
  inputPrice?: number
  outputPrice?: number
  effort?: 'low' | 'medium' | 'high'
  nativeEffort?: boolean
}

export interface AIChannel {
  profiles?: Record<string, ModelProfile>
  loginProvider?: import('./aiProviders').LoginProvider
  id: string
  name: string
  baseUrl: string
  apiKey: string
  models: string[]
  assignments?: ModelAssignments
  manualModels?: string[]
  preset?: string
}

export interface ModelRef {
  channelId: string
  model: string
}

export interface ModelRoles {
  default?: ModelRef
  summary?: ModelRef
  draft?: ModelRef
  classification?: ModelRef
  analysis?: ModelRef
}

export interface AISettings {
  channels: AIChannel[]
  activeChannelId: string
  accountChannels?: Record<string, string>
  modelRefs?: ModelRoles
  model: string
  summaryModel: string
  draftModel: string
  allowMailContent: boolean
  localOnly: boolean
  localAccountIds: string[]
  writing: Record<string, { tone: string; learn: boolean }>
  classificationModel: string
  analysisModel: string
  dailyTokenBudget: number
  concurrency: number
  autoInsights: boolean
  temperature: number
  dailyBrief: { enabled: boolean; time: string }
  smartCategory: { enabled: boolean }
  provider?: AIProvider
  apiKey?: string
  baseUrl?: string
}

export interface NotificationSettings {
  enabled: boolean
  onlyVip: boolean
  sound: boolean
  soundName: string
  perAccount: Record<string, boolean>
  quietHours: { enabled: boolean; start: string; end: string }
  showPreview: boolean
  badge: boolean
  floatingPanel: boolean
  floatingPosition: 'top-right' | 'bottom-right'
}

export const desktopStyles = ['mist', 'pure', 'stationery', 'paper', 'carbon', 'forest', 'iris', 'sand', 'codex', 'claude'] as const

export interface ThemeAdjustments {
  material?: 'solid' | 'glass' | 'paper'
  font?: 'sans' | 'serif' | 'mono'
  rows?: 'classic' | 'cards' | 'editorial' | 'line'
  pane?: 'right' | 'bottom' | 'off'
  toolbar?: 'plain' | 'float' | 'rule'
  icons?: 'fine' | 'round' | 'bold'
  motion?: 'still' | 'lift'
  radius?: number
  gap?: number
  light?: string
  dark?: string
}

export interface AppearanceSettings {
  adjustments?: Partial<Record<(typeof desktopStyles)[number], ThemeAdjustments>>
  desktopStyle?: (typeof desktopStyles)[number]
  theme: 'system' | 'light' | 'dark'
  themePluginId?: string
  backgroundImage?: string
  accent: string
  density: 'comfortable' | 'standard' | 'compact'
  fontSize: number
  messageList: 'comfortable' | 'compact' | 'single'
  showAvatars: boolean
  accountColorInList: boolean
  readingPane: 'right' | 'bottom' | 'off'
  sidebarWidth: number
  listWidth: number
  fontScale: number
  corners: number
  reducedMotion: boolean
}

export interface ReadingSettings {
  hiddenCards?: CoreInfoKind[]
  cardDisabledAccounts?: string[]
  markReadOnOpen: boolean
  markReadDelay: number
  loadRemoteImages: 'never' | 'ask' | 'always'
  blockTrackers: boolean
  conversationView: boolean
  swipeAction: 'archive' | 'delete' | 'none'
  textSize: number
  translationTarget: string
}

export interface SmartInboxSettings {
  enabled: boolean
  categories: string[]
  vipOnlyNotifications: boolean
}

export interface SyncSettings {
  intervalSeconds: number
  idle: boolean
  syncOnLaunch: boolean
  syncWindowDays: number
  searchCachedAttachments?: boolean
  downloadAttachments: boolean
  syncLabels: boolean
  syncSignatures: boolean
  lan: {
    enabled: boolean
    port: number
    peerUrl: string
    code: string
    lastSyncAt?: number
  }
}

export interface MCPSettings {
  enabled: boolean
  port: number
  requireApproval: boolean
  readOnly: boolean
  allowedTools: string[]
}

export interface LanSyncInfo {
  enabled: boolean
  port: number
  code: string
  link: string
  addresses: string[]
  peerUrl: string
  lastSyncAt?: number
}

export interface Settings {
  appearance: AppearanceSettings
  reading: ReadingSettings
  notifications: NotificationSettings
  ai: AISettings
  smartInbox: SmartInboxSettings
  sync: SyncSettings
  mcp: MCPSettings
  signatures: Record<string, string>
  shortcuts: Record<string, string>
  privacy: {
    blockTrackers: boolean
    stripTrackingPixels: boolean
    proxyLinks: boolean
    trackingBaseUrl: string
    sendReadReceipts: boolean
  }
  general: {
    launchAtLogin: boolean
    minimizeToTray: boolean
    closeToTray: boolean
    language: 'zh-CN' | 'en'
    checkUpdates: boolean
    autoUpdate: boolean
    updateSource?: 'auto' | 'official' | 'github'
    appLock: boolean
    sendUndoSeconds: number
  }
  sounds: {
    newMail: boolean
    sent: boolean
    error: boolean
    volume: number
  }
  oauth: {
    microsoftClientId: string
    googleClientId: string
    mailClients?: Partial<Record<ImapOAuthProvider,string>>
    redirectPort: number
    tenant: string
  }
  folderVisibility?: Record<string, 'auto' | 'always' | 'nonempty' | 'more' | 'hidden'>
  folderPins?: string[]
  folderOrder?: string[]
  folderSync?: Record<string, boolean>
  translationPreferences?: Record<string, 'always' | 'never'>
  signatureProfiles?: Record<string, SignatureProfile[]>
  defaultSignatures?: Record<string, { new?: string; reply?: string }>
  agentFolders?: Record<string, string[]>
  autoReplies?: Record<string, AutoReplySettings>
}

export interface AutoReplySettings {
  status: 'disabled' | 'alwaysEnabled' | 'scheduled'
  externalAudience: 'none' | 'contactsOnly' | 'all'
  internalReplyMessage: string
  externalReplyMessage: string
  scheduledStartDateTime?: string
  scheduledEndDateTime?: string
}

export interface AgentActivity {
  id: string
  time: number
  tool: string
  summary: string
  count: number
  undoable: boolean
  changes?: { id: string; unread: boolean; starred: boolean; pinned: boolean; labels: string[] }[]
}

export interface SignatureProfile {
  id: string
  name: string
  text: string
  identity?: string
}

export interface StorageUsage {
  database: number
  attachments: number
  previews: number
  indexes: number
  backups: number
  total: number
}

export interface AccountInput {
  mailProxy?: string
  cloudUrl?: string
  email: string
  displayName?: string
  fullName?: string
  password?: string
  provider?: ProviderId
  auth?: AuthKind
  sync?: SyncKind
  imap?: Partial<ServerSettings>
  smtp?: Partial<ServerSettings>
  ews?: Partial<EwsSettings>
  oauth?: OAuthTokens
  signature?: string
  aliases?: string[]
}

export interface DetectedConfig {
  provider: ProviderId
  source: 'known' | 'dns' | 'thunderbird' | 'domain' | 'autodiscover'
  imap: ServerSettings
  smtp: ServerSettings
  ews?: EwsSettings
  auth: AuthKind
  sync: SyncKind
  note?: string
}

export interface SyncStatus {
  accountId: string
  state: 'idle' | 'connecting' | 'syncing' | 'offline' | 'error'
  message?: string
  lastSyncAt?: number
  progress?: number
}

export interface AppSnapshot {
  accounts: Account[]
  folders: Folder[]
  labels: Label[]
  messages: MessageSummary[]
  selectedMessage?: MessageDetail
  settings: Settings
  syncStatus: SyncStatus[]
  totalUnread: number
}

export type TaskView = 'needsReply' | 'action' | 'waiting' | 'snoozed' | 'important' | 'vip'

export interface MailRange {
  accountIds?: string[]
}

export interface SearchQuery extends MailRange {
  text: string
  person?: string
  accountId?: string
  folderPath?: string
  label?: string
  from?: string
  unread?: boolean
  starred?: boolean
  hasAttachment?: boolean
  before?: number
  after?: number
  task?: TaskView
  limit?: number
  offset?: number
}

export interface ListQuery extends MailRange {
  accountId?: string
  folderPath?: string
  label?: string
  unified?: 'inbox' | 'sent' | 'drafts' | 'spam' | 'trash' | 'archive' | 'all'
  category?: string
  starred?: boolean
  unread?: boolean
  task?: TaskView
  after?: number
  before?: number
  newestFirst?: boolean
  limit?: number
  offset?: number
}

export interface AIRequest {
  kind: 'summary' | 'reply' | 'draft' | 'rewrite' | 'translate' | 'ask'
  messageIds?: string[]
  text?: string
  instruction?: string
  tone?: string
  language?: string
  thread?: boolean
  accountId?: string
  accountIds?: string[]
  requestId?: string
  force?: boolean
  stream?: boolean
}

export interface AIResult {
  text: string
  model: string
  provider: string
}

export interface AIUsageEvent {
  costUSD?: number
  id: string
  at: number
  kind: AIRequest['kind']
  model: string
  provider: string
  promptTokens: number
  completionTokens: number
  totalTokens: number
  estimated: boolean
  durationMs: number
}

export interface AIUsageSnapshot {
  events: AIUsageEvent[]
  totalEvents: number
}

export interface AIModelRequest {
  channelId?: string
  baseUrl: string
  apiKey?: string
  loginProvider?: string
}

export interface AIModelList {
  models: string[]
}

export type AgentEngine = 'builtin' | 'codex' | 'claude'

export interface AgentEngineAvailability {
  engine: AgentEngine
  available: boolean
  binary?: string
}

export type AgentEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'ultra' | 'persistent'

export interface AgentContext {
  workspace?: boolean
  resources?: { name: string; text: string }[]
  editingDraft?: { subject: string; text: string }
  files?: { messageId: string; attachmentId: string }[]
  messageId?: string
  messageIds?: string[]
  accountId?: string
  scopeLabel?: string
  accountIds?: string[]
}

export interface AgentStartRequest {
  sessionId?: string
  engine?: AgentEngine
  model?: string
  channelId?: string
  effort?: AgentEffort
  prompt: string
  context?: AgentContext
}

export interface AgentModelOption {
  id: string
  label: string
  hint?: string
  channelId?: string
  channel?: string
  provider?: string
  efforts?: AgentEffort[]
  defaultEffort?: AgentEffort
}

export interface AgentModelCatalog {
  engine: AgentEngine
  models: AgentModelOption[]
  defaultModel: string
  defaultChannelId?: string
  efforts: AgentEffort[]
  hint?: string
}

export interface AgentSource {
  id: string
  number: number
  subject: string
  sender: string
  date: number
  snippet: string
}

export interface AgentSession {
  pinned?: boolean
  id: string
  title: string
  engine: AgentEngine
  createdAt: number
  updatedAt: number
}

export interface AgentMessage {
  sources?: AgentSource[]
  id: string
  sessionId: string
  role: 'user' | 'assistant' | 'process'
  content: string
  createdAt: number
}

export interface AgentToolStep {
  id: string
  name: string
  detail: string
  result?: string
  ok?: boolean
}

export interface AgentProcessEntry {
  kind: 'reasoning' | 'note' | 'tool'
  text?: string
  tool?: AgentToolStep
}

export interface AgentProcessTrace {
  startedAt: number
  durationMs?: number
  entries: AgentProcessEntry[]
}

export interface UpdateInfo {
  current: string
  latest?: string
  url?: string
  digest?: string
  size?: number
  publishedAt?: string
  notes?: string
  source?: 'official' | 'github'
  downloaded?: boolean
  updateAvailable: boolean
  message: string
}

export interface UpdateStatusEvent {
  state: 'checking' | 'downloading' | 'installing' | 'downloaded' | 'error' | 'idle'
  info?: UpdateInfo
  percent?: number
  message?: string
}

export interface ReplyCandidate {
  label: string
  description: string
  text: string
}

export interface DailyBrief {
  date: string
  text: string
  generatedAt: number
  total: number
  unread: number
  model: string
  provider: string
  items: BriefItem[]
  start: number
  end: number
  truncated: boolean
}

export interface BriefItem {
  messageId: string
  section: 'reply' | 'action' | 'other'
  text: string
  subject: string
  sender: string
  accountId: string
  date: number
  quote?: string
}

export interface MailInsight {
  summary: string
  points: { label: string; value: string; quote: string }[]
  intents: string[]
  local: boolean
}

export interface AttachmentPreview {
  kind: 'image' | 'pdf' | 'text' | 'document' | 'other'
  content: string
}

export interface KbDocument {
  id: string
  name: string
  ext: string
  category: string
  tags: string[]
  size: number
  sha256: string
  note: string
  starred: boolean
  wordCount: number
  createdAt: number
  updatedAt: number
  sourceMail?: {
    messageId: string
    subject: string
    from: string
    fromEmail?: string
    date: number
    accountId?: string
    ruleId?: string
  }
}

export interface KbAutoImportRule {
  id: string
  name: string
  enabled: boolean
  accountIds: string[]
  fromContains: string
  subjectContains: string
  excludeContains: string
  extensions: string[]
  category: string
  tags: string[]
}

export interface KbAutoImportConfig {
  enabled: boolean
  rules: KbAutoImportRule[]
}

export interface KbAutoImportRecord {
  id: string
  docId?: string
  filename: string
  subject: string
  from: string
  date: number
  status: 'imported' | 'duplicate' | 'skipped' | 'error'
  reason?: string
}

export interface KbAutoImportState extends KbAutoImportConfig {
  importedCount: number
  lastRunAt?: number
  running?: boolean
  recent: KbAutoImportRecord[]
}

export interface KbAutoImportScanResult {
  scannedMessages: number
  imported: number
  duplicates: number
  skipped: number
  errors: number
}

export interface KbCategory {
  id: string
  name: string
  color: string
  sortOrder: number
  createdAt: number
  updatedAt: number
}

export interface KbLibraryData {
  docs: KbDocument[]
  categories: KbCategory[]
  totalBytes: number
}

export interface KbDocPreview {
  kind: 'pdf' | 'document' | 'text' | 'csv' | 'html' | 'unsupported'
  content: string
  text: string
}

export interface KbImportResult {
  imported: KbDocument[]
  errors: { name: string; message: string }[]
}

export type AgentEvent =
  | { type: 'session'; sessionId: string; engine: AgentEngine }
  | { type: 'text-delta'; sessionId: string; text: string }
  | { type: 'reasoning-delta'; sessionId: string; text: string }
  | { type: 'tool-call'; sessionId: string; id: string; name: string; args: Record<string, unknown>; summary: string }
  | { type: 'tool-result'; sessionId: string; id: string; name: string; ok: boolean; summary: string }
  | {
      type: 'done'
      sessionId: string
      model: string
      provider: string
      promptTokens: number
      completionTokens: number
      totalTokens: number
      estimated: boolean
      durationMs: number
    }
  | { type: 'error'; sessionId: string; message: string }
  | { type: 'sources'; sessionId: string; sources: AgentSource[] }

export interface McpApproval {
  id: string
  tool: string
  summary: string
  args: Record<string, unknown>
  items?: { id: string; subject: string; sender: string; account: string }[]
  sessionId?: string
}

export interface ImportResult {
  accounts: number
  messages: number
  settings: boolean
}

export type AppEvent =
  | { type: 'window-closed'; payload: null }
  | { type: 'agent-tasks'; payload: null }
  | { type: 'snapshot'; payload: AppSnapshot }
  | { type: 'messages'; payload: MessageSummary[] }
  | { type: 'message'; payload: MessageDetail }
  | { type: 'sync'; payload: SyncStatus }
  | { type: 'accounts'; payload: Account[] }
  | { type: 'folders'; payload: Folder[] }
  | { type: 'labels'; payload: Label[] }
  | { type: 'toast'; payload: { kind: 'info' | 'success' | 'error'; text: string } }
  | { type: 'compose'; payload: Partial<Draft> }
  | { type: 'new-mail'; payload: MessageSummary }
  | { type: 'settings'; payload: Settings }
  | { type: 'update-available'; payload: UpdateInfo }
  | { type: 'update-progress'; payload: { percent: number; downloaded: number; total: number } }
  | { type: 'update-status'; payload: UpdateStatusEvent }
  | { type: 'ai-stream'; payload: { requestId: string; delta: string } }
  | { type: 'mcp-approval'; payload: McpApproval }
  | { type: 'approval-ended'; payload: string }
  | { type: 'mail-changed' }
  | { type: 'kb-library-changed'; payload?: { imported?: number } }
  | { type: 'agent'; payload: AgentEvent }

export interface OnemailAPI {
  platform: string
  appVersion: string
  pluginList(): Promise<InstalledPlugin[]>
  pluginInstall(id: string): Promise<InstalledPlugin[]>
  pluginUninstall(id: string): Promise<InstalledPlugin[]>
  pluginUpdate(id: string): Promise<InstalledPlugin[]>
  themeGet(id: string): Promise<ThemePackage | null>
  themeSetBackground(data: number[], ext: string): Promise<string>
  themeClearBackground(): Promise<void>
  pluginInvoke(id: string, method: string, args: Record<string, unknown>): Promise<unknown>
  marketState(): Promise<MarketState>
  marketSync(force?: boolean): Promise<MarketState>
  getSnapshot(): Promise<AppSnapshot>
  detectAccount(email: string): Promise<DetectedConfig>
  addAccount(input: AccountInput): Promise<Account>
  updateAccount(account: Account, password?: string): Promise<Account>
  removeAccount(accountId: string): Promise<void>
  reconnectAccount(accountId: string): Promise<void>
  onMailCheck(fn: (step:string) => void): () => void
  checkGmailNetwork(proxy?: string): Promise<{ ok: boolean; message: string }>
  testAccount(input: AccountInput): Promise<{ ok: boolean; message: string }>
  cancelBrowserOAuth(): Promise<void>
  imapOAuthProviders(): Promise<ImapOAuthProvider[]>
  imapOAuthStart(provider: ImapOAuthProvider, email: string, proxy?: string): Promise<OAuthTokens & { email: string }>
  oauthStart(provider: 'microsoft' | 'google', email?: string, proxy?: string): Promise<OAuthTokens & { email?: string }>
  oauthComplete(provider: 'microsoft' | 'google', code: string, state: string): Promise<OAuthTokens>
  oauthDeviceStart(provider: 'microsoft', proxy?: string): Promise<OAuthDeviceCode>
  oauthDevicePoll(sessionId: string): Promise<OAuthTokens & {email?: string}>
  oauthDeviceCancel(sessionId: string): Promise<void>
  listMessages(query: ListQuery): Promise<MessageSummary[]>
  listThread(messageId: string): Promise<MessageSummary[]>
  mailCounts(range: MailRange): Promise<Record<string, number>>
  mailUnreadByAccount(): Promise<Record<string, number>>
  listDrafts(): Promise<Draft[]>
  interpretSearch(text: string, range: MailRange, requestId: string): Promise<SearchQuery>
  searchMessages(query: SearchQuery): Promise<MessageSummary[]>
  searchRemote(accountId: string, text: string): Promise<MessageSummary[]>
  getMessage(messageId: string): Promise<MessageDetail>
  forgetMessage(messageId: string): Promise<void>
  syncAccount(accountId?: string): Promise<void>
  syncFolder(accountId: string, folderPath: string): Promise<void>
  setFlags(
    messageIds: string[],
    flags: { seen?: boolean; flagged?: boolean; deleted?: boolean; answered?: boolean }
  ): Promise<void>
  moveMessages(messageIds: string[], targetFolder: string): Promise<void>
  copyMessages(messageIds: string[], targetFolder: string): Promise<void>
  markFoldersRead(targets: { accountId: string; folderPath: string }[]): Promise<number>
  archiveMessages(messageIds: string[]): Promise<void>
  deleteMessages(messageIds: string[]): Promise<void>
  spamMessages(messageIds: string[]): Promise<void>
  setLabels(messageIds: string[], labels: string[], add: boolean): Promise<void>
  pinMessages(messageIds: string[], pinned: boolean): Promise<void>
  setMessageCategory(messageIds: string[], category: MailCategory): Promise<void>
  classifyMail(limit?: number): Promise<{ updated: number; total: number }>
  snoozeMessages(messageIds: string[], until: number): Promise<void>
  saveDraft(draft: Draft): Promise<Draft>
  syncDraft(draft: Draft): Promise<Draft>
  deleteDraft(draftId: string): Promise<void>
  sendMail(request: SendRequest): Promise<{ ok: boolean; messageId?: string }>
  scheduleMail(request: SendRequest): Promise<ScheduledSend>
  listScheduled(): Promise<ScheduledSend[]>
  cancelScheduled(id: string): Promise<Draft>
  rescheduleMail(id: string, sendAt: number, checked?: boolean): Promise<void>
  listAttachmentItems(query: AttachmentQuery): Promise<MailAttachmentItem[]>
  clearAttachmentIndex(): Promise<void>
  cancelAttachmentSearch(id: string): void
  exportAttachmentCsv(query: AttachmentQuery): Promise<string | null>
  saveAttachmentBatch(
    items: { messageId: string; part: string }[]
  ): Promise<{ count: number; failed: string[]; cancelled: boolean }>
  markInvoice(messageId: string, part: string, settled: boolean): Promise<void>
  chooseCard(id: string, internetId: string, kind: MessageSummary['cardPreference']): Promise<MessageSummary>
  listFlow(range: MailRange): Promise<FlowList>
  setFlowStatus(id: string, status: FlowItemStatus, until?: number): Promise<void>
  createFlowTask(accountId: string, title: string, dueAt?: number): Promise<FlowItem>
  listSavedSearches(): Promise<SavedSearch[]>
  saveSavedSearch(search: SavedSearch): Promise<SavedSearch>
  deleteSavedSearch(id: string): Promise<void>
  moveSavedSearch(id: string, direction: -1 | 1): Promise<SavedSearch[]>
  saveAttachment(messageId: string, attachmentId: string): Promise<string | null>
  previewAttachment(messageId: string, attachmentId: string): Promise<AttachmentPreview>
  downloadAttachments(messageId: string, ids: string[]): Promise<number>
  dragAttachment(messageId: string, attachmentId: string): void
  filePath(file: File): string
  saveEml(messageId: string): Promise<string | null>
  forwardAsAttachments(messageIds: string[]): Promise<DraftAttachment[]>
  pickAttachments(): Promise<DraftAttachment[]>
  saveInlineImage(dataUrl: string, filename: string): Promise<DraftAttachment>
  previewLocalFile(path: string): Promise<AttachmentPreview>
  openPath(path: string): Promise<string>
  listFolders(accountId: string): Promise<Folder[]>
  createFolder(accountId: string, path: string): Promise<Folder>
  renameFolder(accountId: string, path: string, newName: string): Promise<void>
  deleteFolder(accountId: string, path: string): Promise<void>
  listLabels(accountId?: string): Promise<Label[]>
  createLabel(accountId: string, name: string, color: string): Promise<Label>
  updateLabel(label: Label): Promise<void>
  deleteLabel(labelId: string): Promise<void>
  listRules(): Promise<Rule[]>
  saveRule(rule: Rule): Promise<Rule>
  deleteRule(ruleId: string): Promise<void>
  previewRule(rule: Rule): Promise<RuleMatch[]>
  applyRules(rule: Rule, ids: string[]): Promise<RuleResult[]>
  listRuleResults(ruleId: string): Promise<RuleResult[]>
  undoRule(id: string): Promise<void>
  retryRule(id: string): Promise<RuleResult>
  chooseRuleFolder(): Promise<string | undefined>
  listContacts(): Promise<Contact[]>
  saveContact(contact: Contact): Promise<Contact>
  deleteContact(contactId: string): Promise<void>
  listCalendar(): Promise<CalendarEvent[]>
  saveEvent(event: CalendarEvent): Promise<CalendarEvent>
  inviteStatus(
    id: string
  ): Promise<{ added: boolean; stale: boolean; response?: CalendarReply['response']; conflict?: string }>
  addInvitation(id: string): Promise<void>
  deleteEvent(eventId: string): Promise<void>
  listNotes(): Promise<Note[]>
  saveNote(note: Note): Promise<Note>
  deleteNote(noteId: string): Promise<void>
  getSettings(): Promise<Settings>
  saveSettings(settings: Settings): Promise<Settings>
  ai(request: AIRequest): Promise<AIResult>
  insights(id: string, requestId: string, force?: boolean): Promise<MailInsight>
  cancelAI(requestId: string): void
  aiUsage(limit?: number): Promise<AIUsageSnapshot>
  localAIEndpoint(service: 'magpie' | 'ollama'): Promise<string>
  signInAI(provider: import('./aiProviders').LoginProvider, inputs?: Record<string, string>): Promise<{ ok: boolean; message?: string }>
  listAIModels(request: AIModelRequest): Promise<AIModelList>
  testAI(): Promise<{ ok: boolean; message: string }>
  importWorkspaceFiles(): Promise<{name:string; text:string; html?:string; pdf?:Uint8Array; error?:string}[]>
  kbList(): Promise<KbLibraryData>
  kbImportFiles(input: { filePaths?: string[]; category?: string; tags?: string[] }): Promise<KbImportResult>
  kbCreateNote(input: { name: string; content?: string; category?: string; tags?: string[] }): Promise<KbDocument>
  kbUpdateDoc(id: string, patch: Partial<Pick<KbDocument, 'name' | 'category' | 'tags' | 'note' | 'starred'>>): Promise<KbDocument>
  kbUpdateDocs(ids: string[], patch: Partial<Pick<KbDocument, 'category' | 'tags' | 'starred'>>): Promise<void>
  kbDeleteDocs(ids: string[]): Promise<void>
  kbSaveCategory(input: { id?: string; name: string; color?: string }): Promise<KbCategory>
  kbDeleteCategory(id: string): Promise<void>
  kbPreview(id: string): Promise<KbDocPreview>
  kbExportDocs(ids: string[]): Promise<number>
  kbOpenFile(id: string): Promise<void>
  kbAutoImportGet(): Promise<KbAutoImportState>
  kbAutoImportSave(config: KbAutoImportConfig): Promise<KbAutoImportState>
  kbAutoImportScan(days: number): Promise<KbAutoImportScanResult>
  agentStart(request: AgentStartRequest): Promise<{ sessionId: string }>
  agentCancel(sessionId: string): Promise<void>
  automation: import('./automation').AutomationAPI
  taskState(): Promise<import('./agentSchedule').TaskState>
  taskSave(task: import('./agentSchedule').AgentTaskInput): Promise<void>
  taskDelete(id: string): Promise<void>
  taskRun(id: string): Promise<void>
  agentModels(engine: AgentEngine): Promise<AgentModelCatalog>
  agentEngines(): Promise<AgentEngineAvailability[]>
  agentHistory(sessionId: string, limit?: number, range?: MailRange): Promise<AgentMessage[]>
  updateAgentSession(id: string, change: { title?: string; pinned?: boolean; remove?: boolean }, range: MailRange): Promise<void>
  agentSessions(limit?: number, range?: MailRange): Promise<AgentSession[]>
  suggestReplies(messageId: string, requestId?: string): Promise<ReplyCandidate[]>
  getDailyBrief(force?: boolean, range?: MailRange, requestId?: string): Promise<DailyBrief>
  unsubscribe(messageId: string): Promise<{ ok: boolean; message: string }>
  exportData(): Promise<string | null>
  importData(): Promise<ImportResult>
  startMCP(): Promise<{ ok: boolean; port: number; url: string }>
  mcpStatus(): Promise<{ running: boolean; port: number; url: string }>
  stopMCP(): Promise<void>
  configureMcpForCodex(): Promise<{ path: string; url: string }>
  openExternal(url: string): Promise<void>
  setUnreadCount(count: number): Promise<boolean>
  showMessageWindow(messageId: string): Promise<void>
  openConversationWindow(messageId: string): Promise<void>
  showComposeWindow(draft?: Partial<Draft>): Promise<void>
  minimize(): void
  maximize(): void
  close(): void
  onEvent(callback: (event: AppEvent) => void): () => void
  onOpenMessage(callback: (messageId: string) => void): () => void
  onMailAction(
    callback: (id: string, accountId: string, action: 'open' | 'reply' | 'archive' | 'later') => void
  ): () => void
  onSyncAll(callback: () => void): () => void
  onPalette(callback: () => void): () => void
  onAttachFiles(callback: (attachments: DraftAttachment[]) => void): () => void
  securityStatus(): Promise<{ locked: boolean; hasPin: boolean }>
  unlock(pin: string): Promise<boolean>
  setPin(pin: string | null): Promise<void>
  resolveMcpApproval(id: string, approved: boolean, selected?: string[]): Promise<void>
  checkUpdate(): Promise<UpdateInfo>
  downloadUpdate(url: string, digest?: string, size?: number, install?: boolean): Promise<{ ok: boolean; message: string }>
  getUpdateStatus(): Promise<UpdateStatusEvent | null>
  installUpdate(): Promise<{ ok: boolean; message: string }>
  importInlineData(item: { name?: string; data?: string; type?: string }): Promise<DraftAttachment | null>
  previewFloatingPanel(): Promise<void>
  helloStatus(): Promise<{ ok: boolean; result: string }>
  helloVerify(): Promise<{ ok: boolean; result: string }>
  createTransfer(): Promise<{ code: string; payload: string }>
  importTransfer(code: string, payload: string): Promise<{ accounts: number; settings: boolean }>
  storageUsage(): Promise<StorageUsage>
  listAgentActivity(): Promise<AgentActivity[]>
  undoAgentActivity(id: string): Promise<{ ok: boolean; message: string }>
  getAutoReply(accountId: string): Promise<AutoReplySettings>
  setAutoReply(accountId: string, config: AutoReplySettings): Promise<AutoReplySettings>
  listAutoReplies(): Promise<Record<string, AutoReplySettings>>
  addSharedMailbox(ownerAccountId: string, email: string): Promise<Account>
  lanSyncPush(): Promise<{ ok: boolean; message: string }>
  lanSyncPull(): Promise<{ ok: boolean; message: string }>
  lanSyncInfo(): Promise<LanSyncInfo>
  lanSyncJoin(link: string): Promise<{ ok: boolean; message: string; info?: LanSyncInfo }>
  lanSyncRegenerate(): Promise<LanSyncInfo>
}

export interface InstalledPlugin {
  id: string
  name: string
  nameEn?: string
  desc: string
  descEn?: string
  author?: string
  authorEn?: string
  version: string
  permissions: string[]
  installedAt: number
  updateAvailable?: boolean
  updateVersion?: string
  icon?: string
  tone?: string
  builtin?: boolean
  kind?: 'provider' | 'theme'
  preview?: string
}

export interface MarketPlugin {
  id: string
  name: string
  nameEn?: string
  desc: string
  descEn?: string
  author?: string
  authorEn?: string
  version: string
  category: 'office' | 'mail' | 'data' | 'dev' | 'life' | 'model' | 'theme'
  icon?: string
  tone?: string
  verified?: boolean
  featured?: boolean
  rating?: number
  installs?: string
  permissions?: string[]
  builtin?: boolean
  kind?: 'provider' | 'theme'
  preview?: string
}

export interface MarketState {
  syncedAt: number | null
  source: string
  plugins: MarketPlugin[]
  error?: string
}

export interface ThemeBackdropSpec {
  image?: string
  gradient?: string
  fit?: 'cover' | 'contain' | 'auto'
  position?: string
  blur?: number
  dim?: number
  overlay?: string
}

export interface ThemeSurfaceSpec {
  cardOpacity?: number
  blur?: number
  radius?: number
  borderColor?: string
}

export interface ThemeStickerSpec {
  src: string
  anchor?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center'
  width?: number
  opacity?: number
  rotate?: number
  offsetX?: number
  offsetY?: number
  hover?: boolean
}

export interface ThemeAmbientSpec {
  effect?: 'petals' | 'snow' | 'stars' | 'orbs' | 'none'
  count?: number
  color?: string
  speed?: number
  opacity?: number
}

export interface ThemeVariantSpec {
  tokens?: Record<string, string>
  backdrop?: ThemeBackdropSpec
  surfaces?: ThemeSurfaceSpec
  stickers?: ThemeStickerSpec[]
  ambient?: ThemeAmbientSpec
  css?: string
}

export interface ThemePackage {
  schema?: number
  id: string
  name: string
  nameEn?: string
  author?: string
  preview?: string
  variants: { light?: ThemeVariantSpec; dark?: ThemeVariantSpec }
}
