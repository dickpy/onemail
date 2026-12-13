import { chromium } from 'playwright-core'

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
const page = browser.contexts().flatMap((context) => context.pages())[0]
await page.waitForTimeout(1000)
if (await page.getByText('演示账户', { exact: true }).count()) {
  await page.getByText('演示账户', { exact: true }).first().click()
  await page.waitForTimeout(700)
}
await page.screenshot({ path: 'E:/逆向/onemail-codex/analysis/onemail-layout-v2.png' })
console.log((await page.locator('body').innerText()).slice(0, 900))
await browser.close()
