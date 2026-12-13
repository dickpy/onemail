import { BrowserWindow, ipcMain, screen } from 'electron'
import type { MessageSummary } from '../shared/types'
import { setMessageFlags } from './db'
import { getSettings } from './store'
import { mainT } from './i18n'

let notchWindow: BrowserWindow | null = null
let hideTimer: NodeJS.Timeout | null = null
let mainWindowGetter: (() => BrowserWindow | null) | null = null

function notchHtml(): string { return `<!doctype html><html><head><meta charset="utf-8">
<style>
html,body{margin:0;height:100%;background:transparent;font:13px "Segoe UI Variable","Microsoft YaHei UI",sans-serif;color:#f4f4f6;overflow:hidden}
.panel{height:100%;border-radius:16px;background:rgba(28,28,32,.97);border:1px solid #3a3a41;box-shadow:0 16px 40px rgba(0,0,0,.45);padding:13px 15px;box-sizing:border-box;display:flex;gap:11px;align-items:flex-start}
.avatar{width:34px;height:34px;border-radius:50%;background:#4b6bfb;display:grid;place-items:center;font-weight:700;flex:0 0 34px}
.main{min-width:0;flex:1}.from{font-size:12px;color:#a7a7b2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.subject{font-weight:650;margin:3px 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.snippet{font-size:11.5px;color:#9898a4;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
button{border:0;background:#33333a;color:#e7e7ec;border-radius:7px;height:25px;padding:0 9px;font:11px inherit;cursor:pointer}button.primary{background:#4b6bfb;color:#fff}button:hover{filter:brightness(1.16)}
.actions{display:flex;gap:5px;margin-top:8px}
</style></head><body><div class="panel">
<div class="avatar" id="avatar">?</div>
<div class="main"><div class="from" id="from"></div><div class="subject" id="subject"></div><div class="snippet" id="snippet"></div>
<div class="actions"><button class="primary" id="open">${mainT('notch.open')}</button><button id="read">${mainT('notch.read')}</button><button id="close">${mainT('notch.close')}</button></div></div>
</div><script>
let current="";
window.notch.onData((data)=>{current=data.id;document.getElementById('avatar').textContent=(data.name||data.email||'?').slice(0,1).toUpperCase();document.getElementById('from').textContent=data.name||data.email;document.getElementById('subject').textContent=data.subject||${JSON.stringify(mainT('notch.noSubject'))};document.getElementById('snippet').textContent=data.snippet||''});
document.getElementById('open').onclick=()=>window.notch.open(current);
document.getElementById('read').onclick=()=>window.notch.markRead(current).then(()=>window.notch.dismiss());
document.getElementById('close').onclick=()=>window.notch.dismiss();
</script></body></html>` }

export function setNotchMainWindow(getter: () => BrowserWindow | null): void {
  mainWindowGetter = getter
}

export function showFloatingMail(message: MessageSummary): void {
  if (!notchWindow || notchWindow.isDestroyed()) {
    notchWindow = new BrowserWindow({
      width: 390,
      height: 132,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      show: false,
      hasShadow: false,
      webPreferences: {
        preload: require('node:path').join(__dirname, '../preload/notch.js'),
        contextIsolation: true,
        nodeIntegration: false
      }
    })
    notchWindow.setAlwaysOnTop(true, 'screen-saver')
    void notchWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(notchHtml())}`)
    notchWindow.on('closed', () => { notchWindow = null })
  }
  const display = screen.getPrimaryDisplay().workArea
  const bottom = getSettings().notifications.floatingPosition === 'bottom-right'
  notchWindow.setPosition(
    display.x + display.width - 414,
    bottom ? display.y + display.height - 148 : display.y + 16,
    false
  )
  const payload = {
    id: message.id,
    name: message.from.name,
    email: message.from.email,
    subject: message.subject,
    snippet: message.snippet
  }
  const send = () => notchWindow?.webContents.send('notch:data', payload)
  if (notchWindow.webContents.isLoading()) notchWindow.webContents.once('did-finish-load', send)
  else send()
  notchWindow.showInactive()
  if (hideTimer) clearTimeout(hideTimer)
  hideTimer = setTimeout(() => notchWindow?.hide(), 9000)
}

export function registerNotchIpc(): void {
  ipcMain.handle('notch:open', (_event, id: string) => {
    notchWindow?.hide()
    const window = mainWindowGetter?.()
    window?.show()
    window?.focus()
    window?.webContents.send('app:open-message', id)
  })
  ipcMain.handle('notch:read', (_event, id: string) => {
    setMessageFlags([id], { seen: true })
  })
  ipcMain.handle('notch:dismiss', () => {
    notchWindow?.hide()
  })
  ipcMain.handle('notch:preview', () => {
    showFloatingMail({
      id: 'preview',
      accountId: 'preview',
      folderPath: 'INBOX',
      uid: 0,
      messageId: '',
      subject: mainT('notch.demoSubject'),
      from: { name: 'onemail', email: 'preview@onemail.local' },
      to: [],
      cc: [],
      date: Date.now(),
      snippet: mainT('notch.demoSnippet'),
      unread: true,
      starred: false,
      answered: false,
      draft: false,
      hasAttachments: false,
      labels: []
    })
  })
}
