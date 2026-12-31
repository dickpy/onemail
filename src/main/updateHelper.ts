import { app, BrowserWindow, ipcMain } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'

/**
 * Standalone "installing update" splash process.
 *
 * Started by the main updater as `onemail.exe` (or Electron in dev) with
 * ONEMAIL_UPDATE_HELPER=1, so it is a normal GUI application with its own process
 * lifetime: no PowerShell, no script files on disk, and no AV false positives.
 */
export function runUpdateHelper(): void {
  const installer = process.env.ONEMAIL_HELPER_INSTALLER || ''
  let installerArgs: string[] = []
  try { installerArgs = JSON.parse(process.env.ONEMAIL_HELPER_ARGS || '[]') as string[] } catch { installerArgs = [] }
  const userData = process.env.ONEMAIL_HELPER_USERDATA || app.getPath('userData')
  const lang = process.env.ONEMAIL_HELPER_LANG === 'en-US' ? 'en-US' : 'zh-CN'
  const logPath = path.join(userData, 'data', 'update-helper.log')
  const restart = process.env.ONEMAIL_HELPER_RESTART !== '0'

  const t = (zh: string, en: string) => (lang === 'zh-CN' ? zh : en)
  const text = {
    title: t('onemail 更新', 'onemail Update'),
    installing: t('正在安装 onemail 更新，请稍候…', 'Installing onemail update, please wait…'),
    hint: restart
      ? t('完成后会自动重新打开 onemail，请不要关闭此窗口。', 'onemail will reopen automatically when it finishes. Keep this window open.')
      : t('安装完成后请重新打开 onemail，请不要关闭此窗口。', 'Reopen onemail when it finishes. Keep this window open.'),
    failedTitle: t('更新未完成', 'Update was not completed'),
    failedHint: installer
      ? t('安装程序未正常完成，可点击下方「重试安装」再试一次。', 'The installer did not finish cleanly. Choose Retry install to try again.')
      : t('找不到更新安装包。', 'The downloaded installer could not be found.'),
    retry: t('重试安装', 'Retry install'),
    close: t('关闭', 'Close')
  }

  const writeLog = (line: string) => {
    try {
      fs.mkdirSync(path.dirname(logPath), { recursive: true })
      fs.appendFileSync(logPath, `${new Date().toISOString()} ${line}\n`, 'utf8')
    } catch {
      // never block install on logging
    }
  }

  app.setName('onemail-updater')
  app.disableHardwareAcceleration()

  const escapeHtml = (value: string) => value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] || ch)

  const buildHtml = (message: string, hint: string, failed: boolean) => `<!doctype html>
<html><head><meta charset="utf-8"><title>${escapeHtml(text.title)}</title>
<style>
  *{box-sizing:border-box}
  html,body{margin:0;height:100%;font-family:"Segoe UI","Microsoft YaHei UI",sans-serif;background:#ffffff;color:#202124;overflow:hidden;user-select:none}
  .wrap{padding:22px 24px 20px}
  .top{display:flex;align-items:center;gap:11px;margin-bottom:10px}
  .badge{width:34px;height:34px;border-radius:10px;background:${failed ? '#fde8e8' : '#eef4ff'};color:${failed ? '#d93025' : '#2f6fed'};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:16px;flex:none}
  h1{font-size:15px;font-weight:600;margin:0}
  p.msg{font-size:13.5px;line-height:1.55;margin:0 0 6px}
  p.hint{font-size:11.5px;color:#5f6368;line-height:1.5;margin:0 0 14px}
  .bar{height:6px;border-radius:99px;background:#eceef2;overflow:hidden;margin-top:8px}
  .bar i{display:block;height:100%;width:40%;border-radius:inherit;background:#2f6fed;animation:slide 1.4s ease-in-out infinite}
  @keyframes slide{0%{transform:translateX(-100%)}100%{transform:translateX(350%)}}
  .actions{display:flex;justify-content:flex-end;gap:8px}
  button{height:32px;padding:0 14px;border-radius:8px;border:1px solid #dadce0;background:#fff;color:#202124;font-size:12.5px;font-weight:500;cursor:pointer}
  button.primary{background:#e3342f;border-color:#e3342f;color:#fff}
  button:hover{filter:brightness(.97)}
</style></head><body>
<div class="wrap">
  <div class="top"><div class="badge">${failed ? '!' : 'i'}</div><h1>${escapeHtml(failed ? text.failedTitle : text.title)}</h1></div>
  <p class="msg">${escapeHtml(message)}</p>
  <p class="hint">${escapeHtml(hint)}</p>
  ${failed
    ? `<div class="actions"><button id="close">${escapeHtml(text.close)}</button><button id="retry" class="primary">${escapeHtml(text.retry)}</button></div>`
    : '<div class="bar"><i></i></div>'}
</div>
<script>
  const { ipcRenderer } = require('electron')
  document.getElementById('retry')?.addEventListener('click', () => ipcRenderer.send('helper:retry'))
  document.getElementById('close')?.addEventListener('click', () => ipcRenderer.send('helper:close'))
</script>
</body></html>`

  let win: BrowserWindow | null = null
  let child: ReturnType<typeof spawn> | null = null
  let running = false
  let settled = false

  const render = (failed: boolean, detail?: string) => {
    if (!win || win.isDestroyed()) return
    const message = failed ? `${text.failedTitle}${detail ? `（${detail}）` : ''}` : text.installing
    const hint = failed ? text.failedHint : text.hint
    void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(buildHtml(message, hint, failed))}`)
  }

  const startInstaller = () => {
    if (running || settled) return
    if (!installer || !fs.existsSync(installer)) {
      render(true, t('安装包不存在', 'installer missing'))
      return
    }
    running = true
    render(false)
    writeLog(`installer-start file=${installer} args=${JSON.stringify(installerArgs)}`)
    try {
      child = spawn(installer, installerArgs, { windowsHide: true })
    } catch (error) {
      running = false
      const msg = error instanceof Error ? error.message : String(error)
      writeLog(`installer-spawn-throw ${msg}`)
      render(true, msg)
      return
    }
    child.once('error', error => {
      running = false
      writeLog(`installer-error ${error.message}`)
      render(true, error.message)
    })
    child.once('exit', code => {
      running = false
      writeLog(`installer-exit code=${code}`)
      if (settled) return
      if (code === 0) {
        settled = true
        setTimeout(() => app.quit(), 400)
      } else {
        render(true, t(`退出码 ${code}`, `exit code ${code}`))
      }
    })
  }

  ipcMain.on('helper:retry', () => startInstaller())
  ipcMain.on('helper:close', () => { settled = true; app.quit() })

  app.whenReady().then(() => {
    writeLog('helper-ready')
    win = new BrowserWindow({
      width: 460,
      height: 232,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      alwaysOnTop: true,
      show: true,
      title: text.title,
      backgroundColor: '#ffffff',
      icon: process.env.ONEMAIL_HELPER_ICON || undefined,
      webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false }
    })
    win.setMenu(null)
    render(false)
    win.once('ready-to-show', () => {
      win?.show()
      win?.focus()
    })
    startInstaller()
  })

  app.on('window-all-closed', () => {
    if (!running) app.quit()
  })
}
