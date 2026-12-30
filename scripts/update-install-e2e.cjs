// Run after `npm run build`: node scripts/update-install-e2e.cjs
// Exercises the real update IPC path with a fake NSIS-compatible installer and verifies
// that "Restart & install" launches it directly with the silent update flags.
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { _electron: electron } = require('playwright-core')

const root = path.resolve(__dirname, '..')
const latestVersion = '9.9.9'

function buildFakeInstaller(dir) {
  const source = path.join(dir, 'fake-installer.cs')
  const exe = path.join(dir, `onemail-Setup-${latestVersion}-x64.exe`)
  fs.writeFileSync(source, [
    'using System;',
    'using System.IO;',
    'class Program {',
    '  static int Main(string[] args) {',
    '    var target = Environment.GetEnvironmentVariable("ONEMAIL_FAKE_INSTALL_MARKER");',
    '    if (!string.IsNullOrEmpty(target)) File.WriteAllLines(target, args);',
    '    return 0;',
    '  }',
    '}'
  ].join('\n'))
  const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')
  execFileSync(csc, ['/nologo', '/target:winexe', `/out:${exe}`, source], { stdio: 'ignore' })
  return exe
}

async function startMockServer(installerBytes) {
  const digest = crypto.createHash('sha256').update(installerBytes).digest('hex')
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname
    if (pathname === '/index.html' || pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html' })
      return res.end(`<a href="downloads/onemail-Setup-${latestVersion}-x64.exe" download>下载</a><a href="downloads/onemail-Setup-${latestVersion}-x64.exe.sha256">SHA-256</a>`)
    }
    if (pathname === '/changelog.html') {
      res.writeHead(200, { 'content-type': 'text/html' })
      return res.end(`<article id="v9-9-9"><div class="dateline"><b>v9.9.9</b><time datetime="2026-12-31">2026 年 12 月 31 日</time></div><h2>更新安装测试</h2><p>验证安装器启动参数。</p></article>`)
    }
    if (pathname.endsWith('.exe.sha256')) {
      res.writeHead(200, { 'content-type': 'text/plain' })
      return res.end(`${digest}  onemail-Setup-${latestVersion}-x64.exe\n`)
    }
    if (pathname.endsWith(`onemail-Setup-${latestVersion}-x64.exe`)) {
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'content-length': installerBytes.length, 'content-type': 'application/octet-stream' })
        return res.end()
      }
      res.writeHead(200, { 'content-length': installerBytes.length, 'content-type': 'application/octet-stream' })
      return res.end(installerBytes)
    }
    res.writeHead(404)
    res.end('not found')
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return { server, port: server.address().port }
}

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'onemail-update-install-'))
  const profile = path.join(temp, 'profile')
  const data = path.join(profile, 'data')
  fs.mkdirSync(data, { recursive: true })
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    ai: { channels: [], allowMailContent: false },
    general: { checkUpdates: false, autoUpdate: true, closeToTray: false, updateSource: 'official', language: 'zh-CN' },
    notifications: { enabled: false, floatingPanel: false },
    sync: { syncOnLaunch: false, intervalSeconds: 9999, idle: false }
  }))
  const marker = path.join(temp, 'installer-args.txt')
  const fakeInstaller = buildFakeInstaller(temp)
  const mock = await startMockServer(fs.readFileSync(fakeInstaller))
  const env = {
    ...process.env,
    ONEMAIL_USER_DATA: profile,
    ONEMAIL_UPDATE_BASE_URL: `http://127.0.0.1:${mock.port}`,
    ONEMAIL_UPDATE_ALLOW_LOCAL: '1',
    ONEMAIL_FAKE_INSTALL_MARKER: marker
  }
  delete env.ONEMAIL_UPDATE_NO_INSTALL
  delete env.PORTABLE_EXECUTABLE_FILE
  const app = await electron.launch({ executablePath: require('electron'), args: [root], env, timeout: 30000 })
  try {
    const page = await app.firstWindow()
    await page.waitForFunction(() => Boolean(window.onemail), null, { timeout: 30000 })
    const downloaded = await page.evaluate(async () => {
      const info = await window.onemail.checkUpdate()
      const result = await window.onemail.downloadUpdate(info.url, info.digest, info.size, false)
      const status = await window.onemail.getUpdateStatus()
      return { info, result, status }
    })
    assert.equal(downloaded.info.updateAvailable, true)
    assert.equal(downloaded.info.latest, latestVersion)
    assert.equal(downloaded.result.ok, true, downloaded.result.message)
    assert.equal(downloaded.status.state, 'downloaded')
    const installed = await page.evaluate(() => window.onemail.installUpdate())
    assert.equal(installed.ok, true, installed.message)
    const deadline = Date.now() + 10000
    while (!fs.existsSync(marker) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100))
    assert.equal(fs.existsSync(marker), true, 'installer was not launched')
    const args = fs.readFileSync(marker, 'utf8').split(/\r?\n/).filter(Boolean)
    assert.deepEqual(args, ['/S', '--updated', '--force-run'])
    console.log('OK update installer launched directly with', args.join(' '))
  } finally {
    await app.close().catch(() => undefined)
    mock.server.close()
    fs.rmSync(temp, { recursive: true, force: true })
  }
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
