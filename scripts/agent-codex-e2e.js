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
  await page.waitForTimeout(2000)
  const button = await page.$('button[title="onemail AI"]')
  if (!button) throw new Error('AI button not found')
  await button.click()
  await page.waitForTimeout(400)
  await page.selectOption('.agent-engine', 'codex')
  await page.fill('.agent-input textarea', 'Reply with exactly: OK')
  await page.press('.agent-input textarea', 'Enter')

  let answer = ''
  for (let attempt = 0; attempt < 120; attempt += 1) {
    await page.waitForTimeout(500)
    answer = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('.agent-msg.assistant')]
      return nodes.length ? nodes[nodes.length - 1].textContent ?? '' : ''
    })
    const state = await page.evaluate(() => ({
      busy: Boolean(document.querySelector('.agent-send.stop')),
      error: document.querySelector('.agent-error')?.textContent ?? ''
    }))
    if (state.error) break
    if (!state.busy && answer.trim()) break
  }

  const state = await page.evaluate(() => ({
    engine: document.querySelector('.agent-engine')?.value,
    usage: document.querySelector('.agent-foot')?.textContent,
    busy: Boolean(document.querySelector('.agent-send.stop')),
    errors: [...document.querySelectorAll('.agent-error')].map((node) => node.textContent)
  }))
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'agent-codex.png') })
  console.log(JSON.stringify({ answer, state, errors }, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
