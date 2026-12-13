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
  McpApproval,
  Settings
  , Workspace
} from '../../shared/types'
import { playNotificationSound } from './utils'

export type MailScope =
  | { kind: 'unified'; unified: 'inbox' | 'sent' | 'drafts' | 'spam' | 'trash' | 'archive' | 'all' }
  | { kind: 'account'; accountId: string }
  | { kind: 'folder'; accountId: string; folderPath: string; name: string }
  | { kind: 'label'; accountId?: string; label: string }
  | { kind: 'category'; category: string }
  | { kind: 'starred' }
  | { kind: 'needsReply' }
  | { kind: 'vip' }
  | { kind: 'search'; text: string }

export type AppView = 'mail' | 'contacts' | 'calendar' | 'notes' | 'ai-monitor' | 'settings' | 'add-account'

interface Toast {
  id: string
  kind: 'info' | 'success' | 'error'
  text: string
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
  workspaces: Workspace[]
  activeWorkspaceId: string
  accountFilter: string
  sidebarCollapsed: boolean
  contactsFilter: 'all' | 'vip' | 'blocked'
  view: AppView
  scope: MailScope
  loadingMessages: boolean
  loadingMore: boolean
  hasMore: boolean
  loadingMessage: boolean
  searchText: string
  selectedIds: string[]
  composer: Partial<Draft> | null
  paletteOpen: boolean
  settingsTab: string
  aiOpen: boolean
  mcpApproval: McpApproval | null
  toasts: Toast[]
  accountForm: { email?: string; mode?: 'add' | 'edit'; accountId?: string } | null
  init(): Promise<void>
  setView(view: AppView): void
  setScope(scope: MailScope): void
  loadMail(scope?: MailScope): Promise<void>
  loadMoreMail(): Promise<void>
  openMessage(id: string, silent?: boolean): Promise<void>
  closeMessage(): void
  refreshSnapshot(): Promise<void>
  syncAll(accountId?: string): Promise<void>
  setSearchText(text: string): Promise<void>
  setSelectedIds(ids: string[]): void
  toggleSelected(id: string, additive: boolean): void
  openComposer(draft: Partial<Draft>): void
  closeComposer(): void
  setSettings(settings: Settings): void
  openSettings(tab?: string): void
  openPalette(open: boolean): void
  setAiOpen(open: boolean): void
  setActiveWorkspace(id: string): void
  setAccountFilter(id: string): void
  toggleSidebar(): void
  setContactsFilter(filter: 'all' | 'vip' | 'blocked'): void
  setMcpApproval(approval: McpApproval | null): void
  openAccountForm(mode?: 'add' | 'edit', accountId?: string): void
  toast(kind: Toast['kind'], text: string): void
  dismissToast(id: string): void
}

function messageQuery(scope: MailScope, accountFilter: string) {
  const accountId = accountFilter || undefined
  if (scope.kind === 'unified') return { unified: scope.unified, accountId, limit: 200 }
  if (scope.kind === 'account') return { accountId: scope.accountId, limit: 200 }
  if (scope.kind === 'folder') return { accountId: scope.accountId, folderPath: scope.folderPath, limit: 200 }
  if (scope.kind === 'label') return { accountId: scope.accountId ?? accountId, label: scope.label, limit: 200 }
  if (scope.kind === 'category') return { category: scope.category, accountId, limit: 200 }
  if (scope.kind === 'starred') return { starred: true, accountId, limit: 200 }
  if (scope.kind === 'needsReply') return { accountId, limit: 500 }
  if (scope.kind === 'vip') return { accountId, limit: 500 }
  return { accountId, limit: 200 }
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
  workspaces: [],
  activeWorkspaceId: '',
  accountFilter: '',
  sidebarCollapsed: localStorage.getItem('onemail.sidebarCollapsed') === '1',
  contactsFilter: 'all',
  view: 'mail',
  scope: { kind: 'unified', unified: 'inbox' },
  loadingMessages: false,
  loadingMore: false,
  hasMore: false,
  loadingMessage: false,
  searchText: '',
  selectedIds: [],
  composer: null,
  paletteOpen: false,
  settingsTab: 'general',
  aiOpen: false,
  mcpApproval: null,
  toasts: [],
  accountForm: null,

  async init() {
    const snapshot = await window.onemail.getSnapshot()
    const workspaces = await window.onemail.listWorkspaces()
    const rememberedFilter = workspaces.length
      ? ''
      : localStorage.getItem('onemail.accountFilter') ?? localStorage.getItem('onemail.accountFilter') ?? ''
    const rememberedAccount = snapshot.accounts.find((account) => account.id === rememberedFilter && account.enabled && !account.hidden)
    const accountFilter = rememberedAccount ? rememberedFilter : ''
    if (!accountFilter && rememberedFilter) localStorage.removeItem('onemail.accountFilter')
    const rememberedInbox = accountFilter
      ? snapshot.folders.find((folder) => folder.accountId === accountFilter && (folder.kind === 'inbox' || folder.path === 'INBOX'))
      : undefined
    const initialScope: MailScope = accountFilter
      ? rememberedInbox
        ? { kind: 'folder', accountId: accountFilter, folderPath: rememberedInbox.path, name: '收件箱' }
        : { kind: 'account', accountId: accountFilter }
      : get().scope
    set({
      ready: true,
      ...snapshot,
      workspaces,
      activeWorkspaceId: localStorage.getItem('onemail.activeWorkspace') ?? '',
      accountFilter,
      scope: initialScope,
      settings: snapshot.settings,
      view: snapshot.accounts.length === 0 ? 'add-account' : 'mail'
    })
    window.onemail.setActiveWorkspace(get().activeWorkspaceId)
    await get().loadMail(initialScope)
    window.onemail.onEvent((event: AppEvent) => {
      if (event.type === 'snapshot') {
        set({ ...event.payload })
        return
      }
      if (event.type === 'accounts') {
        set({ accounts: event.payload })
        if (event.payload.length === 0) set({ view: 'add-account' })
        const currentFilter = get().accountFilter
        if (currentFilter && !event.payload.some((account) => account.id === currentFilter && account.enabled && !account.hidden)) {
          set({ accountFilter: '', scope: { kind: 'unified', unified: 'inbox' } })
          localStorage.removeItem('onemail.accountFilter')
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
        set({ mcpApproval: event.payload })
      }
    })
    const electron = window as unknown as { onemail?: { onEvent?: unknown } }
    if (electron.onemail) {
      window.addEventListener('onemail:open-message', ((event: CustomEvent<string>) => {
        void get().openMessage(event.detail)
      }) as EventListener)
    }
  },

  setView(view) {
    set({ view, aiOpen: false })
    if (view === 'mail') void get().loadMail(get().scope)
  },

  setScope(scope) {
    const accountId = 'accountId' in scope ? scope.accountId : undefined
    set({
      scope,
      view: 'mail',
      selectedMessage: null,
      selectedIds: [],
      searchText: '',
      aiOpen: false,
      ...(accountId ? { accountFilter: accountId } : {})
    })
    void get().loadMail(scope)
  },

  async loadMail(scope) {
    const current = scope ?? get().scope
    const accountFilter = get().accountFilter
    const pageSize = 200
    set({ loadingMessages: true })
    try {
      const messages = current.kind === 'search'
        ? await window.onemail.searchMessages({ text: current.text, accountId: accountFilter || undefined, limit: pageSize })
        : await window.onemail.listMessages(messageQuery(current, accountFilter))
      set({ messages, loadingMessages: false, selectedIds: [], hasMore: messages.length >= pageSize })
    } catch (error) {
      set({ loadingMessages: false })
      get().toast('error', error instanceof Error ? error.message : String(error))
    }
  },

  async loadMoreMail() {
    if (get().loadingMore || !get().hasMore) return
    const current = get().scope
    const accountFilter = get().accountFilter
    const offset = get().messages.length
    const pageSize = 200
    set({ loadingMore: true })
    try {
      const next = current.kind === 'search'
        ? await window.onemail.searchMessages({ text: current.text, accountId: accountFilter || undefined, limit: pageSize, offset })
        : await window.onemail.listMessages({ ...messageQuery(current, accountFilter), limit: pageSize, offset })
      const existing = new Set(get().messages.map((message) => message.id))
      const fresh = next.filter((message) => !existing.has(message.id))
      set((state) => ({
        messages: [...state.messages, ...fresh],
        loadingMore: false,
        hasMore: next.length >= pageSize
      }))
    } catch (error) {
      set({ loadingMore: false })
      get().toast('error', error instanceof Error ? error.message : String(error))
    }
  },

  async openMessage(id, silent = false) {
    set({ loadingMessage: true })
    try {
      const message = await window.onemail.getMessage(id)
      const accountFilter = get().accountFilter
      if (accountFilter && message.accountId !== accountFilter) {
        set({ loadingMessage: false })
        get().toast('info', '这封邮件属于另一个账户，已按账户隔离隐藏')
        return
      }
      set({ selectedMessage: message, loadingMessage: false })
      if (get().settings?.reading.markReadOnOpen && message.unread) {
        setTimeout(() => {
          void window.onemail.setFlags([id], { seen: true })
          set((state) => ({
            selectedMessage: state.selectedMessage ? { ...state.selectedMessage, unread: false } : null,
            messages: state.messages.map((item) => item.id === id ? { ...item, unread: false } : item)
          }))
        }, get().settings?.reading.markReadDelay ?? 800)
      }
    } catch (error) {
      set({ loadingMessage: false })
      const text = error instanceof Error ? error.message : String(error)
      if (!silent) get().toast('error', text)
      if (/不在服务器|not found|已不存在|已删除/i.test(text)) {
        set((state) => ({
          messages: state.messages.filter((message) => message.id !== id),
          selectedMessage: state.selectedMessage?.id === id ? null : state.selectedMessage
        }))
        await window.onemail.forgetMessage(id)
      }
    }
  },

  closeMessage() {
    set({ selectedMessage: null })
  },

  async refreshSnapshot() {
    const snapshot = await window.onemail.getSnapshot()
    set({ ...snapshot })
    await get().loadMail()
  },

  async syncAll(accountId) {
    get().toast('info', '正在同步…')
    try {
      await window.onemail.syncAccount(accountId)
      await get().refreshSnapshot()
      get().toast('success', '同步完成')
    } catch (error) {
      get().toast('error', error instanceof Error ? error.message : String(error))
    }
  },

  async setSearchText(text) {
    set({ searchText: text })
    if (text.trim().length >= 2) {
      const scope: MailScope = { kind: 'search', text: text.trim() }
      set({ scope, view: 'mail' })
      await get().loadMail(scope)
    } else if (get().scope.kind === 'search') {
      set({ scope: { kind: 'unified', unified: 'inbox' } })
      await get().loadMail({ kind: 'unified', unified: 'inbox' })
    }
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
    set({ composer: draft })
  },

  closeComposer() {
    set({ composer: null })
  },

  setSettings(settings) {
    set({ settings })
  },

  openSettings(tab = 'general') {
    set({ view: 'settings', settingsTab: tab })
  },

  openPalette(open) {
    set({ paletteOpen: open })
  },

  setAiOpen(open) {
    set({ aiOpen: open })
  },

  setActiveWorkspace(id) {
    set({
      activeWorkspaceId: id,
      ...(id ? { accountFilter: '', selectedMessage: null, selectedIds: [] } : {})
    })
    if (id) localStorage.removeItem('onemail.accountFilter')
    localStorage.setItem('onemail.activeWorkspace', id)
    window.onemail.setActiveWorkspace(id)
    void get().loadMail()
  },

  setAccountFilter(id) {
    if (get().accountFilter === id) return
    const inbox = id
      ? get().folders.find((folder) => folder.accountId === id && (folder.kind === 'inbox' || folder.path === 'INBOX'))
      : undefined
    const scope: MailScope = id
      ? inbox
        ? { kind: 'folder', accountId: id, folderPath: inbox.path, name: '收件箱' }
        : { kind: 'account', accountId: id }
      : { kind: 'unified', unified: 'inbox' }
    const onMail = get().view === 'mail'
    localStorage.setItem('onemail.accountFilter', id)
    localStorage.setItem('onemail.activeWorkspace', '')
    window.onemail.setActiveWorkspace('')
    set({
      accountFilter: id,
      activeWorkspaceId: '',
      scope,
      selectedMessage: null,
      selectedIds: [],
      searchText: '',
      aiOpen: false,
      ...(onMail ? { view: 'mail' as AppView } : {})
    })
    if (onMail) void get().loadMail(scope)
  },

  toggleSidebar() {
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
    set({ accountForm: { mode, accountId }, view: 'add-account' })
  },

  toast(kind, text) {
    if (get().toasts.some((item) => item.kind === kind && item.text === text)) return
    const id = Math.random().toString(36).slice(2)
    set({ toasts: [...get().toasts, { id, kind, text }] })
    setTimeout(() => get().dismissToast(id), 5200)
  },

  dismissToast(id) {
    set({ toasts: get().toasts.filter((toast) => toast.id !== id) })
  }
}))
