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
    await p.locator('.welcome').waitFor()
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
        '<head><style>*{display:none}</style></head><script>alert(1)</script><span style="display:none">secret</span><p>大家好，</p><p>本周五的拍摄地点定在<strong>海岸摄影棚</strong>，请在上午九点前到场。当天的安排如下。</p><table><tr><th>时间</th><th>拍摄内容</th><th>场地</th></tr><tr><td>09:00</td><td>春季主视觉</td><td>一号棚</td></tr><tr><td>11:00</td><td>单品细节</td><td>二号棚</td></tr><tr><td>14:30</td><td>户外花絮</td><td>海边</td></tr></table><p>出发前记得核对<a href="https://example.org/list">物料清单</a>。如果下雨，下午的拍摄改到一号棚。</p><p>辛苦大家！<br>知夏</p><blockquote>上次的拍摄计划</blockquote><img src="https://example.org/tracking"><a href="javascript:alert(1)"></a><iframe src="https://example.org/"></iframe>'
      window.Onemail = {
        request(seq, op) {
          const value =
            op === 'settings'
              ? { accounts: [account], providers: { [account]: 'exmail' }, model: '' }
              : op === 'sync'
                ? list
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
    if (capture) await capture(p, 'inbox')
    await p.locator('.letter').first().click()
    await p.locator('.reading table').waitFor()
    assert.equal(await p.locator('.reading [role=link]').count(), 1)
    assert.equal(await p.locator('.reading script,.reading iframe,.reading img,.reading [href]').count(), 0)
    assert.doesNotMatch(await p.locator('.reading').innerText(), /secret/)
    assert.deepEqual(outside, [])
    if (capture) await capture(p, 'reader')
    await p.locator('.reading summary').click()
    assert(await p.locator('blockquote').first().isVisible())
    await p.getByText('纯文本', { exact: true }).click()
    await p.locator('.plain').getByText('纯文本备选').waitFor()
    await p.getByLabel('调整正文字号').click()
    assert.equal(await p.locator('.plain').evaluate((el) => getComputedStyle(el).fontSize), '18px')
  } finally {
    await p.close()
    await server.close()
  }
}
