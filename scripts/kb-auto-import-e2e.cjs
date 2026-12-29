// End-to-end UI test for Library -> Mail attachment auto-import.
// Run after `npm run build`: node scripts/kb-auto-import-e2e.cjs [path-to-onemail.exe]
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { _electron: electron } = require('playwright-core')
const sql = require('sql.js')

const root = path.resolve(__dirname, '..')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'onemail-kb-auto-e2e-'))
const data = path.join(profile, 'data')
fs.mkdirSync(data, { recursive: true })
const shotDir = process.env.ONEMAIL_SHOT_DIR || path.join(os.tmpdir(), 'onemail-kb-auto-shots')
fs.mkdirSync(shotDir, { recursive: true })

async function seed() {
  const pdfBuffer = Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj trailer<</Root 1 0 R>>\n%%EOF\n',
    'latin1',
  )
  const contractPath = path.join(profile, '年度采购合同.pdf')
  fs.writeFileSync(contractPath, pdfBuffer)
  const notePath = path.join(profile, '供应商对账说明.md')
  fs.writeFileSync(notePath, '# 供应商对账说明\n\n每月 **5 日前** 完成对账。\n\n- 核对发票\n- 确认回款\n', 'utf8')
  const logoPath = path.join(profile, 'banner.png')
  fs.writeFileSync(logoPath, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'))

  const SQL = await sql()
  const db = new SQL.Database()
  db.run(`CREATE TABLE messages (id TEXT PRIMARY KEY,account_id TEXT,folder_path TEXT,uid INTEGER,remote_id TEXT,date INTEGER,
    subject TEXT,from_name TEXT,from_email TEXT,snippet TEXT,unread INTEGER,starred INTEGER,draft INTEGER,
    has_attachments INTEGER,labels TEXT,category TEXT,pinned INTEGER,snoozed_until INTEGER,size INTEGER,json TEXT)`)
  const now = Date.now()
  const rows = [
    {
      id: 'studio|INBOX|101', uid: 101, subject: '2027 年度框架采购合同签署版', fromName: '林知夏', fromEmail: 'zhixia@example.test',
      attachments: [{ id: 'part:1', filename: '年度框架合同.pdf', contentType: 'application/pdf', size: pdfBuffer.length, path: contractPath }],
      body: '请查收年度框架合同扫描件，请审阅后盖章。',
    },
    {
      id: 'studio|INBOX|102', uid: 102, subject: '供应商月度对账说明更新', fromName: '财务部', fromEmail: 'finance@example.test',
      attachments: [
        { id: 'part:1', filename: '供应商对账说明.md', contentType: 'text/markdown', size: fs.statSync(notePath).size, path: notePath },
        { id: 'part:2', filename: 'banner.png', contentType: 'image/png', size: fs.statSync(logoPath).size, path: logoPath, inline: true, contentId: 'banner' },
      ],
      body: '附件为最新对账说明。',
    },
    {
      id: 'studio|INBOX|103', uid: 103, subject: '本周行业活动推广', fromName: '市场活动', fromEmail: 'promo@example.test',
      attachments: [{ id: 'part:1', filename: '活动宣传册.pdf', contentType: 'application/pdf', size: pdfBuffer.length, path: contractPath }],
      body: '诚邀参加本周线下沙龙。',
    },
  ]
  for (const row of rows) {
    const mail = {
      id: row.id, accountId: 'studio', folderPath: 'INBOX', uid: row.uid, remoteId: null,
      date: new Date(now).toISOString(), subject: row.subject,
      from: { name: row.fromName, email: row.fromEmail }, to: [{ name: '陈安', email: 'studio@example.test' }],
      cc: [], bcc: [], replyTo: [], date: now, snippet: row.body, text: row.body, html: `<p>${row.body}</p>`,
      rawHeaders: {}, references: [], unread: false, starred: false, answered: false, draft: false,
      hasAttachments: true, labels: [], category: 'Primary', attachments: row.attachments,
    }
    db.run('INSERT INTO messages VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [mail.id, mail.accountId, mail.folderPath, row.uid, null, now, mail.subject, row.fromName, row.fromEmail, mail.snippet,
        0, 0, 0, 1, '[]', 'Primary', 0, null, 1000, JSON.stringify(mail)])
  }
  fs.writeFileSync(path.join(data, 'mail.sqlite'), db.export())
  db.close()

  const save = (name, value) => fs.writeFileSync(path.join(data, name + '.json'), JSON.stringify(value))
  save('accounts', [{
    id: 'studio', email: 'studio@example.test', displayName: '工作室', fullName: '陈安', color: '#367adf',
    provider: 'imap', auth: 'demo-pass', sync: 'imap', imap: { host: 'demo.invalid' }, smtp: { host: 'demo.invalid' },
    signature: '', aliases: [], enabled: true, hidden: false, notifications: false, createdAt: now,
  }])
  save('folders', ['INBOX', 'Sent', 'Drafts', 'Archive', 'Trash'].map((name, i) => ({
    accountId: 'studio', name, path: name, kind: ['inbox', 'sent', 'drafts', 'archive', 'trash'][i], total: 0, unread: 0,
  })))
  save('settings', {
    ai: { channels: [], allowMailContent: true, localOnly: true, autoInsights: false, dailyBrief: { enabled: false, time: '23:59' } },
    appearance: { theme: 'light' }, reading: { markReadOnOpen: false }, general: { closeToTray: false },
    notifications: { enabled: false, floatingPanel: false }, sync: { syncOnLaunch: false, intervalSeconds: 9999, idle: false },
  })
  save('contacts', [])
  save('calendar', [])
}

async function main() {
  await seed()
  const env = { ...process.env, ONEMAIL_USER_DATA: profile, npm_package_version: process.env.npm_package_version || '0.1.4' }
  const app = await electron.launch({
    executablePath: process.argv[2] || require('electron'),
    args: process.argv[2] ? [] : [root],
    env,
    timeout: 30000,
  })
  const page = await app.firstWindow()
  const pageErrors = []
  page.on('pageerror', error => pageErrors.push(error.message))
  page.setDefaultTimeout(15000)
  const shot = async name => page.screenshot({ path: path.join(shotDir, `${name}.png`) })

  try {
    await page.locator('.rail-assistant').waitFor()
    await page.locator('.rail-assistant').click()
    await page.locator('.aw-library-link').waitFor()
    await page.locator('.aw-library-link').click()
    await page.locator('[data-testid="kb-view"]').waitFor()

    await page.locator('[data-testid="kb-auto-import-nav"]').click()
    await page.locator('[data-testid="kb-auto-import-panel"]').waitFor()
    const masterToggle = page.locator('.kb-ai-switch input')
    assert.equal(await masterToggle.isChecked(), false)
    await shot('01-auto-import-panel-default')

    await page.getByRole('button', { name: /新建规则|New rule/ }).click()
    const modal = page.locator('.kb-ai-modal')
    await modal.waitFor()
    const inputs = modal.locator('input.kb-input')
    await inputs.nth(0).fill('合同PDF自动归档')
    await inputs.nth(1).fill('合同档案')
    await modal.locator('select.kb-field-select').selectOption('pdf')
    await inputs.nth(2).fill('zhixia@example.test')
    await inputs.nth(3).fill('合同')
    await modal.getByRole('button', { name: /保存规则并开启|Save & enable/ }).click()
    await modal.waitFor({ state: 'detached' })

    // Keep only the newly created PDF rule enabled via the API, then reload the panel.
    await page.evaluate(async () => {
      const current = await window.onemail.kbAutoImportGet()
      await window.onemail.kbAutoImportSave({
        enabled: true,
        rules: current.rules.filter(r => r.name === '合同PDF自动归档'),
      })
    })
    await page.locator('.aw-library-link').click()
    await page.locator('[data-testid="kb-auto-import-nav"]').click()
    await page.locator('[data-testid="kb-auto-import-panel"]').waitFor()
    const toggles = page.locator('.kb-ai-rule .kb-ai-toggle input')
    if (!(await masterToggle.isChecked())) await masterToggle.check()
    assert.equal(await masterToggle.isChecked(), true)
    await shot('02-auto-import-rule-configured')

    await page.getByRole('button', { name: /立即扫描导入|Scan now/ }).click()
    await page.locator('[data-testid="kb-auto-scan-result"]').waitFor()
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="kb-auto-scan-result"]')
      return el && /新导入 1 个/.test(el.textContent || '')
    })
    await page.locator('.kb-ai-doc-item').first().waitFor()
    assert.equal(await page.locator('.kb-ai-doc-item').count(), 1)
    assert.equal(await page.locator('.kb-ai-doc-item .kb-ai-doc-open b').innerText(), '年度框架合同.pdf')
    await shot('03-auto-import-scan-result')

    await page.getByRole('button', { name: /在文档列表中查看全部|Browse all in library/ }).click()
    await page.locator('.kb-doc-row').first().waitFor()
    assert.equal(await page.locator('.kb-doc-row').count(), 1)
    assert((await page.locator('.kb-doc-row').innerText()).includes('邮件附件'))
    await page.getByRole('button', { name: /^(原邮件|Source mail)$/ }).click()
    await page.locator('.reader-subject').filter({ hasText: '2027 年度框架采购合同签署版' }).waitFor()
    console.log('OK 1: UI rule creation, backfill scan and source-mail jump all work')

    await page.locator('.rail-assistant').click()
    await page.locator('.aw-library-link').click()
    await page.locator('[data-testid="kb-auto-import-nav"]').click()
    await page.locator('[data-testid="kb-auto-import-panel"]').waitFor()
    await page.getByRole('button', { name: /新建规则|New rule/ }).click()
    await modal.locator('input.kb-input').nth(0).fill('对账Markdown收集')
    await modal.locator('input.kb-input').nth(1).fill('财务资料')
    await modal.locator('select.kb-field-select').selectOption('md')
    await modal.getByRole('button', { name: /保存规则并开启|Save & enable/ }).click()
    await modal.waitFor({ state: 'detached' })
    await page.getByRole('button', { name: /立即扫描导入|Scan now/ }).click()
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="kb-auto-scan-result"]')
      return el && /新导入 1 个/.test(el.textContent || '')
    })
    await page.getByRole('button', { name: /在文档列表中查看全部|Browse all in library/ }).click()
    await page.locator('.kb-doc-row').filter({ hasText: '供应商对账说明.md' }).click()
    await page.locator('.kb-preview-body .md-content').waitFor()
    assert.equal(await page.locator('.kb-preview-body .md-content h1').innerText(), '供应商对账说明')
    assert.equal(await page.locator('.kb-preview-body .md-content li').count(), 2)
    await page.getByRole('button', { name: /备注与信息|Notes & info/ }).click()
    await page.locator('.kb-source-mail').waitFor()
    assert((await page.locator('.kb-source-mail').innerText()).includes('供应商月度对账说明更新'))
    await shot('04-imported-md-preview-and-source-info')
    console.log('OK 2: Markdown attachment auto-imported and rendered formatted with source-mail info card')

    assert.deepEqual(pageErrors, [])
    console.log('ALL kb-auto-import UI E2E checks passed. Screenshots:', shotDir)
  } catch (error) {
    await shot('failure')
    console.error('pageErrors:', pageErrors)
    throw error
  } finally {
    await app.close().catch(() => {})
    fs.rmSync(profile, { recursive: true, force: true })
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
