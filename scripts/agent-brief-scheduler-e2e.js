const { chromium } = require('playwright-core')

async function main() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333')
  const pages = browser.contexts().flatMap((context) => context.pages())
  const page = pages.find((item) => item.url().includes('index.html')) || pages[0]
  if (!page) throw new Error('no renderer page')

  await page.waitForTimeout(1200)
  await page.evaluate(() => {
    const buttons = document.querySelectorAll('.rail-button')
    const calendar = buttons[1]
    if (calendar instanceof HTMLElement) calendar.click()
  })
  await page.waitForTimeout(600)

  const configured = await page.evaluate(async () => {
    const snapshot = await window.onemail.getSnapshot()
    const demo = snapshot.accounts.find((account) => account.id === 'demo-account')
    if (demo && !demo.enabled) await window.onemail.updateAccount({ ...demo, enabled: true })
    const now = new Date(Date.now() - 2 * 60 * 1000)
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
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
        draftModel: 'mock-model',
        dailyBrief: { enabled: true, time }
      }
    })
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    return { time, date, view: document.querySelector('.workspace')?.className }
  })

  await page.waitForTimeout(25000)
  console.log(JSON.stringify(configured, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
