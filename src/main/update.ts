import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { app } from 'electron'

export async function downloadAndInstall(url: string): Promise<{ ok: boolean; message: string }> {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' || !/\.exe(\?|$)/i.test(parsed.pathname)) {
      return { ok: false, message: '更新地址不是 Windows 安装包' }
    }
    const response = await fetch(url)
    if (!response.ok) return { ok: false, message: `下载失败：HTTP ${response.status}` }
    const bytes = Buffer.from(await response.arrayBuffer())
  const file = path.join(os.tmpdir(), `onemail-update-${Date.now()}.exe`)
    fs.writeFileSync(file, bytes)
    spawn(file, ['/S'], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
    setTimeout(() => {
      app.isPackaged && app.quit()
    }, 800)
    return { ok: true, message: `已下载并启动安装：${file}` }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}
