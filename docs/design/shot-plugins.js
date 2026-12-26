const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright-core')

const root = __dirname
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const ids = ['workbench', 'market', 'detail', 'install', 'running', 'mail-slot']

async function main() {
  const browser = await chromium.launch({ executablePath: edge, headless: true })
  const page = await browser.newPage({ viewport: { width: 1560, height: 980 }, deviceScaleFactor: 1.5 })
  await page.goto(pathToFileURL(path.join(root, 'plugin-ui.html')).href)
  await page.waitForTimeout(400)

  for (const id of ids) {
    const el = await page.$(`#${id}`)
    if (!el) throw new Error(`missing #${id}`)
    await el.screenshot({ path: path.join(root, 'screens', `plugin-${id}.png`) })
  }

  await browser.close()
  console.log('plugin screens written')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
