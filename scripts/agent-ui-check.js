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

  await page.waitForTimeout(1200)
  const before = await page.evaluate(() => ({
    title: document.title,
    locked: Boolean(document.querySelector('.lock-screen')),
    api: Object.keys(window.onemail ?? {}).filter((key) => key.startsWith('agent'))
  }))

  const button = await page.$('button[title="onemail AI"]')
  if (button) {
    await button.click()
    await page.waitForTimeout(900)
  }

  const panel = await page.$('.agent-panel')
  const after = await page.evaluate(() => ({
    panel: Boolean(document.querySelector('.agent-panel')),
    engine: document.querySelector('.agent-engine')?.value ?? null,
    chips: [...document.querySelectorAll('.agent-suggest button')].map((node) => node.textContent),
    greeting: document.querySelector('.agent-note')?.textContent ?? null,
    width: document.querySelector('.workspace')?.getBoundingClientRect().width ?? null
  }))

  if (panel) {
    await panel.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'agent-panel-live.png') })
  }
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'agent-window-live.png') })

  console.log(JSON.stringify({ before, after, errors }, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
