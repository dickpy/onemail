const path = require('node:path')
const http = require('node:http')
const { chromium } = require('playwright-core')

function debugLast() {
  return new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:9543/debug/last', (response) => {
      let body = ''
      response.on('data', (chunk) => { body += chunk })
      response.on('end', () => {
        try {
          resolve(JSON.parse(body))
        } catch (error) {
          reject(error)
        }
      })
    }).on('error', reject)
  })
}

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
    const snapshot = await window.onemail.getSnapshot()
    const demo = snapshot.accounts.find((account) => account.id === 'demo-account')
    if (demo && !demo.enabled) await window.onemail.updateAccount({ ...demo, enabled: true })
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
        draftModel: 'mock-model',
        smartCategory: { enabled: true },
        dailyBrief: { enabled: false, time: '08:30' }
      }
    })
  })
  await page.reload()
  await page.waitForTimeout(2200)

  const first = await page.evaluate(() => window.onemail.classifyMail(30))
  const rows = await page.evaluate(() => window.onemail.listMessages({ limit: 30 }))
  const summary = (list) => list.map((message) => ({
    id: message.id,
    from: message.from.email,
    subject: message.subject,
    category: message.category,
    source: message.categorySource
  }))

  const target = rows.find((message) => /stripe|coderabbit|github/i.test(`${message.from.email} ${message.subject}`)) ?? rows[0]
  await page.evaluate((id) => window.onemail.setMessageCategory([id], 'Primary'), target?.id)
  const second = await page.evaluate(() => window.onemail.classifyMail(30))
  const afterRows = await page.evaluate(() => window.onemail.listMessages({ limit: 30 }))
  const afterTarget = afterRows.find((message) => message.id === target?.id)
  const debug = await debugLast()
  const counts = afterRows.reduce((acc, message) => {
    const key = message.category ?? 'none'
    acc[key] = (acc[key] ?? 0) + 1
    return acc
  }, {})

  await page.reload()
  await page.waitForTimeout(2200)
  const sidebar = await page.$$eval('.sidebar .sidebar-row', (nodes) => nodes.map((node) => node.textContent?.trim()))
  await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'design', 'screens', 'smart-category-live.png') })

  console.log(JSON.stringify({
    first,
    second,
    target: target ? { id: target.id, subject: target.subject } : null,
    userOverride: afterTarget ? { category: afterTarget.category, source: afterTarget.categorySource } : null,
    fewShot: {
      included: /Recent manual corrections/i.test(debug.lastPrompt ?? ''),
      hasTarget: target ? (debug.lastPrompt ?? '').includes(target.subject) : false
    },
    sidebar,
    counts,
    rows: summary(rows),
    afterRows: summary(afterRows),
    errors
  }, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
