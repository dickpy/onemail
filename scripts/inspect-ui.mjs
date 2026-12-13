import { chromium } from 'playwright-core'

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
const page = browser.contexts().flatMap((context) => context.pages())[0]

await page.locator('button[title="设置"]').click()
await page.waitForTimeout(400)
await page.locator('.settings-nav button').filter({ hasText: '同步' }).click()
await page.waitForTimeout(500)
await page.screenshot({ path: 'E:/逆向/onemail-codex/analysis/onemail-sync-settings.png' })
console.log((await page.locator('.settings-content').innerText()).slice(0, 2200))

await browser.close()
