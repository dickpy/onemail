import { chromium } from 'playwright-core'

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
const page = browser.contexts().flatMap((context) => context.pages())[0]

const result = await page.evaluate(async () => {
  const info = await window.onemail.lanSyncInfo()
  const join = await window.onemail.lanSyncJoin(info.link)
  await new Promise((resolve) => setTimeout(resolve, 700))
  const push = await window.onemail.lanSyncPush()
  const pull = await window.onemail.lanSyncPull()
  return { info, join, push, pull }
})

console.log(JSON.stringify(result, null, 2))
await browser.close()
