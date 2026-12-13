import { contextBridge, ipcRenderer } from 'electron'
import type {
  Account,
  AccountInput,
  AIModelRequest,
  AIRequest,
  AIUsageSnapshot,
  AppEvent,
  CalendarEvent,
  Contact,
  Draft,
  DraftAttachment,
  Folder,
  OnemailAPI,
  Label,
  ListQuery,
  Note,
  Workspace,
  Rule,
  SearchQuery,
  SendRequest,
  Settings
} from '../shared/types'

const api: OnemailAPI = {
  platform: process.platform,
  appVersion: process.env.npm_package_version ?? '1.6.2',
  getSnapshot: () => ipcRenderer.invoke('app:snapshot'),
  detectAccount: (email: string) => ipcRenderer.invoke('account:detect', email),
  addAccount: (input: AccountInput) => ipcRenderer.invoke('account:add', input),
  updateAccount: (account: Account, password?: string) => ipcRenderer.invoke('account:update', account, password),
  removeAccount: (accountId: string) => ipcRenderer.invoke('account:remove', accountId),
  reconnectAccount: (accountId: string) => ipcRenderer.invoke('account:reconnect', accountId),
  testAccount: (input: AccountInput) => ipcRenderer.invoke('account:test', input),
  oauthStart: (provider) => ipcRenderer.invoke('oauth:start', provider),
  oauthComplete: (provider, code, state) => ipcRenderer.invoke('oauth:complete', provider, code, state),
  oauthDeviceStart: (provider) => ipcRenderer.invoke('oauth:device-start', provider),
  oauthDevicePoll: (sessionId) => ipcRenderer.invoke('oauth:device-poll', sessionId),
  oauthDeviceCancel: (sessionId) => ipcRenderer.invoke('oauth:device-cancel', sessionId),
  listMessages: (query: ListQuery) => ipcRenderer.invoke('mail:list', query),
  searchMessages: (query: SearchQuery) => ipcRenderer.invoke('mail:search', query),
  searchRemote: (accountId: string, text: string) => ipcRenderer.invoke('mail:search-remote', accountId, text),
  getMessage: (messageId: string) => ipcRenderer.invoke('mail:get', messageId),
  forgetMessage: (messageId: string) => ipcRenderer.invoke('mail:forget', messageId),
  syncAccount: async (accountId?: string) => {
    await ipcRenderer.invoke('mail:sync', accountId)
  },
  syncFolder: (accountId: string, folderPath: string) => ipcRenderer.invoke('mail:sync-folder', accountId, folderPath),
  setFlags: (messageIds: string[], flags) => ipcRenderer.invoke('mail:flags', messageIds, flags),
  moveMessages: (messageIds: string[], targetFolder: string) => ipcRenderer.invoke('mail:move', messageIds, targetFolder),
  archiveMessages: (messageIds: string[]) => ipcRenderer.invoke('mail:archive', messageIds),
  deleteMessages: (messageIds: string[]) => ipcRenderer.invoke('mail:delete', messageIds),
  spamMessages: (messageIds: string[]) => ipcRenderer.invoke('mail:spam', messageIds),
  setLabels: (messageIds: string[], labels: string[], add: boolean) => ipcRenderer.invoke('mail:labels', messageIds, labels, add),
  pinMessages: (messageIds: string[], pinned: boolean) => ipcRenderer.invoke('mail:pin', messageIds, pinned),
  snoozeMessages: (messageIds: string[], until: number) => ipcRenderer.invoke('mail:snooze', messageIds, until),
  saveDraft: (draft: Draft) => ipcRenderer.invoke('draft:save', draft),
  syncDraft: (draft: Draft) => ipcRenderer.invoke('draft:sync', draft),
  deleteDraft: (draftId: string) => ipcRenderer.invoke('draft:delete', draftId),
  sendMail: (request: SendRequest) => ipcRenderer.invoke('mail:send', request),
  scheduleMail: (request: SendRequest) => ipcRenderer.invoke('mail:schedule', request),
  listScheduled: () => ipcRenderer.invoke('mail:scheduled'),
  cancelScheduled: (id: string) => ipcRenderer.invoke('mail:cancel-scheduled', id),
  saveAttachment: (messageId: string, attachmentId: string) => ipcRenderer.invoke('mail:attachment', messageId, attachmentId),
  saveEml: (messageId: string) => ipcRenderer.invoke('mail:eml', messageId),
  pickAttachments: () => ipcRenderer.invoke('files:pick'),
  openPath: (filePath: string) => ipcRenderer.invoke('shell:open-path', filePath),
  listFolders: (accountId: string) => ipcRenderer.invoke('folder:list', accountId),
  createFolder: (accountId: string, path: string) => ipcRenderer.invoke('folder:create', accountId, path),
  renameFolder: (accountId: string, path: string, newName: string) => ipcRenderer.invoke('folder:rename', accountId, path, newName),
  deleteFolder: (accountId: string, path: string) => ipcRenderer.invoke('folder:delete', accountId, path),
  listLabels: (accountId?: string) => ipcRenderer.invoke('label:list', accountId),
  createLabel: (accountId: string, name: string, color: string) => ipcRenderer.invoke('label:create', accountId, name, color),
  updateLabel: (label: Label) => ipcRenderer.invoke('label:update', label),
  deleteLabel: (labelId: string) => ipcRenderer.invoke('label:delete', labelId),
  listRules: () => ipcRenderer.invoke('rules:list'),
  saveRule: (rule: Rule) => ipcRenderer.invoke('rules:save', rule),
  deleteRule: (ruleId: string) => ipcRenderer.invoke('rules:delete', ruleId),
  applyRules: () => ipcRenderer.invoke('rules:apply'),
  listContacts: () => ipcRenderer.invoke('contacts:list'),
  saveContact: (contact: Contact) => ipcRenderer.invoke('contacts:save', contact),
  deleteContact: (contactId: string) => ipcRenderer.invoke('contacts:delete', contactId),
  listCalendar: () => ipcRenderer.invoke('calendar:list'),
  saveEvent: (event: CalendarEvent) => ipcRenderer.invoke('calendar:save', event),
  deleteEvent: (eventId: string) => ipcRenderer.invoke('calendar:delete', eventId),
  listNotes: () => ipcRenderer.invoke('notes:list'),
  saveNote: (note: Note) => ipcRenderer.invoke('notes:save', note),
  deleteNote: (noteId: string) => ipcRenderer.invoke('notes:delete', noteId),
  listWorkspaces: () => ipcRenderer.invoke('workspaces:list'),
  saveWorkspace: (workspace: Workspace) => ipcRenderer.invoke('workspaces:save', workspace),
  deleteWorkspace: (workspaceId: string) => ipcRenderer.invoke('workspaces:delete', workspaceId),
  setActiveWorkspace: (workspaceId: string) => ipcRenderer.send('workspaces:active', workspaceId),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings: Settings) => ipcRenderer.invoke('settings:save', settings),
  ai: (request: AIRequest) => ipcRenderer.invoke('ai:run', request),
  aiUsage: (limit?: number): Promise<AIUsageSnapshot> => ipcRenderer.invoke('ai:usage', limit),
  listAIModels: (request: AIModelRequest) => ipcRenderer.invoke('ai:models', request),
  testAI: () => ipcRenderer.invoke('ai:test'),
  unsubscribe: (messageId: string) => ipcRenderer.invoke('mail:unsubscribe', messageId),
  exportData: () => ipcRenderer.invoke('data:export'),
  importData: () => ipcRenderer.invoke('data:import'),
  startMCP: () => ipcRenderer.invoke('mcp:start'),
  mcpStatus: () => ipcRenderer.invoke('mcp:status'),
  stopMCP: () => ipcRenderer.invoke('mcp:stop'),
  configureMcpForCodex: () => ipcRenderer.invoke('mcp:configure-codex'),
  openExternal: (url: string) => ipcRenderer.invoke('shell:open', url),
  showMessageWindow: (messageId: string) => ipcRenderer.invoke('window:show-message', messageId),
  showComposeWindow: (draft?: Partial<Draft>) => ipcRenderer.invoke('window:compose', draft),
  minimize: () => ipcRenderer.send('window:minimize'),
  maximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
  onEvent: (callback: (event: AppEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: AppEvent) => callback(payload)
    ipcRenderer.on('app:event', listener)
    return () => ipcRenderer.removeListener('app:event', listener)
  },
  onOpenMessage: (callback: (messageId: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, messageId: string) => callback(messageId)
    ipcRenderer.on('app:open-message', listener)
    return () => ipcRenderer.removeListener('app:open-message', listener)
  },
  onSyncAll: (callback: () => void) => {
    const listener = () => callback()
    ipcRenderer.on('app:sync-all', listener)
    return () => ipcRenderer.removeListener('app:sync-all', listener)
  },
  onPalette: (callback: () => void) => {
    const listener = () => callback()
    ipcRenderer.on('app:palette', listener)
    return () => ipcRenderer.removeListener('app:palette', listener)
  },
  onAttachFiles: (callback: (attachments: DraftAttachment[]) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, attachments: DraftAttachment[]) => callback(attachments)
    ipcRenderer.on('app:attach-files', listener)
    return () => ipcRenderer.removeListener('app:attach-files', listener)
  },
  securityStatus: () => ipcRenderer.invoke('security:status'),
  unlock: (pin: string) => ipcRenderer.invoke('security:unlock', pin),
  setPin: (pin: string | null) => ipcRenderer.invoke('security:set-pin', pin)
  ,
  resolveMcpApproval: (id: string, approved: boolean) => ipcRenderer.invoke('mcp:approval', id, approved)
  ,
  checkUpdate: () => ipcRenderer.invoke('app:check-update')
  ,
  downloadUpdate: (url: string) => ipcRenderer.invoke('app:download-update', url),
  previewFloatingPanel: () => ipcRenderer.invoke('notch:preview'),
  helloStatus: () => ipcRenderer.invoke('security:hello-status'),
  helloVerify: () => ipcRenderer.invoke('security:hello-verify'),
  createTransfer: () => ipcRenderer.invoke('transfer:create'),
  importTransfer: (code: string, payload: string) => ipcRenderer.invoke('transfer:import', code, payload)
  ,
  lanSyncPush: () => ipcRenderer.invoke('sync:lan-push'),
  lanSyncPull: () => ipcRenderer.invoke('sync:lan-pull'),
  lanSyncInfo: () => ipcRenderer.invoke('sync:lan-info'),
  lanSyncJoin: (link: string) => ipcRenderer.invoke('sync:lan-join', link),
  lanSyncRegenerate: () => ipcRenderer.invoke('sync:lan-regenerate'),
  licenseStatus: () => ipcRenderer.invoke('license:status'),
  activateLicense: (key: string) => ipcRenderer.invoke('license:activate', key),
  deactivateLicense: () => ipcRenderer.invoke('license:deactivate')
}

contextBridge.exposeInMainWorld('onemail', api)
