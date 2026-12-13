const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { _electron: electron } = require('playwright-core')
const sql = require('sql.js')

const root = path.resolve(__dirname, '..')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'onemail-features-'))
const data = path.join(profile, 'data')
fs.mkdirSync(data)
const save = (name, value) => fs.writeFileSync(path.join(data, `${name}.json`), JSON.stringify(value))

async function seed() {
  const SQL = await sql()
  const db = new SQL.Database()
  db.run(`CREATE TABLE messages (id TEXT PRIMARY KEY,account_id TEXT,folder_path TEXT,uid INTEGER,remote_id TEXT,date INTEGER,
    subject TEXT,from_name TEXT,from_email TEXT,snippet TEXT,unread INTEGER,starred INTEGER,draft INTEGER,
    has_attachments INTEGER,labels TEXT,category TEXT,pinned INTEGER,snoozed_until INTEGER,size INTEGER,json TEXT)`)
  const owner = { name: '工作室', email: 'studio@example.test' }
  const client = { name: '客户甲', email: 'client@example.test' }
  const accounts = [
    { id: 'studio', email: owner.email, displayName: owner.name, fullName: owner.name, color: '#2f72d6', provider: 'imap',
      auth: 'password', sync: 'imap', imap: { host: 'demo.invalid' }, smtp: { host: 'demo.invalid' },
      signature: '', aliases: ['sales@example.test'], enabled: true, hidden: false, notifications: false, createdAt: Date.now() }
  ]
  save('accounts', accounts)
  save('workspaces', [{ id: 'space-studio', name: '网站改版', description: '官网设计与上线', keywords: ['合同', '网站'], color: '#2f72d6', accountIds: ['studio'], icon: 'rocket' }])
  save('folders', ['INBOX', 'Sent', 'Drafts', 'Archive', 'Trash', 'Junk'].map((name) => ({
    accountId: 'studio', name, path: name, kind: { INBOX: 'inbox', Sent: 'sent', Drafts: 'drafts', Archive: 'archive', Trash: 'trash', Junk: 'spam' }[name],
    total: 0, unread: 0
  })))
  save('settings', {
    general: { closeToTray: false, language: 'zh-CN', sendUndoSeconds: 0 },
    notifications: { enabled: false, floatingPanel: false },
    sync: { syncOnLaunch: false, idle: false, intervalSeconds: 9999 },
    ai: { dailyBrief: { enabled: false, time: '08:30' }, smartCategory: { enabled: false } }
  })
  const invoiceFile = path.join(profile, '发票.pdf')
  fs.writeFileSync(invoiceFile, '%PDF-1.4\n% test fixture\n')
  const textFile = path.join(profile, '扫描件.txt')
  fs.writeFileSync(textFile, '合同回款编号 ZX88，付款期限为下周五。')
  const pdfFile = path.join(__dirname, 'fixtures', 'searchable.pdf')
  const now = Date.now()
  const calendar = [
    'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:review-20261214@example.test',
    'DTSTART;TZID=America/New_York:20261214T090000', 'DTEND;TZID=America/New_York:20261214T094500',
    'SUMMARY:冬季新品评审会', 'LOCATION:云杉会议室', 'END:VEVENT', 'END:VCALENDAR'
  ].join('\r\n')
  const records = [
    { subject: '登录你的北岸账户', from: { name: '北岸安全中心', email: 'security@example.test' }, folder: 'INBOX',
      text: '你正在 Windows 设备上登录。验证码 083 216，5 分钟内有效。', category: 'Updates', unread: true },
    { subject: '11 月电子发票已开具', from: { name: '云栖财务', email: 'billing@example.test' }, folder: 'INBOX',
      text: '价税合计人民币 1,280.00 元。电子发票随信附上，请下载 PDF 原件。',
      category: 'Receipts', unread: true, attachments: [{ id: 'inv-pdf', filename: '发票.pdf', contentType: 'application/pdf', size: 1234, path: invoiceFile }] },
    { subject: '邀请你参加冬季新品评审会', from: { name: '林遥', email: 'lin@example.test' }, folder: 'INBOX',
      text: '会议安排在 12 月 14 日周一下午两点，地点是云杉会议室。', category: 'Primary', unread: true, calendarText: calendar },
    { subject: '网站合同请确认', from: client, folder: 'INBOX', text: '请在明天 16:00 前确认网站合同附件是否可以签署。',
      category: 'Primary', unread: true, attachments: [
        { id: 'scan', filename: '扫描件.txt', contentType: 'text/plain', size: 80, path: textFile },
        { id: 'searchable-pdf', filename: 'searchable.pdf', contentType: 'application/pdf', size: fs.statSync(pdfFile).size, path: pdfFile }
      ] },
    { subject: '设计周刊 小屏幕上的图标', from: { name: '设计周刊', email: 'weekly@example.test' }, folder: 'INBOX',
      text: '本周讨论小屏幕上的图标设计。', category: 'Newsletters', unread: false, listUnsubscribe: '<https://example.test/u>' },
    { subject: '网站改版报价已发送', from: owner, folder: 'Sent', text: '合同我会稍后发给您。', category: 'Primary', unread: false }
  ]
  records.forEach((record, index) => {
    const id = `studio|${record.folder}|${index}`
    const date = now - index * 3600_000
    const to = record.folder === 'Sent' ? [client] : [owner]
    const mail = {
      id, accountId: 'studio', folderPath: record.folder, uid: index, messageId: `<fixture-${index}@example.test>`,
      threadId: record.folder === 'Sent' ? 'project-thread' : undefined, subject: record.subject, from: record.from, to, cc: [], bcc: [], replyTo: [],
      date, snippet: record.text, text: record.text, html: `<p>${record.text}</p>`, rawHeaders: {}, references: [],
      unread: !!record.unread, starred: false, answered: false, draft: false, hasAttachments: !!record.attachments?.length,
      labels: [], category: record.category, attachments: record.attachments || [], calendarText: record.calendarText,
      listUnsubscribe: record.listUnsubscribe, remoteImagesBlocked: true
    }
    db.run(`INSERT INTO messages VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
      id, 'studio', record.folder, index, null, date, record.subject, record.from.name, record.from.email, record.text,
      Number(mail.unread), 0, 0, Number(mail.hasAttachments), '[]', record.category, 0, null, 200 + index, JSON.stringify(mail)
    ])
  })
  fs.writeFileSync(path.join(data, 'mail.sqlite'), db.export())
  db.close()
}

async function main() {
  await seed()
  console.log('Profile', profile)
  const application = await electron.launch({
    executablePath: process.argv[2] || require('electron'),
    args: process.argv[2] ? [] : [root],
    env: { ...process.env, ONEMAIL_USER_DATA: profile },
    timeout: 30_000
  })
  const page = await application.firstWindow()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(7_000)
  const check = (label, condition) => {
    assert(condition, label)
    console.log('OK', label)
  }
  const row = (subject) => page.locator('.message-row').filter({ hasText: subject }).first()
  const screenshot = async (name) => {
    await page.waitForTimeout(180)
    await page.screenshot({ path: path.join(profile, `${name}.png`) })
  }
  try {
    await page.locator('.message-row').first().waitFor()
    await page.waitForTimeout(1200)
    check('Automatic preview keeps unread state', await page.evaluate(async () => (await window.onemail.getMessage('studio|INBOX|0')).unread))
    await row('登录你的北岸账户').click()
    await page.locator('.core-info-card[data-kind="otp"] .core-info-value').filter({ hasText: '083 216' }).waitFor()
    check('OTP card preserves leading zero', true)
    await page.locator('.core-info-card[data-kind="otp"] .core-info-actions .btn.primary').click()
    await page.locator('.toast').filter({ hasText: '已复制' }).waitFor()
    await screenshot('otp-card')

    await row('11 月电子发票已开具').click()
    await page.locator('.core-info-card[data-kind="invoice"] .core-info-value').filter({ hasText: '1,280.00' }).waitFor()
    check('Invoice card shows amount', true)
    await screenshot('invoice-card')

    await row('邀请你参加冬季新品评审会').click()
    await page.locator('.core-info-card[data-kind="meeting"]').waitFor()
    await page.getByRole('button', { name: '加入本地日历' }).click()
    await page.locator('.toast').filter({ hasText: '已加入本地日历' }).waitFor()
    const savedEvent = (await page.evaluate(() => window.onemail.listCalendar()))[0]
    check('Meeting card adds local event', savedEvent?.start === Date.UTC(2026, 11, 14, 14, 0))
    await page.getByRole('button', { name: '回复接受' }).click()
    await page.locator('.composer').waitFor()
    check('Meeting acceptance starts a reply draft', (await page.locator('.composer').innerText()).includes('接受'))
    await page.locator('.composer [title="关闭"]').click()

    await row('网站合同请确认').click()
    await page.locator('.core-info-card[data-kind="contract"]').waitFor()
    const textSearch = await page.evaluate(() => window.onemail.listAttachmentItems({ text: 'ZX88', limit: 50 }))
    check('Cached text attachment content is searchable', textSearch.some((item) => item.attachment.filename === '扫描件.txt'))
    const pdfSearch = await page.evaluate(() => window.onemail.listAttachmentItems({ text: 'ZZPDF2026', limit: 50 }))
    check('Cached PDF attachment content is searchable', pdfSearch.some((item) => item.attachment.filename === 'searchable.pdf'))

    await page.locator('.nav-link[title="已发送"]').click()
    await row('网站改版报价已发送').click()
    await page.locator('.reader-subject').filter({ hasText: '网站改版报价已发送' }).waitFor()
    await page.locator('.reply-actions .primary').click()
    await page.locator('.inline-compose header').filter({ hasText: '客户甲' }).waitFor()
    check('Reply to sent mail targets the external recipient', !(await page.locator('.inline-compose header').innerText()).includes('工作室'))
    await page.locator('.inline-compose [title="收起并保存"]').click()

    await page.locator('.nav-apps [title="今日"]').click()
    await page.locator('.today-view').waitFor()
    await page.locator('.today-item').first().waitFor()
    const completedSubject = await page.locator('.today-item').first().locator('b').innerText()
    await page.locator('.today-item').first().click()
    await page.locator('.today-actions .btn.primary').click()
    await page.locator('.today-tabs button').nth(2).locator('span').filter({ hasText: /[1-9]/ }).waitFor()
    check('Today completion moves item to Done', !(await page.locator('.today-list').innerText()).includes(completedSubject))

    await page.locator('.nav-apps [title="附件中心"]').click()
    await page.locator('.attachment-center').waitFor()
    await page.locator('.attachment-kinds button').filter({ hasText: '发票' }).click()
    await page.locator('.attachment-center-row').filter({ hasText: '发票.pdf' }).waitFor()
    check('Attachment center filters invoices', true)

    await page.locator('.nav-apps [title="发件箱"]').click()
    await page.locator('.outbox-view').waitFor()
    await page.evaluate(async () => window.onemail.scheduleMail({
      accountId: 'studio', to: [{ name: '客户甲', email: 'client@example.test' }], cc: [], bcc: [], subject: '待发送测试',
      text: '测试', html: '<p>测试</p>', references: [], attachments: [], sendAt: Date.now() + 3_600_000
    }))
    await page.locator('.today-header button').click()
    await page.locator('.outbox-row').filter({ hasText: '待发送测试' }).waitFor()
    check('Outbox lists queued mail', true)
    await page.locator('.outbox-row').filter({ hasText: '待发送测试' }).locator('[title="取消发送"]').click()
    await page.locator('.outbox-row').filter({ hasText: '待发送测试' }).waitFor({ state: 'hidden' })

    await page.locator('.nav-apps [title="清理中心"]').click()
    await page.locator('.cleanup-view').waitFor()
    await page.locator('.cleanup-categories button').filter({ hasText: '过期验证码' }).click()
    check('Cleanup preview starts from a safe category', await page.locator('.cleanup-toolbar').isVisible())

    await page.locator('.nav-apps [title="项目"]').click()
    await page.locator('.projects-view').waitFor()
    await page.locator('.project-mail-list button').first().waitFor()
    check('Project view aggregates matching mail', true)

    const saved = { id: 'saved-e2e', name: '合同搜索', text: 'from:example.test 合同', createdAt: Date.now() }
    await page.evaluate((item) => window.onemail.saveSavedSearch(item), saved)
    await page.evaluate(() => window.onemail.listSavedSearches())
    await page.reload()
    await page.locator('.sidebar').waitFor()
    await page.getByText('智能视图', { exact: true }).waitFor()
    check('Saved smart views persist', await page.getByText('合同搜索', { exact: true }).isVisible())

    await page.evaluate(async () => {
      const settings = await window.onemail.getSettings()
      await window.onemail.saveSettings({ ...settings, general: { ...settings.general, sendUndoSeconds: 3 } })
    })
    await page.locator('.new-message').click()
    await page.getByPlaceholder('name@example.com').fill('client@example.test')
    await page.getByPlaceholder('邮件主题').fill('撤销发送测试')
    await page.locator('.composer-editor').fill('这封邮件应先进入短时撤销队列。')
    await page.keyboard.press('Control+Enter')
    await page.getByRole('button', { name: '确认发送' }).click()
    await page.locator('.toast').filter({ hasText: '3 秒后发送' }).waitFor()
    await page.locator('.toast .undo-action').click()
    await page.locator('.composer').waitFor()
    check('Undo send cancels queue and restores draft', (await page.evaluate(() => window.onemail.listScheduled())).length === 0)
    await page.locator('.composer [title="关闭"]').click()

    await page.locator('.new-message').click()
    await page.locator('.composer-field select').nth(1).selectOption({ label: 'sales@example.test' })
    await page.getByPlaceholder('name@example.com').fill('client@example.test')
    await page.getByPlaceholder('邮件主题').fill('别名验证')
    await page.locator('.composer-editor').fill('这是一封测试邮件。')
    await page.keyboard.press('Control+Enter')
    await page.locator('.send-preview').waitFor()
    check('Composer preview uses selected alias', (await page.locator('.send-preview').innerText()).includes('sales@example.test'))
    await page.keyboard.press('Escape')
    assert.deepEqual(errors, [])
  } catch (error) {
    await screenshot('failure')
    console.error('Errors', errors, await page.locator('.toast,.reader-subject,.today-header h1,.attachment-center h1,.outbox-view h1,.cleanup-view h1,.projects-view h1').allTextContents())
    throw error
  } finally {
    await application.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
