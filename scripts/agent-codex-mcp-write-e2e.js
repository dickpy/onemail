const path = require('node:path')
const { chromium } = require('playwright-core')

async function main() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333')
  const pages = browser.contexts().flatMap((context) => context.pages())
  const page = pages.find((item) => item.url().includes('index.html')) || pages[0]
  if (!page) throw new Error('no renderer page')

  const errors = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(String(error)))

  await page.reload()
  await page.waitForTimeout(2200)
  const button = await page.$('button[title="onemail AI"]')
  if (!button) throw new Error('AI button not found')
  await button.click()
  await page.waitForTimeout(400)
  await page.selectOption('.agent-engine', 'codex')
  await page.fill('.agent-input textarea', 'Use the onemail tools. First call list_mail with limit 1. Then call pin_mail on the first message id with pinned true. Tell me the final result.')
  await page.press('.agent-input textarea', 'Enter')

  let modalSeen = false
  for (let attempt = 0; attempt < 120; attempt += 1) {
    await page.waitForTimeout(250)
    const modal = await page.$('.modal')
    if (modal) {
      const text = await modal.textContent()
      if (text?.includes('置顶')) {
        modalSeen = true
        await page.click('.modal-foot .btn.primary')
        break
      }
    }
  }

  let answer = ''
  for (let attempt = 0; attempt < 240; attempt += 1) {
    await page.waitForTimeout(500)
    const state = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('.agent-msg.assistant')]
      return {
        answer: nodes.length ? nodes[nodes.length - 1].textContent ?? '' : '',
        busy: Boolean(document.querySelector('.agent-send.stop')),
        error: document.querySelector('.agent-error')?.textContent ?? ''
      }
    })
    answer = state.answer
    if (state.error || (!state.busy && /置顶|pinned/i.test(answer))) break
  }
  const state = await page.evaluate(() => ({
    usage: document.querySelector('.agent-foot')?.textContent,
    errors: [...document.querySelectorAll('.agent-error')].map((node) => node.textContent)
  }))
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'agent-codex-mcp-write.png') })
  console.log(JSON.stringify({ modalSeen, answer, state, errors }, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
