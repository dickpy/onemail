const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright-core')

async function main() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333')
  const pages = browser.contexts().flatMap((context) => context.pages())
  const page = pages.find((item) => item.url().includes('index.html')) || pages[0]
  if (!page) throw new Error('no renderer page')

  const configured = await page.evaluate(async () => {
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
    return { started, status: await window.onemail.mcpStatus() }
  })
  await page.reload()
  await page.waitForTimeout(2200)

  await page.click('button[title="onemail AI"]')
  await page.waitForTimeout(300)
  await page.click('button[title="新会话"]')
  await page.selectOption('.agent-engine', 'claude')
  await page.fill('.agent-input textarea', 'Reply with exactly: OK')
  await page.press('.agent-input textarea', 'Enter')

  let answer = ''
  for (let attempt = 0; attempt < 80; attempt += 1) {
    await page.waitForTimeout(250)
    const state = await page.evaluate(() => ({
      answer: [...document.querySelectorAll('.agent-msg.assistant')].at(-1)?.textContent ?? '',
      busy: Boolean(document.querySelector('.agent-send.stop'))
    }))
    answer = state.answer
    if (!state.busy && answer.trim()) break
  }
  await page.waitForTimeout(400)
  const argsFile = path.join(process.env.TEMP ?? '', 'onemail-fake-claude-args.txt')
  const rawArgs = fs.existsSync(argsFile) ? fs.readFileSync(argsFile, 'utf8').trim() : ''
  const configPath = rawArgs.match(/--mcp-config\s+(.+?\.json)/)?.[1] ?? ''
  const config = configPath && fs.existsSync(configPath)
    ? JSON.parse(fs.readFileSync(configPath, 'utf8'))
    : null
  console.log(JSON.stringify({
    configured,
    answer,
    rawArgs,
    hasMcpConfig: rawArgs.includes('--mcp-config'),
    hasAllowedTools: rawArgs.includes('mcp__onemail__list_accounts') && rawArgs.includes('mcp__onemail__send_mail'),
    config
  }, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
