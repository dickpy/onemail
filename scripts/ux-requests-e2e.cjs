// Run after `npm run build`: node scripts/ux-requests-e2e.cjs [optional-unpacked-exe]
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('child_process')
const { _electron: electron } = require('playwright-core')
const sql = require('sql.js')

const root = path.resolve(__dirname, '..')
const SENDER_EMAIL = 'lilei' + '@' + 'example.test'
const CC_EMAIL = 'hanmeimei' + '@' + 'example.test'
const CONTACT_EMAIL = 'zhangsan' + '@' + 'example.test'
const SENDER_NAME = '\u674e\u96f7'
const CC_NAME = '\u97e9\u6885\u6885'
const CONTACT_NAME = '\u5f20\u4e09'
const CONTACT_COMPANY = '\u793a\u4f8b\u79d1\u6280'

async function startMockServer() {
  const latestVersion = '9.9.9'
  const installerBytes = Buffer.alloc(2 * 1024 * 1024, 65)
  const digest = crypto.createHash('sha256').update(installerBytes).digest('hex')
  const state = { downloads: 0 }
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname
    if (pathname === '/index.html' || pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html' })
      return res.end(`<a href="downloads/onemail-Setup-${latestVersion}-x64.exe" download>下载</a><a href="downloads/onemail-Setup-${latestVersion}-x64.exe.sha256">SHA-256</a>`)
    }
    if (pathname === '/changelog.html') {
      res.writeHead(200, { 'content-type': 'text/html' })
      return res.end(`<article id="v9-9-9"><div class="dateline"><b>v9.9.9</b><time datetime="2026-12-30">2026 年 12 月 30 日</time></div><h2>更好的更新与草稿体验</h2><p>新增自动更新开关、更新内容与项目反馈入口。</p><a class="download">下载</a></article>`)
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
      state.downloads += 1
      res.writeHead(200, { 'content-length': installerBytes.length, 'content-type': 'application/octet-stream' })
      return res.end(installerBytes)
    }
    res.writeHead(404)
    res.end('not found')
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return { server, port: server.address().port, state }
}

async function seedProfile(profile, { withLegacyOff = false } = {}) {
  const data = path.join(profile, 'data')
  fs.mkdirSync(data, { recursive: true })
  const SQL = await sql()
  const db = new SQL.Database()
  db.run(`CREATE TABLE messages (id TEXT PRIMARY KEY,account_id TEXT,folder_path TEXT,uid INTEGER,remote_id TEXT,date INTEGER,
    subject TEXT,from_name TEXT,from_email TEXT,snippet TEXT,unread INTEGER,starred INTEGER,draft INTEGER,
    has_attachments INTEGER,labels TEXT,category TEXT,pinned INTEGER,snoozed_until INTEGER,size INTEGER,json TEXT)`)
  const now = Date.now()
  const accounts = [{
    id: 'work', email: 'me@example.test', displayName: '我', fullName: '陈安', color: '#367adf',
    provider: 'imap', auth: 'password', sync: 'imap', imap: { host: 'demo.invalid' }, smtp: { host: 'demo.invalid' },
    signature: '', aliases: [], enabled: true, hidden: false, notifications: false, createdAt: now
  }]
  fs.writeFileSync(path.join(data, 'accounts.json'), JSON.stringify(accounts))
  fs.writeFileSync(path.join(data, 'folders.json'), JSON.stringify([
    { accountId: 'work', name: 'INBOX', path: 'INBOX', kind: 'inbox', total: 1, unread: 1 },
    { accountId: 'work', name: 'Drafts', path: 'Drafts', kind: 'drafts', total: 0, unread: 0 }
  ]))
  fs.writeFileSync(path.join(data, 'labels.json'), '[]')
  if (withLegacyOff) {
    fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ ai: { allowMailContent: false }, general: { checkUpdates: false, autoUpdate: false } }))
  } else {
    fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
      ai: { channels: [], allowMailContent: true },
      general: { checkUpdates: false, autoUpdate: true, closeToTray: false },
      notifications: { enabled: false, floatingPanel: false },
      sync: { syncOnLaunch: false, intervalSeconds: 9999, idle: false }
    }))
  }
  fs.writeFileSync(path.join(data, 'contacts.json'), JSON.stringify([
    { id: 'c1', name: CONTACT_NAME, email: CONTACT_EMAIL, vip: false, blocked: false, messageCount: 3, lastSeenAt: now, company: CONTACT_COMPANY }
  ]))
  const mail = {
    id: 'work|INBOX|1', accountId: 'work', folderPath: 'INBOX', uid: 1, remoteId: null, date: now,
    subject: '\u5408\u4f5c\u65b9\u6848\u786e\u8ba4', from: { name: SENDER_NAME, email: SENDER_EMAIL },
    to: [{ name: '陈安', email: 'me@example.test' }],
    cc: [{ name: CC_NAME, email: CC_EMAIL }, { name: '我自己', email: 'me@example.test' }],
    bcc: [], replyTo: [{ name: SENDER_NAME, email: SENDER_EMAIL }],
    messageId: '<m1@example.test>', references: [],
    snippet: '请确认方案', text: '请确认方案，抄送韩梅梅。', html: '<p>请确认方案，抄送韩梅梅。</p>',
    rawHeaders: {}, unread: true, starred: false, draft: false, hasAttachments: false, labels: []
  }
  db.run('INSERT INTO messages VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [mail.id, mail.accountId, mail.folderPath, 1, null, now, mail.subject, mail.from.name, mail.from.email, mail.snippet, 1, 0, 0, 0, '[]', 'Primary', 0, null, 200, JSON.stringify(mail)])
  fs.writeFileSync(path.join(data, 'mail.sqlite'), db.export())
  db.close()
}

async function launch(profile, extraEnv, exe) {
  const executablePath = exe || require('electron')
  return electron.launch({
    executablePath,
    args: exe ? [] : [root],
    env: { ...process.env, ONEMAIL_USER_DATA: profile, ONEMAIL_UPDATE_NO_INSTALL: '1', ...extraEnv },
    timeout: 30000
  })
}

async function runDefaultOnTest() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'onemail-default-on-'))
  await seedProfile(profile, { withLegacyOff: true })
  const app = await launch(profile)
  const page = await app.firstWindow()
  try {
    const settings = await page.evaluate(() => window.onemail.getSettings())
    assert.equal(settings.ai.allowMailContent, true)
    assert.equal(settings.general.autoUpdate, false)
    const saved = JSON.parse(fs.readFileSync(path.join(profile, 'data', 'settings.json'), 'utf8'))
    assert.equal(saved.ai.allowMailContent, true)
    settings.ai.allowMailContent = false
    await page.evaluate(next => window.onemail.saveSettings(next), settings)
  } finally {
    await app.close()
  }
  const second = await launch(profile)
  try {
    const page2 = await second.firstWindow()
    const settings2 = await page2.evaluate(() => window.onemail.getSettings())
    assert.equal(settings2.ai.allowMailContent, false)
  } finally {
    await second.close()
    fs.rmSync(profile, { recursive: true, force: true })
  }
  console.log('OK default allowMailContent is ON with one-time migration and respects later opt-out')
}

async function runMainSuite(exe) {
  const mock = await startMockServer()
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'onemail-ux-suite-'))
  await seedProfile(profile)
  const app = await launch(profile, {
    ONEMAIL_UPDATE_BASE_URL: `http://127.0.0.1:${mock.port}`,
    ONEMAIL_UPDATE_ALLOW_LOCAL: '1'
  }, exe)
  const page = await app.firstWindow()
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const shotDir = path.join(root, '..', 'output')
  fs.mkdirSync(shotDir, { recursive: true })
  try {
    await page.waitForSelector('.app-shell', { timeout: 30000 })
    const settings = await page.evaluate(() => window.onemail.getSettings())
    assert.equal(settings.ai.allowMailContent, true)
    assert.equal(settings.general.autoUpdate, true)

    await page.locator('.account-rail [title="设置"]').first().waitFor()
    await page.locator('.account-rail [title="设置"]').first().click()
    await page.locator('.settings-screen').waitFor()
    await page.locator('.settings-nav [data-tab="about"]').click()
    await page.locator('[data-setting="general.autoUpdate"]').waitFor()
    await page.locator('[data-setting="general.updateSource"] button').filter({ hasText: '官方源' }).click()
    await page.locator('[data-action="check-update"]').click()
    await page.locator('[data-setting="about.status"] button', { hasText: '下载 v9.9.9' }).waitFor({ timeout: 30000 })
    assert.equal(await page.locator('.about-release-sheet').count(), 0)
    await page.locator('[data-action="release-notes"]').click()
    assert((await page.locator('.about-notes-preview').innerText()).includes('更好的更新与草稿体验'))
    assert.equal(mock.state.downloads, 0, 'manual check must not download automatically')
    await page.locator('[data-setting="about.status"] button', { hasText: '下载 v9.9.9' }).click()
    await page.locator('[data-setting="about.status"] button', { hasText: '重启安装' }).waitFor({ timeout: 30000 })
    assert.equal(await page.evaluate(() => window.onemail.getSettings()).then(s => s.general.autoUpdate), true)
    assert(mock.state.downloads >= 1, 'installer should be downloaded automatically')
    assert.equal(await page.locator('[data-setting="about.status"] button', { hasText: '重启安装' }).count(), 1)
    // Downloaded info stays visible when switching away from About and coming back.
    await page.locator('.settings-nav [data-tab="general"]').click()
    await page.locator('.settings-nav [data-tab="about"]').click()
    await page.locator('[data-setting="about.status"] button', { hasText: '重启安装' }).waitFor()
    assert.equal(await page.locator('.about-release-sheet').count(), 0)
    await page.locator('[data-action="release-notes"]').click()
    const notesText = await page.locator('.about-notes-preview').innerText()
    assert(notesText.includes('更好的更新与草稿体验'))
    assert(!notesText.includes('下载'))
    assert((await page.locator('.about-card').innerText()).includes(await page.evaluate(() => window.onemail.appVersion)))
    await page.screenshot({ path: path.join(shotDir, 'ux-about-light.png'), animations: 'disabled' })

    await page.locator('[data-setting="general.autoUpdate"] .switch').click()
    await page.waitForTimeout(200)
    assert.equal((await page.evaluate(() => window.onemail.getSettings())).general.autoUpdate, false)
    await page.locator('[data-setting="general.autoUpdate"] .switch').click()

    for (const label of ['反馈问题', '功能建议']) {
      await page.locator('.about-link-row').filter({ hasText: label }).click()
      await page.locator('.feedback-modal').waitFor()
      await page.locator('.feedback-modal input.input').fill('体验优化建议标题')
      await page.keyboard.press('Escape')
      await page.locator('.feedback-modal').waitFor({ state: 'detached' })
    }

    const beforeMax = await page.locator('.settings-screen').boundingBox()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].maximize())
    await page.waitForTimeout(500)
    const maximized = await page.locator('.settings-screen').boundingBox()
    assert(maximized.width >= beforeMax.width - 2 && maximized.width > 800)
    await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.unmaximize(); w.setSize(1200, 780) })
    await page.waitForTimeout(600)
    const resized = await page.locator('.settings-screen').boundingBox()
    assert(Math.abs(resized.width - 1200 * 0.7) <= 3, `settings width ${resized.width} expected ${1200 * 0.7}`)
    assert(Math.abs(resized.height - 780 * 0.8) <= 3, `settings height ${resized.height} expected ${780 * 0.8}`)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].maximize())
    await page.waitForTimeout(500)
    const maxAgain = await page.locator('.settings-screen').boundingBox()
    assert(maxAgain.width >= resized.width + 100, `maximized width ${maxAgain.width} vs resized ${resized.width}`)
    await page.keyboard.press('Escape')
    await page.locator('.settings-screen').waitFor({ state: 'detached' })
    console.log('OK About update flow: official source check, auto download, SHA-256, notes, toggles, feedback modal and bottom-right 70 by 80 sizing')

    await page.locator('.rail-assistant').first().click()
    await page.locator('.agent-full').waitFor()
    await page.locator('.agent-full .agent-composer-bar button[title="引用邮件"]').click()
    await page.locator('.aw-refs').waitFor()
    await page.locator('.aw-refs .agent-option').filter({ hasText: '合作方案确认' }).first().click()
    await page.locator('.aw-write').first().click()
    await page.locator('.aw-body[contenteditable]').waitFor()
    await page.waitForFunction(() => Boolean(document.querySelector('.aw-to input[data-field="to"]')?.value))
    const toValue = await page.locator('input[data-field="to"]').inputValue()
    assert(toValue.includes(SENDER_EMAIL), `expected sender in to, got ${toValue}`)
    assert(!toValue.includes('me@example.test'), 'own address must not be a recipient')
    if ((await page.locator('.draft-cc-toggle').getAttribute('aria-expanded')) !== 'true') {
      await page.locator('.draft-cc-toggle').click()
    }
    await page.locator('input[data-field="cc"]').fill(CC_EMAIL)

    await page.locator('input[data-field="to"]').click()
    await page.locator('input[data-field="to"]').fill(CONTACT_NAME)
    await page.locator('.aw-letter .recipient-suggestion').filter({ hasText: CONTACT_NAME }).waitFor()
    await page.keyboard.press('Enter')
    assert((await page.locator('input[data-field="to"]').inputValue()).includes(CONTACT_EMAIL))

    await page.locator('[data-field-row="cc"] .recipient-pick').click()
    await page.locator('.draft-contact-picker').waitFor()
    await page.locator('.draft-contact-picker .contact-pick-row').filter({ hasText: SENDER_NAME }).first().click()
    await page.locator('.draft-contact-picker .contact-picker-foot .btn.primary').click()
    await page.locator('.draft-contact-picker').waitFor({ state: 'detached' })
    assert((await page.locator('input[data-field="cc"]').inputValue()).includes(SENDER_EMAIL))

    await page.locator('input[data-field="subject"]').fill('Re: 合作方案确认（含抄送）')
    const body = page.locator('.aw-body[contenteditable]')
    await body.click()
    await body.pressSequentially('您好，方案已确认。附件请查收！')
    await body.press('Control+a')
    await page.locator('.draft-format-bar button[aria-label="粗体"]').click()
    await page.locator('.draft-format-bar button[aria-label="插入链接"]').click()
    await page.locator('.aw-letter .mini-modal input.input').fill('https://onemail.chat')
    await page.locator('.aw-letter .mini-modal button[type="submit"]').click()
    await page.waitForFunction(() => Boolean(document.querySelector('.aw-body a[href="https://onemail.chat"]')))

    const attachFile = path.join(profile, '方案附件.pdf')
    fs.writeFileSync(attachFile, '%PDF-1.4\n% test pdf\n')
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    }, attachFile)
    await page.locator('.draft-attach-btn').click()
    await page.locator('.draft-attachments').filter({ hasText: '方案附件.pdf' }).waitFor()

    await body.click()
    await body.press('Control+a')
    await body.press('Control+c')
    await page.waitForFunction(() => navigator.clipboard.readText().then(text => text.includes('您好，方案已确认')))

    // OS file clipboard + Ctrl+V into the draft body attaches the file.
    const secondFile = path.join(profile, '剪贴板文档.txt')
    fs.writeFileSync(secondFile, 'from clipboard')
    execFileSync('powershell.exe', ['-NoProfile', '-STA', '-Command',
      `Add-Type -AssemblyName System.Windows.Forms; $c = New-Object System.Collections.Specialized.StringCollection; $c.Add('${secondFile}') | Out-Null; [System.Windows.Forms.Clipboard]::SetFileDropList($c)`])
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].focus() })
    await page.waitForTimeout(800)
    await body.click()
    await page.keyboard.press('Control+v')
    await page.locator('.draft-attachments').filter({ hasText: '剪贴板文档.txt' }).waitFor({ timeout: 5000 })
    // Remove it from final saved draft only if we want deterministic attachment count, or keep both.
    await page.screenshot({ path: path.join(shotDir, 'ux-ai-draft-light.png'), animations: 'disabled' })

    await page.locator('.draft-footer button').filter({ hasText: '保存到草稿箱' }).click()
    await page.waitForTimeout(600)
    const drafts = await page.evaluate(() => window.onemail.listDrafts())
    const savedDraft = drafts.find(item => item.subject === 'Re: 合作方案确认（含抄送）')
    assert(savedDraft, 'draft should be saved')
    assert(savedDraft.to.some(item => item.email === CONTACT_EMAIL))
    assert(savedDraft.cc.some(item => item.email === CC_EMAIL))
    assert(savedDraft.html.includes('https://onemail.chat'))
    assert(savedDraft.attachments.some(item => item.filename === '方案附件.pdf'))
    assert(savedDraft.attachments.some(item => item.filename === '剪贴板文档.txt'))

    await page.locator('.draft-review-link').click()
    await page.locator('.composer .composer-editor').waitFor()
    await page.waitForTimeout(300)
    assert((await page.locator('.composer .composer-editor').innerText()).includes('方案已确认'))
    await page.keyboard.press('Escape')
    console.log('OK AI draft: auto To, contacts picker, Cc/Bcc, rich formatting, links, attachments, Ctrl+C/V and save/handoff')

    assert.deepEqual(errors, [], `page errors: ${errors.join('; ')}`)
  } finally {
    await app.close()
    mock.server.close()
    fs.rmSync(profile, { recursive: true, force: true })
  }
}

;(async () => {
  await runDefaultOnTest()
  await runMainSuite(process.argv[2])
  console.log('UX requests E2E passed')
})().catch(error => {
  console.error(error)
  process.exitCode = 1
})

