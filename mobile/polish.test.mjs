import assert from 'node:assert/strict'
import { preview } from 'vite'
import { fileURLToPath } from 'node:url'

async function testLoading(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  page.setDefaultTimeout(6500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.goto(base)
    await page.locator('.onboard-mail').waitFor()
    await page.addInitScript(() => {
      const now = Date.now()
      const mails = [
        {
          id: '11-1',
          name: '林知夏',
          email: 'lin@example.org',
          subject: '夏季拍摄安排',
          date: now - 60000,
          unread: true,
          star: false,
          files: [],
        },
        {
          id: '11-2',
          name: '设计组',
          email: 'design@example.org',
          subject: '品牌手册第二版',
          date: now - 120000,
          unread: false,
          star: true,
          files: [],
        },
      ]
      window.mailList = mails
      window.polish = { autoSync: false, syncSeq: 0, readSeq: 0 }
      window.Onemail = {
        request(seq, op, raw) {
          const args = raw ? JSON.parse(raw) : {}
          if (op === 'settings')
            return queueMicrotask(() =>
              window.onNativeResult(seq, { value: { accounts: ['polish@example.org'], model: '' } }),
            )
          if (op === 'draftRead') return queueMicrotask(() => window.onNativeResult(seq, { value: {} }))
          if (op === 'sync') {
            if (window.polish.autoSync)
              return queueMicrotask(() => window.onNativeResult(seq, { value: { list: mails, cursor: '' } }))
            window.polish.cursor = args.cursor
            window.polish.syncSeq = seq
            return
          }
          if (op === 'read') {
            window.polish.readSeq = seq
            return
          }
          if (op === 'prefetch' || op === 'overview')
            return queueMicrotask(() =>
              window.onNativeResult(seq, { value: op === 'overview' ? { list: [], cursor: '' } : {} }),
            )
          return queueMicrotask(() => window.onNativeResult(seq, { value: true }))
        },
      }
    })
    await page.reload()

    // First page is in flight: keep the layout calm and show a list skeleton.
    await page.locator('.mail-skeleton').waitFor()
    await page.waitForFunction(() => !!document.querySelector('.sync-progress.on'))
    assert.equal(await page.locator('.regular').getAttribute('aria-busy'), 'true')
    await page.evaluate(() =>
      window.onNativeResult(window.polish.syncSeq, { value: { list: window.mailList, cursor: '' } }),
    )
    await page.locator('.letter').first().waitFor()
    assert.equal(await page.locator('.mail-skeleton').count(), 0)

    // Opening a mail shows the real header at once with a body skeleton.
    await page.locator('.letter-body').first().click()
    await page.getByText('邮件详情').waitFor()
    assert.equal(await page.locator('.reader h2').innerText(), '夏季拍摄安排')
    await page.locator('.body-state').waitFor()
    assert.match(await page.locator('.body-state').innerText(), /正在读取正文/)
    assert.equal(await page.locator('.loading-dot').evaluate((el) => getComputedStyle(el).flexGrow), '0')
    const reply = page.locator('.reader-tools').getByRole('button', { name: '回复', exact: true })
    assert.equal(await reply.isDisabled(), true)
    await page.evaluate(() =>
      window.onNativeResult(window.polish.readSeq, {
        value: {
          html: '<p>这是加载完成的<strong>正文</strong>。</p>',
          body: '这是加载完成的正文。',
          files: [],
        },
      }),
    )
    await page.locator('.reading .body').getByText('这是加载完成的').waitFor()
    assert.equal(await reply.isDisabled(), false)

    // A running refresh no longer locks a cached mail.
    await page.locator('.reader button[aria-label="返回"]').click()
    await page.locator('.filters button').filter({ hasText: '全部' }).waitFor()
    await page.getByRole('button', { name: '刷新' }).click()
    await page.waitForFunction(() => !!document.querySelector('.sync-progress.on'))
    await page.locator('.letter-body').first().click()
    await page.locator('.reading .body').getByText('这是加载完成的').waitFor()
    assert.equal(await page.locator('.regular').getAttribute('aria-busy'), 'true')
    await page.evaluate(() =>
      window.onNativeResult(window.polish.syncSeq, { value: { list: window.mailList, cursor: '' } }),
    )
    await page.waitForFunction(() => document.querySelector('.regular')?.getAttribute('aria-busy') !== 'true')
    assert.equal(await page.locator('.reading .body').getByText('这是加载完成的').isVisible(), true)
    await page.getByRole('button', { name: '返回', exact: true }).click()
    await page.getByRole('button', { name: '刷新' }).click()
    await page.waitForFunction(() => document.querySelector('.sync-progress.on'))
    await page.evaluate(() =>
      window.onNativeResult(window.polish.syncSeq, {
        value: { list: window.mailList, cursor: 'older-page' },
      }),
    )
    await page.waitForFunction(() => window.polish.cursor === 'older-page')
    await page.evaluate(() => window.onNativeResult(window.polish.syncSeq, { error: '网络暂不可用' }))
    await page.locator('.sync-retry').click()
    await page.waitForFunction(() => !document.querySelector('.sync-retry'))
    assert.equal(await page.evaluate(() => window.polish.cursor), 'older-page')
    await page.evaluate(() => window.onNativeResult(window.polish.syncSeq, { error: 'offline' }))
    await page.locator('.sync-retry').waitFor()
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await page.waitForFunction(() => !document.querySelector('.sync-retry'))
    assert.equal(await page.evaluate(() => window.polish.cursor), 'older-page')
    await page.evaluate(() =>
      window.onNativeResult(window.polish.syncSeq, { value: { list: [], cursor: '' } }),
    )
    assert.deepEqual(errors, [])
  } finally {
    await page.close()
  }
}

async function testAssistant(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  page.setDefaultTimeout(6500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await page.goto(base)
    await page.locator('.onboard-mail').waitFor()
    await page.addInitScript(() => {
      const now = Date.now()
      const mails = [
        {
          id: '21-1',
          name: '林知夏',
          email: 'lin@example.org',
          subject: '来信内容',
          date: now - 60000,
          unread: false,
          star: false,
          files: [],
          body: '来信内容',
          html: '<p>来信内容</p>',
        },
      ]
      window.ai = { mode: 'error', calls: [], finish: null }
      window.Onemail = {
        request(seq, op, raw) {
          const args = raw ? JSON.parse(raw) : {}
          if (op === 'settings')
            return queueMicrotask(() =>
              window.onNativeResult(seq, {
                value: {
                  accounts: ['ai@example.org'],
                  model: 'qa-model',
                  active: 'a',
                  channels: [{ id: 'a', name: 'Test', model: 'qa-model', base: 'https://api.example/v1' }],
                },
              }),
            )
          if (op === 'draftRead') return queueMicrotask(() => window.onNativeResult(seq, { value: {} }))
          if (op === 'sync')
            return queueMicrotask(() => window.onNativeResult(seq, { value: { list: mails, cursor: '' } }))
          if (op === 'prefetch') return queueMicrotask(() => window.onNativeResult(seq, { value: {} }))
          if (op === 'overview')
            return queueMicrotask(() => window.onNativeResult(seq, { value: { list: [], cursor: '' } }))
          if (op === 'ask') {
            window.ai.calls.push(args)
            if (window.ai.mode === 'error')
              return setTimeout(
                () => window.onNativeResult(seq, { error: '模型请求失败，请重试 · HTTP 500' }),
                25,
              )
            if (window.ai.mode === 'stream') {
              setTimeout(() => window.onModelDelta(seq, '这是一段'), 10)
              setTimeout(() => window.onModelDelta(seq, '流式回复'), 20)
              window.ai.finish = () => window.onNativeResult(seq, { value: '这是一段流式回复' })
              return
            }
            setTimeout(() => window.onNativeResult(seq, { value: '**已找到相关邮件**' }), 30)
            return
          }
          return queueMicrotask(() => window.onNativeResult(seq, { value: true }))
        },
      }
    })
    await page.reload()
    await page.locator('.letter').first().waitFor()
    await page.locator('.pet').click()
    const input = page.getByLabel('对话', { exact: true })
    await input.fill('帮我整理邮件')
    await page.getByLabel('提问', { exact: true }).click()

    // Failures stay in the thread with an inline retry instead of wiping the conversation.
    await page.locator('.answer-failed').waitFor()
    assert.match(await page.locator('.answer-failed').innerText(), /模型请求失败/)
    assert.equal(await page.locator('.messages .user').count(), 1)
    assert.match(await page.locator('.messages .user').innerText(), /帮我整理邮件/)
    assert.equal(await page.evaluate(() => window.ai.calls.length), 1)
    await page.evaluate(() => {
      window.ai.mode = 'ok'
    })
    await page.getByRole('button', { name: '重试' }).click()
    await page
      .locator('.messages .assistant .answer strong')
      .getByText(/已找到相关邮件/)
      .waitFor()
    assert.equal(await page.locator('.messages .user').count(), 1)
    assert.equal(await page.evaluate(() => window.ai.calls.length), 2)

    // Retrieval scope affects the next question, not the conversation already on screen.
    const turns = await page.locator('.messages .user, .messages .assistant').count()
    await page.getByLabel('助手检索范围').selectOption('none')
    assert.equal(await page.locator('.messages .user, .messages .assistant').count(), turns)

    // Stopping a stream keeps what has already arrived and frees the composer.
    await page.evaluate(() => {
      window.ai.mode = 'stream'
    })
    await input.fill('再帮我整理')
    await page.getByLabel('提问', { exact: true }).click()
    await page
      .locator('.answer.streaming')
      .getByText(/流式回复/)
      .waitFor()
    await page.getByLabel('停止生成', { exact: true }).click()
    await page.getByText('已停止生成').waitFor()
    assert.match(await page.locator('.answer.unfinished .plain-answer').innerText(), /这是一段流式回复/)
    assert.equal(await page.locator('.answer.streaming').count(), 0)
    await page.getByLabel('提问', { exact: true }).waitFor()
    assert.equal(await page.locator('.messages .user').count(), 2)
    assert.deepEqual(errors, [])
  } finally {
    await page.close()
  }
}

export async function testPolish(browser) {
  const root = fileURLToPath(new URL('./', import.meta.url))
  const server = await preview({
    root,
    build: { outDir: 'out/web' },
    preview: { port: 0, host: '127.0.0.1' },
  })
  try {
    const base = server.resolvedUrls.local[0]
    await testLoading(browser, base)
    await testAssistant(browser, base)
    console.log('PASS: non-blocking sync, skeletons, stream stop and inline retry')
  } finally {
    await server.close()
  }
}
