const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')
const Module = require('node:module')
const os = require('node:os')
const path = require('node:path')
const esbuild = require('esbuild')

const NS =
  'xmlns:m="http://schemas.microsoft.com/exchange/services/2006/messages" ' +
  'xmlns:t="http://schemas.microsoft.com/exchange/services/2006/types"'

const esc = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

const soap = (inner) =>
  '<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>' +
  inner +
  '</soap:Body></soap:Envelope>'

const responseMessage = (tag, inner, responseClass = 'Success', code = 'NoError', messageText = '') =>
  `<m:${tag} ResponseClass="${responseClass}">` +
  (messageText ? `<m:MessageText>${esc(messageText)}</m:MessageText>` : '') +
  `<m:ResponseCode>${code}</m:ResponseCode>` +
  inner +
  `</m:${tag}>`

const singleResponse = (operation, messageTag, inner) =>
  `<m:${operation}Response ${NS}><m:ResponseMessages>` +
  responseMessage(messageTag, inner) +
  `</m:ResponseMessages></m:${operation}Response>`

const folderXml = ({ id, name, total = 0, unread = 0, parent = 'root-id', child = 0 }) =>
  '<t:Folder>' +
  `<t:FolderId Id="${esc(id)}" ChangeKey="ck-${esc(id)}"/>` +
  `<t:ParentFolderId Id="${esc(parent)}"/>` +
  `<t:DisplayName>${esc(name)}</t:DisplayName>` +
  `<t:TotalCount>${total}</t:TotalCount>` +
  `<t:UnreadCount>${unread}</t:UnreadCount>` +
  `<t:ChildFolderCount>${child}</t:ChildFolderCount>` +
  '</t:Folder>'

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onemail-ews-integration-'))
const electronStub = {
  app: {
    isPackaged: false,
    getPath: (name) => (name === 'userData' ? tempDir : path.join(tempDir, name)),
    getName: () => 'onemail',
    getVersion: () => '0.0.0'
  },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (value) => Buffer.from(value, 'utf8'),
    decryptString: (value) => Buffer.from(value).toString('utf8')
  }
}
const originalLoad = Module._load
Module._load = function (request) {
  if (request === 'electron') return electronStub
  return originalLoad.apply(this, arguments)
}

const sourceDir = path.resolve(__dirname, '../src/main')
const bundled = esbuild.buildSync({
  stdin: {
    contents: `
      export { buildAccount, getAccount, persistAccount } from './accounts'
      export { syncAccount, getSyncStatuses } from './sync'
      export { moveMail, updateFlags } from './mailActions'
      export { deliverMail } from './scheduled'
      export { initDatabase, listMessages, getMessageSummary } from './db'
      export { getFolders } from './folders'
      export { onEvent } from './events'
    `,
    resolveDir: sourceDir,
    loader: 'ts'
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  packages: 'external',
  external: ['electron'],
  logLevel: 'silent'
}).outputFiles[0].text

const loaded = { exports: {} }
new Function('require', 'module', 'exports', '__dirname', '__filename', bundled)(
  require,
  loaded,
  loaded.exports,
  path.join(sourceDir, 'index.ts'),
  path.join(sourceDir, 'index.ts')
)
const app = loaded.exports

const inboxMessages = []
const sentMessages = []
const archiveMessages = []
const opsSeen = []

const messageXml = (folderId, { id, subject, from, date, unread, body }) =>
  '<t:Message>' +
  `<t:ItemId Id="${esc(id)}" ChangeKey="ck-${esc(id)}"/>` +
  `<t:ParentFolderId Id="${esc(folderId)}"/>` +
  '<t:ItemClass>IPM.Note</t:ItemClass>' +
  `<t:Subject>${esc(subject)}</t:Subject>` +
  `<t:Body BodyType="Text">${esc(body)}</t:Body>` +
  `<t:DateTimeReceived>${esc(date)}</t:DateTimeReceived>` +
  `<t:InternetMessageId>&lt;${esc(id)}@corp.example&gt;</t:InternetMessageId>` +
  `<t:IsRead>${unread ? 'false' : 'true'}</t:IsRead>` +
  `<t:From><t:Mailbox><t:Name>${esc(from.name)}</t:Name><t:EmailAddress>${esc(from.email)}</t:EmailAddress></t:Mailbox></t:From>` +
  '</t:Message>'

const server = http.createServer((request, response) => {
  const chunks = []
  request.on('data', (chunk) => chunks.push(chunk))
  request.on('end', () => {
    const raw = Buffer.concat(chunks).toString('utf8')
    const op = (raw.match(/<(?:[A-Za-z0-9_]+:)?(GetFolder|FindFolder|FindItem|UpdateItem|MoveItem|DeleteItem|CreateItem)(?=[\s>])/) || [])[1]
    opsSeen.push({ op, raw })
    const reply = (xml) => {
      response.statusCode = 200
      response.setHeader('Content-Type', 'text/xml; charset=utf-8')
      response.end(soap(xml))
    }
    if (op === 'GetFolder') {
      const id = (/DistinguishedFolderId Id="([^"]+)"/.exec(raw) || [])[1]
      const map = {
        inbox: { id: 'inbox-id', name: 'Inbox', total: 2, unread: 1 },
        sentitems: { id: 'sent-id', name: 'Sent Items', total: 1, unread: 0 },
        drafts: { id: 'drafts-id', name: 'Drafts', total: 0, unread: 0 },
        deleteditems: { id: 'trash-id', name: 'Deleted Items', total: 0, unread: 0 },
        archive: { id: 'archive-id', name: 'Archive', total: 1, unread: 0 }
      }
      const info = map[id]
      if (!info) {
        return reply(
          `<m:GetFolderResponse ${NS}><m:ResponseMessages>` +
            responseMessage('GetFolderResponseMessage', '', 'Error', 'ErrorFolderNotFound', 'not found') +
            '</m:ResponseMessages></m:GetFolderResponse>'
        )
      }
      return reply(
        singleResponse('GetFolder', 'GetFolderResponseMessage', `<m:Folders>${folderXml(info)}</m:Folders>`)
      )
    }
    if (op === 'FindFolder') {
      return reply(
        singleResponse(
          'FindFolder',
          'FindFolderResponseMessage',
          '<m:RootFolder TotalItemsInView="0" IncludesLastItemInFolder="true"><t:Folders/></m:RootFolder>'
        )
      )
    }
    if (op === 'FindItem') {
      const target = /ParentFolderIds><t:FolderId Id="([^"]+)"/.exec(raw)?.[1]
      const list = target === 'inbox-id' ? inboxMessages
        : target === 'sent-id' ? sentMessages
          : target === 'archive-id' ? archiveMessages : []
      const items = list.map((item) => messageXml(target, item)).join('')
      return reply(
        singleResponse(
          'FindItem',
          'FindItemResponseMessage',
          `<m:RootFolder TotalItemsInView="${list.length}" IncludesLastItemInFolder="true"><t:Items>${items}</t:Items></m:RootFolder>`
        )
      )
    }
    if (op === 'UpdateItem' || op === 'MoveItem' || op === 'DeleteItem') {
      const tag = `${op}ResponseMessage`
      const items = op === 'UpdateItem' || op === 'MoveItem'
        ? '<m:Items><t:Message><t:ItemId Id="AA-1"/></t:Message></m:Items>'
        : ''
      return reply(singleResponse(op, tag, items))
    }
    if (op === 'CreateItem') {
      return reply(
        singleResponse(
          'CreateItem',
          'CreateItemResponseMessage',
          '<m:Items><t:Message><t:ItemId Id="AA-SENT-1"/></t:Message></m:Items>'
        )
      )
    }
    response.statusCode = 200
    response.end(
      soap(
        `<m:ErrorResponse ${NS}><m:ResponseMessages>` +
          responseMessage('ResponseMessage', '', 'Error', 'ErrorInvalidRequest', `unexpected ${op}`) +
          '</m:ResponseMessages></m:ErrorResponse>'
      )
    )
  })
})

async function main() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const url = `http://127.0.0.1:${port}/EWS/Exchange.asmx`

  const { account, config } = await app.buildAccount({
    email: 'alice@corp.example',
    displayName: 'Alice',
    provider: 'exchange',
    sync: 'ews',
    password: 'secret',
    ews: { url, auth: 'ntlm', username: 'CORP\\alice', insecureTls: true }
  })
  assert.equal(account.sync, 'ews')
  assert.equal(account.provider, 'exchange')
  assert.equal(account.auth, 'password')
  assert.equal(account.ews.url, url)
  assert.equal(account.ews.auth, 'ntlm')
  assert.equal(account.ews.username, 'CORP\\alice')
  assert.equal(account.ews.insecureTls, true)
  assert.equal(account.imap.host, 'imap.corp.example')
  assert.equal(config.sync, 'ews')
  assert.equal(config.ews.url, url)
  app.persistAccount(account, 'secret')
  console.log('OK buildAccount maps EWS input into a password-auth ews account')

  const manual = await app.buildAccount({
    email: 'bob@corp.example',
    provider: 'exchange',
    sync: 'imap',
    imap: { host: 'imap.corp.example', port: 993, secure: true },
    smtp: { host: 'smtp.corp.example', port: 587, secure: false, starttls: true },
    ews: { url }
  })
  assert.equal(manual.account.sync, 'imap')
  assert.equal(manual.account.imap.host, 'imap.corp.example')
  console.log('OK buildAccount keeps manual IMAP selection when IMAP/SMTP hosts are provided')

  await app.initDatabase()
  const events = []
  app.onEvent((event) => events.push(event))
  inboxMessages.push(
    {
      id: 'AA-1',
      subject: '欢迎加入 Exchange',
      from: { name: 'IT', email: 'it@corp.example' },
      date: '2026-12-15T08:00:00Z',
      unread: true,
      body: 'This is the first synced message.'
    }
  )
  sentMessages.push({
    id: 'AA-S1',
    subject: '已发送测试',
    from: { name: 'Alice', email: 'alice@corp.example' },
    date: '2026-12-14T08:00:00Z',
    unread: false,
    body: 'Sent body'
  })

  archiveMessages.push({
    id: 'AA-A1',
    subject: 'Archived receipt',
    from: { name: 'Finance', email: 'finance@corp.example' },
    date: '2026-12-13T08:00:00Z',
    unread: false,
    body: 'Archived body'
  })

  await app.syncAccount(account)
  const statuses = app.getSyncStatuses()
  assert.equal(statuses.find((item) => item.accountId === account.id)?.state, 'idle')
  const folders = app.getFolders(account.id)
  assert.deepEqual(folders.map((folder) => folder.kind).sort(), ['archive', 'drafts', 'inbox', 'sent', 'trash'])
  const inbox = app.listMessages({ accountId: account.id, folderPath: 'inbox-id', limit: 20 })
  assert.equal(inbox.length, 1)
  assert.equal(inbox[0].subject, '欢迎加入 Exchange')
  assert.equal(inbox[0].remoteId, 'AA-1')
  assert.equal(inbox[0].unread, true)
  const sent = app.listMessages({ accountId: account.id, folderPath: 'sent-id', limit: 20 })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].subject, '已发送测试')
  const archive = app.listMessages({ accountId: account.id, folderPath: 'archive-id', limit: 20 })
  assert.equal(archive.length, 1)
  assert.equal(archive[0].subject, 'Archived receipt')
  assert.equal(events.filter((event) => event.type === 'new-mail').length, 1)
  const saved = app.getAccount(account.id)
  assert.equal(saved?.sync, 'ews')
  assert(saved?.lastSyncAt > 0)
  console.log('OK syncAccount discovers folders, syncs inbox/sent/archive into the database and emits new-mail')

  events.length = 0
  await app.syncAccount(account)
  assert.equal(events.filter((event) => event.type === 'new-mail').length, 0)
  console.log('OK unchanged EWS mailbox does not re-emit new-mail')

  inboxMessages.push({
    id: 'AA-2',
    subject: '新到的 EWS 邮件',
    from: { name: 'Carol', email: 'carol@corp.example' },
    date: '2026-12-16T08:00:00Z',
    unread: true,
    body: 'Arrival body'
  })
  await app.syncAccount(account)
  const arrivals = events.filter((event) => event.type === 'new-mail')
  assert.equal(arrivals.length, 1)
  assert.equal(arrivals[0].payload.subject, '新到的 EWS 邮件')
  assert.equal(
    app.listMessages({ accountId: account.id, folderPath: 'inbox-id', limit: 20 }).length,
    2
  )
  console.log('OK new EWS arrival is detected and emitted by syncAccount')

  const first = app.listMessages({ accountId: account.id, folderPath: 'inbox-id', limit: 20 })
    .find((mail) => mail.remoteId === 'AA-2')
  assert(first)
  opsSeen.length = 0
  await app.updateFlags([first.id], { seen: true, flagged: true })
  const flagged = app.getMessageSummary(first.id)
  assert.equal(flagged.unread, false)
  assert.equal(flagged.starred, true)
  assert(opsSeen.some((entry) => entry.op === 'UpdateItem'))
  assert.equal(opsSeen.filter((entry) => entry.op === 'UpdateItem').length, 1)
  console.log('OK updateFlags dispatches seen/flagged changes to EWS UpdateItem')

  opsSeen.length = 0
  await app.moveMail([first.id], 'delete')
  assert.equal(app.getMessageSummary(first.id), undefined)
  const move = opsSeen.find((entry) => entry.op === 'MoveItem')
  assert(move && move.raw.includes('t:FolderId Id="trash-id"'))
  console.log('OK moveMail deletes via EWS MoveItem into the trash folder')

  opsSeen.length = 0
  const sentResult = await app.deliverMail({
    accountId: account.id,
    to: [{ name: 'Bob', email: 'bob@example.com' }],
    cc: [],
    bcc: [],
    subject: 'EWS 发送测试',
    text: 'hello from ews',
    html: '<div>hello from ews</div>',
    inReplyTo: '<orig@corp.example>',
    references: ['<root@corp.example>', '<orig@corp.example>'],
    attachments: []
  })
  assert.equal(sentResult.ok, true)
  const create = opsSeen.find((entry) => entry.op === 'CreateItem')
  assert(create)
  assert(create.raw.includes('MessageDisposition="SendAndSaveCopy"'))
  assert(create.raw.includes('DistinguishedFolderId Id="sentitems"'))
  assert(create.raw.includes('bob@example.com'))
  assert(create.raw.includes('EWS 发送测试'))
  assert(create.raw.includes('<t:InReplyTo>&lt;orig@corp.example&gt;</t:InReplyTo>'))
  assert(
    create.raw.includes('<t:References>&lt;root@corp.example&gt; &lt;orig@corp.example&gt;</t:References>')
  )
  console.log('OK deliverMail sends through EWS CreateItem with Sent Items copy')
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => {
    server.close()
    Module._load = originalLoad
    setTimeout(() => process.exit(process.exitCode || 0), 50)
  })
