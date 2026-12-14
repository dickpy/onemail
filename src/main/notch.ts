import { BrowserWindow, clipboard, ipcMain, screen } from 'electron'
import type { MessageSummary } from '../shared/types'
import { activeAccountIds, getMessage } from './db'
import { coreInfo } from '../shared/mailInfo'
import { updateFlags } from './mailActions'
import { emit } from './events'
import { getSettings } from './store'
import { mainT } from './i18n'

let notchWindow: BrowserWindow | null = null
let hideTimer: NodeJS.Timeout | null = null
let mainWindowGetter: (() => BrowserWindow | null) | null = null
let currentId = ''
let panelLanguage = ''
let canAccess = () => false

function copyableCode(id: string) {
  const settings = getSettings()
  const mail = getMessage(id)
  if (
    !mail ||
    !settings.notifications.showPreview ||
    !canAccess() ||
    !activeAccountIds().includes(mail.accountId) ||
    settings.reading.hiddenCards?.includes('otp') ||
    settings.reading.cardDisabledAccounts?.includes(mail.accountId)
  )
    return
  const info = coreInfo(mail)
  if (info?.kind === 'otp' && info.copyValue && (!info.expiresAt || info.expiresAt > Date.now())) return info.copyValue
}

function notchHtml(): string {
  return `<!doctype html><html><head><meta charset="utf-8">
<style>
html,body{margin:0;height:100%;background:transparent;font:13px "Segoe UI Variable","Microsoft YaHei UI",sans-serif;color:#f4f4f6;overflow:hidden}
.panel{height:100%;border-radius:16px;background:rgba(28,28,32,.97);border:1px solid #3a3a41;box-shadow:0 16px 40px rgba(0,0,0,.45);padding:13px 15px;box-sizing:border-box;display:flex;gap:11px;align-items:flex-start}
.avatar{width:34px;height:34px;border-radius:50%;background:#4b6bfb;display:grid;place-items:center;font-weight:700;flex:0 0 34px}
.main{min-width:0;flex:1}.from{font-size:12px;color:#a7a7b2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.subject{font-weight:650;margin:3px 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.snippet{font-size:11.5px;color:#9898a4;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
button{border:0;background:#33333a;color:#e7e7ec;border-radius:7px;height:25px;padding:0 9px;font:11px inherit;cursor:pointer}button.primary{background:#4b6bfb;color:#fff}button:hover{filter:brightness(1.16)}
.actions{display:flex;gap:5px;margin-top:9px;flex-wrap:wrap}
.actions button{height:29px;font:12px "Segoe UI",sans-serif;padding:0 8px}
.actions button:focus-visible{outline:2px solid #fff}
#close{position:absolute;right:9px;top:8px;font-size:17px;background:none}
.from{padding-right:22px}
</style></head><body><div class="panel">
<div class="avatar" id="avatar">?</div>
<div class="main"><div class="from" id="from"></div><div class="subject" id="subject"></div><div class="snippet" id="snippet"></div>
<button id="close" aria-label="${mainT('notch.close')}">×</button>
<div class="actions"><button class="primary" id="copy" hidden>${mainT('notch.copy')}</button><button class="primary" id="reply">${mainT('notch.reply')}</button><button id="open">${mainT('notch.open')}</button><button id="read">${mainT('notch.read')}</button><button id="archive">${mainT('notch.archive')}</button><button id="later">${mainT('notch.later')}</button></div></div>
</div><script>
let current="";
const el=id=>document.getElementById(id);
window.notch.onData(data=>{
  current=data.id;
  el('avatar').textContent=(data.name||data.email||'?').slice(0,1).toUpperCase();
  el('from').textContent=data.name||data.email;
  el('subject').textContent=data.subject||${JSON.stringify(mainT('notch.noSubject'))};
  el('snippet').textContent=data.snippet||'';
  el('copy').hidden=!data.copyable;
  el('copy').textContent=${JSON.stringify(mainT('notch.copy'))};
  el('reply').hidden=data.copyable;
  for(const button of document.querySelectorAll('.actions button')) button.disabled=false;
});
for(const button of document.querySelectorAll('.actions button')) button.onclick=async()=>{
  const id=current;
  button.disabled=true;
  try {
    const copied=await window.notch.act(id,button.id);
    if(current===id && copied) el('copy').textContent=${JSON.stringify(mainT('notch.copied'))};
  } catch {
    if(current===id) {button.disabled=false;el('snippet').textContent=${JSON.stringify(mainT('notch.failed'))}}
  }
};
document.getElementById('close').onclick=()=>window.notch.dismiss();
</script></body></html>`
}

export function setNotchMainWindow(getter: () => BrowserWindow | null): void {
  mainWindowGetter = getter
}

export function showFloatingMail(message: MessageSummary): void {
  const language = getSettings().general.language
  if (notchWindow && panelLanguage !== language) {
    notchWindow.destroy()
    notchWindow = null
  }
  panelLanguage = language
  currentId = message.id
  if (!notchWindow || notchWindow.isDestroyed()) {
    notchWindow = new BrowserWindow({
      width: 464,
      height: 142,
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
    const panel = notchWindow
    panel.on('closed', () => {
      if (panel === notchWindow) notchWindow = null
    })
  }
  const display = screen.getPrimaryDisplay().workArea
  const bottom = getSettings().notifications.floatingPosition === 'bottom-right'
  notchWindow.setPosition(
    display.x + display.width - 480,
    bottom ? display.y + display.height - 158 : display.y + 16,
    false
  )
  const showIdentity = message.id === 'preview' || getSettings().notifications.showPreview
  const payload = {
    id: message.id,
    copyable: !!copyableCode(message.id),
    name: showIdentity ? message.from.name : 'onemail',
    email: showIdentity ? message.from.email : '',
    subject: message.subject,
    snippet: message.snippet
  }
  const send = () => {
    if (currentId === message.id) notchWindow?.webContents.send('notch:data', payload)
  }
  if (notchWindow.webContents.isLoading()) notchWindow.webContents.once('did-finish-load', send)
  else send()
  notchWindow.showInactive()
  if (hideTimer) clearTimeout(hideTimer)
  hideTimer = setTimeout(dismiss, 9000)
}

function dismiss() {
  currentId = ''
  notchWindow?.hide()
}

export function registerNotchIpc(unlocked: () => boolean): void {
  canAccess = unlocked
  ipcMain.handle('notch:act', async (event, id: string, action: string) => {
    if (event.sender !== notchWindow?.webContents || !id || id !== currentId || !canAccess()) return
    if (id === 'preview') return dismiss()
    const mail = getMessage(id)
    if (!mail || !activeAccountIds().includes(mail.accountId)) throw new Error(mainT('err.mailUnavailable'))
    if (action === 'copy') {
      const code = copyableCode(id)
      if (!code) throw new Error(mainT('err.mailChanged'))
      await clipboard.writeText(code)
      if (currentId !== id) return
      if (hideTimer) clearTimeout(hideTimer)
      hideTimer = setTimeout(dismiss, 1200)
      return true
    }
    if (action === 'read') {
      await updateFlags([id], { seen: true })
      emit({ type: 'mail-changed' })
    } else if (['open', 'reply', 'archive', 'later'].includes(action)) {
      const window = mainWindowGetter?.()
      if (window?.isMinimized()) window.restore()
      window?.show()
      window?.focus()
      window?.webContents.send('app:mail-action', id, mail.accountId, action)
    }
    if (currentId === id) dismiss()
  })
  ipcMain.handle('notch:dismiss', dismiss)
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
