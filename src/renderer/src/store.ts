import { create } from 'zustand'
import type {
  Account,
  AppEvent,
  AppSnapshot,
  Draft,
  Folder,
  Label,
  MessageDetail,
  MessageSummary,
  InstalledPlugin,
  MarketState,
  McpApproval,
  MailRange,
  SearchQuery,
  TaskView,
  Settings,
  SavedSearch
} from '../../shared/types'
import i18n, { applyLanguage } from './i18n'
import { playNotificationSound } from './utils'

export type MailScope =
  | { kind: 'unified'; unified: 'inbox' | 'sent' | 'drafts' | 'spam' | 'trash' | 'archive' | 'all' }
  | { kind: 'account'; accountId: string }
  | { kind: 'folder'; accountId: string; folderPath: string; name: string }
  | { kind: 'label'; accountId?: string; label: string }
  | { kind: 'category'; category: string }
  | { kind: 'starred' }
  | { kind: TaskView }
  | { kind: 'search'; text: string; query?: SearchQuery }

export type AppView = 'assistant' | 'mail' | 'today' | 'attachments' | 'outbox' | 'cleanup' | 'contacts' | 'calendar' | 'notes' | 'ai-monitor' | 'plugins' | 'plugin' | 'add-account'

export interface MailTab {
  id: string
  title: string
  scope: MailScope
  category: string
  onlyUnread: boolean
  messageId?: string
  accountFilter?: string
  listScrollTop?: number
  readerScrollTop?: number
  createdAt: number
}

interface Toast {
  id: string
  kind: 'info' | 'success' | 'error'
  text: string
  undo?: () => void
  duration?: number
}

interface State {
  ready: boolean
  accounts: Account[]
  folders: Folder[]
  labels: Label[]
  messages: MessageSummary[]
  selectedMessage: MessageDetail | null
  settings: Settings | null
  syncStatus: AppSnapshot['syncStatus']
  totalUnread: number
  savedSearches: SavedSearch[]
  accountFilter: string
  assistantSidebarExpanded: boolean
  sidebarCollapsed: boolean
  contactsFilter: 'all' | 'vip' | 'blocked'
  view: AppView
  assistantScope: string | null
  closeAssistant(): void
  scope: MailScope
  todayTab: 'overview'|'open'|'waiting'|'done'|'snoozed'
  loadingMessages: boolean
  loadingMore: boolean
  hasMore: boolean
  loadingMessage: boolean
  searchText: string
  selectedIds: string[]
  counts: Record<string, number>
  unreadByAccount: Record<string, number>
  hiddenIds: string[]
  category: string
  onlyUnread: boolean
  newestFirst: boolean
  replyId: string
  sourceQuote: string
  agentPrompt: string
  approvalQueue: McpApproval[]
  composer: Partial<Draft> | null
  paletteOpen: boolean
  settingsTab: string | null
  aiOpen: boolean
  mcpApproval: McpApproval | null
  toasts: Toast[]
  lastUndo?: () => void
  tabs: MailTab[]
  activeTabId: string
  closedTabs: MailTab[]
  accountForm: { email?: string; mode?: 'add' | 'edit'; accountId?: string } | null
  plugins: InstalledPlugin[]
  activePluginId: string | null
  market: MarketState | null
  marketSyncing: boolean
  init(): Promise<void>
  setView(view: AppView): void
  loadPlugins(): Promise<void>
  openPlugin(id: string): void
  loadMarket(): Promise<void>
  syncMarket(force?: boolean): Promise<void>
  setScope(scope: MailScope): void
  syncScope(scope: MailScope): Promise<void>
  filter(category: string, onlyUnread: boolean): void
  loadMail(scope?: MailScope): Promise<void>
  loadMoreMail(): Promise<void>
  openMessage(id: string, silent?: boolean): Promise<void>
  closeMessage(): void
  refreshSnapshot(): Promise<void>
  syncAll(accountId?: string): Promise<void>
  refreshSavedSearches(): Promise<void>
  setSearchText(text: string): Promise<void>
  setSelectedIds(ids: string[]): void
  toggleSelected(id: string, additive: boolean): void
  openComposer(draft: Partial<Draft>): void
  closeComposer(): void
  setSettings(settings: Settings): void
  openSettings(tab?: string): void
  closeSettings(): void
  openPalette(open: boolean): void
  startReply(messageId: string): void
  setAiOpen(open: boolean): void
  setAccountFilter(id: string): void
  toggleSidebar(): void
  setContactsFilter(filter: 'all' | 'vip' | 'blocked'): void
  setMcpApproval(approval: McpApproval | null): void
  openAccountForm(mode?: 'add' | 'edit', accountId?: string): void
  closeAccountForm(): void
  toast(kind: Toast['kind'], text: string, undo?: () => void, duration?: number): void
  dismissToast(id: string): void
  undoLast(): void
  setNewestFirst(value: boolean): void
  newTab(): void
  openInNewTab(messageId: string, foreground?: boolean): Promise<void>
  activateTab(id: string): Promise<void>
  closeTab(id: string): void
  reopenTab(): void
  cycleTab(step: number): void
  reorderTabs(sourceId: string, targetId: string): void
  syncActiveTab(patch: Partial<MailTab>, persist?: boolean): void
  updateTab(id: string, patch: Partial<MailTab>, persist?: boolean): void
}

export function mailRange(state: Pick<State,'accountFilter'>): MailRange {
  return state.accountFilter ? { accountIds:[state.accountFilter] } : {}
}

export function isSidebarCollapsed(state: Pick<State, 'aiOpen' | 'assistantSidebarExpanded' | 'sidebarCollapsed'>) {
  return state.aiOpen ? !state.assistantSidebarExpanded : state.sidebarCollapsed
}

export function visibleAccounts(state: Pick<State,'accounts'|'accountFilter'>) {
  return state.accounts.filter(account => account.enabled && !account.hidden &&
    (!state.accountFilter || account.id === state.accountFilter))
}

const tabsStorageKey = 'onemail.mail.tabs.v1'
function tabScopeTitle(scope: MailScope): string {
  switch (scope.kind) {
    case 'search': return scope.text ? i18n.t('mail.list.scope.search', { text: scope.text.slice(0, 28) }) : i18n.t('common.nav.savedSearches')
    case 'label': return scope.label
    case 'category': return scope.category
    case 'folder': return scope.name
    case 'starred': return i18n.t('common.nav.starred')
    case 'vip': return i18n.t('common.nav.vip')
    case 'needsReply': return i18n.t('common.nav.needsReply')
    case 'action': return i18n.t('common.nav.action')
    case 'waiting': return i18n.t('common.nav.waiting')
    case 'snoozed': return i18n.t('common.nav.snoozed')
    case 'important': return i18n.t('common.nav.important')
    case 'account': return i18n.t('common.nav.inbox')
    default: return i18n.t(`common.nav.${scope.kind === 'unified' ? scope.unified : 'inbox'}`)
  }
}
function freshTab(scope: MailScope = { kind: 'unified', unified: 'inbox' }, messageId?: string, title?: string): MailTab {
  return {
    id: crypto.randomUUID(), title: title || tabScopeTitle(scope), scope, category: '',
    onlyUnread: false, messageId, accountFilter: '', listScrollTop: 0, readerScrollTop: 0, createdAt: Date.now()
  }
}
function restoreTabs(): { tabs: MailTab[]; activeTabId: string; closedTabs: MailTab[] } {
  try {
    const saved = JSON.parse(localStorage.getItem(tabsStorageKey) || 'null') as { tabs?: MailTab[]; activeTabId?: string; closedTabs?: MailTab[] } | null
    if (saved?.tabs?.length) {
      const normalize = (tab: MailTab): MailTab => ({
        ...tab,
        listScrollTop: Number.isFinite(tab.listScrollTop) ? tab.listScrollTop : 0,
        readerScrollTop: Number.isFinite(tab.readerScrollTop) ? tab.readerScrollTop : 0
      })
      return {
        tabs: saved.tabs.map(normalize),
        activeTabId: saved.tabs.some(tab => tab.id === saved.activeTabId) ? saved.activeTabId! : saved.tabs[0].id,
        closedTabs: (saved.closedTabs || []).map(normalize)
      }
    }
  } catch { /* ignore malformed state */ }
  const tab = freshTab()
  return { tabs: [tab], activeTabId: tab.id, closedTabs: [] }
}
const initialTabs = restoreTabs()
function persistTabs(state: Pick<State, 'tabs' | 'activeTabId' | 'closedTabs'>) {
  try { localStorage.setItem(tabsStorageKey, JSON.stringify({ tabs: state.tabs, activeTabId: state.activeTabId, closedTabs: state.closedTabs.slice(-10) })) } catch { /* ignore */ }
}

function activeTabSnapshot(state: Pick<State, 'scope' | 'category' | 'onlyUnread' | 'selectedMessage' | 'accountFilter'>): Partial<MailTab> {
  return {
    scope: state.scope,
    category: state.category,
    onlyUnread: state.onlyUnread,
    messageId: state.selectedMessage?.id,
    accountFilter: state.accountFilter
  }
}

function restoredTabView(tab: MailTab): Partial<State> {
  const accountFilter = tab.accountFilter ?? ''
  const searchText = tab.scope.kind === 'search' ? tab.scope.text : ''
  return {
    ...resetSelection(),
    activeTabId: tab.id,
    view: 'mail',
    accountFilter,
    counts: {},
    scope: tab.scope,
    category: tab.category,
    onlyUnread: tab.onlyUnread,
    messages: [],
    searchText,
    aiOpen: false,
    loadingMessages: true,
    loadingMessage: Boolean(tab.messageId)
  }
}

const pageSize = 120
let listVersion = 0
let readerVersion = 0
let readDelay: number | undefined

export function positionKey(state: Pick<State,'accountFilter'|'scope'|'category'|'onlyUnread'>) {
  return `onemail.position.${state.accountFilter || 'all'}.${JSON.stringify(state.scope)}.${state.category}.${state.onlyUnread}`
}

export function cancelMarkRead() {
  window.clearTimeout(readDelay)
}

function resetSelection() {
  readerVersion++
  cancelMarkRead()
  return { selectedMessage:null, selectedIds:[], loadingMessage:false, replyId:'', sourceQuote:'' }
}

async function queryMail(state: State, scope:MailScope, offset = 0) {
  const query = {
    ...mailRange(state), limit:pageSize, offset,
    unread:state.onlyUnread || undefined, category:state.category || undefined,
    newestFirst: state.newestFirst
  }
  if (scope.kind === 'search') {
    const allowed = visibleAccounts(state).filter(account=>!scope.query?.accountIds || scope.query.accountIds.includes(account.id))
    return window.onemail.searchMessages({text:scope.text,...scope.query,limit:pageSize,offset,
      accountIds:allowed.map(account=>account.id),unread:state.onlyUnread || scope.query?.unread})
  }
  if (scope.kind === 'unified') return window.onemail.listMessages({...query,unified:scope.unified})
  if (scope.kind === 'folder') return window.onemail.listMessages({...query,accountId:scope.accountId,folderPath:scope.folderPath})
  if (scope.kind === 'account') return window.onemail.listMessages({...query,accountId:scope.accountId})
  if (scope.kind === 'category') return window.onemail.listMessages({...query,category:scope.category,unified:'inbox'})
  if (scope.kind === 'label') return window.onemail.listMessages({...query,label:scope.label,accountId:scope.accountId})
  if (scope.kind === 'starred') return window.onemail.listMessages({...query,starred:true})
  return window.onemail.listMessages({...query,task:scope.kind})
}

export function scopeFolderSyncTargets(
  state: Pick<State, 'accounts' | 'accountFilter' | 'folders'>,
  scope: MailScope
): { accountId: string; folderPath: string }[] {
  const visibleIds = new Set(visibleAccounts(state)
    .filter(account => account.imap.host !== 'demo.invalid')
    .map(account => account.id))
  if (scope.kind === 'folder') {
    if (!visibleIds.has(scope.accountId)) return []
    const folder = state.folders.find(item => item.accountId === scope.accountId && item.path === scope.folderPath)
    return folder ? [{ accountId: folder.accountId, folderPath: folder.path }] : []
  }
  if (scope.kind === 'unified' && scope.unified === 'archive') {
    const seen = new Set<string>()
    return state.folders.flatMap(folder => {
      if (folder.kind !== 'archive' || !visibleIds.has(folder.accountId)) return []
      const key = `${folder.accountId}:${folder.path}`
      if (seen.has(key)) return []
      seen.add(key)
      return [{ accountId: folder.accountId, folderPath: folder.path }]
    })
  }
  return []
}

function draftSummary(draft: Draft): MessageSummary {
  return {
    id:`draft:${draft.id}`, localDraftId:draft.id, accountId:draft.accountId, folderPath:'', uid:0,
    messageId:draft.id, subject:draft.subject || i18n.t('common.store.untitledDraft'), from:draft.to[0] || { name:i18n.t('common.store.noRecipient'),email:'' },
    date:draft.updatedAt, to:draft.to, cc:draft.cc, snippet:draft.text, labels:[], draft:true, answered:false,
    unread:false, starred:false, hasAttachments:!!draft.attachments.length
  }
}

export const useApp = create<State>((set, get) => ({
  ready: false,
  accounts: [],
  folders: [],
  labels: [],
  messages: [],
  selectedMessage: null,
  settings: null,
  syncStatus: [],
  totalUnread: 0,
  savedSearches: [],
  accountFilter: '',
  assistantSidebarExpanded: false,
  sidebarCollapsed: localStorage.getItem('onemail.sidebarCollapsed') === '1',
  contactsFilter: 'all',
  assistantScope: null,
  view: 'mail',
  scope: { kind: 'unified', unified: 'inbox' },
  todayTab:'overview',
  loadingMessages: false,
  loadingMore: false,
  hasMore: false,
  loadingMessage: false,
  searchText: '',
  selectedIds: [],
  counts:{},
  unreadByAccount:{},
  hiddenIds:[],
  category:'',
  onlyUnread:false,
  newestFirst: localStorage.getItem('onemail.newestFirst') !== '0',
  replyId:'',
  sourceQuote:'',
  agentPrompt:'',
  approvalQueue:[],
  composer: null,
  paletteOpen: false,
  settingsTab: null,
  aiOpen: false,
  mcpApproval: null,
  toasts: [],
  lastUndo: undefined,
  accountForm: null,
  tabs: initialTabs.tabs,
  activeTabId: initialTabs.activeTabId,
  closedTabs: initialTabs.closedTabs,
  plugins: [],
  activePluginId: null,
  market: null,
  marketSyncing: false,

  async init() {
    const snapshot = await window.onemail.getSnapshot()
    applyLanguage(snapshot.settings.general.language || localStorage.getItem('onemail.language'))
    const savedSearches = await window.onemail.listSavedSearches()
    const activeTab = get().tabs.find(tab => tab.id === get().activeTabId)
    const rememberedFilter = localStorage.getItem('onemail.accountFilter') ?? ''
    const rememberedAccount = snapshot.accounts.find((account) => account.id === rememberedFilter && account.enabled && !account.hidden)
    const savedFilter = activeTab?.accountFilter
    const savedAccount = savedFilter
      ? snapshot.accounts.find((account) => account.id === savedFilter && account.enabled && !account.hidden)
      : undefined
    const accountFilter = savedFilter !== undefined
      ? savedAccount ? savedFilter : ''
      : rememberedAccount ? rememberedFilter : ''
    if (!accountFilter && rememberedFilter) localStorage.removeItem('onemail.accountFilter')
    const rememberedInbox = accountFilter
      ? snapshot.folders.find((folder) => folder.accountId === accountFilter && (folder.kind === 'inbox' || folder.path === 'INBOX'))
      : undefined
    const initialScope: MailScope = activeTab?.scope || (accountFilter
      ? rememberedInbox
        ? { kind: 'folder', accountId: accountFilter, folderPath: rememberedInbox.path, name: i18n.t('common.nav.inbox') }
        : { kind: 'account', accountId: accountFilter }
      : get().scope)
    set({
      ready: true,
      ...snapshot,
      savedSearches,
      messages: [],
      accountFilter,
      scope: initialScope,
      category: activeTab?.category || '',
      onlyUnread: activeTab?.onlyUnread || false,
      searchText: initialScope.kind === 'search' ? initialScope.text : '',
      loadingMessage: false,
      settings: snapshot.settings,
      view: snapshot.accounts.length === 0 ? 'add-account' : 'today'
    })
    if (activeTab) get().updateTab(activeTab.id, { accountFilter, scope: initialScope }, false)
    await get().loadMail(initialScope)
    void get().loadPlugins()
    void get().loadMarket()
    if (activeTab) void get().syncScope(initialScope)
    window.onemail.onEvent((event: AppEvent) => {
      if (event.type === 'snapshot') {
        const { messages, selectedMessage, ...rest } = event.payload
        set(rest)
        void get().loadMail()
        return
      }
      if (event.type === 'accounts') {
        const old = visibleAccounts(get()).map(item => item.id).join()
        set({ accounts: event.payload })
        if (event.payload.length === 0) set({ view: 'add-account', settingsTab: null, accountForm: null })
        const currentFilter = get().accountFilter
        if (currentFilter && !event.payload.some((account) => account.id === currentFilter && account.enabled && !account.hidden)) {
          set({ accountFilter: '', scope: { kind: 'unified', unified: 'inbox' }, ...resetSelection() })
          localStorage.removeItem('onemail.accountFilter')
        }
        if (old !== visibleAccounts(get()).map(item => item.id).join()) {
          set({ ...resetSelection(), messages:[], aiOpen:false })
          void get().loadMail()
        }
        return
      }
      if (event.type === 'folders') {
        set({ folders: event.payload })
        return
      }
      if (event.type === 'labels') {
        set({ labels: event.payload })
        return
      }
      if (event.type === 'settings') {
        set({ settings: event.payload })
        return
      }
      if (event.type === 'sync') {
        const next = get().syncStatus.filter((item) => item.accountId !== event.payload.accountId)
        set({ syncStatus: [...next, event.payload] })
        if (event.payload.state === 'idle') void get().loadMail()
        return
      }
      if (event.type === 'toast') {
        get().toast(event.payload.kind, event.payload.text)
        return
      }
      if (event.type === 'new-mail') {
        const sounds = get().settings?.sounds
        if (sounds?.newMail) playNotificationSound('new-mail', sounds.volume)
        void get().loadMail()
        return
      }
      if (event.type === 'compose') {
        get().openComposer(event.payload)
      }
      if (event.type === 'mcp-approval') {
        set(state => ({ mcpApproval:state.mcpApproval ?? event.payload, approvalQueue:[...state.approvalQueue,event.payload] }))
      }
      if (event.type === 'approval-ended') {
        const approvalQueue = get().approvalQueue.filter(approval => approval.id !== event.payload)
        set({approvalQueue,mcpApproval:approvalQueue[0] ?? null})
      }
      if (event.type === 'update-available') {
        get().toast('info', event.payload.message)
        return
      }
      if (event.type === 'mail-changed') {
        void get().loadMail()
      }
    })
    const electron = window as unknown as { onemail?: { onEvent?: unknown } }
    if (electron.onemail) {
      window.addEventListener('onemail:open-message', ((event: CustomEvent<string>) => {
        void get().openMessage(event.detail)
      }) as EventListener)
    }
  },

  closeAssistant() {
    const state = get()
    set({ assistantScope: null })
    if (state.view === 'assistant') void state.activateTab(state.activeTabId)
  },

  setView(view) {
    if (view === 'assistant') {
      const state = get()
      if (state.view === 'mail') state.syncActiveTab(activeTabSnapshot(state))
      readerVersion++
      cancelMarkRead()
      set({ view, assistantScope: state.assistantScope ?? state.accountFilter, aiOpen: false, loadingMessage: false })
      return
    }
    if (view === 'today') {
      readerVersion++
      cancelMarkRead()
    }
    set({ view, aiOpen: false, ...(view === 'today' && { loadingMessage: false }) })
    if (view === 'mail') void get().loadMail(get().scope)
  },

  async loadPlugins() {
    try {
      const plugins = await window.onemail.pluginList()
      const active = get().activePluginId
      const stillInstalled = active && plugins.some(plugin => plugin.id === active)
      set({
        plugins,
        ...(active && !stillInstalled ? { activePluginId: null, view: get().view === 'plugin' ? 'plugins' : get().view } : {})
      })
    } catch {
      // ignore plugin listing failures
    }
  },

  openPlugin(id) {
    if (!get().plugins.some(plugin => plugin.id === id && plugin.kind !== 'provider' && plugin.kind !== 'theme')) return
    set({ view: 'plugin', activePluginId: id, aiOpen: false })
  },

  async loadMarket() {
    try {
      const market = await window.onemail.marketState()
      set({ market })
      void get().syncMarket(false)
    } catch {
      // ignore market cache failures
    }
  },

  async syncMarket(force = false) {
    if (get().marketSyncing) return
    set({ marketSyncing: true })
    try {
      const market = await window.onemail.marketSync(force)
      set({ market, marketSyncing: false })
      void get().loadPlugins()
      if (market.error && force) get().toast('error', market.error)
    } catch (error) {
      set({ marketSyncing: false })
      if (force) get().toast('error', error instanceof Error ? error.message : String(error))
    }
  },

  setScope(scope) {
    readerVersion++
    get().syncActiveTab({
      scope, category:'', onlyUnread:false, messageId: undefined, title: tabScopeTitle(scope),
      accountFilter: get().accountFilter, listScrollTop: 0, readerScrollTop: 0
    })
    set({ ...resetSelection(), view:'mail', scope, messages:[], category:'', onlyUnread:false,
      searchText:scope.kind === 'search' ? scope.text : '', aiOpen:false })
    void get().loadMail(scope)
    void get().syncScope(scope)
  },

  async syncScope(scope) {
    const targets = scopeFolderSyncTargets(get(), scope)
    if (!targets.length) return
    const key = JSON.stringify(scope)
    const results = await Promise.allSettled(targets.map(target =>
      window.onemail.syncFolder(target.accountId, target.folderPath)))
    const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
    if (failed) {
      const error = failed.reason
      get().toast('error', error instanceof Error ? error.message : String(error))
    }
    if (JSON.stringify(get().scope) === key && results.some(result => result.status === 'fulfilled')) {
      await get().loadMail(scope)
    }
  },

  filter(category,onlyUnread) {
    readerVersion++
    get().syncActiveTab({ category, onlyUnread, messageId: undefined, listScrollTop: 0, readerScrollTop: 0 })
    set({ ...resetSelection(), category, onlyUnread, messages:[] })
    void get().loadMail()
  },

  async loadMail(scope) {
    const version = ++listVersion
    const state = get()
    const current = scope ?? state.scope
    set({ loadingMessages:true, loadingMore:false })
    try {
      const localDrafts = current.kind === 'unified' && current.unified === 'drafts' && !state.onlyUnread
      const [page,counts,unreadByAccount,drafts] = await Promise.all([
        queryMail(state,current), window.onemail.mailCounts(mailRange(state)),
        window.onemail.mailUnreadByAccount(),
        localDrafts ? window.onemail.listDrafts() : []
      ])
      if (version !== listVersion) return
      const visible = new Set(visibleAccounts(state).map(account => account.id))
      const messages = [...drafts.filter(item => visible.has(item.accountId)).map(draftSummary),...page]
      const selected = get().selectedMessage
      const summary = messages.find(item => item.id === selected?.id)
      set({ messages, counts, unreadByAccount, loadingMessages:false, hasMore:page.length === pageSize,
        selectedIds:get().selectedIds.filter(id => messages.some(item => item.id === id)),
        ...(summary && selected ? {selectedMessage:{...selected,...summary,to:selected.to,cc:selected.cc}} : {}) })
      get().syncActiveTab({ title: summary && selected ? (summary.subject || i18n.t('mail.common.noSubject')).slice(0, 42) : tabScopeTitle(current) })
    } catch (error) {
      if (version !== listVersion) return
      set({loadingMessages:false})
      get().toast('error', error instanceof Error ? error.message : String(error))
    }
  },

  async loadMoreMail() {
    const state = get()
    if (state.loadingMessages || state.loadingMore || !state.hasMore) return
    const version = listVersion
    set({loadingMore:true})
    try {
      const offset = state.messages.filter(item => !item.localDraftId).length
      const page = await queryMail(state,state.scope,offset)
      if (version !== listVersion) return
      const seen = new Set(get().messages.map(item => item.id))
      const fresh = page.filter(mail => !seen.has(mail.id))
      set({messages:[...get().messages,...fresh],loadingMore:false,hasMore:page.length === pageSize && fresh.length > 0})
    } catch (error) {
      if (version !== listVersion) return
      set({loadingMore:false})
      get().toast('error',String(error))
    }
  },

  async openMessage(id, silent = false) {
    const version = ++readerVersion
    cancelMarkRead()
    const current = get()
    const local = current.messages.find(item => item.id === id)?.localDraftId
    if (local) {
      const draft = (await window.onemail.listDrafts()).find(item => item.id === local)
      if (draft && version === readerVersion) get().openComposer(draft)
      return
    }
    set({ loadingMessage:true, replyId:'', sourceQuote:'', selectedIds:[] })
    try {
      const message = await window.onemail.getMessage(id)
      if (version !== readerVersion) return
      if (!visibleAccounts(get()).some(account => account.id === message.accountId)) {
        set({loadingMessage:false})
        if (!silent) get().toast('info', i18n.t('common.store.switchAccount'))
        return
      }
      if (get().scope.kind !== 'search') localStorage.setItem(positionKey(get()),id)
      set(state => ({
        selectedMessage:message, loadingMessage:false, view:'mail',
        messages:state.messages.map(item => item.id === id ? {
          ...item, snippet:message.snippet, cardHint:message.cardHint, task:message.task,
          dueAt:message.dueAt, deadline:message.deadline, hasAttachments:message.hasAttachments
        } : item)
      }))
      get().syncActiveTab({ messageId: id, title: (message.subject || i18n.t('mail.common.noSubject')).slice(0, 42), readerScrollTop: 0 })
      if (!silent && get().settings?.reading.markReadOnOpen && message.unread) {
        readDelay = window.setTimeout(async () => {
          if (get().selectedMessage?.id !== id || version !== readerVersion || get().view !== 'mail') return
          try {
            await window.onemail.setFlags([id],{seen:true})
            if (version !== readerVersion) return
            set(state => ({
              selectedMessage: state.selectedMessage?.id === id ? {...state.selectedMessage,unread:false} : state.selectedMessage,
              messages:state.messages.map(item => item.id === id ? {...item,unread:false} : item),
              counts:{...state.counts,inbox:Math.max(0,(state.counts.inbox || 0) - Number(state.folders.some(folder => folder.kind === 'inbox' && folder.path === message.folderPath && folder.accountId === message.accountId)))},
              unreadByAccount:{...state.unreadByAccount,[message.accountId]:Math.max(0,(state.unreadByAccount[message.accountId] || 0) - Number(state.folders.some(folder => folder.kind === 'inbox' && folder.path === message.folderPath && folder.accountId === message.accountId)))},
              totalUnread:Math.max(0,state.totalUnread-Number(state.folders.some(folder => folder.kind === 'inbox' && folder.path === message.folderPath && folder.accountId === message.accountId)))
            }))
          } catch (error) { if (version === readerVersion) get().toast('error',String(error)) }
        },get().settings?.reading.markReadDelay ?? 800)
      }
    } catch (error) {
      if (version !== readerVersion) return
      set({loadingMessage:false})
      const text = error instanceof Error ? error.message : String(error)
      if (!silent) get().toast('error',text)
      if (/不在服务器|not found|已不存在|已删除/i.test(text)) {
        set(state => ({messages:state.messages.filter(item => item.id !== id),selectedMessage:state.selectedMessage?.id === id ? null : state.selectedMessage}))
        await window.onemail.forgetMessage(id)
      }
    }
  },

  closeMessage() {
    get().syncActiveTab({ messageId: undefined, title: tabScopeTitle(get().scope), readerScrollTop: 0 })
    set(resetSelection())
  },

  async refreshSnapshot() {
    const { messages,selectedMessage,...snapshot } = await window.onemail.getSnapshot()
    set(snapshot)
    await get().loadMail()
  },

  async syncAll(accountId) {
    get().toast('info', i18n.t('common.store.syncing'))
    try {
      await window.onemail.syncAccount(accountId)
      await get().refreshSnapshot()
      const failed=get().accounts.some(item=>item.enabled && (!accountId || accountId===item.id) && item.lastError)
      if (!failed) get().toast('success', i18n.t('common.store.syncDone'))
    } catch (error) {
      get().toast('error', error instanceof Error ? error.message : String(error))
    }
  },

  async refreshSavedSearches() {
    set({ savedSearches: await window.onemail.listSavedSearches() })
  },

  async setSearchText(text) {
    get().setScope(text.trim() ? {kind:'search', text:text.trim()} : {kind:'unified', unified:'inbox'})
  },

  setSelectedIds(ids) {
    set({ selectedIds: ids })
  },

  toggleSelected(id, additive) {
    const selected = get().selectedIds
    if (!additive) {
      set({ selectedIds: [id] })
      return
    }
    set({ selectedIds: selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id] })
  },

  openComposer(draft) {
    set({ composer: { accountId:visibleAccounts(get())[0]?.id, ...draft, id:draft.id || crypto.randomUUID() } })
  },

  closeComposer() {
    set({ composer: null })
  },

  setSettings(settings) {
    set({ settings })
  },

  openSettings(tab = 'general') {
    set({ settingsTab: tab })
  },

  closeSettings() {
    set({ settingsTab: null })
  },

  openPalette(open) {
    set({ paletteOpen: open })
  },

  startReply(messageId) {
    set({ replyId: messageId, aiOpen: false, assistantSidebarExpanded: false })
  },

  setAiOpen(open) {
    set({ aiOpen: open, assistantSidebarExpanded: false })
  },

  setAccountFilter(id) {
    const state = get()
    const scope: MailScope = { kind:'unified', unified:'inbox' }
    readerVersion++
    localStorage.setItem('onemail.accountFilter',id)
    state.updateTab(state.activeTabId, {
      accountFilter: id, scope, category: '', onlyUnread: false, messageId: undefined,
      title: tabScopeTitle(scope), listScrollTop: 0, readerScrollTop: 0
    })
    set({
      ...resetSelection(), view: 'mail', accountFilter: id, counts: {}, scope,
      category: '', onlyUnread: false, searchText: '', messages: [], aiOpen: false
    })
    void get().loadMail(scope)
  },

  toggleSidebar() {
    if (get().aiOpen) {
      set(state => ({ assistantSidebarExpanded: !state.assistantSidebarExpanded }))
      return
    }
    const next = !get().sidebarCollapsed
    localStorage.setItem('onemail.sidebarCollapsed', next ? '1' : '0')
    set({ sidebarCollapsed: next })
  },

  setContactsFilter(filter) {
    set({ contactsFilter: filter })
  },

  setMcpApproval(approval) {
    set({ mcpApproval: approval })
  },

  openAccountForm(mode = 'add', accountId) {
    set({ accountForm: { mode, accountId }, view: get().settingsTab ? get().view : 'add-account' })
  },

  closeAccountForm() {
    set({ accountForm: null })
    if (get().view === 'add-account') get().setView('mail')
  },

  toast(kind, text, undo, duration) {
    if (!undo && get().toasts.some((item) => item.kind === kind && item.text === text)) return
    const id = Math.random().toString(36).slice(2)
    const retained = get().toasts.filter(item => item.undo || item.kind==='error')
    set({ toasts: [...retained, { id, kind, text, undo, duration }], lastUndo: undo ?? get().lastUndo })
    setTimeout(() => get().dismissToast(id), duration ?? (undo ? 7000 : kind==='error' ? 5200 : 2600))
  },

  dismissToast(id) {
    set({ toasts: get().toasts.filter((toast) => toast.id !== id) })
  },

  undoLast() {
    const undo = get().lastUndo
    if (!undo) return
    set({ lastUndo: undefined, toasts: [] })
    undo()
  },

  updateTab(id, patch, persist = true) {
    const state = get()
    const tabs = state.tabs.map(tab => tab.id === id ? { ...tab, ...patch } : tab)
    set({ tabs })
    if (persist) persistTabs({ tabs, activeTabId: state.activeTabId, closedTabs: state.closedTabs })
  },

  syncActiveTab(patch, persist = true) {
    const state = get()
    if (!state.activeTabId) return
    state.updateTab(state.activeTabId, patch, persist)
  },

  newTab() {
    const state = get()
    readerVersion++
    if (state.view === 'mail') state.syncActiveTab(activeTabSnapshot(state))
    const tab = freshTab()
    localStorage.removeItem('onemail.accountFilter')
    set({
      tabs: [...get().tabs, tab], activeTabId: tab.id, ...resetSelection(), view: 'mail',
      accountFilter: '', counts: {}, scope: tab.scope, category: '', onlyUnread: false, messages: [],
      searchText: '', aiOpen: false, loadingMessages: true, loadingMessage: false
    })
    persistTabs(get())
    void get().loadMail(tab.scope)
  },

  async openInNewTab(messageId, foreground = true) {
    const state = get()
    const summary = state.messages.find(item => item.id === messageId) || (state.selectedMessage?.id === messageId ? state.selectedMessage : undefined)
    if (foreground) {
      readerVersion++
      if (state.view === 'mail') state.syncActiveTab(activeTabSnapshot(state))
    }
    const tab: MailTab = {
      ...freshTab(state.view === 'assistant' ? { kind: 'unified', unified: 'inbox' } : state.scope,
        messageId || undefined, summary?.subject ? summary.subject.slice(0, 42) : tabScopeTitle(state.scope)),
      category: state.view === 'assistant' ? '' : state.category,
      onlyUnread: state.view !== 'assistant' && state.onlyUnread,
      accountFilter: state.view === 'assistant' ? state.assistantScope ?? '' : state.accountFilter
    }
    if (!foreground) {
      set(current => {
        const tabs = [...current.tabs, tab]
        persistTabs({ tabs, activeTabId: current.activeTabId, closedTabs: current.closedTabs })
        return { tabs }
      })
      return
    }
    set({
      tabs: [...get().tabs, tab], activeTabId: tab.id, ...resetSelection(), view: 'mail',
      accountFilter: tab.accountFilter ?? '', counts: {}, scope: tab.scope, category: tab.category,
      onlyUnread: tab.onlyUnread, messages: [],
      searchText: tab.scope.kind === 'search' ? tab.scope.text : '', aiOpen: false,
      loadingMessages: true, loadingMessage: Boolean(messageId)
    })
    persistTabs(get())
    await get().loadMail(tab.scope)
    if (get().activeTabId !== tab.id || get().view !== 'mail') return
    if (messageId) await get().openMessage(messageId, true)
    else set({ loadingMessage: false })
  },

  async activateTab(id) {
    const state = get()
    if (id === state.activeTabId && state.view === 'mail') return
    const target = state.tabs.find(tab => tab.id === id)
    if (!target) return
    readerVersion++
    if (state.view === 'mail') state.syncActiveTab(activeTabSnapshot(state))
    const accountFilter = target.accountFilter ?? ''
    if (accountFilter) localStorage.setItem('onemail.accountFilter', accountFilter)
    else localStorage.removeItem('onemail.accountFilter')
    set(restoredTabView(target))
    persistTabs(get())
    void get().syncScope(target.scope)
    await get().loadMail(target.scope)
    if (get().activeTabId !== id || get().view !== 'mail') return
    if (target.messageId) await get().openMessage(target.messageId, true)
    else set({ loadingMessage: false })
  },

  closeTab(id) {
    const state = get()
    if (state.tabs.length <= 1) {
      get().toast('info', i18n.t('common.tabs.lastTab'))
      return
    }
    if (state.view === 'mail') state.syncActiveTab(activeTabSnapshot(state))
    const current = get()
    const index = current.tabs.findIndex(tab => tab.id === id)
    if (index < 0) return
    const closed = current.tabs[index]
    const tabs = current.tabs.filter(tab => tab.id !== id)
    const closedTabs = [...current.closedTabs, closed].slice(-10)
    if (id !== current.activeTabId) {
      set({ tabs, closedTabs })
      persistTabs(get())
      return
    }
    readerVersion++
    const target = tabs[Math.min(index, tabs.length - 1)]
    const accountFilter = target.accountFilter ?? ''
    if (accountFilter) localStorage.setItem('onemail.accountFilter', accountFilter)
    else localStorage.removeItem('onemail.accountFilter')
    set({ tabs, closedTabs, ...restoredTabView(target) })
    persistTabs(get())
    void get().loadMail(target.scope).then(() => {
      if (get().activeTabId !== target.id || get().view !== 'mail') return
      if (target.messageId) return get().openMessage(target.messageId, true)
      set({ loadingMessage: false })
    }).catch(report => get().toast('error', String(report)))
  },

  reopenTab() {
    const state = get()
    const tab = state.closedTabs[state.closedTabs.length - 1]
    if (!tab) return
    set({ tabs: [...state.tabs, tab], closedTabs: state.closedTabs.slice(0, -1) })
    void get().activateTab(tab.id)
  },

  cycleTab(step) {
    const state = get()
    const index = state.tabs.findIndex(tab => tab.id === state.activeTabId)
    if (state.tabs.length < 2 || index < 0) return
    const next = state.tabs[(index + step + state.tabs.length) % state.tabs.length]
    if (next) void get().activateTab(next.id)
  },

  reorderTabs(sourceId, targetId) {
    if (sourceId === targetId) return
    const tabs = [...get().tabs]
    const sourceIndex = tabs.findIndex(tab => tab.id === sourceId)
    const targetIndex = tabs.findIndex(tab => tab.id === targetId)
    if (sourceIndex < 0 || targetIndex < 0) return
    const [moved] = tabs.splice(sourceIndex, 1)
    tabs.splice(targetIndex, 0, moved)
    set({ tabs })
    persistTabs(get())
  },

  setNewestFirst(value) {
    localStorage.setItem('onemail.newestFirst', value ? '1' : '0')
    set({ newestFirst: value })
    void get().loadMail()
  }
}))
