const path = require('node:path')
const { chromium } = require('playwright-core')

async function main() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333')
  const pages = browser.contexts().flatMap((context) => context.pages())
  const page = pages.find((item) => item.url().includes('index.html')) || pages[0]
  if (!page) throw new Error('no renderer page')

  await page.reload()
  await page.waitForTimeout(2200)
  await page.click('button[title="onemail AI"]')
  await page.waitForTimeout(400)
  await page.click('button[title="新会话"]')
  await page.waitForTimeout(300)
  await page.selectOption('.agent-engine', 'codex')
  await page.fill('.agent-input textarea', 'Use the onemail MCP tool list_accounts. List the account emails. Do not guess.')
  await page.press('.agent-input textarea', 'Enter')

  for (let attempt = 0; attempt < 240; attempt += 1) {
    await page.waitForTimeout(500)
    const state = await page.evaluate(() => ({
      busy: Boolean(document.querySelector('.agent-send.stop')),
      answer: [...document.querySelectorAll('.agent-msg.assistant')].at(-1)?.textContent ?? '',
      error: document.querySelector('.agent-error')?.textContent ?? ''
    }))
    if (state.error || (!state.busy && state.answer.trim())) break
  }
  const panel = await page.$('.agent-panel')
  await panel.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'agent-codex-mcp-panel.png') })
  const text = await page.evaluate(() => document.querySelector('.agent-panel')?.textContent)
  console.log(text?.slice(0, 600))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
