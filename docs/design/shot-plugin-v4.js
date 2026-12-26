const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright-core')

const root = __dirname
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

async function main() {
  const browser = await chromium.launch({ executablePath: edge, headless: true })
  const page = await browser.newPage({ viewport: { width: 1560, height: 980 }, deviceScaleFactor: 1.5 })
  await page.goto(pathToFileURL(path.join(root, 'plugin-market-v4.html')).href)
  await page.waitForTimeout(400)

  const el = await page.$('#market-trae')
  if (!el) throw new Error('missing #market-trae')
  await el.screenshot({ path: path.join(root, 'screens', 'plugin-market-v4.png') })

  await browser.close()
  console.log('v4 screen written')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
