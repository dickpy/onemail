const path = require('node:path')
const { chromium } = require('playwright-core')

async function main() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9224')
  const pages = browser.contexts().flatMap((context) => context.pages())
  const page = pages.find((item) => item.url().includes('index.html')) || pages[0]
  if (!page) throw new Error('no renderer page')

  await page.waitForTimeout(1200)
  const api = await page.evaluate(() => {
    const names = ['agentStart', 'agentCancel', 'agentHistory', 'agentSessions', 'suggestReplies', 'getDailyBrief', 'classifyMail', 'setMessageCategory']
    return Object.fromEntries(names.map((name) => [name, typeof window.onemail?.[name]]))
  })
  const before = await page.evaluate(() => ({
    locked: Boolean(document.querySelector('.lock-screen')),
    agentButton: Boolean(document.querySelector('button[title="onemail AI"]')),
    accounts: document.querySelectorAll('.account-strip-tabs button').length
  }))

  if (!before.locked && before.agentButton) {
    await page.click('button[title="onemail AI"]')
    await page.waitForTimeout(600)
  }
  const panel = await page.evaluate(() => ({
    open: Boolean(document.querySelector('.agent-panel')),
    engines: [...document.querySelectorAll('.agent-engine option')].map((node) => node.textContent),
    historyButton: Boolean(document.querySelector('button[title="历史会话"]')),
    mcp: [...document.querySelectorAll('.agent-ref')].map((node) => node.textContent)
  }))
  if (panel.open) {
    const node = await page.$('.agent-panel')
    await node.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'restart-verified.png') })
  }
  console.log(JSON.stringify({ api, before, panel }, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
