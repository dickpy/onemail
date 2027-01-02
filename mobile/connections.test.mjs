import assert from 'node:assert/strict'

export async function testConnections(browser, url) {
  const page = await browser.newPage({
    viewport: { width: 360, height: 780 },
    isMobile: true,
    hasTouch: true,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(7000)
  await page.addInitScript(() => {
    const config = { accounts: [], providers: {}, model: '', channels: [], active: '' }
    window.log = []
    window.Onemail = {
      request(seq, op, raw) {
        const d = JSON.parse(raw)
        window.log.push({ op, ...d })
        let value = {}
        switch (op) {
          case 'settings':
            value = structuredClone(config)
            break
          case 'add':
            if (!d.editing) config.accounts.push(d.email)
            config.providers[d.email] = d.provider
            break
          case 'sync':
            value = []
            break
          case 'mailDetails':
            value = {
              imap: 'imap.exmail.qq.com',
              smtp: 'smtp.exmail.qq.com',
              imapPort: 993,
              smtpPort: 465,
              provider: 'exmail',
            }
            break
          case 'models':
            value = ['sample-v1', 'sample-v2']
            break
          case 'model': {
            const { key, ...model } = d
            config.active = 'profile'
            config.model = model.model
            config.channels = [{ ...model, id: 'profile' }]
            break
          }
          case 'activateModel':
            config.active = d.id
            config.model = d.id ? config.channels[0].model : ''
            break
          case 'removeModel':
            config.channels = []
            config.model = ''
            config.active = ''
            break
          case 'updateCheck':
            value = {
              checked: Date.now(),
              available: true,
              code: 7,
              version: '0.1.0-alpha.7',
              notes: '更新用例',
              size: 1700000,
              ready: false,
            }
            break
          case 'updateInstall':
            value = false
            break
        }
        queueMicrotask(() => window.onNativeResult(seq, { value }))
      },
    }
  })
  const tap = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const label = (name) => page.getByText(name, { exact: true }).first().click()
  await page.goto(url)
  await page.locator('.account-name').click()
  await tap('添加邮箱')
  assert.equal(await page.locator('.provider-grid button').count(), 12)
  await page.getByLabel('邮箱地址', { exact: true }).fill('user@163.com')
  assert.equal(await page.getByLabel('imap 服务器').inputValue(), 'imap.163.com')
  assert.equal(await page.getByLabel('smtp 服务器').inputValue(), 'smtp.163.com')
  await page.getByLabel('邮箱地址', { exact: true }).fill('user@gmail.com')
  assert.equal(await page.getByLabel('imap 服务器').inputValue(), 'imap.gmail.com')
  await tap('获取应用密码')
  await tap('更换服务商')
  await tap('腾讯企业邮')
  await page.getByLabel('邮箱地址', { exact: true }).fill('test@example.com')
  await page.locator('.key-field input').fill('test-only')
  await tap('验证收发并保存')
  await page.getByLabel('切换邮箱，test@example.com').click()
  await page.locator('.drawer-account [data-brand="exmail"]').waitFor()
  await tap('邮箱管理')
  await page.locator('.account-options').first().click()
  await page.locator('[data-open=true]').getByText('设置', { exact: true }).click()
  await page.getByPlaceholder('留空保留原授权').waitFor()
  assert.equal(await page.locator('.key-field input').inputValue(), '')
  await tap('返回')
  await tap('返回')
  await tap('小邮')
  await tap('切换模型')
  await tap('自定义渠道')
  await page.getByLabel('接口地址').fill('http://127.0.0.1:8080/v1')
  await page.locator('.key-field input').fill('test-model-key')
  assert(await page.getByRole('button', { name: '获取模型' }).isDisabled())
  await page.locator('.risk-check input').check()
  await tap('获取模型')
  await page.getByText('sample-v2', { exact: true }).first().waitFor()
  await page.getByLabel('接口地址').fill('http://127.0.0.1:8081/v1')
  assert(!(await page.locator('.risk-check input').isChecked()))
  assert.equal(await page.locator('.key-field input').inputValue(), '')
  await tap('返回')
  await tap('DeepSeek')
  await page.locator('.provider-title img').evaluate((img) => img.decode())
  await page.locator('.key-field input').fill('test-model-key')
  await tap('获取模型')
  await tap('sample-v2')
  await label('渠道名称与生成参数')
  await page.getByLabel('最大输出 Token').fill('4096')
  await page.getByLabel('温度').fill('0')
  await tap('测试连接')
  await page.getByText('模型回复正常').waitFor()
  await tap('保存并启用')
  await tap('编辑 DeepSeek')
  assert.equal(await page.getByLabel('模型 ID').inputValue(), 'sample-v2')
  assert.equal(await page.locator('.key-field input').inputValue(), '')
  await page.getByLabel('接口地址').fill('https://example.org/v1')
  assert.equal(await page.getByRole('button', { name: '保存并启用' }).isDisabled(), true)
  await tap('返回')
  await page.locator('.channel-row').first().locator('button').first().click()
  await tap('编辑 DeepSeek')
  await tap('移除渠道')
  await tap('再次点击确认移除')
  await tap('返回')
  await page.keyboard.press('Escape')
  await tap('我')
  await label('版本更新')
  await tap('下载更新')
  await tap('安装更新')
  await page.getByText(/请允许 onemail/).waitFor()
  await page.getByRole('switch', { name: '自动检查更新' }).click()
  const log = await page.evaluate(() => window.log)
  assert.ok(log.find((x) => x.op === 'add' && x.imap === 'imap.exmail.qq.com' && x.smtpPort === '465'))
  assert.ok(
    log.find((x) => x.op === 'model' && x.model === 'sample-v2' && x.limit === 4096 && x.temperature === 0),
  )
  assert.ok(log.find((x) => x.op === 'help' && x.page === 'gmail'))
  assert.ok(log.find((x) => x.op === 'updateInstall' && x.code === 7))
  assert.equal(await page.evaluate(() => localStorage.getItem('auto-update')), 'false')
  assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage).includes('test-model-key'))))
  assert.deepEqual(errors, [])
  await page.close()
  console.log(
    'PASS provider detection, enterprise logos, mail editing, model discovery and activation, update flow',
  )
}
