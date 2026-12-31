import { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage, shell, clipboard } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { initDatabase, persistNow } from './db'
import { initializeIpc, isUnlocked } from './ipc'
import { clearImapClients } from './imap'
import { getSettings } from './store'
import { seedDemo } from './demo'
import { startScheduler } from './scheduled'
import { startLanSync } from './lanSync'
import { registerNotchIpc, setNotchMainWindow } from './notch'
import { mainT, setMainLanguage } from './i18n'
import { emit, onEvent } from './events'
import { handlePluginProtocol, registerPluginScheme } from './plugins'
import { runUpdateHelper } from './updateHelper'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false
const isUpdateHelper = process.env.ONEMAIL_UPDATE_HELPER === '1'

app.setName('onemail-windows')
app.setPath(
  'userData',
  process.env.ONEMAIL_USER_DATA
    || path.join(process.env.APPDATA ?? app.getPath('appData'), 'onemail-windows')
)

function logCrash(kind: string, error: unknown): void {
  try {
    const dir = path.join(app.getPath('userData'), 'data')
    fs.mkdirSync(dir, { recursive: true })
    fs.appendFileSync(path.join(dir, 'crash.log'), `${new Date().toISOString()} ${kind} ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`, 'utf8')
  } catch {
    // ignore
  }
}

process.stdout.on('error', () => {})
process.stderr.on('error', () => {})
process.on('uncaughtException', (error: NodeJS.ErrnoException) => {
  if (error?.code === 'EPIPE') return
  logCrash('uncaught', error)
  console.error('[uncaught]', error)
})
process.on('unhandledRejection', (reason) => {
  logCrash('unhandled', reason)
})

const gotLock = isUpdateHelper || app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

// Keep the taskbar identity tied to the executable so Windows uses the app icon
// (a separate AppUserModelID made the taskbar fall back to Electron's default icon).
app.setAppUserModelId(process.execPath)
if (!isUpdateHelper) registerPluginScheme()

function resourcesDir(): string {
  // Packaged builds keep icons next to app.asar so the Windows shell/taskbar can read them.
  return app.isPackaged ? process.resourcesPath : path.join(__dirname, '../../resources')
}

function iconPath(): string {
  return path.join(resourcesDir(), 'icon.png')
}

function iconIcoPath(): string {
  return path.join(resourcesDir(), 'icon.ico')
}

let unreadCountState = 0
const badgeImageCache = new Map<string, ReturnType<typeof nativeImage.createFromPath>>()

function unreadBadgeKey(count: number): string {
  return count > 9 ? '9plus' : String(count)
}

function badgeImage(kind: 'taskbar' | 'tray', count: number) {
  const key = `${kind}-${unreadBadgeKey(count)}`
  let image = badgeImageCache.get(key)
  if (!image) {
    image = nativeImage.createFromPath(path.join(resourcesDir(), 'badge', `${key}.png`))
    if (!image.isEmpty()) badgeImageCache.set(key, image)
  }
  return image
}

function applyWindowIcon(): void {
  if (process.platform !== 'win32' || !mainWindow || mainWindow.isDestroyed()) return
  const icon = unreadCountState > 0 ? badgeImage('taskbar', unreadCountState) : nativeImage.createFromPath(iconIcoPath())
  if (icon && !icon.isEmpty()) mainWindow.setIcon(icon)
}

function applyTrayIcon(): void {
  if (!tray) return
  const image = unreadCountState > 0 ? badgeImage('tray', unreadCountState) : nativeImage.createFromPath(iconPath()).resize({ width: 32, height: 32 })
  if (image && !image.isEmpty()) tray.setImage(image)
  const tooltip = unreadCountState > 0
    ? `onemail · ${unreadCountState === 1 ? mainT('taskbar.unreadOne') : mainT('taskbar.unreadMany', { count: String(unreadCountState) })}`
    : 'onemail'
  tray.setToolTip(tooltip)
}

function updateTaskbarUnread(count: number): void {
  const unread = Math.max(0, Math.floor(Number(count) || 0))
  if (unread === unreadCountState) return
  unreadCountState = unread
  // Draw the count into the top-right corner of the app icon itself; Windows'
  // taskbar overlay is fixed to the bottom-right corner.
  if (process.platform === 'win32') {
    try { mainWindow?.setOverlayIcon(null, '') } catch {}
  }
  applyWindowIcon()
  applyTrayIcon()
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 720,
    minHeight: 640,
    show: false,
    frame: false,
    backgroundColor: '#191919',
    title: 'onemail',
    icon: process.platform === 'win32' ? iconIcoPath() : iconPath(),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: true
    }
  })
  mainWindow.once('ready-to-show', () => {
    if (process.platform === 'win32' && mainWindow) {
      applyWindowIcon()
    }
    mainWindow?.show()
  })
  // Re-apply after taskbar/Explorer refreshes and when the window is restored from tray.
  mainWindow.on('show', applyWindowIcon)

  mainWindow.webContents.once('did-finish-load', () => {
    sendArgAttachments(process.argv)
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('context-menu', (_event, params) => {
    const items: Electron.MenuItemConstructorOptions[] = []
    if (params.isEditable) {
      items.push(
        { label: mainT('edit.undo'), role: 'undo', enabled: params.editFlags.canUndo },
        { label: mainT('edit.redo'), role: 'redo', enabled: params.editFlags.canRedo },
        { type: 'separator' },
        { label: mainT('edit.cut'), role: 'cut', enabled: params.editFlags.canCut },
        { label: mainT('edit.copy'), role: 'copy', enabled: params.editFlags.canCopy },
        { label: mainT('edit.paste'), role: 'paste', enabled: params.editFlags.canPaste },
        { type: 'separator' },
        { label: mainT('edit.selectAll'), role: 'selectAll' }
      )
    } else if (params.selectionText.trim()) {
      items.push(
        { label: mainT('edit.copy'), role: 'copy', enabled: params.editFlags.canCopy },
        { label: mainT('edit.selectAll'), role: 'selectAll' }
      )
    }
    if (items.length) Menu.buildFromTemplate(items).popup({ window: mainWindow ?? undefined })
  })

  mainWindow.on('close', (event) => {
    const settings = getSettings()
    if (settings.general.closeToTray && !quitting) {
      event.preventDefault()
      mainWindow?.hide()
      emit({ type: 'window-closed', payload: null })
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

function attachmentsFromPaths(paths: string[]): { id: string; filename: string; contentType: string; size: number; path: string }[] {
  const map: Record<string, string> = {
    '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.gif': 'image/gif', '.webp': 'image/webp', '.txt': 'text/plain', '.html': 'text/html',
    '.csv': 'text/csv', '.zip': 'application/zip', '.ics': 'text/calendar'
  }
  return paths.filter((item) => {
    try {
      return fs.statSync(item).isFile()
    } catch {
      return false
    }
  }).map((item) => {
    const stat = fs.statSync(item)
    return {
      id: crypto.randomUUID(),
      filename: path.basename(item),
      contentType: map[path.extname(item).toLowerCase()] ?? 'application/octet-stream',
      size: stat.size,
      path: item
    }
  })
}

function sendArgAttachments(argv: string[]): void {
  const files = attachmentsFromPaths(argv.slice(1).filter((arg) => !arg.startsWith('-') && arg !== '.'))
  if (files.length) mainWindow?.webContents.send('app:attach-files', files)
}

async function composeFromTray(withImage=false) {
  if (mainWindow?.isMinimized()) mainWindow.restore()
  mainWindow?.show()
  mainWindow?.focus()
  if (!isUnlocked()) return
  if (!withImage) return mainWindow?.webContents.send('app:attach-files',[])
  try {
    const item=(await clipboard.read()).find(entry=>entry.types.includes('image/png'))
    if (!item) return emit({type:'toast',payload:{kind:'info',text:mainT('tray.emptyImage')}})
    const image=await item.getType('image/png')
    if (!isUnlocked()) return
    const folder=path.join(app.getPath('userData'),'attachments','clipboard')
    fs.mkdirSync(folder,{recursive:true})
    const file=path.join(folder,`Screenshot-${crypto.randomUUID().slice(0,8)}.png`)
    await fs.promises.writeFile(file,Buffer.from(await image.arrayBuffer()),{flag:'wx'})
    mainWindow?.webContents.send('app:attach-files',attachmentsFromPaths([file]))
  } catch(error) {
    emit({type:'toast',payload:{kind:'error',text:String(error)}})
  }
}

function updateTrayMenu() {
    tray?.setContextMenu(Menu.buildFromTemplate([
      { label: mainT('tray.open'), click: () => mainWindow?.show() },
      { label: mainT('tray.compose'),click:()=>composeFromTray() },
      { label: mainT('tray.image'),click:()=>composeFromTray(true) },
      { type: 'separator' },
      { label: mainT('tray.syncAll'), click: () => mainWindow?.webContents.send('app:sync-all') },
      { type: 'separator' },
      { label: mainT('tray.quit'), click: () => { quitting = true; app.quit() } }
    ]))
}

function createTray(): void {
  try {
    tray = new Tray(nativeImage.createFromPath(iconPath()).resize({ width: 32, height: 32 }))
    applyTrayIcon()
    updateTrayMenu()
    onEvent(event=>{if (event.type==='settings') updateTrayMenu()})
    tray.on('click', () => mainWindow?.show())
  } catch (error) {
    console.error('[tray]', error)
  }
}

app.on('second-instance', (_event, argv) => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    sendArgAttachments(argv)
  }
})

if (isUpdateHelper) runUpdateHelper()

app.whenReady().then(async () => {
  if (isUpdateHelper) return
  Menu.setApplicationMenu(null)
  handlePluginProtocol()
  await initDatabase()
  const settings = getSettings()
  setMainLanguage(settings.general.language)
  if (!process.env.ONEMAIL_USER_DATA) app.setLoginItemSettings({
    openAtLogin: settings.general.launchAtLogin,
    path: process.execPath,
    args: app.isPackaged ? [] : [app.getAppPath()]
  })
  if (process.argv.includes('--demo')) seedDemo()
  createWindow()
  createTray()
  initializeIpc(() => mainWindow)
  ipcMain.handle('app:set-unread-count', (_event, count: number) => {
    updateTaskbarUnread(count)
    return true
  })
  if (settings.mcp.enabled) {
    try {
      const { startMcpServer } = await import('./mcp')
      await startMcpServer()
    } catch (error) {
      logCrash('mcp-start', error)
    }
  }
  setNotchMainWindow(() => mainWindow)
  registerNotchIpc(isUnlocked)
  startScheduler()
  startLanSync()
  void import('./update').then(({ scheduleUpdateCheck }) => scheduleUpdateCheck()).catch(() => undefined)
  if (app.isPackaged && !process.env.ONEMAIL_USER_DATA) {
    try {
      const sendTo = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'SendTo')
      fs.mkdirSync(sendTo, { recursive: true })
      shell.writeShortcutLink(path.join(sendTo, 'onemail.lnk'), 'create', {
        target: process.execPath,
        description: mainT('sendto.description')
      })
    } catch (error) {
      console.error('[sendto]', error)
    }
  }
  globalShortcut.register('CommandOrControl+Shift+Space', () => {
    mainWindow?.show()
    mainWindow?.focus()
    mainWindow?.webContents.send('app:palette')
  })
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
    else mainWindow?.show()
  })
})

app.on('window-all-closed', () => {
  if (isUpdateHelper) return
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  if (isUpdateHelper) return
  persistNow()
  quitting = true
  globalShortcut.unregisterAll()
  clearImapClients()
})
