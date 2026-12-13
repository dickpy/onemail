const path = require('node:path')
const { chromium } = require('playwright-core')

async function main() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333')
  const pages = browser.contexts().flatMap((context) => context.pages())
  const page = pages.find((item) => item.url().includes('index.html')) || pages[0]
  if (!page) throw new Error('no renderer page')

  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
  await page.keyboard.press('Control+,')
  await page.waitForSelector('.modal.wide', { timeout: 5000 })
  await page.locator('.settings-nav button', { hasText: 'AI' }).first().click()
  await page.waitForTimeout(500)
  await page.getByText('智能分类').first().scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'settings-ai-live.png') })
  const text = await page.evaluate(() => document.querySelector('.modal.wide')?.textContent?.includes('每日简报'))
  console.log(JSON.stringify({ hasDailyBrief: text }, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
