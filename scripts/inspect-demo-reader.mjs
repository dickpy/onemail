import { chromium } from 'playwright-core'

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
const page = browser.contexts().flatMap((context) => context.pages())[0]
await page.waitForTimeout(800)

if (await page.getByText('返回', { exact: true }).count()) {
  await page.getByText('返回', { exact: true }).click()
  await page.waitForTimeout(700)
}

await page.getByText('演示账户', { exact: true }).first().click()
await page.waitForTimeout(700)
await page.locator('.message-row').first().click()
await page.waitForTimeout(800)
const reader = await page.locator('.reader-pane').innerText()
console.log(reader.slice(0, 1600))
console.log('RAW_IMG_TEXT', reader.includes('width="1"'))
await page.screenshot({ path: 'E:/逆向/onemail-codex/analysis/onemail-demo-reader2.png' })

await browser.close()
