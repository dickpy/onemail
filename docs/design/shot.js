const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright-core')

const root = __dirname
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

async function main() {
  const browser = await chromium.launch({ executablePath: edge, headless: true })
  const page = await browser.newPage({ viewport: { width: 1700, height: 1100 }, deviceScaleFactor: 2 })
  await page.goto(pathToFileURL(path.join(root, 'agent-ui.html')).href)
  await page.waitForTimeout(500)

  for (const id of ['main', 'reply', 'compose']) {
    const el = await page.$(`#${id}`)
    if (!el) throw new Error(`missing #${id}`)
    await el.screenshot({ path: path.join(root, 'screens', `${id}.png`) })
  }

  await browser.close()
  console.log('screens written')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
