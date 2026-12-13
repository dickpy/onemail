const path = require('node:path')
const { chromium } = require('playwright-core')

async function main() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333')
  const pages = browser.contexts().flatMap((context) => context.pages())
  const page = pages.find((item) => item.url().includes('index.html')) || pages[0]
  if (!page) throw new Error('no renderer page')

  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  if (await page.$('.modal.wide')) {
    await page.click('.modal-foot .btn.primary')
    await page.waitForTimeout(500)
  }
  await page.click('.message-row', { button: 'right' })
  await page.waitForSelector('.context-menu', { timeout: 5000 })
  const state = await page.evaluate(() => ({
    text: document.querySelector('.context-menu')?.textContent,
    items: [...document.querySelectorAll('.context-menu .context-item')].map((node) => node.textContent)
  }))
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'category-menu-live.png') })
  console.log(JSON.stringify(state, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
