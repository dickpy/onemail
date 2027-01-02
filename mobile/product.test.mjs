import assert from 'node:assert/strict'
export async function testProduct(browser, url) {
  const page = await browser.newPage({
    viewport: { width: 320, height: 710 },
    isMobile: true,
    hasTouch: true,
  })
  page.setDefaultTimeout(5000)
  const tap = (name) => page.getByRole('button', { name, exact: true }).first().click()
  await page.addInitScript(() => {
    localStorage.setItem('demo-writing', JSON.stringify({ signature: 'PRIVATE SIGNATURE', replies: [] }))
    localStorage.setItem(
      'demo@onemail.example-tasks',
      JSON.stringify([{ id: 'a', title: '核对报价', due: '2000-01-01', done: false }]),
    )
    window.Onemail = {
      request(id, op, raw) {
        if (op === 'ask') {
          window.requestText = raw
          window.onModelDelta(id, '请查收')
          setTimeout(() => window.onNativeResult(id, { value: '请查收附件。' }), 100)
        } else
          queueMicrotask(() =>
            window.onNativeResult(id, { value: op === 'settings' ? { model: 'Test', accounts: [] } : true }),
          )
      },
    }
  })
  await page.goto(url)
  await page.locator('.letter-body').first().click()
  await tap('确认收到')
  assert.equal(await page.evaluate(() => window.requestText), undefined)
  await page.evaluate(() => window.mobileBack())
  await tap('稍后反馈')
  await tap('小邮润色')
  await page.getByText('采用并编辑回复').waitFor()
  assert.doesNotMatch(await page.evaluate(() => window.requestText), /天空背景|PRIVATE SIGNATURE/)
  await tap('返回来信')
  await tap('返回')
  await tap('今日简报')
  await tap('完成此待办')
  await tap('撤销')
  await page.getByText('核对报价', { exact: true }).waitFor()
  await tap('返回')
  await tap('搜索')
  await page.getByPlaceholder('搜索发件人、主题').fill('报价')
  await tap('搜索文件')
  await page.locator('.related-list').getByText('四月报价.csv').waitFor()
  await tap('搜索待办')
  await page.locator('.related-list').getByText('核对报价').click()
  await tap('返回')
  assert.equal(await page.getByPlaceholder('搜索待办').inputValue(), '报价')
  await tap('取消')
  await tap('写邮件')
  await page.getByPlaceholder('收件人').fill('private@example.org')
  await page.getByPlaceholder('主题', { exact: true }).fill('报价')
  const body = page.getByPlaceholder('写下正文…')
  await body.fill('原文')
  await tap('本次不附签名')
  await tap('返回')
  await page.locator('.draft-return').click()
  assert.equal(await page.locator('.signature-preview').count(), 0)
  await tap('小邮帮写')
  await tap('开始生成')
  await tap('替换正文')
  assert.equal(await body.inputValue(), '请查收附件。')
  assert.doesNotMatch(await page.evaluate(() => window.requestText), /private@example|PRIVATE SIGNATURE/)
  await tap('模拟发送')
  await page.getByText('补充附件').waitFor()
  await tap('继续编辑')
  await tap('撤销采用')
  assert.equal(await body.inputValue(), '原文')
  await body.evaluate((el) => {
    el.focus()
    el.setSelectionRange(1, 2)
  })
  await tap('改写选段')
  assert.equal(await page.locator('.writing-room blockquote').innerText(), '文')
  await tap('开始生成')
  await tap('替换选段')
  assert.equal(await body.inputValue(), '原请查收附件。')
  await page.close()
  console.log('PASS: overdue, undo, cross-search, draft preferences, writing preview and attachment warning')
}
