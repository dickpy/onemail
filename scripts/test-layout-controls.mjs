import { chromium } from 'playwright-core'

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
const page = browser.contexts().flatMap((context) => context.pages())[0]
await page.waitForTimeout(500)

await page.locator('.category-tab').filter({ hasText: '动态' }).click()
await page.waitForTimeout(400)
console.log('DYNAMIC_ROWS', await page.locator('.message-row').count())
await page.locator('.category-tab').filter({ hasText: '主要' }).click()
await page.waitForTimeout(400)
console.log('MAIN_ROWS', await page.locator('.message-row').count())

await page.locator('button[title="更多"]').first().click()
await page.waitForTimeout(300)
console.log('MENU_ITEMS', await page.locator('.toolbar-menu button').allTextContents())
await page.keyboard.press('Escape')

await page.locator('.message-row').first().click()
await page.waitForTimeout(400)
console.log('QUICK_REPLY', await page.locator('.quick-reply-bar input').count())

await browser.close()
