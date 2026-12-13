import { chromium } from 'playwright-core'

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
const page = browser.contexts().flatMap((context) => context.pages())[0]
await page.waitForTimeout(800)

await page.locator('button[title="设置"]').click()
await page.waitForTimeout(300)
await page.locator('.settings-nav button').filter({ hasText: '通用' }).click()
await page.waitForTimeout(300)
await page.locator('.switch-row').filter({ hasText: '应用锁' }).locator('.switch').click()
await page.waitForTimeout(300)
console.log('PIN DIALOG:', await page.locator('.mini-modal h3').innerText())
await page.screenshot({ path: 'E:/逆向/onemail-codex/analysis/onemail-pin-dialog.png' })
await page.locator('.mini-modal').getByText('取消', { exact: true }).click()
await page.locator('.modal-foot').getByText('完成', { exact: true }).click()

await page.getByText('新建邮件', { exact: true }).first().click()
await page.waitForTimeout(500)
await page.locator('button[title="链接"]').click()
await page.waitForTimeout(300)
console.log('LINK DIALOG:', await page.locator('.mini-modal h3').innerText())
await page.screenshot({ path: 'E:/逆向/onemail-codex/analysis/onemail-link-dialog.png' })
await page.locator('.mini-modal').getByText('取消', { exact: true }).click()
await page.locator('.composer-head button[title="关闭"]').click().catch(async () => {
  await page.locator('.composer-head .icon-button').last().click()
})

await browser.close()
