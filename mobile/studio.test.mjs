import { strict as assert } from 'node:assert'

// Two providers deliberately share the same IMAP UIDVALIDITY + UID.
export async function testStudio(browser, url) {
  const errors = []
  const phone = async () => {
    const p = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true })
    p.setDefaultTimeout(5000)
    p.on('pageerror', (e) => errors.push(e.message))
    return p
  }
  const page = await phone()
  const tap = (name) => page.getByRole('button', { name, exact: true }).first().click()
  await page.goto(url)
  await tap('更多操作 Rita')
  await tap('设为重要联系人')
  await tap('今日简报')
  await page.locator('.briefing').getByText('重要联系人', { exact: true }).waitFor()
  await page.locator('.brief-email').filter({ hasText: 'Rita' }).click()
  await tap('稍后处理')
  await page.getByLabel('自定时间').fill('2001-02-03T10:00')
  await tap('确定时间')
  await page.getByRole('alert').waitFor()
  await page.getByRole('button', { name: /明天上午/ }).click()
  await tap('返回')
  await page.locator('.briefing .segments button').last().click()
  await page.locator('.briefing').getByText('Rita', { exact: false }).waitFor()
  await page.reload()
  await page.locator('.daily').waitFor()
  assert.equal(await page.locator('.letter').count(), 11)
  await tap('今日简报')
  await page.locator('.briefing .segments button').last().click()
  await tap('移回')
  await tap('返回')
  assert.equal(await page.locator('.letter').count(), 12)
  await tap('我')
  await page.getByText('收件箱偏好', { exact: true }).click()
  await page.getByRole('switch', { name: '紧凑列表' }).click()
  await page.getByRole('switch', { name: '滚动时收起底栏' }).click()
  await tap('返回')
  await page.getByText('签名与常用回复', { exact: true }).click()
  await page.getByPlaceholder('姓名、团队、联系方式…').fill('产品组 · onemail')
  await page.getByLabel('常用回复 1', { exact: true }).fill('我已收到，周一见。')
  await tap('保存')
  await page.reload()
  await page.locator('.daily').waitFor()
  assert.equal(await page.locator('.letter .lines small').count(), 0)
  await page.locator('.regular .scroll').evaluate((s) => (s.scrollTop = 230))
  await page.waitForTimeout(220)
  assert.equal(await page.locator('nav').getAttribute('aria-hidden'), 'false')
  await tap('写邮件')
  await page.getByPlaceholder('收件人').fill('person@example.org')
  await tap('抄送 / 密送')
  await page.getByPlaceholder('抄送地址').fill('person@example.org')
  await page.getByPlaceholder('密送地址').fill('private@example.org')
  await page.getByPlaceholder('主题', { exact: true }).fill('测试')
  await tap('常用回复')
  await page.getByText('我已收到，周一见。').click()
  await tap('签名')
  assert.equal(await page.locator('textarea').inputValue(), '我已收到，周一见。\n\n产品组 · onemail')
  await tap('模拟发送')
  await page.getByText(/请移除重复地址/).waitFor()
  await page.getByPlaceholder('抄送地址').fill('copy@example.org')
  await tap('返回')
  await page.reload()
  await page.locator('.draft-return').click()
  assert.equal(await page.getByPlaceholder('密送地址').inputValue(), 'private@example.org')
  await tap('模拟发送')
  await page
    .locator('.delivery')
    .getByText(/private@example.org/)
    .waitFor()
  await tap('确认模拟发送')
  await page.locator('.account-name').click()
  await tap('重要联系人')
  assert.equal(await page.locator('.letter').count(), 1)
  await page.locator('.letter-body').first().click()
  await page.locator('.reader .from').click()
  await tap('查看此人来信')
  assert.equal(await page.locator('.letter').count(), 1)
  await tap('取消')
  await page.locator('.account-name').click()
  await tap('文件中心')
  await tap('收藏 四月报价.csv')
  await tap('收藏')
  assert.equal(await page.locator('.library-file').count(), 1)
  await page.locator('.file-info').first().click()
  await tap('返回')
  await tap('最近查看')
  assert.equal(await page.locator('.library-file').count(), 1)
  await tap('全部附件')
  await tap('筛选发件人')
  await page.locator('.file-people button').filter({ hasText: '王晨' }).click()
  assert.equal(await page.locator('.library-file').count(), 1)
  await page.locator('.file-person').click()
  await tap('多选')
  await page.locator('.file-info').first().click()
  await tap('取消')
  await tap('多选')
  assert.ok(await page.getByRole('button', { name: '发邮件', exact: true }).isDisabled())
  await page.locator('.file-info').nth(0).click()
  await page.locator('.file-info').nth(1).click()
  assert.equal(await page.locator('nav').getAttribute('aria-hidden'), 'true')
  assert.ok((await page.locator('.file-selection').boundingBox()).y > 650)
  await tap('发邮件')
  assert.equal(await page.locator('.composer .fileline').count(), 2)
  await tap('返回')
  await page.reload()
  await page.locator('.draft-return').click()
  assert.equal(await page.locator('.composer .fileline').count(), 2)
  assert.equal(await page.getByText('重新选择', { exact: true }).count(), 0)
  await page.close()

  const app = await phone()
  await app.addInitScript(() => {
    window.log = []
    window.Onemail = {
      request(seq, op, raw) {
        const data = JSON.parse(raw)
        const address = data.email
        window.log.push({ op, ...data })
        let value = {}
        if (op === 'settings')
          value = { model: '', accounts: ['a@example.org', 'b@example.org', 'down@example.org'] }
        if (op === 'overview' || op === 'sync') {
          if (address.startsWith('down'))
            return queueMicrotask(() => window.onNativeResult(seq, { error: '连接失败' }))
          value = [
            {
              id: '234-18',
              subject: address + ' 测试',
              name: '发件人',
              email: 'test@sender.org',
              date: Date.now(),
              star: false,
              unread: true,
              files: [],
            },
          ]
        }
        if (op === 'folders') value = [{ path: 'Sent', label: '已发送', kind: 'sent' }]
        if (op === 'folderList')
          value = [
            {
              id: '234-18',
              subject: '归档测试',
              email: 'qa@example.org',
              name: '收件人',
              date: Date.now(),
              star: false,
              unread: true,
              files: [],
            },
          ]
        if (op === 'folderRead') value = { body: '只读邮件', files: [] }
        if (op === 'sync') value[0].files = [{ path: '/1', name: '附件.csv', size: 32 }]
        if (op === 'read')
          value = {
            body: address + ' 正文',
            files: [{ path: '/1', name: '附件.csv', size: 32 }],
            replyTo: 'reply@sender.org',
          }
        if (op === 'writingRead') value = { signature: address + ' 签名', replies: [] }
        queueMicrotask(() => window.onNativeResult(seq, { value }))
      },
    }
  })
  await app.goto(url)
  const action = (name) => app.getByRole('button', { name, exact: true }).first().click()
  await app.locator('.account-name').click()
  await action('所有邮箱')
  await app.getByText('连接失败').waitFor()
  assert.equal(await app.locator('.hub-item').count(), 2)
  await app.getByPlaceholder('搜索所有邮箱').fill('b@')
  await app.locator('.hub-item').click()
  await app.locator('.reader .body').getByText('b@example.org 正文').waitFor()
  await action('返回')
  assert.equal(await app.getByPlaceholder('搜索所有邮箱').inputValue(), 'b@')
  await app.locator('.hub-item').click()
  await action('回复')
  await action('签名')
  assert.equal(await app.locator('textarea').inputValue(), 'b@example.org 签名')
  await action('发送')
  await action('确认发送')
  const sent = await app.evaluate(() => window.log.filter((x) => x.op === 'send'))
  assert.equal(sent.length, 1)
  assert.equal(sent[0].email, 'b@example.org')
  assert.equal(sent[0].to, 'reply@sender.org')
  assert.ok(
    await app.evaluate(() =>
      window.log.filter((x) => x.op === 'flag' || x.op === 'read').every((x) => x.email === 'b@example.org'),
    ),
  )
  await action('文件')
  await action('收藏 附件.csv')
  await app.locator('.account-name').click()
  await app.locator('.drawer-account').filter({ hasText: 'a@example.org' }).click()
  await app.locator('.library-file').first().waitFor()
  await action('收藏')
  assert.equal(await app.locator('.library-file').count(), 0)
  await app.locator('.account-name').click()
  await action('服务器文件夹')
  await action('已发送')
  await app.getByPlaceholder('搜索此文件夹').fill('归档')
  await app.locator('.hub-item').click()
  await app.getByText('只读邮件', { exact: true }).waitFor()
  await action('返回')
  assert.equal(await app.getByPlaceholder('搜索此文件夹').inputValue(), '归档')
  const log = await app.evaluate(() => window.log)
  assert.ok(log.some((x) => x.op === 'folderRead' && x.folder === 'Sent' && x.email === 'a@example.org'))
  assert.ok(!log.some((x) => x.op === 'flag' && x.email === 'a@example.org'))
  await action('返回')
  await app.locator('.account-name').click()
  await app.keyboard.press('Escape')
  assert.equal(await app.locator('.drawer').count(), 0)
  await app.close()
  console.log(
    'PASS: drawer navigation, contact, file search and reuse, draft restoration, isolated bookmarks and server folders',
  )
  assert.deepEqual(errors, [])
  console.log(
    'PASS: briefing, follow-up, priority contacts, display, CC/BCC, signature, snippets, unified inbox routing',
  )
}
