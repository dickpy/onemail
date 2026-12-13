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
  await page.fill('.agent-input textarea', '把最新一封邮件置顶。')
  await page.press('.agent-input textarea', 'Enter')

  let modalSeen = false
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await page.waitForTimeout(250)
    const modal = await page.$('.modal')
    if (modal) {
      modalSeen = true
      const text = await modal.textContent()
      if (text?.includes('置顶')) {
        await page.click('.modal-foot .btn.primary')
        break
      }
    }
  }

  let answer = ''
  for (let attempt = 0; attempt < 80; attempt += 1) {
    await page.waitForTimeout(250)
    const state = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('.agent-msg.assistant')]
      return {
        answer: nodes.length ? nodes[nodes.length - 1].textContent ?? '' : '',
        busy: Boolean(document.querySelector('.agent-send.stop'))
      }
    })
    answer = state.answer
    if (!state.busy && answer.includes('置顶')) break
  }

  const state = await page.evaluate(() => ({
    tools: [...document.querySelectorAll('.agent-tool')].map((node) => ({
      name: node.querySelector('.agent-tool-name')?.textContent,
      result: node.querySelector('.agent-tool-result')?.textContent,
      ok: node.className.includes('ok'),
      fail: node.className.includes('fail')
    })),
    usage: document.querySelector('.agent-foot')?.textContent,
    errors: [...document.querySelectorAll('.agent-error')].map((node) => node.textContent)
  }))
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'agent-approval.png') })
  console.log(JSON.stringify({ modalSeen, answer, state, errors }, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
