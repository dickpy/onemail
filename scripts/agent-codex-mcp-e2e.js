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

  const configured = await page.evaluate(async () => {
    const snapshot = await window.onemail.getSnapshot()
    const demo = snapshot.accounts.find((account) => account.id === 'demo-account')
    if (demo && !demo.enabled) await window.onemail.updateAccount({ ...demo, enabled: true })
    const settings = await window.onemail.getSettings()
    await window.onemail.saveSettings({
      ...settings,
      mcp: { ...settings.mcp, enabled: true, port: 8775 },
      ai: {
        ...settings.ai,
        allowMailContent: true,
        channels: settings.ai.channels.length
          ? settings.ai.channels
          : [{ id: 'mock', name: 'Mock', baseUrl: 'http://127.0.0.1:9543/v1', apiKey: 'mock', models: ['mock-model'] }],
        activeChannelId: settings.ai.activeChannelId || 'mock',
        model: settings.ai.model || 'mock-model',
        dailyBrief: { enabled: false, time: '08:30' }
      }
    })
    const started = await window.onemail.startMCP()
    const status = await window.onemail.mcpStatus()
    return { started, status }
  })
  await page.reload()
  await page.waitForTimeout(2200)

  const button = await page.$('button[title="onemail AI"]')
  if (!button) throw new Error('AI button not found')
  await button.click()
  await page.waitForTimeout(500)
  await page.selectOption('.agent-engine', 'codex')
  await page.fill('.agent-input textarea', 'Use the onemail MCP tool list_accounts, then answer with the email address of the first account. Do not guess.')
  await page.press('.agent-input textarea', 'Enter')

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
    if (state.error || (!state.busy && answer.trim())) break
  }
  const state = await page.evaluate(() => ({
    engine: document.querySelector('.agent-engine')?.value,
    usage: document.querySelector('.agent-foot')?.textContent,
    mcp: [...document.querySelectorAll('.agent-ref')].map((node) => node.textContent),
    errors: [...document.querySelectorAll('.agent-error')].map((node) => node.textContent)
  }))
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'agent-codex-mcp.png') })
  console.log(JSON.stringify({ configured, answer, state, errors }, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
