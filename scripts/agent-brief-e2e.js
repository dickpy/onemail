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
  await page.waitForSelector('.daily-brief', { timeout: 10000 })

  let text = ''
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await page.waitForTimeout(250)
    text = await page.evaluate(() => document.querySelector('.daily-brief .db-text')?.textContent ?? '')
    if (text) break
  }
  const state = await page.evaluate(() => ({
    meta: document.querySelector('.daily-brief .db-meta')?.textContent,
    foot: document.querySelector('.daily-brief .db-foot')?.textContent,
    error: document.querySelector('.daily-brief .db-error')?.textContent
  }))
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'daily-brief-live.png') })
  console.log(JSON.stringify({ text, state, errors }, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
