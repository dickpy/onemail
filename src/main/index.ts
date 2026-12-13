import { app, BrowserWindow, Menu, Tray, globalShortcut, nativeImage, shell } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { initDatabase, persistNow } from './db'
import { initializeIpc } from './ipc'
import { clearImapClients } from './imap'
import { getSettings } from './store'
import { seedDemo } from './demo'
import { startScheduler } from './scheduled'
import { startLanSync } from './lanSync'
import { registerNotchIpc, setNotchMainWindow } from './notch'
import { mainT, setMainLanguage } from './i18n'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false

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

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

app.setAppUserModelId('local.onemail.windows')

function iconPath(): string {
  return path.join(__dirname, '../../resources/icon.png')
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
    icon: iconPath(),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: true
    }
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.once('did-finish-load', () => {
    sendArgAttachments(process.argv)
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.on('close', (event) => {
    const settings = getSettings()
    if (settings.general.closeToTray && !quitting) {
      event.preventDefault()
      mainWindow?.hide()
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

function createTray(): void {
  try {
    tray = new Tray(nativeImage.createFromPath(iconPath()).resize({ width: 32, height: 32 }))
    tray.setToolTip('onemail')
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: mainT('tray.open'), click: () => mainWindow?.show() },
      { type: 'separator' },
      { label: mainT('tray.syncAll'), click: () => mainWindow?.webContents.send('app:sync-all') },
      { type: 'separator' },
      { label: mainT('tray.quit'), click: () => { quitting = true; app.quit() } }
    ]))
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

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null)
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
  if (settings.mcp.enabled) {
    try {
      const { startMcpServer } = await import('./mcp')
      await startMcpServer()
    } catch (error) {
      logCrash('mcp-start', error)
    }
  }
  setNotchMainWindow(() => mainWindow)
  registerNotchIpc()
  startScheduler()
  startLanSync()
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
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  persistNow()
  quitting = true
  globalShortcut.unregisterAll()
  clearImapClients()
})
