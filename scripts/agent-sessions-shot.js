const path = require('node:path')
const { chromium } = require('playwright-core')

async function main() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333')
  const pages = browser.contexts().flatMap((context) => context.pages())
  const page = pages.find((item) => item.url().includes('index.html')) || pages[0]
  await page.click('button[title="历史会话"]')
  await page.waitForSelector('.agent-sessions', { timeout: 5000 })
  await page.waitForTimeout(300)
  const panel = await page.$('.agent-panel')
  await panel.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'agent-sessions.png') })
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
