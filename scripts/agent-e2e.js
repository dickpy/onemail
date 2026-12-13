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
    if (demo && !demo.enabled) {
      await window.onemail.updateAccount({ ...demo, enabled: true })
    }
    const settings = await window.onemail.getSettings()
    await window.onemail.saveSettings({
      ...settings,
      ai: {
        ...settings.ai,
        allowMailContent: true,
        temperature: 0,
        channels: [{
          id: 'mock',
          name: 'Mock',
          baseUrl: 'http://127.0.0.1:9543/v1',
          apiKey: 'mock',
          models: ['mock-model']
        }],
        activeChannelId: 'mock',
        model: 'mock-model',
        summaryModel: 'mock-model',
        draftModel: 'mock-model'
      }
    })
    localStorage.removeItem('onemail-agent-session')
    return { demo: Boolean(demo), enabled: demo?.enabled, accounts: snapshot.accounts.length }
  })

  await page.reload()
  await page.waitForTimeout(2500)

  const button = await page.$('button[title="onemail AI"]')
  if (!button) throw new Error('AI button not found')
  await button.click()
  await page.waitForTimeout(500)

  await page.fill('.agent-input textarea', '帮我看一下最近几封邮件，挑出需要我处理的。')
  await page.press('.agent-input textarea', 'Enter')

  let answer = ''
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await page.waitForTimeout(250)
    answer = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('.agent-msg.assistant')]
      return nodes.map((node) => node.textContent).join('\n')
    })
    if (answer.includes('Marta')) break
  }

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const busy = await page.$('.agent-send.stop')
    if (!busy) break
    await page.waitForTimeout(250)
  }
  answer = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('.agent-msg.assistant')]
    return nodes.length ? nodes[nodes.length - 1].textContent ?? '' : ''
  })

  const state = await page.evaluate(() => ({
    tools: [...document.querySelectorAll('.agent-tool')].map((node) => ({
      name: node.querySelector('.agent-tool-name')?.textContent,
      detail: node.querySelector('.agent-tool-detail')?.textContent,
      result: node.querySelector('.agent-tool-result')?.textContent,
      ok: node.className.includes('ok'),
      fail: node.className.includes('fail')
    })),
    usage: document.querySelector('.agent-foot')?.textContent,
    busy: Boolean(document.querySelector('.agent-send.stop')),
    errors: [...document.querySelectorAll('.agent-error')].map((node) => node.textContent)
  }))

  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'agent-e2e.png') })
  console.log(JSON.stringify({ configured, answer, state, errors }, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
