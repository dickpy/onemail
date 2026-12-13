import { chromium } from 'playwright-core'

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
const page = browser.contexts().flatMap((context) => context.pages())[0]
await page.waitForTimeout(500)
await page.locator('.message-row').first().click()
await page.waitForTimeout(600)
await page.locator('.quick-reply-bar input').fill('Thanks, I will check page 4.')
await page.locator('.quick-reply-bar input').press('Enter')
await page.waitForTimeout(800)
const composer = page.locator('.composer')
console.log('COMPOSER', await composer.count())
console.log((await composer.innerText()).slice(0, 700))
await page.locator('.composer-head button[title="关闭"]').click()
await browser.close()
