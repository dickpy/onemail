const assert = require('node:assert/strict')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { _electron: electron } = require('playwright-core')

const root = path.resolve(__dirname, '..')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'onemail-archive-e2e-'))
const data = path.join(profile, 'data')
fs.mkdirSync(data)

const NS =
  'xmlns:m="http://schemas.microsoft.com/exchange/services/2006/messages" ' +
  'xmlns:t="http://schemas.microsoft.com/exchange/services/2006/types"'
const escapeXml = value => String(value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;')
const soap = inner => `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${inner}</soap:Body></soap:Envelope>`
const singleResponse = (operation, tag, inner) =>
  `<m:${operation}Response ${NS}><m:ResponseMessages><m:${tag} ResponseClass="Success">` +
  `<m:ResponseCode>NoError</m:ResponseCode>${inner}</m:${tag}></m:ResponseMessages></m:${operation}Response>`
const folderXml = (id, name, total = 0) =>
  `<t:Folder><t:FolderId Id="${escapeXml(id)}"/><t:ParentFolderId Id="root-id"/>` +
  `<t:DisplayName>${escapeXml(name)}</t:DisplayName><t:TotalCount>${total}</t:TotalCount>` +
  '<t:UnreadCount>0</t:UnreadCount><t:ChildFolderCount>0</t:ChildFolderCount></t:Folder>'
const messageXml = (folderId, id, subject) =>
  '<t:Message>' +
  `<t:ItemId Id="${escapeXml(id)}" ChangeKey="ck-${escapeXml(id)}"/>` +
  `<t:ParentFolderId Id="${escapeXml(folderId)}"/>` +
  '<t:ItemClass>IPM.Note</t:ItemClass>' +
  `<t:Subject>${escapeXml(subject)}</t:Subject>` +
  '<t:Body BodyType="Text">Archived body</t:Body>' +
  '<t:DateTimeReceived>2026-12-23T01:00:00Z</t:DateTimeReceived>' +
  '<t:IsRead>true</t:IsRead>' +
  '<t:From><t:Mailbox><t:Name>Archive Sender</t:Name><t:EmailAddress>archive@example.test</t:EmailAddress></t:Mailbox></t:From>' +
  '</t:Message>'

let archiveFetches = 0
const server = http.createServer((request, response) => {
  const chunks = []
  request.on('data', chunk => chunks.push(chunk))
  request.on('end', () => {
    const raw = Buffer.concat(chunks).toString('utf8')
    const op = (raw.match(/<(?:[A-Za-z0-9_]+:)?(GetFolder|FindFolder|FindItem)(?=[\s>])/) || [])[1]
    let xml = ''
    if (op === 'GetFolder') {
      const id = (/DistinguishedFolderId Id="([^"]+)"/.exec(raw) || [])[1]
      const folders = {
        inbox: ['inbox-id', 'Inbox', 0],
        sentitems: ['sent-id', 'Sent Items', 0],
        drafts: ['drafts-id', 'Drafts', 0],
        deleteditems: ['trash-id', 'Deleted Items', 0],
        junkemail: ['junk-id', 'Junk Email', 0],
        archive: ['archive-id', 'Archive', 1]
      }
      const folder = folders[id]
      xml = folder
        ? singleResponse('GetFolder', 'GetFolderResponseMessage', `<m:Folders>${folderXml(...folder)}</m:Folders>`)
        : `<m:GetFolderResponse ${NS}><m:ResponseMessages><m:GetFolderResponseMessage ResponseClass="Error"><m:ResponseCode>ErrorFolderNotFound</m:ResponseCode></m:GetFolderResponseMessage></m:ResponseMessages></m:GetFolderResponse>`
    } else if (op === 'FindFolder') {
      xml = singleResponse('FindFolder', 'FindFolderResponseMessage', '<m:RootFolder TotalItemsInView="0" IncludesLastItemInFolder="true"><t:Folders/></m:RootFolder>')
    } else if (op === 'FindItem') {
      const folderId = (/ParentFolderIds><t:FolderId Id="([^"]+)"/.exec(raw) || [])[1]
      const archived = folderId === 'archive-id'
      if (archived) archiveFetches += 1
      const items = archived ? messageXml(folderId, 'ARCHIVE-ITEM-1', 'Archived E2E Message') : ''
      xml = singleResponse(
        'FindItem',
        'FindItemResponseMessage',
        `<m:RootFolder TotalItemsInView="${archived ? 1 : 0}" IncludesLastItemInFolder="true"><t:Items>${items}</t:Items></m:RootFolder>`
      )
    }
    response.statusCode = 200
    response.setHeader('Content-Type', 'text/xml; charset=utf-8')
    response.end(soap(xml))
  })
})

async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const ewsUrl = `http://127.0.0.1:${port}/EWS/Exchange.asmx`
  const accountId = 'ews-archive'
  const account = {
    id: accountId,
    email: 'alice@example.test',
    displayName: 'Alice',
    fullName: '',
    provider: 'exchange',
    color: '#3b82f6',
    auth: 'password',
    sync: 'ews',
    imap: { host: 'imap.example.test', port: 993, secure: true },
    smtp: { host: 'smtp.example.test', port: 587, secure: false },
    ews: { url: ewsUrl, auth: 'basic', username: 'alice@example.test' },
    signature: '',
    aliases: [],
    enabled: true,
    hidden: false,
    notifications: false,
    createdAt: Date.now()
  }
  fs.writeFileSync(path.join(data, 'accounts.json'), JSON.stringify([account], null, 2))
  fs.writeFileSync(path.join(data, `account-${accountId}.secret`), 'secret')
  fs.writeFileSync(path.join(data, 'folders.json'), JSON.stringify([
    { accountId, path: 'inbox-id', name: 'Inbox', delimiter: '/', kind: 'inbox', total: 0, unread: 0 },
    { accountId, path: 'archive-id', name: 'Archive', delimiter: '/', kind: 'archive', total: 1, unread: 0 }
  ], null, 2))
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
    sync: { syncOnLaunch: false, intervalSeconds: 9999, idle: false },
    notifications: { enabled: false },
    general: { closeToTray: false }
  }, null, 2))

  const app = await electron.launch({
    executablePath: process.argv[2] || require('electron'),
    args: process.argv[2] ? [] : [root],
    env: { ...process.env, ONEMAIL_USER_DATA: profile },
    timeout: 30000
  })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(15000)
    await page.locator('.nav-footer-button').nth(2).waitFor()
    await page.locator('.nav-footer-button').nth(2).click()
    await page.locator('.message-row').filter({ hasText: 'Archived E2E Message' }).waitFor()
    assert(archiveFetches > 0, 'selecting Archive must fetch the server folder')
    const region = await page.locator('.top-tabs').evaluate(node => {
      const style = getComputedStyle(node)
      return (style.getPropertyValue('-webkit-app-region') || style.webkitAppRegion || '').trim()
    })
    assert.equal(region, 'drag')
    console.log('OK archive folder click fetches EWS messages and renders them')
  } finally {
    await app.close()
  }
}

main()
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => server.close())
