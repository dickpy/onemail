const { chromium } = require('playwright-core')

const endpoint = process.env.I18N_CDP || 'http://127.0.0.1:9333'
const shotDir = process.env.I18N_SHOTS || process.cwd()

async function main() {
  const browser = await chromium.connectOverCDP(endpoint)
  const contexts = browser.contexts()
  const pages = contexts.flatMap((context) => context.pages())
  const page = pages.find((item) => item.url().includes('index.html')) || pages[0]
  if (!page) throw new Error('No renderer page found')
  await page.waitForSelector('.app-shell', { timeout: 20000 })
  await page.waitForTimeout(1500)

  const read = async () => ({
    lang: await page.evaluate(() => document.documentElement.lang),
    nav: await page.locator('.sidebar .nav-link span').allInnerTexts(),
    titlebar: await page.locator('.global-search span').innerText().catch(() => ''),
    rawKeys: await page.evaluate(() => {
      const text = document.body.innerText
      const match = text.match(/(?:^|\s)((?:common|mail|compose|settings|workspace|account)\.[a-zA-Z0-9_.]+)(?=\s|$)/g)
      return match ? [...new Set(match.map((item) => item.trim()))].slice(0, 20) : []
    })
  })

  console.log('initial', JSON.stringify(await read()))
  await page.screenshot({ path: `${shotDir}/i18n-zh.png`, fullPage: false })

  await page.locator('.icon-button[title="设置"]').click()
  await page.waitForSelector('.settings-layout', { timeout: 10000 })
  await page.screenshot({ path: `${shotDir}/i18n-zh-settings.png`, fullPage: false })
  const languageSelect = page.locator('.settings-content select.select').last()
  await languageSelect.selectOption('en')
  await page.waitForTimeout(1000)
  console.log('after-en', JSON.stringify(await read()))
  console.log('settingsHeading', await page.locator('.settings-content h3').first().innerText())
  await page.screenshot({ path: `${shotDir}/i18n-en-settings.png`, fullPage: false })

  await page.keyboard.press('Escape')
  await page.waitForTimeout(800)
  console.log('mail-en', JSON.stringify(await read()))
  await page.screenshot({ path: `${shotDir}/i18n-en.png`, fullPage: false })

  await page.reload()
  await page.waitForSelector('.app-shell', { timeout: 20000 })
  await page.waitForTimeout(1500)
  console.log('reload', JSON.stringify(await read()))

  await browser.close()
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
