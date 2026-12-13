import { chromium } from 'playwright-core'

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
const contexts = browser.contexts()
const pages = contexts.flatMap((context) => context.pages())
console.log('pages', pages.map((page) => page.url()))
const page = pages.find((item) => item.url().includes('index.html') || item.url().startsWith('file:')) ?? pages[0]
if (!page) throw new Error('No Electron page')

page.on('console', (message) => console.log('console:', message.type(), message.text()))
page.on('pageerror', (error) => console.log('pageerror:', error.message))

await page.screenshot({ path: '..\\analysis\\ui-current.png' })
console.log('title', await page.title())
console.log('text', (await page.locator('body').innerText()).slice(0, 1200))

if (process.argv[2] === 'main') {
  const back = page.getByRole('button', { name: /返回/ }).first()
  if (await back.count()) {
    await back.click()
    await page.waitForTimeout(800)
  }
  await page.screenshot({ path: '..\\analysis\\ui-main.png' })
  console.log('main text', (await page.locator('body').innerText()).slice(0, 1600))
}

await browser.close()
