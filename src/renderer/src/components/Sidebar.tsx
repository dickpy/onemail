import { ConfirmDialog, promptValue } from './PromptDialog'
import {
  Archive,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ContactRound,
  EyeOff,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Inbox,
  MailOpen,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  Sparkles,
  SquarePen,
  Star,
  Sun,
  Tag,
  Trash2,
  Users,
  X
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp, visibleAccounts, type MailScope } from '../store'
import { cn, displayCategory, displayLabel } from '../utils'
import { dragType, handleDrop } from '../mailActions'
import type { Folder as MailFolder } from '../../../shared/types'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

const links = {
  today: Sun,
  inbox: Inbox,
  starred: Star,
  vip: ContactRound,
  contacts: Users,
  sent: Send,
  drafts: FileText
} as const
type Entry = keyof typeof links
const footer = [['spam', ShieldAlert], ['trash', Trash2], ['archive', Archive], ['attachments', Paperclip]] as const
const labelColors = ['#4b6bfb', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6']
const FOLDER_DRAG_TYPE = 'application/x-onemail-folder'
const EMPTY_STRINGS: string[] = []

interface SidebarMenuItem {
  key: string
  label?: string
  icon?: React.ReactNode
  danger?: boolean
  disabled?: boolean
  separator?: boolean
  onSelect?: () => void
}

interface SidebarMenuState {
  x: number
  y: number
  items: SidebarMenuItem[]
}

function SidebarContextMenu({ menu, onClose }: { menu: SidebarMenuState; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const outside = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose()
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return
      const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('.context-item:not(:disabled)') || [])]
      if (!items.length) return
      event.preventDefault()
      const current = items.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? (current + 1 + items.length) % items.length
        : (current - 1 + items.length) % items.length
      items[next]?.focus()
    }
    setTimeout(() => document.addEventListener('mousedown', outside), 0)
    window.addEventListener('keydown', keydown)
    ref.current?.querySelector<HTMLButtonElement>('.context-item:not(:disabled)')?.focus()
    return () => {
      document.removeEventListener('mousedown', outside)
      window.removeEventListener('keydown', keydown)
    }
  }, [onClose])
  return <div className="context-menu sidebar-context-menu" ref={ref} role="menu"
    style={{ left: Math.min(menu.x, window.innerWidth - 270), top: Math.max(8, Math.min(menu.y, window.innerHeight - 430)) }}>
    {menu.items.map(item => item.separator
      ? <div className="context-sep" key={item.key} />
      : <button type="button" key={item.key} className={cn('context-item', item.danger && 'danger')} role="menuitem"
          disabled={item.disabled}
          onClick={() => { if (item.disabled) return; item.onSelect?.(); onClose() }}>
          {item.icon}<span>{item.label}</span>
        </button>)}
  </div>
}

interface FolderNode {
  key: string
  folder: MailFolder
  index: number
  parentKey: string | null
  children: FolderNode[]
}

const folderKeyOf = (folder: MailFolder) => `${folder.accountId}:${folder.path}`

function targetScope(key: 'inbox' | 'sent' | 'drafts' | 'archive' | 'spam' | 'trash' | 'starred' | 'vip'): MailScope {
  if (key === 'starred') return { kind: 'starred' }
  if (key === 'vip') return { kind: 'vip' }
  return { kind: 'unified', unified: key }
}

function dropProps(kind: 'label' | 'folder' | 'archive' | 'delete', target?: string, accountId?: string) {
  return {
    onDragOver(event: React.DragEvent) {
      if (!event.dataTransfer.types.includes(dragType)) return
      event.preventDefault()
      event.currentTarget.classList.add('drop-target')
    },
    onDragLeave(event: React.DragEvent) { event.currentTarget.classList.remove('drop-target') },
    onDrop(event: React.DragEvent) {
      event.currentTarget.classList.remove('drop-target')
      handleDrop(event, kind, target, accountId)
    }
  }
}

export function Sidebar() {
  const { t } = useTranslation()
  const { scope, accounts, savedSearches, accountFilter, counts, folders, labels, settings, view,
    setView, setScope, openSettings, openComposer, openAccountForm, toast } = useApp()
  const [smartOpen, setSmartOpen] = useState(false)
  const [foldersOpen, setFoldersOpen] = useState(false)
  const [labelsOpen, setLabelsOpen] = useState(false)
  const [creator, setCreator] = useState<'folder' | 'label' | null>(null)
  const [creatorName, setCreatorName] = useState('')
  const [creatorAccount, setCreatorAccount] = useState('')
  const [creatorColor, setCreatorColor] = useState(labelColors[0])
  const [creatorBusy, setCreatorBusy] = useState(false)
  const [sidebarQuery, setSidebarQuery] = useState('')
  const [savedCounts, setSavedCounts] = useState<Record<string, number>>({})
  const folderHold = useRef<number | undefined>(undefined)
  const [folderDragKey, setFolderDragKey] = useState<string | null>(null)
  const [folderDrop, setFolderDrop] = useState<{ key: string; position: 'before' | 'after' } | null>(null)
  const [sidebarMenu, setSidebarMenu] = useState<SidebarMenuState | null>(null)
  const [removingFolder, setRemovingFolder] = useState<MailFolder | null>(null)
  const [folderMenuBusy, setFolderMenuBusy] = useState(false)
  const visible = visibleAccounts({ accounts, accountFilter })
  const ids = new Set(visible.map(account => account.id))
  const searches = savedSearches.filter(saved =>
    (!saved.query?.accountId || ids.has(saved.query.accountId)) &&
    (!saved.query?.accountIds || saved.query.accountIds.some(id => ids.has(id))))
  const accountName = (id: string) => visible.find(item => item.id === id)?.displayName
  const normalizedQuery = sidebarQuery.trim().toLowerCase()
  const folderVisibility = settings?.folderVisibility || {}
  const folderPins = settings?.folderPins ?? EMPTY_STRINGS
  const folderOrder = settings?.folderOrder ?? EMPTY_STRINGS
  const folderList = folders.filter(folder => {
    if (!ids.has(folder.accountId) || folder.kind !== 'custom') return false
    const visibility = folderVisibility[`${folder.accountId}:${folder.path}`]
    if (visibility === 'hidden' || (visibility === 'nonempty' && folder.total === 0)) return false
    return !normalizedQuery || `${folder.name} ${accountName(folder.accountId) || ''} ${folder.path}`.toLowerCase().includes(normalizedQuery)
  })
  const labelList = labels.filter(label => ids.has(label.accountId) && (
    !normalizedQuery || `${label.name} ${displayLabel(label.name)} ${accountName(label.accountId) || ''}`.toLowerCase().includes(normalizedQuery)
  ))
  const active = scope.kind === 'unified' ? scope.unified : scope.kind
  const smartCategories = ['Receipts', 'Newsletters', 'Forums'].filter(category => settings?.smartInbox.enabled && settings.smartInbox.categories.includes(category.toLowerCase()))
  const hasSmart = smartCategories.length > 0 || searches.length > 0
  const targetAccount = accountFilter || (scope.kind === 'folder' || scope.kind === 'label' ? scope.accountId : '') || visible[0]?.id
  const activeFolderKey = scope.kind === 'folder' ? `${scope.accountId}:${scope.folderPath}` : ''
  const folderListKey = folderList.map(folder => `${folderKeyOf(folder)}|${folder.parentPath ?? ''}|${folder.name}`).join('§')
  const pinKey = folderPins.join('|')
  const orderKey = folderOrder.join('|')
  const pinnedSet = useMemo(() => new Set(folderPins), [pinKey])
  const folderTree = useMemo(() => {
    const pins = new Map(folderPins.map((key, index) => [key, index]))
    const ranks = new Map(folderOrder.map((key, index) => [key, index]))
    const nodes = new Map<string, FolderNode>()
    folderList.forEach((folder, index) => {
      const key = folderKeyOf(folder)
      nodes.set(key, { key, folder, index, parentKey: null, children: [] })
    })
    const roots: FolderNode[] = []
    for (const node of nodes.values()) {
      const parentKey = node.folder.parentPath ? `${node.folder.accountId}:${node.folder.parentPath}` : ''
      if (parentKey && parentKey !== node.key && nodes.has(parentKey)) {
        node.parentKey = parentKey
        nodes.get(parentKey)!.children.push(node)
      } else {
        roots.push(node)
      }
    }
    const compare = (left: FolderNode, right: FolderNode) => {
      const leftRank = ranks.get(left.key)
      const rightRank = ranks.get(right.key)
      if (leftRank !== undefined && rightRank !== undefined) return leftRank - rightRank
      if (leftRank !== undefined) return -1
      if (rightRank !== undefined) return 1
      const leftPin = pins.get(left.key)
      const rightPin = pins.get(right.key)
      if (leftPin !== undefined && rightPin !== undefined) return leftPin - rightPin
      if (leftPin !== undefined) return -1
      if (rightPin !== undefined) return 1
      return left.index - right.index
    }
    roots.sort(compare)
    for (const node of nodes.values()) node.children.sort(compare)
    return { nodes, roots }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderListKey, pinKey, orderKey])
  const autoExpandedKeys = useMemo(() => {
    const keys = new Set<string>()
    const addAncestors = (startKey: string) => {
      let node = folderTree.nodes.get(startKey)
      while (node?.parentKey) {
        keys.add(node.parentKey)
        node = folderTree.nodes.get(node.parentKey)
      }
    }
    if (activeFolderKey && !pinnedSet.has(activeFolderKey)) addAncestors(activeFolderKey)
    return keys
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderTree, pinKey, activeFolderKey])
  const [folderExpandOverrides, setFolderExpandOverrides] = useState<Record<string, boolean>>({})
  const isFolderExpanded = (key: string) => folderExpandOverrides[key] ?? autoExpandedKeys.has(key)
  const pinnedNodes = useMemo(
    () => folderPins.map(key => folderTree.nodes.get(key)).filter((node): node is FolderNode => Boolean(node)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [folderTree, pinKey]
  )
  const shownRoots = useMemo(() => {
    if (normalizedQuery || foldersOpen) return folderTree.roots
    const keep = new Set<string>()
    const addRoot = (startKey: string) => {
      let node = folderTree.nodes.get(startKey)
      while (node?.parentKey) node = folderTree.nodes.get(node.parentKey)
      if (node) keep.add(node.key)
    }
    if (activeFolderKey && !pinnedSet.has(activeFolderKey)) addRoot(activeFolderKey)
    for (const root of folderTree.roots) {
      if (pinnedSet.has(root.key)) continue
      if (keep.size >= 3) break
      keep.add(root.key)
    }
    return folderTree.roots.filter(root => keep.has(root.key) && !pinnedSet.has(root.key))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderTree, foldersOpen, normalizedQuery, pinKey, activeFolderKey])
  const shownLabels = normalizedQuery || labelsOpen ? labelList : labelList.slice(0, 3)

  useEffect(() => {
    let active = true
    void Promise.all(searches.map(async saved => {
      const items = await window.onemail.searchMessages({
        text: saved.text, ...saved.query,
        accountIds: (saved.query?.accountIds || [...ids]).filter(id => ids.has(id)),
        unread: true, limit: 200
      }).catch(() => [])
      return [saved.id, items.length] as const
    })).then(entries => { if (active) setSavedCounts(Object.fromEntries(entries)) })
    return () => { active = false }
  }, [savedSearches, accountFilter, accounts, folderList.length])

  useEffect(() => () => window.clearTimeout(folderHold.current), [])

  const searchSaved = async (saved: (typeof savedSearches)[number], action: 'up' | 'down' | 'edit') => {
    if (action === 'edit') {
      const name = await promptValue(t('common.nav.savedSearches'), saved.name)
      if (!name?.trim()) return
      const text = await promptValue(t('compose.palette.searchTips'), saved.text)
      if (text === null) return
      void window.onemail.saveSavedSearch({ ...saved, name: name.trim(), text: text.trim() || saved.text }).then(async () => {
        await useApp.getState().refreshSavedSearches()
        toast('success', t('mail.savedSearch.saved'))
      }).catch((error) => toast('error', error instanceof Error ? error.message : String(error)))
      return
    }
    void window.onemail.moveSavedSearch(saved.id, action === 'up' ? -1 : 1).then(items => {
      useApp.setState({ savedSearches: items })
    }).catch((error) => toast('error', error instanceof Error ? error.message : String(error)))
  }

  const entry = (key: Entry | typeof footer[number][0], Icon: typeof Inbox, labelKey?: string, secondary = false) => {
    const page = key === 'attachments' || key === 'contacts'
    const selected = view === 'today'
      ? key === 'today'
      : page ? view === 'attachments' : view === 'mail' && active === key
    const label = labelKey ?? t(`common.nav.${key}`)
    return <button key={key} title={label} aria-label={label} aria-current={selected ? 'page' : undefined}
      className={cn('nav-link', secondary && 'secondary-nav', selected && 'active')} data-view={key}
      onClick={() => {
        if (key === 'today') {
          useApp.setState({ todayTab: 'overview' })
          setView('today')
        } else if (page) setView(key as 'attachments' | 'cleanup' | 'contacts')
        else setScope(targetScope(key as Parameters<typeof targetScope>[0]))
      }}
      onContextMenu={event => { if (key === 'inbox' || key === 'archive' || key === 'spam' || key === 'trash') openUnifiedMenu(event, key) }}
      onKeyDown={event => { if ((key === 'inbox' || key === 'archive' || key === 'spam' || key === 'trash') && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) openUnifiedMenu(event, key) }}
      {...(key === 'archive' ? dropProps('archive') : key === 'trash' ? dropProps('delete') : {})}>
      <Icon size={16}/><span>{label}</span>
      {counts[key] > 0 && <small>{counts[key].toLocaleString()}</small>}
    </button>
  }

  function openCreator(kind: 'folder' | 'label') {
    setCreator(kind)
    setCreatorName('')
    setCreatorAccount(targetAccount || visible[0]?.id || '')
    setCreatorColor(labelColors[0])
  }

  async function submitCreator() {
    const name = creatorName.trim()
    if (!name || !creatorAccount || !creator || creatorBusy) return
    setCreatorBusy(true)
    try {
      if (creator === 'folder') {
        await window.onemail.createFolder(creatorAccount, name)
        const next = await window.onemail.listFolders(creatorAccount)
        useApp.setState({ folders: [...useApp.getState().folders.filter(item => item.accountId !== creatorAccount), ...next] })
        toast('success', t('settings.toast.folderCreated'))
      } else {
        await window.onemail.createLabel(creatorAccount, name, creatorColor)
        useApp.setState({ labels: await window.onemail.listLabels() })
        toast('success', t('settings.toast.labelCreated'))
      }
      setCreator(null)
      setCreatorName('')
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setCreatorBusy(false)
    }
  }

  const creatorForm = (kind: 'folder' | 'label') => {
    if (creator !== kind) return null
    return <form className={cn('nav-create-card', 'nav-create-pop', `is-${kind}`)} onSubmit={event => { event.preventDefault(); void submitCreator() }}>
      <div className="nav-create-head">
        <span className="nav-create-glyph">{kind === 'folder' ? <Folder size={17}/> : <Tag size={17}/>}</span>
        <div className="nav-create-heading">
          <b>{t(kind === 'folder' ? 'common.nav.newFolder' : 'common.nav.newLabel')}</b>
          <small>{t(kind === 'folder' ? 'common.nav.folderCreateHint' : 'common.nav.labelCreateHint')}</small>
        </div>
        <button type="button" className="nav-create-close" onClick={() => setCreator(null)} aria-label={t('common.common.cancel')}><X size={14}/></button>
      </div>
      <label className="nav-create-field">
        <span>{t('common.nav.nameLabel')}</span>
        <input autoFocus className="input" value={creatorName} onChange={event => setCreatorName(event.target.value)}
          placeholder={t(kind === 'folder' ? 'settings.folders.newName' : 'settings.labels.newName')} />
      </label>
      {visible.length > 1 && <label className="nav-create-field">
        <span>{t('common.nav.accountLabel')}</span>
        <select className="select" value={creatorAccount} onChange={event => setCreatorAccount(event.target.value)}>
          {visible.map(account => <option key={account.id} value={account.id}>{account.displayName || account.email}</option>)}
        </select>
      </label>}
      {kind === 'label' && <div className="nav-create-field">
        <span>{t('common.nav.colorLabel')}</span>
        <div className="nav-color-row" role="group" aria-label={t('settings.labels.color')}>
          {labelColors.map(color => <button key={color} type="button" aria-label={color} aria-pressed={creatorColor === color}
            className={cn('nav-color-dot', creatorColor === color && 'active')} style={{ background: color }} onClick={() => setCreatorColor(color)}>
            {creatorColor === color ? <Check size={13}/> : null}
          </button>)}
        </div>
        <div className="nav-color-preview">
          <span className="nav-color-pill" style={{ background: creatorColor }}>{creatorName.trim() || t('common.nav.labelPreview')}</span>
        </div>
      </div>}
      <div className="nav-create-actions">
        <button type="button" className="btn" onClick={() => setCreator(null)}>{t('common.common.cancel')}</button>
        <button type="submit" className="btn primary" disabled={!creatorName.trim() || !creatorAccount || creatorBusy}>
          {creatorBusy ? <span className="spinner" /> : kind === 'folder' ? <FolderPlus size={14}/> : <Tag size={14}/>}
          {t(kind === 'folder' ? 'settings.folders.create' : 'settings.labels.add')}
        </button>
      </div>
    </form>
  }

  const toggleFolderPin = (key: string) => {
    const current = useApp.getState().settings
    if (!current) return
    const pins = current.folderPins ?? []
    const nextPins = pins.includes(key) ? pins.filter(item => item !== key) : [...pins, key]
    const next = { ...current, folderPins: nextPins }
    useApp.setState({ settings: next })
    void window.onemail.saveSettings(next).catch(error => {
      useApp.setState({ settings: current })
      toast('error', error instanceof Error ? error.message : String(error))
    })
  }

  const reorderFolders = (draggedKey: string, targetKey: string, position: 'before' | 'after') => {
    const dragged = folderTree.nodes.get(draggedKey)
    const target = folderTree.nodes.get(targetKey)
    if (!dragged || !target || dragged.key === target.key) return
    const current = useApp.getState().settings
    if (!current) return
    const draggedPinned = pinnedSet.has(draggedKey)
    const targetPinned = pinnedSet.has(targetKey)
    if (draggedPinned && targetPinned) {
      const nextPins = folderPins.filter(key => key !== draggedKey)
      const at = nextPins.indexOf(targetKey)
      if (at < 0) return
      nextPins.splice(position === 'before' ? at : at + 1, 0, draggedKey)
      const next = { ...current, folderPins: nextPins }
      useApp.setState({ settings: next })
      void window.onemail.saveSettings(next).catch(error => {
        useApp.setState({ settings: current })
        toast('error', error instanceof Error ? error.message : String(error))
      })
      return
    }
    if (draggedPinned || targetPinned) return
    if (dragged.folder.accountId !== target.folder.accountId || dragged.parentKey !== target.parentKey) return
    const siblings = target.parentKey ? folderTree.nodes.get(target.parentKey)?.children ?? [] : folderTree.roots
    const nextSiblings = siblings.map(node => node.key).filter(key => key !== draggedKey)
    const targetIndex = nextSiblings.indexOf(targetKey)
    if (targetIndex < 0) return
    nextSiblings.splice(position === 'before' ? targetIndex : targetIndex + 1, 0, draggedKey)
    const group = new Set(nextSiblings)
    const allKeys = folders.filter(folder => folder.kind === 'custom').map(folderKeyOf)
    const base = current.folderOrder?.length ? [...current.folderOrder] : allKeys
    for (const key of allKeys) if (!base.includes(key)) base.push(key)
    const nextOrder: string[] = []
    let inserted = false
    for (const key of base) {
      if (group.has(key)) {
        if (!inserted) {
          nextOrder.push(...nextSiblings)
          inserted = true
        }
        continue
      }
      nextOrder.push(key)
    }
    if (!inserted) nextOrder.push(...nextSiblings)
    const next = { ...current, folderOrder: nextOrder }
    useApp.setState({ settings: next })
    void window.onemail.saveSettings(next).catch(error => {
      useApp.setState({ settings: current })
      toast('error', error instanceof Error ? error.message : String(error))
    })
  }

  const canDropFolder = (source: FolderNode, target: FolderNode) => {
    const sourcePinned = pinnedSet.has(source.key)
    const targetPinned = pinnedSet.has(target.key)
    if (sourcePinned && targetPinned) return true
    if (sourcePinned || targetPinned) return false
    return source.parentKey === target.parentKey
  }

  const collectFolderNodes = (node: FolderNode): FolderNode[] => [node, ...node.children.flatMap(child => collectFolderNodes(child))]

  const openSidebarMenu = (event: React.MouseEvent | React.KeyboardEvent, items: SidebarMenuItem[]) => {
    event.preventDefault()
    event.stopPropagation()
    let x = 0
    let y = 0
    if ('clientX' in event && (event.clientX || event.clientY)) {
      x = event.clientX
      y = event.clientY
    } else {
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
      x = rect.left + 16
      y = rect.bottom - 4
    }
    setSidebarMenu({ x, y, items })
  }

  const refreshFolders = async (accountId: string) => {
    const next = await window.onemail.listFolders(accountId)
    useApp.setState(state => ({ folders: [...state.folders.filter(item => item.accountId !== accountId), ...next] }))
    return next
  }

  const markFoldersRead = async (targets: { accountId: string; folderPath: string }[]) => {
    if (!targets.length) return
    try {
      const count = await window.onemail.markFoldersRead(targets)
      if (count > 0) toast('success', t('common.nav.markedRead', { count }))
      await useApp.getState().loadMail()
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    }
  }

  const syncFolderNow = async (folder: MailFolder) => {
    try {
      await window.onemail.syncFolder(folder.accountId, folder.path)
      await useApp.getState().loadMail()
      toast('success', t('common.nav.folderSynced', { name: folder.name }))
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    }
  }

  const createSubfolder = async (node: FolderNode) => {
    const name = await promptValue(t('common.nav.newSubfolder'), '')
    const trimmed = name?.trim()
    if (!trimmed) return
    const separator = node.folder.delimiter || '/'
    try {
      await window.onemail.createFolder(node.folder.accountId, `${node.folder.path}${separator}${trimmed}`)
      await refreshFolders(node.folder.accountId)
      setFolderExpandOverrides(prev => ({ ...prev, [node.key]: true }))
      toast('success', t('settings.toast.folderCreated'))
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    }
  }

  const renameFolderNode = async (node: FolderNode) => {
    const name = await promptValue(t('common.nav.renameFolder'), node.folder.name)
    const trimmed = name?.trim()
    if (!trimmed || trimmed === node.folder.name) return
    const { folder } = node
    const account = accounts.find(item => item.id === folder.accountId)
    const nextPath = account?.sync === 'imap'
      ? (folder.parentPath ? `${folder.parentPath}${folder.delimiter || '/'}${trimmed}` : trimmed)
      : folder.path
    try {
      await window.onemail.renameFolder(folder.accountId, folder.path, account?.sync === 'imap' ? nextPath : trimmed)
      await refreshFolders(folder.accountId)
      const state = useApp.getState()
      if (state.scope.kind === 'folder' && state.scope.accountId === folder.accountId && state.scope.folderPath === folder.path) {
        setScope({ kind: 'folder', accountId: folder.accountId, folderPath: nextPath, name: trimmed })
      }
      toast('success', t('common.nav.folderRenamed'))
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    }
  }

  const hideFolderNode = (node: FolderNode) => {
    const current = useApp.getState().settings
    if (!current) return
    const next = { ...current, folderVisibility: { ...current.folderVisibility, [node.key]: 'hidden' as const } }
    useApp.setState({ settings: next })
    void window.onemail.saveSettings(next).catch(error => {
      useApp.setState({ settings: current })
      toast('error', error instanceof Error ? error.message : String(error))
    })
    const state = useApp.getState()
    if (state.scope.kind === 'folder' && state.scope.accountId === node.folder.accountId && state.scope.folderPath === node.folder.path) {
      setScope({ kind: 'unified', unified: 'inbox' })
    }
  }

  const confirmRemoveFolder = async () => {
    if (!removingFolder || folderMenuBusy) return
    setFolderMenuBusy(true)
    const target = removingFolder
    try {
      await window.onemail.deleteFolder(target.accountId, target.path)
      useApp.setState(state => ({ folders: state.folders.filter(item => item.accountId !== target.accountId || item.path !== target.path) }))
      const state = useApp.getState()
      if (state.scope.kind === 'folder' && state.scope.accountId === target.accountId && state.scope.folderPath === target.path) {
        setScope({ kind: 'unified', unified: 'inbox' })
      }
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setRemovingFolder(null)
      setFolderMenuBusy(false)
    }
  }

  const folderMenuItems = (node: FolderNode): SidebarMenuItem[] => {
    const { folder, key } = node
    const account = accounts.find(item => item.id === folder.accountId)
    const nodes = collectFolderNodes(node)
    const targets = nodes.map(child => ({ accountId: child.folder.accountId, folderPath: child.folder.path }))
    const unread = nodes.reduce((sum, child) => sum + (child.folder.unread || 0), 0)
    const activeFolder = scope.kind === 'folder' && scope.accountId === folder.accountId && scope.folderPath === folder.path
    const items: SidebarMenuItem[] = []
    if (!activeFolder) items.push({ key: 'open', label: t('common.nav.openFolder'), icon: <FolderOpen size={14} />,
      onSelect: () => setScope({ kind: 'folder', accountId: folder.accountId, folderPath: folder.path, name: folder.name }) })
    items.push({ key: 'read', label: t('common.nav.markAllRead'), icon: <MailOpen size={14} />, disabled: unread === 0,
      onSelect: () => void markFoldersRead(targets) })
    if (account && account.imap.host !== 'demo.invalid') items.push({ key: 'sync', label: t('common.nav.syncFolderNow'), icon: <RefreshCw size={14} />,
      onSelect: () => void syncFolderNow(folder) })
    items.push({ key: 'sep1', separator: true })
    if (account?.sync === 'imap') items.push({ key: 'subfolder', label: t('common.nav.newSubfolder'), icon: <FolderPlus size={14} />,
      onSelect: () => void createSubfolder(node) })
    items.push({ key: 'rename', label: t('common.nav.renameFolder'), icon: <Pencil size={14} />, onSelect: () => void renameFolderNode(node) })
    items.push({ key: 'delete', label: t('common.nav.deleteFolderAction'), icon: <Trash2 size={14} />, danger: true, onSelect: () => setRemovingFolder(folder) })
    items.push({ key: 'sep2', separator: true })
    items.push({ key: 'pin', label: pinnedSet.has(key) ? t('common.nav.unpinFolder') : t('common.nav.pinFolder'), icon: <Pin size={14} />,
      onSelect: () => toggleFolderPin(key) })
    items.push({ key: 'hide', label: t('common.nav.hideFolder'), icon: <EyeOff size={14} />, onSelect: () => hideFolderNode(node) })
    return items
  }

  const openFolderMenu = (event: React.MouseEvent | React.KeyboardEvent, node: FolderNode) => {
    openSidebarMenu(event, folderMenuItems(node))
  }

  const openUnifiedMenu = (event: React.MouseEvent | React.KeyboardEvent, kind: 'inbox' | 'archive' | 'spam' | 'trash') => {
    const targets = folders.filter(folder => ids.has(folder.accountId) && folder.kind === kind)
      .map(folder => ({ accountId: folder.accountId, folderPath: folder.path }))
    const unread = counts[kind] || 0
    openSidebarMenu(event, [{ key: 'read', label: t('common.nav.markAllRead'), icon: <MailOpen size={14} />,
      disabled: unread === 0 || targets.length === 0, onSelect: () => void markFoldersRead(targets) }])
  }

  const renderFolderNode = (node: FolderNode, depth: number) => {
    const { folder, key, children } = node
    const pinned = folderPins.includes(key)
    const selected = scope.kind === 'folder' && scope.folderPath === folder.path && scope.accountId === folder.accountId
    const hasChildren = children.length > 0
    const expanded = isFolderExpanded(key)
    const dropPosition = folderDrop?.key === key ? folderDrop.position : null
    return <div className="folder-tree-node" key={key}>
      <div className={cn('folder-nav-row', folderDragKey === key && 'dragging', dropPosition === 'before' && 'drop-before', dropPosition === 'after' && 'drop-after')}
        data-folder-row={key}>
        {hasChildren
          ? <button type="button" className="folder-tree-toggle" style={{ marginLeft: depth * 14 }} aria-expanded={expanded}
              aria-label={t('common.nav.groupFolders')}
              onClick={() => setFolderExpandOverrides(prev => ({ ...prev, [key]: !(prev[key] ?? autoExpandedKeys.has(key)) }))}>
              {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
          : <span className="folder-tree-toggle-spacer" style={{ marginLeft: depth * 14 }} />}
        <button className={cn('nav-link', 'secondary-nav', selected && 'active')}
          data-folder-key={key}
          aria-current={selected ? 'page' : undefined}
          title={`${accountName(folder.accountId)} · ${folder.name}`}
          draggable
          onContextMenu={event => openFolderMenu(event, node)}
          onKeyDown={event => { if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) openFolderMenu(event, node) }}
          {...dropProps('folder', folder.path, folder.accountId)}
          onDragStart={event => {
            event.stopPropagation()
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData(FOLDER_DRAG_TYPE, key)
            setFolderDragKey(key)
          }}
          onDragEnd={() => { setFolderDragKey(null); setFolderDrop(null) }}
          onDragLeave={event => event.currentTarget.classList.remove('drop-target')}
          onDragOver={event => {
            if (folderDragKey && folderDragKey !== key) {
              const source = folderTree.nodes.get(folderDragKey)
              if (source && canDropFolder(source, node)) {
                event.preventDefault()
                event.stopPropagation()
                event.dataTransfer.dropEffect = 'move'
                const rect = event.currentTarget.getBoundingClientRect()
                const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                if (folderDrop?.key !== key || folderDrop.position !== position) setFolderDrop({ key, position })
                return
              }
            }
            if (!event.dataTransfer.types.includes(dragType)) return
            event.preventDefault()
            event.currentTarget.classList.add('drop-target')
          }}
          onDrop={event => {
            if (folderDragKey && folderDragKey !== key) {
              const source = folderTree.nodes.get(folderDragKey)
              if (source && canDropFolder(source, node)) {
                event.preventDefault()
                event.stopPropagation()
                const rect = event.currentTarget.getBoundingClientRect()
                const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                reorderFolders(folderDragKey, key, position)
                setFolderDragKey(null)
                setFolderDrop(null)
                return
              }
            }
            event.currentTarget.classList.remove('drop-target')
            handleDrop(event, 'folder', folder.path, folder.accountId)
          }}
          onClick={() => setScope({ kind: 'folder', accountId: folder.accountId, folderPath: folder.path, name: folder.name })}>
          <Folder size={15}/><span>{folder.name}</span>{visible.length > 1 && <small>{accountName(folder.accountId)}</small>}
        </button>
        <button type="button" className={cn('folder-pin-button', pinned && 'active')} aria-pressed={pinned}
          title={pinned ? t('common.nav.unpinFolder') : t('common.nav.pinFolder')}
          aria-label={pinned ? t('common.nav.unpinFolder') : t('common.nav.pinFolder')}
          onClick={event => { event.stopPropagation(); toggleFolderPin(key) }}>
          <Pin size={13} fill={pinned ? 'currentColor' : 'none'}/>
        </button>
      </div>
      {hasChildren && expanded && children.filter(child => !pinnedSet.has(child.key)).map(child => renderFolderNode(child, depth + 1))}
    </div>
  }

  return <>
  <aside className="sidebar inbox-nav" tabIndex={-1}>
    <button className="new-message" title={t('common.nav.newMessage')} onClick={() => visible.length ? openComposer({ mode: 'new' }) : openAccountForm('add')}>
      <SquarePen size={16}/><span>{t('common.nav.compose')}</span>
    </button>
    <label className="sidebar-search">
      <Search size={13}/>
      <input value={sidebarQuery} onChange={event => setSidebarQuery(event.target.value)} placeholder={t('common.nav.searchFolders')}
        onKeyDown={event => { if (event.key === 'Escape') setSidebarQuery('') }} />
      {sidebarQuery ? <button type="button" onClick={() => setSidebarQuery('')} aria-label={t('common.common.clear')}><X size={12}/></button> : null}
    </label>
    <div className="nav-scroll">
      {(Object.keys(links) as Entry[]).map(key => entry(key, links[key]))}

      <div className="nav-section">
        <span>{t('common.nav.groupFolders')}</span>
        <button className="nav-section-action manage-section" title={t('common.nav.manageFolders')} onClick={() => openSettings('folders')}><Settings2 size={13}/></button>
        <Popover open={creator === 'folder'} onOpenChange={open => { if (open) openCreator('folder'); else if (creator === 'folder') setCreator(null) }}>
          <PopoverTrigger asChild>
            <button type="button" className="nav-section-action" title={t('common.nav.newFolder')} aria-label={t('common.nav.newFolder')}><Plus size={13}/></button>
          </PopoverTrigger>
          <PopoverContent side="top" align="start" sideOffset={8} collisionPadding={12} className="nav-create-popover w-[316px] p-0">
            {creator === 'folder' && creatorForm('folder')}
          </PopoverContent>
        </Popover>
      </div>
      {!normalizedQuery && (folderTree.roots.filter(root => !pinnedSet.has(root.key)).length > shownRoots.length || foldersOpen) && <button className="nav-link subtle secondary-nav folder-tree-toggle-all" onClick={() => setFoldersOpen(!foldersOpen)} aria-expanded={foldersOpen}
        onDragOver={event => {
          if (!event.dataTransfer.types.includes(dragType)) return
          event.preventDefault()
          if (!foldersOpen && !folderHold.current) folderHold.current = window.setTimeout(() => { setFoldersOpen(true); folderHold.current = undefined }, 650)
        }}
        onDragLeave={() => { window.clearTimeout(folderHold.current); folderHold.current = undefined }}
        onDrop={() => { window.clearTimeout(folderHold.current); folderHold.current = undefined }}>
        {foldersOpen ? <ChevronUp size={12}/> : <ChevronRight size={12}/>}
        <span>{foldersOpen ? t('common.nav.collapseFolders') : t('common.nav.allFolders', { count: folderList.length })}</span>
      </button>}
      {pinnedNodes.map(node => renderFolderNode(node, 0))}
      {shownRoots.filter(root => !pinnedSet.has(root.key)).map(root => renderFolderNode(root, 0))}

      <div className="nav-section">
        <span>{t('common.nav.tags')}</span>
        <button className="nav-section-action manage-section" title={t('common.nav.manageTags')} onClick={() => openSettings('labels')}><Settings2 size={13}/></button>
        <Popover open={creator === 'label'} onOpenChange={open => { if (open) openCreator('label'); else if (creator === 'label') setCreator(null) }}>
          <PopoverTrigger asChild>
            <button type="button" className="nav-section-action" title={t('common.nav.newLabel')} aria-label={t('common.nav.newLabel')}><Plus size={13}/></button>
          </PopoverTrigger>
          <PopoverContent side="top" align="start" sideOffset={8} collisionPadding={12} className="nav-create-popover w-[316px] p-0">
            {creator === 'label' && creatorForm('label')}
          </PopoverContent>
        </Popover>
      </div>
      {shownLabels.map(label => <button key={label.id}
        title={`${accountName(label.accountId)} · ${displayLabel(label.name)}`}
        className={cn('nav-link', 'secondary-nav', scope.kind === 'label' && scope.label === label.name && scope.accountId === label.accountId && 'active')}
        {...dropProps('label', label.name, label.accountId)} onClick={() => setScope({ kind: 'label', label: label.name, accountId: label.accountId })}>
        <span className="nav-swatch" style={{ background: label.color }}/><span>{displayLabel(label.name)}</span>
        {visible.length > 1 && <small>{accountName(label.accountId)}</small>}
      </button>)}
      {(labelList.length > 3 || labelsOpen) && <button className="nav-link subtle secondary-nav" onClick={() => setLabelsOpen(!labelsOpen)} aria-expanded={labelsOpen}>
        {labelsOpen ? <ChevronDown size={12}/> : <ChevronRight size={12}/>}
        <span>{labelsOpen ? t('common.nav.collapseTags') : t('common.nav.allTags', { count: labelList.length })}</span>
      </button>}

      {hasSmart ? <>
        <button className="nav-section nav-section-toggle" onClick={() => setSmartOpen(!smartOpen)} aria-expanded={smartOpen}>
          <span>{t('common.nav.groupSmart')}</span>
          {smartOpen ? <ChevronDown size={13}/> : <ChevronRight size={13}/>}
        </button>
        {smartOpen ? <>
          {smartCategories.map(category => <button key={category} title={displayCategory(category)}
            className={cn('nav-link', 'secondary-nav', scope.kind === 'category' && scope.category === category && 'active')}
            onClick={() => setScope({ kind: 'category', category })}>
            <Folder size={15}/><span>{displayCategory(category)}</span>{!!counts[category] && <small>{counts[category]}</small>}
          </button>)}
          <button className="nav-link secondary-nav" onClick={() => openSettings('rules')}><Sparkles size={15}/><span>{t('common.nav.manageRules')}</span></button>
          {searches.length ? <div className="nav-subsection secondary-nav">{t('common.nav.savedSearches')}</div> : null}
          {searches.map(saved => (
            <div className="saved-search-row secondary-nav" key={saved.id}>
              <button className={cn('nav-link', scope.kind === 'search' && scope.text === saved.text && 'active')}
                title={saved.text} onClick={() => setScope({ kind: 'search', text: saved.text, query: saved.query })}>
                <Bookmark size={14}/><span>{saved.name}</span>{!!savedCounts[saved.id] && <small>{savedCounts[saved.id]}</small>}
              </button>
              <button className="icon-button search-order" title={t('common.nav.moveUp')} onClick={(event) => { event.stopPropagation(); searchSaved(saved, 'up') }}>↑</button>
              <button className="icon-button search-order" title={t('common.nav.moveDown')} onClick={(event) => { event.stopPropagation(); searchSaved(saved, 'down') }}>↓</button>
              <button className="icon-button search-order" title={t('common.nav.rename')} onClick={(event) => { event.stopPropagation(); searchSaved(saved, 'edit') }}>✎</button>
              <button className="icon-button" title={t('common.common.delete')} onClick={async (event) => {
                event.stopPropagation()
                await window.onemail.deleteSavedSearch(saved.id)
                await useApp.getState().refreshSavedSearches()
              }}><X size={12}/></button>
            </div>
          ))}
        </> : null}
      </> : null}

    </div>
    <div className="nav-footer" aria-label={t('common.nav.groupFolders')}>
      {footer.map(([key, Icon]) => <button key={key} className={cn('nav-footer-button', view === 'mail' && active === key && 'active')}
        title={t(`common.nav.${key}`)} aria-label={t(`common.nav.${key}`)}
        onClick={() => key === 'attachments' ? setView('attachments') : setScope(targetScope(key))}
        onContextMenu={event => { if (key === 'spam' || key === 'trash' || key === 'archive') openUnifiedMenu(event, key) }}
        {...(key === 'trash' ? dropProps('delete') : key === 'archive' ? dropProps('archive') : {})}>
        <Icon size={17}/>
      </button>)}
    </div>
  </aside>
  {sidebarMenu && <SidebarContextMenu menu={sidebarMenu} onClose={() => setSidebarMenu(null)} />}
  {removingFolder && <ConfirmDialog danger title={t('settings.folders.confirmDelete', { name: removingFolder.name })}
    description={accounts.find(account => account.id === removingFolder.accountId)?.email}
    confirmLabel={t('common.common.delete')} onConfirm={() => void confirmRemoveFolder()}
    onCancel={() => { if (!folderMenuBusy) setRemovingFolder(null) }} />}
  </>
}
