const path = require('node:path')
const { chromium } = require('playwright-core')

async function main() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333')
  const pages = browser.contexts().flatMap((context) => context.pages())
  const page = pages.find((item) => item.url().includes('index.html')) || pages[0]
  if (!page) throw new Error('no renderer page')

  await page.evaluate(async () => {
    const settings = await window.onemail.getSettings()
    await window.onemail.saveSettings({
      ...settings,
      ai: {
        ...settings.ai,
        allowMailContent: true,
        channels: [{ id: 'dead', name: 'Dead', baseUrl: 'http://127.0.0.1:9/v1', apiKey: 'x', models: ['dead-model'] }],
        activeChannelId: 'dead',
        model: 'dead-model',
        summaryModel: 'dead-model',
        draftModel: 'dead-model',
        dailyBrief: { enabled: false, time: '08:30' },
        smartCategory: { enabled: false }
      }
    })
    localStorage.removeItem('onemail-agent-session')
  })
  await page.reload()
  await page.waitForTimeout(2200)
  await page.click('button[title="onemail AI"]')
  await page.waitForTimeout(300)

  const send = async (text) => {
    await page.fill('.agent-input textarea', text)
    await page.press('.agent-input textarea', 'Enter')
    for (let attempt = 0; attempt < 40; attempt += 1) {
      await page.waitForTimeout(250)
      const busy = await page.$('.agent-send.stop')
      const error = await page.$('.agent-error')
      if (!busy && error) break
    }
  }

  await send('First session prompt about invoices')
  await page.click('button[title="新会话"]')
  await page.waitForTimeout(300)
  await send('Second session prompt about launch')

  await page.click('button[title="历史会话"]')
  await page.waitForSelector('.agent-sessions', { timeout: 5000 })
  const sessions = await page.$$eval('.agent-session', (nodes) => nodes.map((node) => ({
    title: node.querySelector('.as-title')?.textContent,
    meta: node.querySelector('.as-meta')?.textContent,
    active: node.className.includes('active')
  })))
  const buttons = await page.$$('.agent-session')
  if (buttons.length >= 2) await buttons[buttons.length - 1].click()
  await page.waitForTimeout(800)
  const state = await page.evaluate(() => ({
    header: document.querySelector('.agent-title span')?.textContent,
    feed: [...document.querySelectorAll('.agent-msg.user')].map((node) => node.textContent),
    historyOpen: Boolean(document.querySelector('.agent-sessions'))
  }))
  const panel = await page.$('.agent-panel')
  await panel.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'agent-sessions.png') })
  console.log(JSON.stringify({ sessions, state }, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
