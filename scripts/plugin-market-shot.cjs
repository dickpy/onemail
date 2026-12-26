// Run after `npm run build`. Exercises the plugin system end to end: GitHub market sync, install, built-in plugins, sandboxed plugin pages, host SDK and storage.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { _electron: electron } = require('playwright-core')
const sql = require('sql.js')

const root = path.resolve(__dirname, '..')
const screens = path.join(root, 'docs', 'design', 'screens')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'onemail-plugins-'))
const data = path.join(profile, 'data')
fs.mkdirSync(data)

const owner = { name: '工作室', email: 'studio@example.test' }
fs.writeFileSync(path.join(data, 'accounts.json'), JSON.stringify([{
  id: 'studio', email: owner.email, displayName: owner.name, fullName: owner.name, color: '#2f72d6',
  provider: 'imap', auth: 'password', sync: 'imap', imap: { host: 'demo.invalid' },
  smtp: { host: '127.0.0.1', port: 1, secure: false, starttls: false },
  signature: '', aliases: [], enabled: true, hidden: false, notifications: false, createdAt: Date.now()
}]))

async function seedMail() {
  const SQL = await sql()
  const db = new SQL.Database()
  db.run(`CREATE TABLE messages (id TEXT PRIMARY KEY,account_id TEXT,folder_path TEXT,uid INTEGER,remote_id TEXT,date INTEGER,
    subject TEXT,from_name TEXT,from_email TEXT,snippet TEXT,unread INTEGER,starred INTEGER,draft INTEGER,
    has_attachments INTEGER,labels TEXT,category TEXT,pinned INTEGER,snoozed_until INTEGER,size INTEGER,json TEXT)`)
  const records = [
    { subject: '11 月电子发票已开具', from: { name: '云栖财务', email: 'billing@example.test' }, text: '价税合计 ¥1,280.00，电子发票随信附上。' },
    { subject: '12 月电子发票已开具', from: { name: '云栖财务', email: 'billing@example.test' }, text: '电子发票金额 ¥2,480.00，请查收。' },
    { subject: '顺丰快递已发货', from: { name: '顺丰速运', email: 'sf@example.test' }, text: '运单号 SF1234567890 已发出，预计明天送达。' },
    { subject: '明天的评审能改到下午吗？', from: { name: '周砚', email: 'zhou@example.test' }, text: '明天下午三点你能参加吗？请在今天 17:30 前告诉我。' }
  ]
  const now = Date.now()
  records.forEach((record, index) => {
    const id = `studio|INBOX|${index}`
    const date = now - index * 3600_000
    const mail = {
      id, accountId: 'studio', folderPath: 'INBOX', uid: index, messageId: `<fixture-${index}@example.test>`,
      subject: record.subject, from: record.from, to: [owner], cc: [], bcc: [], replyTo: [], date,
      snippet: record.text, text: record.text, html: `<p>${record.text}</p>`, rawHeaders: {}, references: [],
      unread: index !== 3, starred: false, answered: false, draft: false, hasAttachments: false,
      labels: [], category: 'Primary', attachments: [], remoteImagesBlocked: true
    }
    db.run(`INSERT INTO messages VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
      id, 'studio', 'INBOX', index, null, date, record.subject, record.from.name, record.from.email, record.text,
      Number(mail.unread), 0, 0, 0, '[]', 'Primary', 0, null, 200 + index, JSON.stringify(mail)
    ])
  })
  fs.writeFileSync(path.join(data, 'mail.sqlite'), db.export())
  db.close()
}

async function main() {
  await seedMail()
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [root],
    env: { ...process.env, ONEMAIL_USER_DATA: profile },
    timeout: 30_000
  })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(15_000)

  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.setSize(1560, 1000)
    win.center()
  })
  await page.waitForSelector('.account-rail')
  const shot = async name => {
    await page.waitForTimeout(200)
    await page.screenshot({ path: path.join(screens, name) })
  }

  const openMarket = async () => {
    await page.locator('.account-rail button[aria-label="插件市场"]').click()
    await page.waitForSelector('.plugin-market')
  }
  const installFromMarket = async name => {
    const item = page.locator('.pm-item', { hasText: name }).first()
    await item.locator('.pm-add').click()
    await item.locator('.pm-add.installed').waitFor()
  }
  const openPluginFromRail = async name => {
    if (await page.locator('.rail-plugin-more').count()) {
      await page.locator('.rail-plugin-more').click()
      await page.locator('.rail-plugin-pop-item', { hasText: name }).click()
    } else {
      await page.locator(`.rail-plugin-button[aria-label="打开${name}"]`).click()
    }
    await page.waitForSelector('.plugin-host')
  }

  await openMarket()
  // Wait for the GitHub market sync to bring in the repo plugins.
  await page.locator('.pm-item', { hasText: '发票助手' }).first().waitFor({ timeout: 25_000 })
  assert((await page.locator('.pm-synced').textContent())?.includes('已同步'), 'market should show a sync time')
  console.log('OK market synced from GitHub')

  const cols = await page.evaluate(() =>
    getComputedStyle(document.querySelector('.pm-grid')).gridTemplateColumns.split(' ').length)
  assert(cols >= 4, `expected at least 4 columns, got ${cols}`)
  console.log('OK market grid columns', cols)
  assert.equal(await page.locator('.pm-builtin').count(), 1, 'notes is the remaining built-in fallback')
  assert.equal(await page.locator('.pm-item').count(), 5, '2 built-in + 3 repo plugins')
  assert.equal((await page.locator('.pm-tab-count').first().textContent())?.trim(), '2')
  await shot('plugin-market-live.png')
  console.log('OK market lists 2 built-in plugins and 3 repo plugins')

  for (const name of ['发票助手', '待办清单', '快递查询']) await installFromMarket(name)
  assert.equal((await page.locator('.pm-tab-count').first().textContent())?.trim(), '5')
  console.log('OK installed 3 plugins from the market')

  assert.equal(await page.locator('.rail-plugins .rail-plugin-button').count(), 5, '4 plugin icons plus the more button')
  await page.locator('.rail-plugin-more').click()
  await page.waitForSelector('.rail-plugin-pop')
  assert.equal(await page.locator('.rail-plugin-pop-item').count(), 5)
  await shot('plugin-rail-popover.png')
  console.log('OK rail shows 4 plugins and collapses the rest')

  await page.locator('.rail-plugin-pop-item', { hasText: '备忘录' }).click()
  await page.waitForSelector('.plugin-host-builtin .notes-grid')
  await shot('plugin-notes-live.png')
  console.log('OK notes opens as a built-in plugin')

  await page.locator('.rail-plugin-more').click()
  await page.locator('.rail-plugin-pop-item', { hasText: 'AI 监控' }).click()
  await page.waitForSelector('.plugin-host-frame')
  await page.frameLocator('.plugin-host-frame').locator('.ai-monitor-scroll').waitFor()
  await shot('plugin-ai-monitor-live.png')
  console.log('OK AI monitor opens as a built-in plugin')

  await page.locator('.rail-plugin-more').click()
  await page.locator('.rail-plugin-pop-item', { hasText: '发票助手' }).click()
  await page.waitForSelector('.plugin-host-frame')
  const invoiceFrame = page.frameLocator('.plugin-host-frame')
  await invoiceFrame.getByText('11 月电子发票已开具').waitFor()
  await invoiceFrame.getByText('12 月电子发票已开具').waitFor()
  assert.equal((await invoiceFrame.locator('#sum').textContent())?.trim(), '¥3,760')
  await shot('plugin-invoice-live.png')
  console.log('OK invoice plugin read mail through the sandbox SDK')

  const denied = await page.evaluate(async () => {
    try {
      await window.onemail.pluginInvoke('todo', 'mail.search', { text: '发票' })
      return 'allowed'
    } catch (error) {
      return String(error)
    }
  })
  assert(denied.includes('mail.read'), `permission check should reject, got: ${denied}`)
  console.log('OK permission enforcement rejects undeclared mail.read')

  await page.locator('.rail-plugin-more').click()
  await page.locator('.rail-plugin-pop-item', { hasText: '待办清单' }).click()
  const todoFrame = page.frameLocator('.plugin-host-frame')
  await todoFrame.locator('#input').fill('确认合同条款')
  await todoFrame.locator('#input').press('Enter')
  await todoFrame.getByText('确认合同条款').waitFor()
  await page.locator('.plugin-host-btn').nth(1).click()
  await todoFrame.getByText('确认合同条款').waitFor()
  await shot('plugin-todo-live.png')
  console.log('OK todo plugin persists through plugin storage and survives reload')

  await openMarket()
  await page.locator('.pm-tab', { hasText: '已安装' }).click()
  assert.equal(await page.locator('.pm-item').count(), 5)
  await page.locator('.pm-item', { hasText: '快递查询' }).locator('.pm-add').click()
  await page.locator('.pm-item', { hasText: '快递查询' }).waitFor({ state: 'detached' })
  assert.equal((await page.locator('.pm-tab-count').first().textContent())?.trim(), '4')
  await shot('plugin-market-live-installed.png')
  console.log('OK uninstall removes a repo plugin, built-in plugins stay')

  assert.equal(errors.length, 0, `page errors: ${errors.join('; ')}`)
  await app.close()
  console.log('plugin system checks passed')
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
