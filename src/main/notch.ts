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

const panelWidth = 430
const panelHeight = 178

function notchHtml(): string {
  return `<!doctype html><html><head><meta charset="utf-8">
<style>
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 8px;
  background: transparent;
  font: 13px "Segoe UI Variable", "Microsoft YaHei UI", sans-serif;
  color: light-dark(#202329, #f4f4f5);
  --surface: light-dark(#fff, #212327);
  --muted: light-dark(#636873, #b9bbc1);
  --soft: light-dark(#f1f3f6, #ffffff10);
  --line: light-dark(#1f243315, #ffffff18);
  --tone: light-dark(#24272e, #f3f4f6);
}
body[data-style=paper] { --surface: light-dark(#fffefa,#251f1b); --tone: light-dark(#af392d,#ff9382); }
body[data-style=carbon] { --tone: light-dark(#42632c,#c0e698); }
body[data-style=forest] { --tone: light-dark(#216759,#93ddbf); }
body[data-style=iris] { --tone: light-dark(#6147b3,#bcaaff); }
body[data-style=sand] { --tone: light-dark(#895720,#efbe7f); }
.panel {
  background: var(--surface);
  height: calc(100vh - 16px);
  padding: 15px 17px 12px;
  border: 1px solid var(--line);
  border-radius: 18px;
  box-shadow: 0 3px 8px #14172024;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
header, .actions { display: flex; align-items: center; gap: 9px; }
.avatar { width: 30px; height: 30px; flex: none; border-radius: 10px; background: color-mix(in srgb,var(--tone) 11%,transparent); color: var(--tone); font-size: 15px; font-weight: 650; display: grid; place-items: center; }
.avatar.preview { background: var(--tone); color: light-dark(white, #141519); font: 16px 'Segoe Fluent Icons','Segoe MDL2 Assets'; }
#from, #subject { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#from { font-weight: 600; flex: 1; }
time { color: var(--muted); font-size: 12px; }
button { cursor: pointer; font: inherit; color: inherit; border: 0; background: transparent; border-radius: 8px; padding: 0; }
button:focus-visible { outline: 2px solid var(--tone); outline-offset: 1px; }
button:disabled { opacity: .6; }
#open { text-align: left; min-width: 0; display: grid; gap: 4px; }
#subject { font-size: 15px; font-weight: 650; line-height: 21px; }
#open:hover #subject { color: var(--tone); text-decoration: underline; text-underline-offset: 3px; }
#snippet { color: var(--muted); line-height: 18px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.actions { margin-top: auto; gap: 4px; }
.actions button { flex-shrink: 0; }
.actions button:not([hidden]), #close { height: 30px; display: inline-flex; justify-content: center; align-items: center; gap: 6px; font-size: 12px; padding: 0 8px; white-space: nowrap; }
.actions button:hover, #close:hover { background: var(--soft); }
.actions .primary { background: var(--tone); color: light-dark(white,#141519); margin-left: auto; }
.actions .primary:hover { background: var(--tone); filter: brightness(1.12); }
.symbol { font: 14px 'Segoe Fluent Icons','Segoe MDL2 Assets'; }
#close { width: 26px; height: 26px; font-size: 19px; color: var(--muted); margin-right: -5px; }
</style></head><body>
<div class="panel">
  <header><span class="avatar" id="avatar"></span><span id="from"></span><time id="time"></time>
    <button id="close" aria-label="${mainT('notch.close')}">×</button>
  </header>
  <button id="open" title="${mainT('notch.open')}"><span id="subject"></span><span id="snippet"></span></button>
  <div class="actions">
    <button id="read"><span aria-hidden="true" class="symbol">&#xE8C3;</span>${mainT('notch.read')}</button>
    <button id="archive"><span aria-hidden="true" class="symbol">&#xE7B8;</span>${mainT('notch.archive')}</button>
    <button id="later"><span aria-hidden="true" class="symbol">&#xE823;</span>${mainT('notch.later')}</button>
    <button class="primary" id="copy" hidden>${mainT('notch.copy')}</button>
    <button class="primary" id="reply"><span aria-hidden="true" class="symbol">&#xE97A;</span>${mainT('notch.reply')}</button>
  </div>
</div><script>
let current="";
const el=id=>document.getElementById(id);
window.notch.onData(data=>{
  current=data.id;
  document.documentElement.style.colorScheme=data.theme==='system' ? 'light dark' : data.theme;
  document.body.dataset.style=data.style;
  el('time').textContent=data.time;
  el('avatar').classList.toggle('preview',data.id==='preview');
  el('avatar').textContent=data.id==='preview' ? String.fromCodePoint(0xE715) : Array.from(data.name||data.email||'?')[0].toUpperCase();
  el('from').textContent=data.name||data.email;
  el('subject').textContent=data.subject||${JSON.stringify(mainT('notch.noSubject'))};
  el('snippet').textContent=data.snippet||'';
  el('copy').hidden=!data.copyable;
  el('copy').textContent=${JSON.stringify(mainT('notch.copy'))};
  el('reply').hidden=data.copyable;
  for(const button of document.querySelectorAll('.actions button, #open')) button.disabled=false;
});
for(const button of document.querySelectorAll('.actions button, #open')) button.onclick=async()=>{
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
  const settings = getSettings()
  const language = settings.general.language
  if (notchWindow && panelLanguage !== language) {
    notchWindow.destroy()
    notchWindow = null
  }
  panelLanguage = language
  currentId = message.id
  if (!notchWindow || notchWindow.isDestroyed()) {
    notchWindow = new BrowserWindow({
      width: panelWidth,
      height: panelHeight,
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
  const bottom = settings.notifications.floatingPosition === 'bottom-right'
  notchWindow.setPosition(
    display.x + display.width - panelWidth - 8,
    bottom ? display.y + display.height - panelHeight - 8 : display.y + 8,
    false
  )
  const showIdentity = message.id === 'preview' || getSettings().notifications.showPreview
  const payload = {
    id: message.id,
    theme: settings.appearance.theme,
    style: settings.appearance.desktopStyle ?? 'mist',
    time: new Date(message.date).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit', hour12: false }),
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
