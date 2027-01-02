import assert from 'node:assert/strict'
import { preview } from 'vite'
import { fileURLToPath } from 'node:url'

export async function testReader(browser, capture) {
  const root = fileURLToPath(new URL('./', import.meta.url))
  const server = await preview({
    root,
    build: { outDir: 'out/web' },
    preview: { port: 4419, host: '127.0.0.1' },
  })
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: capture ? 2 : 1,
    hasTouch: true,
    isMobile: true,
  })
  p.setDefaultTimeout(6500)
  try {
    const url = server.resolvedUrls.local[0]
    await p.goto(url + '?demo')
    await p.locator('.onboard-mail').waitFor()
    assert.doesNotMatch(await p.locator('body').innerText(), /体验账号|演示邮件/)
    const outside = []
    p.on('request', (r) => {
      if (r.url().startsWith('https:')) outside.push(r.url())
    })
    await p.addInitScript(() => {
      const account = 'studio@example.org'
      const list = [
        ['林知夏', '春季新品拍摄安排', '周五见，附上拍摄时间表和集合地点。'],
        ['设计协作组', '品牌手册 · 第二版', '已更新配色与图标，请大家查收。'],
        ['陆一川', '周五的午餐', '在海边那间新开的餐厅见吧。'],
        ['出行服务', '杭州东至上海虹桥 · 行程确认', '请在发车前提前到达车站。'],
        ['小满书店', '本周新书与读者来信', '关于旅行、岛屿和一间书店。'],
        ['顾青', '工作室月度回顾', '我们整理了这个月的拍摄作品。'],
        ['乔安', '夏季展览邀请', '期待下周见面。'],
        ['编辑部', '一封来自远方的信', '这个月我们去了福建。'],
      ].map(([name, subject, s], i) => ({
        name,
        subject,
        email: 'team' + i + '@example.org',
        id: String(100 - i),
        date: Date.now() - (i * 72 + 4) * 60000,
        unread: [0, 1, 4].includes(i),
        star: i === 1,
        files: i === 1 ? [{ name: '品牌手册.pdf', size: 1263000, path: '1' }] : [],
        snippet: s,
      }))
      const html =
        '<head><style>*{display:none}</style></head><script>alert(1)</script><span style="display:none">secret</span><p>大家好，</p><p>本周五的拍摄地点定在<strong>海岸摄影棚</strong>，请在上午九点前到场。当天的安排如下。</p><table><tr><th>时间</th><th>拍摄内容</th><th>场地</th></tr><tr><td>09:00</td><td>春季主视觉</td><td>一号棚</td></tr><tr><td>11:00</td><td>单品细节</td><td>二号棚</td></tr><tr><td>14:30</td><td>户外花絮</td><td>海边</td></tr></table><p>出发前记得核对<a href="https://example.org/list">物料清单</a>。如果下雨，下午的拍摄改到一号棚。</p><p style="text-align:center;color:#123456">排版保留</p><font color="#c0392b">彩色文字</font><p>辛苦大家！<br>知夏</p><blockquote>上次的拍摄计划</blockquote><img width="1" height="1" src="https://example.org/pixel"><img width="640" height="320" alt="拍摄场地" src="https://example.org/scene"><a href="javascript:alert(1)"></a><iframe src="https://example.org/"></iframe>'
      window.Onemail = {
        request(seq, op, raw) {
          const args = JSON.parse(raw)
          window.actions ||= []
          window.actions.push({ op, ...args })
          if (op === 'ask') {
            setTimeout(() => window.onModelDelta(seq, '**处理中**'), 20)
            setTimeout(() => window.onNativeResult(seq, { value: '**结果已生成**' }), 950)
            return
          }
          if (op === 'overview') {
            const rows = args.email === account ? list : [{ ...list[0], subject: '另一邮箱的发票' }]
            return setTimeout(() => window.onNativeResult(seq, { value: { list: rows, cursor: '' } }), 20)
          }
          if (op === 'prefetch') {
            const batch = Object.fromEntries(
              args.ids.map((id) => [id, { html, body: '纯文本备选', files: [] }]),
            )
            return setTimeout(() => window.onNativeResult(seq, { value: batch }), 10)
          }
          if (op === 'mailImage') {
            window.pendingImage = seq
            return
          }

          const value =
            op === 'settings'
              ? {
                  accounts: [account, 'another@example.org'],
                  providers: { [account]: 'exmail' },
                  model: 'qa-model',
                }
              : op === 'sync'
                ? args.cursor
                  ? { list: [{ ...list[0], id: 'older', subject: '上月档案' }], cursor: '' }
                  : { list: [...list, ...list.map((m) => ({ ...m, id: m.id + 'a' }))], cursor: 'p2' }
                : op === 'read'
                  ? { html, body: '纯文本备选', files: [] }
                  : op === 'draft'
                    ? null
                    : {}
          setTimeout(() => window.onNativeResult(seq, { value }), 20)
        },
      }
    })
    await p.reload()
    await p.locator('.letter').first().waitFor()
    await p.waitForFunction(() => window.actions.some((x) => x.op === 'prefetch'))
    await p.waitForTimeout(100)
    assert.equal(await p.evaluate(() => window.actions.find((x) => x.op === 'sync').days), 60)
    if (capture) await capture(p, 'inbox')
    await p.locator('.letter').first().click()
    await p.locator('.reading table').waitFor()
    assert.equal(await p.locator('.reading [role=link]').count(), 1)
    assert.equal(await p.locator('.reading script,.reading iframe,.reading img,.reading [href]').count(), 0)
    assert.doesNotMatch(await p.locator('.reading').innerText(), /secret/)
    assert.equal(await p.locator('.blocked-img').count(), 1)
    assert.match(await p.locator('.privacy-images').innerText(), /已拦截 1 张外部图片/)
    assert.equal(
      await p
        .locator('.reading .body p')
        .filter({ hasText: '排版保留' })
        .evaluate((el) => getComputedStyle(el).textAlign),
      'center',
    )
    assert.equal(
      await p
        .locator('.reading .body span')
        .filter({ hasText: '彩色文字' })
        .evaluate((el) => getComputedStyle(el).color),
      'rgb(192, 57, 43)',
    )
    assert.deepEqual(outside, [])
    if (capture) await capture(p, 'reader')
    assert(!(await p.evaluate(() => window.actions.some((x) => x.op === 'mailImage' || x.op === 'read'))))
    await p.getByText('仅本次显示').click()
    await p.locator('.mail-picture').scrollIntoViewIfNeeded()
    await p.waitForFunction(() => window.actions.some((x) => x.op === 'mailImage'))
    assert.equal(await p.locator('.privacy-images').count(), 0)
    const picture = p.locator('.mail-picture')
    await picture.scrollIntoViewIfNeeded()
    const bounds = await picture.boundingBox()
    assert.ok(Math.abs(bounds.width / 2 - bounds.height) < 1)
    assert.equal(await p.locator('.image-loading i').count(), 0)
    if (capture) await capture(p, 'loading')
    await p.evaluate(() => window.onNativeResult(window.pendingImage, { error: 'offline' }))
    await p.locator('.photo-retry').waitFor()
    assert.equal((await picture.boundingBox()).height, bounds.height)
    assert.ok((await p.locator('.photo-retry span').boundingBox()).height > 0)
    if (capture) await capture(p, 'failed')
    await p.getByRole('button', { name: '重试加载图片 拍摄场地' }).click()
    await p.waitForFunction(() => window.actions.filter((x) => x.op === 'mailImage').length === 2)
    await p.evaluate(() => {
      const c = document.createElement('canvas')
      c.width = 640
      c.height = 320
      const ctx = c.getContext('2d')
      ctx.fillStyle = '#cae4fc'
      ctx.fillRect(0, 0, 640, 320)
      window.onNativeResult(window.pendingImage, { value: c.toDataURL() })
    })
    await p.locator('.mail-picture.ready img').waitFor()
    assert.equal((await picture.boundingBox()).height, bounds.height)
    assert.ok(
      await p.evaluate(() =>
        window.actions.filter((x) => x.op === 'mailImage').every((x) => x.url.endsWith('/scene')),
      ),
    )

    await p.getByText('翻译', { exact: true }).click()
    await p
      .locator('.translator .translate-stream')
      .getByText(/处理中/)
      .waitFor()
    assert.equal(await p.getByText('停止', { exact: true }).count(), 1)
    await p
      .locator('.translator section')
      .getByText(/结果已生成/)
      .waitFor()
    assert.equal(await p.getByText('仅看译文').count(), 1)
    await p.getByText('仅看译文').click()
    assert.equal(await p.locator('section.reading:not(.answer) > .body').isVisible(), false)
    await p.getByText('对照原文').click()
    assert.equal(await p.locator('section.reading:not(.answer) > .body').isVisible(), true)
    // Changing the target language starts a fresh translation automatically.
    const asked = await p.evaluate(() => window.actions.filter((x) => x.op === 'ask').length)
    await p.getByLabel('翻译目标语言').selectOption('英语')
    await p.waitForFunction((n) => window.actions.filter((x) => x.op === 'ask').length === n + 1, asked)
    await p
      .locator('.translator section')
      .getByText(/结果已生成/)
      .waitFor()
    assert(
      await p.evaluate(() =>
        JSON.stringify(window.actions.filter((x) => x.op === 'ask').at(-1)).includes('英语'),
      ),
    )
    // Reopening the same mail and language reuses the cached translation.
    const cached = await p.evaluate(() => window.actions.filter((x) => x.op === 'ask').length)
    await p.getByText('收起翻译').click()
    await p.getByText('翻译', { exact: true }).click()
    await p
      .locator('.translator section')
      .getByText(/结果已生成/)
      .waitFor()
    assert.equal(await p.evaluate(() => window.actions.filter((x) => x.op === 'ask').length), cached)
    // Stopping a running translation keeps the partial text and makes that clear.
    await p.getByRole('button', { name: '重新翻译' }).click()
    await p
      .locator('.translate-stream')
      .getByText(/处理中/)
      .waitFor()
    await p.getByRole('button', { name: '停止', exact: true }).click()
    await p.getByText('已停止翻译').waitFor()
    if (capture) await capture(p, 'translated')
    await p.getByText('收起翻译').click()
    await p.locator('.reading summary').click()
    assert(await p.locator('blockquote').first().isVisible())
    await p.getByText('纯文本', { exact: true }).click()
    await p.locator('.plain').getByText('纯文本备选').waitFor()
    await p.getByLabel('调整正文字号').click()
    assert.equal(await p.locator('.plain').evaluate((el) => getComputedStyle(el).fontSize), '18px')
    await p.locator('.reader button[aria-label="返回"]').click()
    await p.locator('.letter').first().click()
    await p.locator('.privacy-images').waitFor()
    assert.equal(await p.evaluate(() => window.actions.filter((x) => x.op === 'mailImage').length), 2)
    await p.locator('.reader button[aria-label="返回"]').click()
    const inbox = p.locator('.regular .scroll.content')
    await inbox.evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    await p.getByText('上月档案', { exact: true }).waitFor()
    assert.equal(
      await p.evaluate(() => window.actions.filter((a) => a.op === 'sync' && a.cursor === 'p2').length),
      1,
    )
    await inbox.evaluate((el) => {
      el.scrollTop = 0
    })
    await p.locator('.pet').click()
    await p.getByLabel('助手检索范围').selectOption('none')
    await p.getByLabel('对话', { exact: true }).fill('最近的邮件')
    await p.getByLabel('提问', { exact: true }).click()
    await p.locator('.answer strong').getByText('结果已生成').waitFor()
    assert(!(await p.evaluate(() => window.actions.some((x) => x.op === 'overview'))))
    await p.getByLabel('助手检索范围').selectOption('all')
    await p.getByLabel('对话', { exact: true }).fill('查找发票')
    await p.getByLabel('提问', { exact: true }).click()
    await p
      .locator('.answer.streaming')
      .getByText(/处理中/)
      .waitFor()
    await p
      .locator('.mail-cite')
      .getByText(/另一邮箱的发票/)
      .waitFor()
    assert.equal(await p.evaluate(() => window.actions.filter((x) => x.op === 'overview').length), 2)
    assert(
      await p.evaluate(() =>
        JSON.stringify(window.actions.filter((x) => x.op === 'ask').at(-1)).includes('另一邮箱的发票'),
      ),
    )
    if (capture) await capture(p, 'search')
    await p.locator('.mail-cite').first().click()
    await p.locator('.reader h2').getByText('另一邮箱的发票').waitFor()
  } finally {
    await p.close()
    await server.close()
  }
}
