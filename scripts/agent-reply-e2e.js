const path = require('node:path')
const { chromium } = require('playwright-core')

async function main() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333')
  const pages = browser.contexts().flatMap((context) => context.pages())
  const page = pages.find((item) => item.url().includes('index.html')) || pages[0]
  if (!page) throw new Error('no renderer page')

  const errors = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(String(error)))

  await page.evaluate(async () => {
    const snapshot = await window.onemail.getSnapshot()
    const demo = snapshot.accounts.find((account) => account.id === 'demo-account')
    if (demo && !demo.enabled) await window.onemail.updateAccount({ ...demo, enabled: true })
    const settings = await window.onemail.getSettings()
    await window.onemail.saveSettings({
      ...settings,
      ai: {
        ...settings.ai,
        allowMailContent: true,
        temperature: 0,
        channels: [{
          id: 'mock',
          name: 'Mock',
          baseUrl: 'http://127.0.0.1:9543/v1',
          apiKey: 'mock',
          models: ['mock-model']
        }],
        activeChannelId: 'mock',
        model: 'mock-model',
        summaryModel: 'mock-model',
        draftModel: 'mock-model'
      }
    })
  })
  await page.reload()
  await page.waitForTimeout(2500)

  const row = await page.$('.message-row')
  if (!row) throw new Error('no message row')
  await row.click()
  await page.waitForTimeout(800)

  const sparkles = await page.$('.quick-reply-mark')
  if (!sparkles) throw new Error('no quick reply button')
  await sparkles.click()

  await page.waitForSelector('.reply-candidate', { timeout: 15000 })
  const candidates = await page.$$eval('.reply-candidate', (nodes) => nodes.map((node) => ({
    label: node.querySelector('.reply-candidate-head b')?.textContent,
    description: node.querySelector('.reply-candidate-head em')?.textContent,
    text: node.querySelector('.reply-candidate-text')?.textContent
  })))
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'reply-candidates-live.png') })

  const buttons = await page.$$('.reply-candidate')
  await buttons[1].click()
  await page.waitForSelector('.modal.composer', { timeout: 5000 })
  await page.waitForTimeout(400)

  const aiBar = await page.$$eval('.composer-ai-bar button', (nodes) => nodes.map((node) => node.textContent))
  await page.click('.composer-check-btn')
  await page.waitForTimeout(200)
  const checks = await page.$$eval('.send-check', (nodes) => nodes.map((node) => ({
    text: node.textContent,
    warn: node.className.includes('warn')
  })))
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'composer-ai-live.png') })
  await page.click('.send-wrap .btn.primary')
  await page.waitForTimeout(200)
  const sendLabel = await page.$eval('.send-wrap .btn.primary', (node) => node.textContent?.trim())

  await page.evaluate(() => {
    const editor = document.querySelector('.composer-editor')
    if (!editor) return
    const range = document.createRange()
    range.selectNodeContents(editor)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  })
  const rewrite = page.locator('.composer-ai-bar button', { hasText: '改写' }).first()
  await rewrite.click()
  await page.waitForTimeout(1200)
  const rewritten = await page.$eval('.composer-editor', (node) => node.textContent)

  console.log(JSON.stringify({ candidates, aiBar, checks, sendLabel, rewritten, errors }, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
