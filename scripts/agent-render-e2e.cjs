// End-to-end coverage for assistant HTML / Markdown rendering and right-hand file previews.
// Run after `npm run build`: node scripts/agent-render-e2e.cjs
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const http = require('node:http')
const { _electron: electron } = require('playwright-core')
const sql = require('sql.js')

const root = path.resolve(__dirname, '..')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'onemail-agent-render-'))
const data = path.join(profile, 'data')
fs.mkdirSync(data, { recursive: true })
const shotDir = process.env.ONEMAIL_SHOT_DIR || path.join(os.tmpdir(), 'onemail-agent-render-shots')
fs.mkdirSync(shotDir, { recursive: true })

const responses = {
  htmlDoc: [
    '已按上面的结论生成一份静态 HTML 待办面板，其中包含各条邮件对应的来源编号；面板可直接在浏览器中打开或保存：',
    '',
    '```html',
    '<!DOCTYPE html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<title>今日待办 · 2026-12-29</title>',
    '<style>.panel{background:#eef4ff;padding:16px;border-radius:12px}.badge{color:#1d4ed8;font-weight:700}</style>',
    '</head>',
    '<body>',
    '<div class="panel"><h1>今日待办面板</h1><p class="badge">共 3 项待办</p><ul><li>确认主视觉</li><li>核对排期</li></ul></div>',
    '<script>window.__xssExecuted = true; document.body.innerHTML = "XSS"</script>',
    '</body>',
    '</html>',
    '```',
  ].join('\n'),
  inlineHtml: [
    '直接在对话里渲染的卡片如下（不套代码围栏）：',
    '',
    '<div class="inline-card" style="border:1px solid #6366f1;padding:10px;border-radius:8px"><h3>内联片段标题</h3><p id="inline-ok">片段已渲染</p></div>',
    '',
    '| 项目 | 数值 |',
    '| --- | --- |',
    '| 完成率 | 98% |',
    '',
    '```js',
    'function hello() {',
    '  return 1',
    '}',
    '```',
  ].join('\n'),
  mdReport: [
    '已整理为 Markdown 报告：',
    '',
    '  ```Markdown',
    '# 邮件待办摘要',
    '',
    '- **第一项**：确认主视觉',
    '- 第二项：核对预算',
    '',
    '| 事项 | 状态 |',
    '| --- | --- |',
    '| 设计定稿 | 待确认 |',
    '  ```',
    '',
    '可直接在右侧预览或编辑。',
  ].join('\r\n'),
  fallback: '知夏想在今天 **16:00 前** 确认发布会主视觉 [mail:1]。',
}

const server = http.createServer(async (req, res) => {
  if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'local' }] }))
  let raw = ''
  for await (const chunk of req) raw += chunk.toString()
  const payload = JSON.parse(raw)
  const prompt = String(payload.messages.filter(m => m.role === 'user').at(-1)?.content || '')
  if (prompt.includes('cite-fixture')) {
    const hasToolResult = payload.messages.some(m => m.role === 'tool')
    const delta = hasToolResult
      ? { content: responses.fallback }
      : { tool_calls: [{ index: 0, id: 'call-search-1', type: 'function', function: { name: 'search_mail', arguments: JSON.stringify({ query: '发布会' }) } }] }
    if (payload.stream) {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: ' + JSON.stringify({ choices: [{ delta }] }) + '\n\n')
      res.write('data: [DONE]\n\n')
      return res.end()
    }
  }
  const content = prompt.includes('html-doc-fixture')
    ? responses.htmlDoc
    : prompt.includes('inline-html-fixture')
      ? responses.inlineHtml
      : prompt.includes('md-report-fixture')
        ? responses.mdReport
        : responses.fallback
  if (payload.stream) {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    for (let i = 0; i < content.length; i += 12) {
      res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: content.slice(i, i + 12) } }] }) + '\n\n')
    }
    res.write('data: [DONE]\n\n')
    return res.end()
  }
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }], usage: { prompt_tokens: 10, completion_tokens: 20 } }))
})

async function seed() {
  const SQL = await sql()
  const db = new SQL.Database()
  db.run(`CREATE TABLE messages (id TEXT PRIMARY KEY,account_id TEXT,folder_path TEXT,uid INTEGER,remote_id TEXT,date INTEGER,
    subject TEXT,from_name TEXT,from_email TEXT,snippet TEXT,unread INTEGER,starred INTEGER,draft INTEGER,
    has_attachments INTEGER,labels TEXT,category TEXT,pinned INTEGER,snoozed_until INTEGER,size INTEGER,json TEXT)`)
  const account = {
    id: 'studio', email: 'studio@example.test', displayName: '工作室', fullName: '陈安', color: '#367adf',
    provider: 'imap', auth: 'demo-pass', sync: 'imap', imap: { host: 'demo.invalid' }, smtp: { host: 'demo.invalid' },
    signature: '', aliases: [], enabled: true, hidden: false, notifications: false, createdAt: Date.now(),
  }
  const now = Date.now()
  const mail = {
    id: 'studio|INBOX|1', accountId: 'studio', folderPath: 'INBOX', uid: 1, remoteId: null,
    date: new Date(now).toISOString(), subject: '发布会主视觉定稿确认', from: { name: '知夏', email: 'zhixia@example.test' },
    to: [{ name: '陈安', email: 'studio@example.test' }], cc: [], bcc: [], replyTo: [], date: now,
    snippet: '请在今天 16:00 前确认选 A 还是 B', text: '请在今天 16:00 前确认选 A 还是 B', html: '<p>请在今天 16:00 前确认选 A 还是 B</p>',
    rawHeaders: {}, references: [], unread: true, starred: false, answered: false, draft: false,
    hasAttachments: false, labels: [], category: 'Primary', attachments: [],
  }
  db.run('INSERT INTO messages VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [mail.id, mail.accountId, mail.folderPath, 1, null, now, mail.subject, '知夏', 'zhixia@example.test', mail.snippet,
      1, 0, 0, 0, '[]', 'Primary', 0, null, 500, JSON.stringify(mail)])
  fs.writeFileSync(path.join(data, 'mail.sqlite'), db.export())
  db.close()

  const save = (name, value) => fs.writeFileSync(path.join(data, name + '.json'), JSON.stringify(value))
  save('accounts', [account])
  save('folders', ['INBOX', 'Sent', 'Drafts', 'Archive', 'Trash'].map((name, i) => ({
    accountId: 'studio', name, path: name, kind: ['inbox', 'sent', 'drafts', 'archive', 'trash'][i], total: 0, unread: 0,
  })))
  save('settings', {
    ai: {
      channels: [{ id: 'test', name: '本地测试', baseUrl: `http://127.0.0.1:${server.address().port}/v1`, models: ['short'], apiKey: '' }],
      activeChannelId: 'test', model: 'short', draftModel: 'short', analysisModel: 'short', classificationModel: 'short',
      allowMailContent: true, localOnly: true, autoInsights: false, dailyBrief: { enabled: false, time: '23:59' },
    },
    appearance: { theme: 'light' }, reading: { markReadOnOpen: false }, general: { closeToTray: false },
    notifications: { enabled: false, floatingPanel: false }, sync: { syncOnLaunch: false, intervalSeconds: 9999, idle: false },
  })
  save('contacts', [])
  save('calendar', [])
}

async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  await seed()
  const mdLocalPath = path.join(profile, '产品复盘.md')
  fs.writeFileSync(mdLocalPath, [
    '# 产品复盘记录',
    '',
    '本次会议确认了 **下一阶段重点**。',
    '',
    '## 行动项',
    '',
    '- 完成设计走查',
    '- 确认发布时间',
    '',
    '| 负责人 | 事项 |',
    '| --- | --- |',
    '| 知夏 | 主视觉 |',
    '',
    '> 引用：按期交付。',
  ].join('\n'), 'utf8')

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
  const ask = async prompt => {
    const box = page.locator('.agent-full .agent-composer textarea')
    await box.fill(prompt)
    await page.locator('.agent-full .agent-send').click()
    await page.locator('.agent-full .agent-msg.user').filter({ hasText: prompt }).last().waitFor()
    await page.waitForFunction(() => !document.querySelector('.agent-full .agent-send.stop'), { timeout: 20000 })
  }

  try {
    await page.locator('.rail-assistant').waitFor()
    await page.locator('.rail-assistant').click()
    await page.locator('.agent-full').waitFor()

    // 1. HTML deliverable from a ```html fence renders inside the chat AND in the right workspace.
    await ask('html-doc-fixture 转成html看看')
    const htmlAnswer = page.locator('.agent-full .agent-msg.assistant').last()
    await htmlAnswer.locator('.html-preview-card').waitFor()
    assert.equal(await htmlAnswer.locator('.html-preview-card').count(), 1)
    const chatFrame = page.locator('.agent-full .agent-msg.assistant').last().frameLocator('iframe.html-preview-frame')
    await chatFrame.locator('h1').filter({ hasText: '今日待办面板' }).waitFor()
    assert.equal(await chatFrame.locator('.badge').innerText(), '共 3 项待办')
    assert.equal(await chatFrame.locator('script').count(), 0)
    assert.equal(await htmlAnswer.locator('p', { hasText: '<!DOCTYPE html>' }).count(), 0)
    assert(!(await htmlAnswer.innerText()).includes('window.__xssExecuted'))

    await page.locator('.desk-pane iframe').first().waitFor()
    const deskHtml = page.frameLocator('.desk-pane iframe').first()
    await deskHtml.locator('h1').filter({ hasText: '今日待办面板' }).waitFor()
    assert.equal(await deskHtml.locator('script').count(), 0)
    await page.waitForFunction(() => {
      const frame = document.querySelector('.html-preview-card iframe.html-preview-frame')
      const h = frame ? frame.getBoundingClientRect().height : 0
      return h >= 150 && h <= 480
    })
    const tabsBeforeOpen = await page.locator('.desk-tab').count()
    await htmlAnswer.getByRole('button', { name: /右侧打开|Open right/ }).click()
    await page.waitForTimeout(200)
    assert.equal(await page.locator('.desk-tab').count(), tabsBeforeOpen)

    // Toggle source view inside the conversation card and back to preview.
    await htmlAnswer.locator('.html-preview-toggle').click()
    await htmlAnswer.locator('.html-preview-source').waitFor()
    assert((await htmlAnswer.locator('.html-preview-source').innerText()).includes('<!DOCTYPE html>'))
    await htmlAnswer.locator('.html-preview-toggle').click()
    await chatFrame.locator('h1').waitFor()
    await shot('01-html-rendered-in-chat-and-desk')
    console.log('OK 1: HTML deliverable renders inline in chat (with source toggle) and in right desk')

    // 2. Bare inline HTML without fences renders inside the chat; code blocks & tables render as Markdown.
    await ask('inline-html-fixture')
    const inlineAnswer = page.locator('.agent-full .agent-msg.assistant').last()
    await inlineAnswer.locator('.html-preview-card').waitFor()
    await page.locator('.agent-full .agent-msg.assistant').last().frameLocator('iframe.html-preview-frame').locator('#inline-ok').waitFor()
    const codeText = await inlineAnswer.locator('.md-code pre code').innerText()
    assert.equal(codeText, 'function hello() {\n  return 1\n}')
    assert.equal(await inlineAnswer.locator('.md-table-wrap tbody td').count(), 2)
    assert(!(await inlineAnswer.innerText()).includes('<div class="inline-card"'))
    await shot('02-inline-html-and-code-blocks')
    console.log('OK 2: Bare inline HTML renders safely in chat; Markdown table and code block preserved')

    // 3. Generated Markdown deliverable opens in right pane rendered, with edit toggle.
    await ask('md-report-fixture')
    await page.locator('.desk-tab').filter({ hasText: '邮件待办摘要.md' }).locator('[role=tab]').click()
    await page.locator('.desk-pane .desk-md').waitFor()
    assert.equal(await page.locator('.desk-pane h1').first().innerText(), '邮件待办摘要')
    assert.equal(await page.locator('.desk-pane .desk-md li').count(), 2)
    assert.equal(await page.locator('.desk-pane > textarea').count(), 0)
    await page.locator('.desk-pane .desk-tools button').filter({ hasText: /^(编辑|Edit)$/ }).click()
    const mdTextarea = page.locator('.desk-pane > textarea')
    await mdTextarea.waitFor()
    assert((await mdTextarea.inputValue()).includes('- **第一项**'))
    await mdTextarea.fill('# 修改后的报告标题\n\n- 新行动项')
    await page.locator('.desk-pane .desk-tools button').filter({ hasText: /^(预览|Preview)$/ }).click()
    await page.locator('.desk-pane .desk-md').waitFor()
    assert.equal(await page.locator('.desk-pane h1').first().innerText(), '修改后的报告标题')
    assert(!(await page.locator('.agent-full .agent-msg.assistant').last().innerText()).includes('```'))
    await shot('03-generated-md-in-desk')
    console.log('OK 3: Generated Markdown renders formatted in right desk and supports edit/preview toggle')

    // 4. Local .md file opened from + menu -> right pane renders Markdown.
    await page.locator('.desk-top > button[title="打开内容"], .desk-top > button[title="Open"]').click()
    await page.locator('.desk-menu').waitFor()
    await app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }) }, mdLocalPath)
    await page.locator('.desk-menu button').first().click()
    await page.locator('.desk-pane .desk-md').waitFor()
    await page.waitForFunction(() => document.querySelector('.desk-pane h1')?.textContent === '产品复盘记录')
    assert.equal(await page.locator('.desk-pane h1').first().innerText(), '产品复盘记录')
    assert.equal(await page.locator('.desk-pane .desk-md li').count(), 2)
    assert.equal(await page.locator('.desk-pane .desk-md blockquote').count(), 1)
    assert.equal(await page.locator('.desk-pane .desk-md tbody td').last().innerText(), '主视觉')
    await shot('04-local-md-file-in-desk')
    console.log('OK 4: Local .md file renders formatted in right desk')

    // 5. Library note (.md) preview in knowledge-base modal and library reader.
    await page.evaluate(async () => {
      const note = await window.onemail.kbCreateNote({
        name: '知识库Markdown测试.md',
        content: '# 知识库排版标题\n\n这是 **加粗正文**。\n\n- 要点 A\n- 要点 B\n',
        category: '',
      })
      window.__kbNoteId = note.id
    })
    await page.locator('.desk-upload').click()
    await page.locator('.agent-plus-menu button').first().click()
    await page.locator('.kbp-modal').waitFor()
    await page.locator('.kbp-search input').fill('知识库Markdown测试')
    await page.locator('.kbp-item').first().click()
    await page.locator('.kbp-md .md-content').waitFor()
    assert.equal(await page.locator('.kbp-md h1').innerText(), '知识库排版标题')
    assert.equal(await page.locator('.kbp-md li').count(), 2)
    assert.equal(await page.locator('.kbp-pre').count(), 0)
    await shot('05-kb-modal-md-preview')
    await page.keyboard.press('Escape')
    await page.locator('.kbp-modal').waitFor({ state: 'detached' })
    console.log('OK 5: Knowledge base .md modal preview renders formatted Markdown')

    // 6. Citation buttons still render inside Markdown text and open the source mail.
    await ask('cite-fixture 普通引用测试')
    const citeAnswer = page.locator('.agent-full .agent-msg.assistant').last()
    await citeAnswer.locator('.agent-citation').first().waitFor()
    assert((await citeAnswer.locator('strong').innerText()).includes('16:00'))
    await citeAnswer.locator('.agent-citation').first().click()
    await page.locator('.desk-pane .aw-mail-subject').waitFor()
    console.log('OK 6: Mail citation buttons render in Markdown and open the source in right pane')

    assert.deepEqual(pageErrors, [])
    console.log('ALL agent-render E2E checks passed. Screenshots:', shotDir)
  } catch (error) {
    await shot('failure')
    console.error('pageErrors:', pageErrors)
    throw error
  } finally {
    await app.close().catch(() => {})
    server.close()
    fs.rmSync(profile, { recursive: true, force: true })
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
