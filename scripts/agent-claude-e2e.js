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

  await page.evaluate(async () => {
    const settings = await window.onemail.getSettings()
    await window.onemail.saveSettings({
      ...settings,
      ai: {
        ...settings.ai,
        allowMailContent: true,
        channels: settings.ai.channels.length
          ? settings.ai.channels
          : [{ id: 'mock', name: 'Mock', baseUrl: 'http://127.0.0.1:9543/v1', apiKey: 'mock', models: ['mock-model'] }],
        activeChannelId: settings.ai.activeChannelId || 'mock',
        model: settings.ai.model || 'mock-model'
      }
    })
    localStorage.removeItem('onemail-agent-session')
  })
  await page.reload()
  await page.waitForTimeout(2200)

  const button = await page.$('button[title="onemail AI"]')
  if (!button) throw new Error('AI button not found')
  await button.click()
  await page.waitForTimeout(400)
  await page.selectOption('.agent-engine', 'claude')
  await page.fill('.agent-input textarea', 'Reply with exactly: OK')
  await page.press('.agent-input textarea', 'Enter')

  let answer = ''
  for (let attempt = 0; attempt < 80; attempt += 1) {
    await page.waitForTimeout(250)
    const state = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('.agent-msg.assistant')]
      return {
        answer: nodes.length ? nodes[nodes.length - 1].textContent ?? '' : '',
        busy: Boolean(document.querySelector('.agent-send.stop')),
        error: document.querySelector('.agent-error')?.textContent ?? ''
      }
    })
    answer = state.answer
    if (state.error || (!state.busy && answer.trim())) break
  }

  const state = await page.evaluate(() => ({
    engine: document.querySelector('.agent-engine')?.value,
    usage: document.querySelector('.agent-foot')?.textContent,
    errors: [...document.querySelectorAll('.agent-error')].map((node) => node.textContent),
    busy: Boolean(document.querySelector('.agent-send.stop'))
  }))
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'agent-claude.png') })
  console.log(JSON.stringify({ answer, state, errors }, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
