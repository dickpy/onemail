// Synthetic inbox, isolated Electron profile, no outbound deliveries.
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { _electron: electron } = require('playwright-core')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'onemail-automation-'))
const dir = path.join(profile, 'data')
fs.mkdirSync(dir)
const save = (name, obj) => fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(obj))
const now = Date.now()
const base = {
  accountId: 'studio',
  enabled: true,
  prompt: 'Test',
  time: '08:30',
  days: [1, 2, 3, 4, 5],
  next: null,
  notify: false
}
const track = { since: now - 3600000, through: 0, history: [], seen: [] }
const watch = { from: '', contains: 'dsh-imagegen', exclude: '', dedup: 'issue', kind: 'mail', goals: [] }
async function test() {
  const SQL = await require('sql.js')(),
    db = new SQL.Database()
  db.run(
    'CREATE TABLE messages (id TEXT PRIMARY KEY,account_id TEXT,folder_path TEXT,uid INTEGER,remote_id TEXT,date INTEGER,subject TEXT,from_name TEXT,from_email TEXT,snippet TEXT,unread INTEGER,starred INTEGER,draft INTEGER,has_attachments INTEGER,labels TEXT,category TEXT,pinned INTEGER,snoozed_until INTEGER,size INTEGER,json TEXT)'
  )
  const account = {
    id: 'studio',
    email: 'test@example.test',
    displayName: 'Studio',
    fullName: 'Studio',
    provider: 'imap',
    auth: 'password',
    sync: 'imap',
    imap: { host: 'demo.invalid' },
    smtp: { host: 'demo.invalid' },
    signature: '',
    aliases: [],
    enabled: true,
    hidden: false,
    createdAt: now
  }
  save('accounts', [account])
  save('folders', [{ accountId: 'studio', path: 'INBOX', kind: 'inbox', name: 'INBOX' }])
  save('settings', {
    appearance: { desktopStyle: 'sand', theme: 'light' },
    general: { closeToTray: false, language: 'zh-CN' },
    sync: { syncOnLaunch: false, idle: false, intervalSeconds: 9999 },
    notifications: { enabled: false },
    ai: { channels: [] }
  })
  const key = '00000000-0000-4000-8000-000000000011'
  const tasks = [
    { ...base, id: 'a', name: 'GitHub 问题提醒', watch, track, routeId: key },
    {
      ...base,
      id: 'b',
      name: '服务器采购报价',
      watch: {
        ...watch,
        kind: 'follow',
        dedup: 'message',
        contains: '采购',
        goals: ['报价', '交期'],
        due: now + 3600000
      },
      track
    },
    {
      ...base,
      id: 'c',
      name: '云服务账单变化',
      watch: { ...watch, kind: 'change', dedup: 'message', contains: '账单' },
      track
    },
    { ...base, id: 'd', name: '晨间邮件简报', next: now + 86400000 },
    {
      ...base,
      id: 'e',
      name: '生产日报',
      watch: { ...watch, kind: 'missing', contains: '日报', dedup: 'message' },
      track,
      next: now - 1000
    }
  ]
  save('agent-tasks', { tasks, runs: [] })
  const route = {
    id: key,
    kind: 'webhook',
    name: '测试 Webhook',
    appId: '',
    target: '',
    private: false,
    remote: false,
    enabled: true,
    accountId: '',
    summary: true
  }
  const chat = { ...route, kind:'feishu', private:true, remote:true, assistant:true, enabled:false, appId:'bot' }
  const secondId = crypto.randomUUID()
  save('im-routes', [route,
    { ...chat, id:crypto.randomUUID(), name:'First chat', target:'ou_first', accountId:'studio' },
    { ...chat, id:secondId, appId:'other-bot', name:'Second chat', target:'ou_second', accountId:'obsolete' }
  ])
  fs.writeFileSync(path.join(dir, 'im-' + secondId + '.secret'), 'test-only')
  fs.writeFileSync(path.join(dir, 'im-' + key + '.secret'), 'https://automation.example.test/push')
  const subjects = [
    '[dickpy/dsh-imagegen] 图片预览异常 #124',
    '[dickpy/dsh-imagegen] 图片预览异常 #124',
    '[dickpy/dsh-imagegen] 验证码 #125',
    '服务器采购报价',
    '服务器采购报价',
    '云服务账单',
    '云服务账单'
  ]
  const bodies = [
    '历史记录加载异常',
    '重复',
    '验证码 867322',
    '收到，明天给您报价和交期。',
    '含税报价 ¥328,000，交期待定。',
    '金额：300 元',
    '金额：350 元'
  ]
  subjects.forEach((subject, i) => {
    const from = { email: i < 3 ? 'notifications@github.com' : 'supplier@example.test', name: 'Vendor' }
    const id = 'studio|INBOX|' + i,
      date = now - 60000 + i
    const mail = {
      id,
      subject,
      date,
      snippet: bodies[i],
      text: bodies[i],
      accountId: 'studio',
      folderPath: 'INBOX',
      uid: i,
      messageId: 'm' + i,
      from,
      to: [],
      cc: [],
      bcc: [],
      labels: [],
      attachments: [],
      references: [],
      html: ''
    }
    db.run('INSERT INTO messages VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [
      id,
      'studio',
      'INBOX',
      i,
      null,
      date,
      subject,
      from.name,
      from.email,
      bodies[i],
      1,
      0,
      0,
      0,
      '[]',
      'Primary',
      0,
      null,
      220,
      JSON.stringify(mail)
    ])
  })
  fs.writeFileSync(path.join(dir, 'mail.sqlite'), db.export())
  db.close()
  const a = await electron.launch({
    executablePath: require('electron'),
    args: [path.resolve(__dirname, '..')],
    env: { ...process.env, ONEMAIL_USER_DATA: profile }
  })
  console.log('Profile', profile)
  try {
    await a.evaluate(() => {
      globalThis.testPush = []
      const fetchOriginal = globalThis.fetch
      globalThis.fetch = async (url, options) => {
        if (String(url).startsWith('https://automation.example.test/')) {
          testPush.push(JSON.parse(options.body))
          return new Response('{}', { status: testPush.length === 1 ? 503 : 200 })
        }
        return fetchOriginal(url, options)
      }
    })
    const page = await a.firstWindow()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(8000)
    await page.waitForFunction(() => !!window.onemail)
    await a.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1480, 920))
    const snap = async (name) => {
      await page.waitForTimeout(350)
      await page.screenshot({ path: path.join(profile, name + '.png') })
    }
    await page.locator('.rail-assistant').first().waitFor()
    if (!(await page.locator('.aw-task-link').isVisible())) await page.locator('.rail-assistant').first().click()
    await page.locator('.aw-task-link').click()
    await page.locator('.au-prompt input').waitFor()
    const p = await page.evaluate((t) => window.onemail.automation.preview(t, 30), tasks[0])
    assert.equal(p.hits.length, 1)
    assert.equal(p.count, 2)
    assert.equal(await a.evaluate(() => testPush.length), 0)
    await page.evaluate(async () => {
      for (const id of ['a', 'b', 'c', 'e']) await window.onemail.taskRun(id)
    })
    await page.waitForFunction(async () => {
      const d = await window.onemail.taskState()
      return d.runs.length >= 6 && !d.runs.some((r) => r.status === 'running')
    })
    const state = () => page.evaluate(() => window.onemail.taskState())
    const s = await state()
    assert.equal(s.runs.length, 6)
    assert.equal(s.runs.filter((r) => r.skipped).length, 3)
    assert.deepEqual(
      s.tasks[1].track.history.map((h) => h.evidence),
      [[], ['报价']]
    )
    assert(s.runs.some((r) => r.hit.snippet.includes('300 → 350')))
    const failed = s.runs.find((r) => r.delivery?.error)
    assert(failed)
    await page.evaluate((id) => window.onemail.automation.retry(id), failed.id)
    await assert.rejects(page.evaluate((id) => window.onemail.automation.retry(id), failed.id))
    const attempts = await a.evaluate(() => testPush)
    assert.equal(attempts.length, 2)
    assert.deepEqual(attempts[0], attempts[1])
    await snap('list')
    await a.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 700))
    await page.waitForTimeout(300)
    assert(await page.locator('.at-page').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await snap('narrow')
    await a.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1480, 920))
    await page.locator('.au-tabs').waitFor()
    await page.locator('.at-tabs button').nth(1).click()
    await page.locator('.au-goal').first().waitFor()
    await snap('follow')
    await page.locator('.at-tabs button').nth(2).click()
    await snap('runs')
    await page.locator('.at-tabs button').first().click()
    await page.locator('.au-prompt input').fill('帮我关注 dsh-imagegen 的新 Issue，合并重复通知')
    await page.locator('.au-go').click()
    await page.locator('.au-paper article').waitFor()
    await snap('editor')
    await page.locator('.au-route .au-link').click()
    await page.locator('.im-head').first().waitFor()
    await snap('settings')
    const stale = page.locator('.im-box').filter({hasText:'Second chat'})
    await stale.locator('.im-binding-error button').click()
    await page.waitForFunction(async () => (await window.onemail.taskState()).routes.find(r=>r.name==='Second chat').accountIds==='all')
    await stale.locator('.im-row .au-btn').nth(1).click()
    const scope = page.locator('.im-options select').first()
    assert.equal(await scope.inputValue(), 'all')
    await scope.selectOption('custom')
    assert(await page.locator('.im-mailboxes input').first().isChecked())
    await page.locator('.im-mailboxes input').first().uncheck()
    assert(await page.locator('.im-editor .primary').isDisabled())
    await page.locator('.im-mailboxes input').first().check()
    await page.locator('.im-editor .primary').click()
    await stale.waitFor()
    assert.deepEqual((await state()).routes.find(r=>r.name==='Second chat').accountIds, ['studio'])
    await page.locator('.im-catalog button').nth(process.env.ONEMAIL_QR_SMOKE === '1' ? 0 : 5).click()
    if (process.env.ONEMAIL_QR_SMOKE === '1') {
      const kind = page.locator('.im-editor select').first()
      for (const platform of ['feishu', 'wecom', 'qq']) {
        if (platform !== 'feishu') await kind.selectOption(platform)
        const qr = page.locator('.im-pair img')
        await qr.waitFor({ timeout: 20000 })
        assert(await qr.evaluate((img) => img.naturalWidth >= 490 && img.src.startsWith('data:image/png;base64,')))
        assert.equal(await page.locator('.im-editor input[type=password]').count(), 0)
        console.log('QR rendered', platform)
        await page.locator('.im-mode button').last().click()
        await page.locator('.im-editor input[type=password]').waitFor()
        assert.equal(await qr.count(), 0)
      }
    }
    await snap('add')
    await page.keyboard.press('Escape')
    await page.locator('.au-foot .aw-review').click()
    await page.locator('.au-prompt').waitFor()
    assert.equal((await state()).tasks.length, 6)
    await page.evaluate(async () => {
      const api = window.onemail
      await api.taskRun((await api.taskState()).tasks[0].id)
    })
    assert.equal((await state()).runs.length, 6)
    await page.evaluate(() => window.onemail.automation.follow('b', 'done'))
    assert((await state()).tasks.find((x) => x.id === 'b').track.done)
    const id = await page.evaluate(
      (r) =>
        window.onemail.automation.saveRoute({ ...r, id: '', name: 'local' }, 'https://automation.example.test/mock'),
      route
    )
    assert(!JSON.stringify(await state()).includes('example.test/mock'))
    assert(fs.readFileSync(path.join(dir, 'im-' + id + '.secret'), 'utf8').startsWith('enc:'))
    await page.evaluate((id) => window.onemail.automation.removeRoute(id), id)
    await page.locator('.au-go').click()
    await page.locator('.au-route .au-link').click()
    await stale.locator('.im-row .au-btn').first().click()
    await page.locator('.om-center header').filter({hasText:'Second chat'}).waitFor()
    assert.equal(await page.locator('.im-page').count(), 0)
    assert.deepEqual(errors, [])
    console.log(
      'OK: preview, dedup, OTP exclusion, follow-up, changes, sync gating, failed delivery, retry, UI, secrets'
    )
  } finally {
    await a.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
