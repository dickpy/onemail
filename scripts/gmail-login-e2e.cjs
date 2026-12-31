const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { _electron: electron } = require('playwright-core')

async function run(withOAuth) {
  const root = path.resolve(__dirname, '..')
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'onemail-gmail-test-'))
  const data = path.join(profile, 'data')
  fs.mkdirSync(data)
  fs.writeFileSync(path.join(data, 'migrations.json'), JSON.stringify({ oauthBrandReset: true }))
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    general: { language: 'zh-CN' },
    oauth: { googleClientId: withOAuth ? 'fixture.apps.example.invalid' : '', redirectPort: 53689 }
  }))
  const app = await electron.launch({
    executablePath: process.env.ONEMAIL_TEST_ELECTRON || require('electron'), args: [root],
    env: { ...process.env, ONEMAIL_USER_DATA: profile, ONEMAIL_UPDATE_NO_INSTALL: '1' }
  })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(14000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const provider = page.locator('.acct-shortcuts button[data-provider="gmail"]')
    const password = page.locator('#acct-secret')
    const email = page.locator('#acct-email')
    const test = page.locator('.acct-ghost')
    if (!withOAuth) {
      await provider.click()
      await password.waitFor()
      assert.equal(await page.locator('.acct-oauth').count(), 0)
      assert.match(await test.innerText(), /网络/)
      if (process.argv.includes('--network')) {
        await test.click()
        await page.locator('.acct-result').waitFor()
        console.log(await page.locator('.acct-result').innerText())
        assert.match(await page.locator('.acct-result').innerText(), /IMAP 993 .*SMTP 465/)
      }
      await email.fill('fixture@gmail.com')
      await password.fill('abcd efgh\u00a0ijkl\u200bmnop')
      assert.equal(await password.inputValue(), 'abcdefghijklmnop')
      await password.fill('abc')
      await test.click()
      assert.match(await page.locator('.acct-result').innerText(), /16/)
      await page.locator('.acct-editor .acct-back').click()
      await page.locator('.acct-address input').fill('fixture@gmail.com')
      await page.locator('.acct-setup-sheet .acct-primary').click()
      await password.waitFor()
      await page.locator('.acct-sidebar button[data-provider="qq"]').click()
      await password.fill('ab cd')
      assert.equal(await password.inputValue(), 'ab cd')
      console.log('Gmail app password, automatic detection and other providers OK')
    } else {
      await provider.click()
      await page.locator('.acct-oauth').waitFor()
      assert.equal(await email.count(), 0)
      await app.evaluate(({ shell }) => {
        const realFetch = globalThis.fetch
        globalThis.fetch = async (url, init) => {
          if (String(url) === 'https://oauth2.googleapis.com/token' && init.body.get('code') === 'fixture') {
            return Response.json({access_token: 'mock-token', expires_in: 3600})
          }
          if (String(url).startsWith('https://gmail.googleapis.com/gmail/v1/users/me/profile?fields=emailAddress') &&
              init.headers.authorization === 'Bearer mock-token') {
            return Response.json({emailAddress: 'fixture@example.invalid'})
          }
          throw new Error('Unexpected request in OAuth test')
        }
        shell.openExternal = async url => {
          const params = new URL(url).searchParams
          const redirect = new URL(params.get('redirect_uri'))
          if (redirect.hostname !== '127.0.0.1' || params.get('code_challenge_method') !== 'S256') throw new Error('Invalid OAuth URL')
          redirect.searchParams.set('code', 'fixture')
          redirect.searchParams.set('state', params.get('state'))
          const res = await realFetch(redirect)
          if (!res.ok) throw new Error('Callback failed')
        }
      })
      await page.locator('.acct-oauth').click()
      await email.waitFor()
      assert.equal(await email.inputValue(), 'fixture@example.invalid')
      assert.equal(await email.isEditable(), false)
      await test.click()
      await page.locator('.acct-result.ok').waitFor()
      await page.locator('.acct-seg button').last().click()
      await password.waitFor()
      console.log('Mock desktop OAuth, address binding and fallback OK')
    }
    assert.deepEqual(errors, [])
    assert.equal(fs.readdirSync(data).some(name => /^account-.*\.secret$/.test(name)), false)
  } finally {
    await app.close()
  }
}
run(false).then(() => run(true)).catch(error => { console.error(error); process.exitCode = 1 })
