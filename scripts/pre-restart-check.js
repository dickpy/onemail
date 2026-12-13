const { chromium } = require('playwright-core')

async function main() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9224')
  const pages = browser.contexts().flatMap((context) => context.pages())
  const page = pages.find((item) => item.url().includes('index.html')) || pages[0]
  if (!page) throw new Error('no renderer page')
  const state = await page.evaluate(() => ({
    version: window.onemail?.appVersion,
    composer: Boolean(document.querySelector('.modal.composer')),
    lock: Boolean(document.querySelector('.lock-screen')),
    agentButton: Boolean(document.querySelector('button[title="onemail AI"]')),
    accounts: document.querySelectorAll('.account-strip-tabs button').length
  }))
  await page.waitForTimeout(4500)
  console.log(JSON.stringify(state, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
