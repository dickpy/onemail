import { chromium } from 'playwright-core'

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
const page = browser.contexts().flatMap((context) => context.pages())[0]
await page.waitForTimeout(1200)

await page.getByText('演示账户', { exact: true }).first().click()
await page.waitForTimeout(900)
await page.screenshot({ path: 'E:/逆向/onemail-codex/analysis/onemail-demo-list.png' })
console.log('LIST\n' + (await page.locator('body').innerText()).slice(0, 1800))

const first = page.locator('.message-row').first()
if (await first.count()) {
  await first.click()
  await page.waitForTimeout(900)
  await page.screenshot({ path: 'E:/逆向/onemail-codex/analysis/onemail-demo-reader.png' })
  console.log('READER\n' + (await page.locator('.reader-pane').innerText()).slice(0, 1600))
}

await browser.close()
