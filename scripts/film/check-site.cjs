const { chromium } = require('playwright-core'),
  assert = require('assert'),
  { pathToFileURL } = require('url'),
  path = require('path')
;(async () => {
  let b = await chromium.launch({ channel: 'msedge' })
  try {
    let p = await b.newPage()
    p.setDefaultTimeout(7000)
    let errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('requestfailed', (r) => {
      if (r.resourceType() !== 'media' && r.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(r.url())
    })
    for (let file of ['index', 'themes', 'plugins', 'changelog', 'film']) {
      await p.goto(pathToFileURL(path.resolve('website/' + file + '.html')).href)
      await p.evaluate(() => document.fonts.ready)
      if (file === 'index') {
        await p.locator('#film').click()
        await p.waitForFunction(() => document.querySelector('video').currentTime > 0.2)
        assert.deepStrictEqual(
          await p.locator('video').evaluate((v) => [Math.round(v.duration), v.videoWidth, v.videoHeight]),
          [60, 1920, 1080],
        )
        await p.keyboard.press('Escape')
        await p.waitForFunction(() => !document.querySelector('dialog').open && document.querySelector('video').paused)
        for (let id of ['wecom', 'qq', 'feishu']) {
          await p.locator('[aria-controls=' + id + ']').click()
          await p.locator('#' + id).waitFor()
          let confirm = p.locator('#' + id + ' .demo-confirm')
          await confirm.click()
          assert(await confirm.isDisabled())
        }
        for (let i = 0; i < 4; i++) {
          await p.locator('.steps button').nth(i).click()
          await p.locator('.steps button[aria-pressed=true]').nth(0).waitFor()
        }
        await p.locator('.quotes').scrollIntoViewIfNeeded()
        await p.evaluate(async () => {
          for (let img of document.querySelectorAll('img')) {
            img.loading = 'eager'
            await img.decode()
          }
        })
      }
      for (let [width, height] of [
        [320, 640],
        [390, 844],
        [540, 900],
        [660, 900],
        [768, 1024],
        [950, 750],
        [980, 780],
        [1280, 720],
        [1440, 900],
        [1920, 1080],
      ]) {
        await p.setViewportSize({ width, height })
        let [extra, gap] = await p.evaluate(() => [
          document.body.scrollWidth - innerWidth,
          document.querySelector('#mailbox')?.getBoundingClientRect().top -
            document.querySelector('.hero-buttons')?.getBoundingClientRect().bottom,
        ])
        if (extra > 1 || gap < 14) errors.push([file, width, extra, gap])
      }
      if (file === 'themes') await p.waitForFunction(() => document.querySelector('.theme-stage img').naturalWidth > 0)
      assert.deepStrictEqual(errors, [])
      console.log(file, 'OK')
    }
  } finally {
    await b.close()
  }
})()
