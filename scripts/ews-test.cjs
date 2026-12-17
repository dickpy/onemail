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

function xmlEscape(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function soap(inner) {
  return (
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>' +
    inner +
    '</soap:Body></soap:Envelope>'
  )
}

function responseMessage(tag, inner, responseClass = 'Success', code = 'NoError', messageText = '') {
  const message = messageText ? `<m:MessageText>${xmlEscape(messageText)}</m:MessageText>` : ''
  return (
    `<m:${tag} ResponseClass="${responseClass}">` +
    message +
    `<m:ResponseCode>${code}</m:ResponseCode>` +
    inner +
    `</m:${tag}>`
  )
}

function singleResponse(operation, messageTag, inner, options = {}) {
  return (
    `<m:${operation}Response ${NS}><m:ResponseMessages>` +
    responseMessage(messageTag, inner, options.responseClass, options.code, options.messageText) +
    `</m:ResponseMessages></m:${operation}Response>`
  )
}

function errorResponse(operation, messageTag, code = 'ErrorInternalServerError', text = 'Something failed') {
  return singleResponse(operation, messageTag, '', { responseClass: 'Error', code, messageText: text })
}

function folderXml({ id, name, total = 0, unread = 0, parent = 'root-id', child = 0 }) {
  return (
    '<t:Folder>' +
    `<t:FolderId Id="${xmlEscape(id)}" ChangeKey="ck-${xmlEscape(id)}"/>` +
    `<t:ParentFolderId Id="${xmlEscape(parent)}"/>` +
    `<t:DisplayName>${xmlEscape(name)}</t:DisplayName>` +
    `<t:TotalCount>${total}</t:TotalCount>` +
    `<t:UnreadCount>${unread}</t:UnreadCount>` +
    `<t:ChildFolderCount>${child}</t:ChildFolderCount>` +
    '</t:Folder>'
  )
}

function fnv1a(value) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onemail-ews-test-'))
const dataDir = path.join(tempDir, 'data')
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
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electronStub
  return originalLoad.apply(this, arguments)
}

const sourceDir = path.resolve(__dirname, '../src/main')
const bundled = esbuild.buildSync({
  stdin: {
    contents: `
      export * from './ews'
      export { initDatabase, getMessage, getMessageSummary } from './db'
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
  path.join(sourceDir, 'ews.ts'),
  path.join(sourceDir, 'ews.ts')
)
const ews = loaded.exports

const ACCOUNT_ID = 'acct-ews-1'
const PASSWORD = 's3cret!'
const USERNAME = 'CORP\\alice'

const account = {
  id: ACCOUNT_ID,
  email: 'alice@example.com',
  displayName: 'Alice',
  fullName: 'Alice Example',
  provider: 'exchange',
  color: '#3b82f6',
  auth: 'password',
  sync: 'ews',
  imap: { host: 'imap.example.com', port: 993, secure: true },
  smtp: { host: 'smtp.example.com', port: 587, secure: false },
  ews: { url: '', auth: 'basic', username: USERNAME },
  signature: '',
  aliases: [],
  enabled: true,
  hidden: false,
  notifications: true,
  createdAt: Date.now()
}

const requests = []
let currentHandler = null

const OP_PATTERN =
  /<(?:[A-Za-z0-9_]+:)?(GetFolder|FindFolder|FindItem|GetItem|CreateItem|UpdateItem|MoveItem|DeleteItem|GetAttachment|CreateFolder|UpdateFolder|DeleteFolder|GetUserOofSettingsRequest|SetUserOofSettingsRequest)(?=[\s>])/

const server = http.createServer((request, response) => {
  const chunks = []
  request.on('data', (chunk) => chunks.push(chunk))
  request.on('end', () => {
    const raw = Buffer.concat(chunks).toString('utf8')
    const match = OP_PATTERN.exec(raw)
    const op = match ? match[1] : ''
    const entry = { op, raw, headers: request.headers, url: request.url }
    requests.push(entry)
    try {
      const result = currentHandler ? currentHandler(entry) : null
      if (!result) {
        response.statusCode = 500
        response.end('no handler')
        return
      }
      response.statusCode = result.status ?? 200
      response.setHeader('Content-Type', 'text/xml; charset=utf-8')
      for (const [key, value] of Object.entries(result.headers ?? {})) response.setHeader(key, value)
      response.end(result.xml ?? '')
    } catch (error) {
      response.statusCode = 500
      response.end(String(error && error.stack ? error.stack : error))
    }
  })
})

let baseUrl = ''

function reset() {
  requests.length = 0
  currentHandler = null
  account.ews = { url: baseUrl, auth: 'basic', username: USERNAME }
}

function lastRequest(op) {
  const list = requests.filter((entry) => entry.op === op)
  return list[list.length - 1]
}

function basicAuthHeader() {
  return `Basic ${Buffer.from(`${USERNAME}:${PASSWORD}`, 'utf8').toString('base64')}`
}

async function main() {
  fs.mkdirSync(dataDir, { recursive: true })
  fs.writeFileSync(path.join(dataDir, `account-${ACCOUNT_ID}.secret`), PASSWORD, 'utf8')
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  baseUrl = `http://127.0.0.1:${port}/EWS/Exchange.asmx`
  await ews.initDatabase()

  /* ---------------------------- pure helpers ---------------------------- */

  const test = ews.__test
  assert.equal(test.md4(Buffer.from('')).toString('hex'), '31d6cfe0d16ae931b73c59d7e0c089c0')
  assert.equal(test.md4(Buffer.from('abc')).toString('hex'), 'a448017aaf21d8525fc10ae87aa6729d')
  assert.equal(test.md4(Buffer.from('message digest')).toString('hex'), 'd9130a8164549fe818874806e1c7014b')

  const document = test.parseXml(
    '<?xml version="1.0"?><!-- comment --><a:Root xmlns:a="urn:x"><a:Item Id="1" Note=\'x&gt;y\'>' +
      'Tom &amp; Jerry &lt;3 &#65;&#x42;<![CDATA[<raw & stuff>]]></a:Item><a:Empty/><a:Html>&lt;p&gt;Hi&lt;/p&gt;</a:Html></a:Root>'
  )
  const rootNode = document.children[0]
  assert.equal(rootNode.localName, 'Root')
  assert.equal(rootNode.children[0].localName, 'Item')
  assert.equal(rootNode.children[0].attrs.Id, '1')
  assert.equal(rootNode.children[0].attrs.Note, 'x>y')
  assert.equal(rootNode.children[0].text, 'Tom & Jerry <3 AB<raw & stuff>')
  assert.equal(rootNode.children[1].children.length, 0)
  assert.equal(rootNode.children[2].text, '<p>Hi</p>')
  assert.equal(test.escapeXml('a & <b> "c" \'d\''), 'a &amp; &lt;b&gt; &quot;c&quot; &apos;d&apos;')
  assert.deepEqual(test.splitNtlmUsername('CORP\\alice'), { domain: 'CORP', user: 'alice' })
  assert.deepEqual(test.splitNtlmUsername('alice@corp.example'), { domain: 'corp.example', user: 'alice' })
  assert.deepEqual(test.splitNtlmUsername('bob'), { domain: '', user: 'bob' })
  console.log('OK XML parser, escaping and MD4 vectors')

  /* ---------------------- basic auth + listEwsFolders ------------------- */

  reset()
  const wellKnown = {
    inbox: { id: 'inbox-id', name: 'Inbox', total: 10, unread: 3 },
    sentitems: { id: 'sent-id', name: 'Sent Items', total: 4, unread: 0 },
    drafts: { id: 'drafts-id', name: 'Drafts', total: 2, unread: 0 },
    deleteditems: { id: 'trash-id', name: 'Deleted Items', total: 1, unread: 0 }
  }
  currentHandler = ({ op, raw, headers }) => {
    assert.equal(headers.authorization, basicAuthHeader(), 'basic auth header')
    if (op === 'GetFolder') {
      const match = /DistinguishedFolderId Id="([^"]+)"/.exec(raw)
      assert(match, 'GetFolder should target a distinguished folder')
      const info = wellKnown[match[1]]
      if (!info) {
        return {
          status: 200,
          xml: soap(
            errorResponse('GetFolder', 'GetFolderResponseMessage', 'ErrorFolderNotFound', 'The specified folder could not be found.')
          )
        }
      }
      assert(raw.includes('folder:DisplayName'), 'GetFolder requests folder properties')
      assert(raw.includes('folder:UnreadCount'), 'GetFolder requests unread count')
      return {
        status: 200,
        xml: soap(
          singleResponse(
            'GetFolder',
            'GetFolderResponseMessage',
            `<m:Folders>${folderXml({ ...info, parent: 'root-id' })}</m:Folders>`
          )
        )
      }
    }
    if (op === 'FindFolder') {
      assert(raw.includes('Traversal="Deep"'), 'FindFolder should traverse deeply')
      assert(raw.includes('FieldURI="folder:FolderClass"'), 'FindFolder filters folder class')
      assert(raw.includes('<t:Constant Value="IPF.Note"/>'), 'FindFolder filters IPF.Note')
      assert(raw.includes('DistinguishedFolderId Id="msgfolderroot"'), 'FindFolder starts at msgfolderroot')
      const discovered = [
        folderXml({ ...wellKnown.inbox, total: 11, unread: 4 }),
        folderXml({ id: 'custom-projects', name: 'Projects & Plans', total: 5, unread: 1, parent: 'root-id' })
      ]
      return {
        status: 200,
        xml: soap(
          singleResponse(
            'FindFolder',
            'FindFolderResponseMessage',
            `<m:RootFolder TotalItemsInView="${discovered.length}" IncludesLastItemInFolder="true"><t:Folders>${discovered.join('')}</t:Folders></m:RootFolder>`
          )
        )
      }
    }
    throw new Error(`unexpected operation ${op}`)
  }

  const folders = await ews.listEwsFolders(account)
  assert.deepEqual(
    folders.map((folder) => folder.kind),
    ['inbox', 'sent', 'drafts', 'trash', 'custom']
  )
  assert.deepEqual(
    folders.map((folder) => folder.name),
    ['Inbox', 'Sent Items', 'Drafts', 'Deleted Items', 'Projects & Plans']
  )
  assert.equal(folders[0].path, 'inbox-id')
  assert.equal(folders[0].total, 10)
  assert.equal(folders[0].unread, 3)
  assert.equal(folders[0].parentPath, 'root-id')
  assert.equal(folders[4].path, 'custom-projects')
  assert.equal(folders[4].total, 5)
  assert.equal(folders[4].unread, 1)
  assert.equal(folders[4].parentPath, 'root-id')
  assert.equal(new Set(folders.map((folder) => folder.path)).size, folders.length, 'folders are deduplicated')
  assert(requests.some((entry) => entry.op === 'FindFolder'), 'FindFolder was issued')
  console.log('OK basic auth GetFolder + FindFolder mapped to Folder[] (missing junk/archive tolerated)')

  /* ------------------------- testEwsConnection -------------------------- */

  reset()
  currentHandler = ({ op, raw }) => {
    assert.equal(op, 'GetFolder')
    assert(raw.includes('<m:FolderShape><t:BaseShape>IdOnly</t:BaseShape></m:FolderShape>'), 'IdOnly shape')
    assert(raw.includes('DistinguishedFolderId Id="inbox"'), 'inbox distinguished folder')
    return {
      status: 200,
      xml: soap(
        singleResponse(
          'GetFolder',
          'GetFolderResponseMessage',
          `<m:Folders>${folderXml({ id: 'inbox-id', name: 'Inbox' })}</m:Folders>`
        )
      )
    }
  }
  await ews.testEwsConnection(account)
  console.log('OK testEwsConnection issues IdOnly GetFolder on inbox')

  /* ---------------------- auth errors and fallback ---------------------- */

  reset()
  currentHandler = () => ({ status: 401, xml: 'Unauthorized' })
  await assert.rejects(
    () => ews.testEwsConnection(account),
    (error) => /401/.test(error.message) && /authentication failed/i.test(error.message) && /username\/password/i.test(error.message)
  )
  console.log('OK HTTP 401 maps to clear username/password auth error')

  reset()
  account.ews.url = 'http://127.0.0.1:1/EWS/Exchange.asmx'
  account.ews.fallbackUrls = [baseUrl]
  currentHandler = ({ op }) => {
    assert.equal(op, 'GetFolder')
    return {
      status: 200,
      xml: soap(
        singleResponse(
          'GetFolder',
          'GetFolderResponseMessage',
          `<m:Folders>${folderXml({ id: 'inbox-id', name: 'Inbox' })}</m:Folders>`
        )
      )
    }
  }
  await ews.testEwsConnection(account)
  assert.equal(requests.length, 1, 'fallback URL served the request')
  console.log('OK network failure falls back to ews.fallbackUrls')

  reset()
  currentHandler = () => ({
    status: 200,
    xml: soap(
      '<s:Fault xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><faultcode>s:Client</faultcode>' +
        '<faultstring>Request failed</faultstring><detail><e:ResponseCode>ErrorAccessDenied</e:ResponseCode>' +
        '<e:Message>Access is denied.</e:Message></detail></s:Fault>'
    )
  })
  await assert.rejects(
    () => ews.testEwsConnection(account),
    (error) => error.code === 'ErrorAccessDenied' && /Access is denied/.test(error.message)
  )
  console.log('OK SOAP Fault surfaces ResponseCode and message')

  /* ----------------------------- FindItem -------------------------------- */

  reset()
  const longBody =
    'Hello team, this is a plain text body that should be turned into a snippet. ' +
    'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore.'
  const findItemsMessages =
    '<t:Message>' +
    '<t:ItemId Id="AAMkAGI1-ITEM1" ChangeKey="CK1"/>' +
    '<t:ParentFolderId Id="inbox-id"/>' +
    '<t:ItemClass>IPM.Note</t:ItemClass>' +
    '<t:Subject>Invoice 42 &amp; receipt</t:Subject>' +
    '<t:Body BodyType="Text">' +
    xmlEscape(longBody) +
    '</t:Body>' +
    '<t:DateTimeReceived>2026-12-15T08:30:00Z</t:DateTimeReceived>' +
    '<t:Size>2048</t:Size>' +
    '<t:Categories><t:String>Work</t:String><t:String>Finance</t:String></t:Categories>' +
    '<t:InternetMessageId>&lt;msg1@example.com&gt;</t:InternetMessageId>' +
    '<t:IsRead>false</t:IsRead>' +
    '<t:ConversationId Id="conv-1"/>' +
    '<t:From><t:Mailbox><t:Name>Bob</t:Name><t:EmailAddress>bob@example.com</t:EmailAddress></t:Mailbox></t:From>' +
    '<t:ToRecipients><t:Mailbox><t:Name>Alice</t:Name><t:EmailAddress>alice@example.com</t:EmailAddress></t:Mailbox></t:ToRecipients>' +
    '<t:CcRecipients><t:Mailbox><t:EmailAddress>cc@example.com</t:EmailAddress></t:Mailbox></t:CcRecipients>' +
    '<t:Flag><t:FlagStatus>Flagged</t:FlagStatus></t:Flag>' +
    '<t:HasAttachments>true</t:HasAttachments>' +
    '<t:Attachments>' +
    '<t:FileAttachment>' +
    '<t:AttachmentId Id="ATT-1"/>' +
    '<t:Name>invoice.pdf</t:Name>' +
    '<t:ContentType>application/pdf</t:ContentType>' +
    '<t:Size>1234</t:Size>' +
    '<t:IsInline>false</t:IsInline>' +
    '</t:FileAttachment>' +
    '</t:Attachments>' +
    '</t:Message>' +
    '<t:Message>' +
    '<t:ItemId Id="AAMkAGI1-ITEM2" ChangeKey="CK2"/>' +
    '<t:Subject>Second message</t:Subject>' +
    '<t:Body BodyType="Text">Second body</t:Body>' +
    '<t:DateTimeReceived>2026-12-14T08:30:00Z</t:DateTimeReceived>' +
    '<t:IsRead>true</t:IsRead>' +
    '<t:From><t:Mailbox><t:EmailAddress>carol@example.com</t:EmailAddress></t:Mailbox></t:From>' +
    '</t:Message>'

  currentHandler = ({ op, raw }) => {
    if (op === 'FindItem') {
      return {
        status: 200,
        xml: soap(
          singleResponse(
            'FindItem',
            'FindItemResponseMessage',
            `<m:RootFolder TotalItemsInView="2" IncludesLastItemInFolder="true"><t:Items>${findItemsMessages}</t:Items></m:RootFolder>`
          )
        )
      }
    }
    throw new Error(`unexpected operation ${op}`)
  }
  const summaries = await ews.syncEwsFolder(account, 'inbox-id', 50)
  const findRequest = lastRequest('FindItem')
  assert(findRequest, 'FindItem was issued')
  assert(findRequest.raw.includes('<m:IndexedPageItemView MaxEntriesReturned="50" Offset="0" BasePoint="Beginning"/>'))
  assert(findRequest.raw.includes('<t:BodyType>Text</t:BodyType>'))
  assert(findRequest.raw.includes('FieldURI="item:DateTimeReceived"'))
  assert(findRequest.raw.includes('<m:ParentFolderIds><t:FolderId Id="inbox-id"/></m:ParentFolderIds>'))
  assert.equal(summaries.length, 2)

  const first = summaries[0]
  assert.equal(first.remoteId, 'AAMkAGI1-ITEM1')
  assert.equal(first.folderPath, 'inbox-id')
  assert.equal(first.uid, fnv1a('AAMkAGI1-ITEM1'))
  assert.equal(first.id, `${ACCOUNT_ID}|inbox-id|${fnv1a('AAMkAGI1-ITEM1')}`)
  assert.equal(first.accountId, ACCOUNT_ID)
  assert.equal(first.subject, 'Invoice 42 & receipt')
  assert.deepEqual(first.from, { name: 'Bob', email: 'bob@example.com' })
  assert.deepEqual(first.to, [{ name: 'Alice', email: 'alice@example.com' }])
  assert.deepEqual(first.cc, [{ name: '', email: 'cc@example.com' }])
  assert.equal(first.date, Date.parse('2026-12-15T08:30:00Z'))
  assert.equal(first.unread, true)
  assert.equal(first.starred, true)
  assert.equal(first.answered, false)
  assert.equal(first.draft, false)
  assert.equal(first.hasAttachments, true)
  assert.equal(first.messageId, '<msg1@example.com>')
  assert.equal(first.threadId, 'conv-1')
  assert.equal(first.size, 2048)
  assert.deepEqual(first.labels, ['Work', 'Finance'])
  assert.equal(first.category, 'Receipts')
  assert.equal(first.accountColor, '#3b82f6')
  assert.equal(first.accountEmail, 'alice@example.com')
  assert(first.snippet.length <= 200, 'snippet is capped at 200 chars')
  assert(first.snippet.startsWith('Hello team, this is a plain text body'))
  assert.equal(first.attachments.length, 1)
  assert.deepEqual(first.attachments[0], {
    id: 'ATT-1',
    filename: 'invoice.pdf',
    contentType: 'application/pdf',
    size: 1234
  })

  const second = summaries[1]
  assert.equal(second.remoteId, 'AAMkAGI1-ITEM2')
  assert.equal(second.unread, false)
  assert.equal(second.starred, false)
  assert.equal(second.draft, false)
  assert.equal(second.hasAttachments, false)
  assert.equal(second.attachments, undefined)
  assert.equal(second.snippet, 'Second body')
  assert.deepEqual(second.from, { name: '', email: 'carol@example.com' })

  const storedSummary = ews.getMessage(first.id)
  assert(storedSummary, 'syncEwsFolder upserted the message into the DB')
  assert.equal(storedSummary.subject, 'Invoice 42 & receipt')
  assert.equal(storedSummary.unread, true)
  assert.equal(storedSummary.attachments[0].id, 'ATT-1')

  fs.writeFileSync(
    path.join(dataDir, 'folders.json'),
    JSON.stringify(
      [
        { accountId: ACCOUNT_ID, path: 'inbox-id', name: 'Inbox', delimiter: '/', kind: 'inbox', total: 2, unread: 1 },
        { accountId: ACCOUNT_ID, path: 'sent-id', name: 'Sent Items', delimiter: '/', kind: 'sent', total: 1, unread: 0 },
        { accountId: ACCOUNT_ID, path: 'drafts-id', name: 'Drafts', delimiter: '/', kind: 'drafts', total: 1, unread: 0 }
      ],
      null,
      2
    ),
    'utf8'
  )
  currentHandler = ({ op }) => {
    assert.equal(op, 'FindItem')
    return {
      status: 200,
      xml: soap(
        singleResponse(
          'FindItem',
          'FindItemResponseMessage',
          '<m:RootFolder TotalItemsInView="1" IncludesLastItemInFolder="true"><t:Items><t:Message>' +
            '<t:ItemId Id="DRAFT-ITEM-1"/>' +
            '<t:Subject>Draft subject</t:Subject>' +
            '<t:Body BodyType="Text">Draft body</t:Body>' +
            '<t:IsRead>true</t:IsRead>' +
            '</t:Message></t:Items></m:RootFolder>'
        )
      )
    }
  }
  const drafts = await ews.syncEwsFolder(account, 'drafts-id', 10)
  assert.equal(drafts.length, 1)
  assert.equal(drafts[0].draft, true, 'draft flag comes from getFolders(account.id)')
  console.log('OK FindItem maps MessageSummary (unread/starred/categories/attachments/snippet/draft) and upserts')

  /* ------------------------ fetchEwsMessage detail ----------------------- */

  reset()
  const icsContent = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nSUMMARY:Standup\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n'
  const expectedHtml = '<html><body><p>Hello &amp; welcome</p><style>.x{}</style></body></html>'
  currentHandler = ({ op, raw }) => {
    if (op === 'GetItem') {
      assert(raw.includes('FieldURI="item:InternetMessageHeaders"'), 'GetItem requests InternetMessageHeaders')
      assert(raw.includes('<t:IncludeMimeContent>false</t:IncludeMimeContent>'))
      return {
        status: 200,
        xml: soap(
          singleResponse(
            'GetItem',
            'GetItemResponseMessage',
            '<m:Items><t:Message>' +
              '<t:ItemId Id="DETAIL-ITEM-1" ChangeKey="CK-D"/>' +
              '<t:Subject>Detailed &amp; rich message</t:Subject>' +
              `<t:Body BodyType="HTML">${xmlEscape(expectedHtml)}</t:Body>` +
              '<t:DateTimeReceived>2026-12-16T01:02:03Z</t:DateTimeReceived>' +
              '<t:InternetMessageId>&lt;detail@example.com&gt;</t:InternetMessageId>' +
              '<t:ConversationId Id="conv-detail"/>' +
              '<t:IsRead>false</t:IsRead>' +
              '<t:Flag><t:FlagStatus>Flagged</t:FlagStatus></t:Flag>' +
              '<t:Categories><t:String>Team</t:String></t:Categories>' +
              '<t:From><t:Mailbox><t:Name>Sender Name</t:Name><t:EmailAddress>sender@example.com</t:EmailAddress></t:Mailbox></t:From>' +
              '<t:ToRecipients><t:Mailbox><t:Name>Alice</t:Name><t:EmailAddress>alice@example.com</t:EmailAddress></t:Mailbox></t:ToRecipients>' +
              '<t:CcRecipients><t:Mailbox><t:EmailAddress>cc1@example.com</t:EmailAddress></t:Mailbox></t:CcRecipients>' +
              '<t:BccRecipients><t:Mailbox><t:EmailAddress>bcc1@example.com</t:EmailAddress></t:Mailbox></t:BccRecipients>' +
              '<t:ReplyTo><t:Mailbox><t:EmailAddress>reply@example.com</t:EmailAddress></t:Mailbox></t:ReplyTo>' +
              '<t:InternetMessageHeaders>' +
              '<t:InternetMessageHeader HeaderName="In-Reply-To">&lt;orig@example.com&gt;</t:InternetMessageHeader>' +
              '<t:InternetMessageHeader HeaderName="References">&lt;a@example.com&gt; &lt;b@example.com&gt;</t:InternetMessageHeader>' +
              '<t:InternetMessageHeader HeaderName="List-Unsubscribe">&lt;mailto:unsub@example.com&gt;</t:InternetMessageHeader>' +
              '<t:InternetMessageHeader HeaderName="List-Unsubscribe-Post">List-Unsubscribe=One-Click</t:InternetMessageHeader>' +
              '</t:InternetMessageHeaders>' +
              '<t:HasAttachments>true</t:HasAttachments>' +
              '<t:Attachments>' +
              '<t:FileAttachment>' +
              '<t:AttachmentId Id="ATT-PDF"/>' +
              '<t:Name>report.pdf</t:Name>' +
              '<t:ContentType>application/pdf</t:ContentType>' +
              '<t:Size>2048</t:Size>' +
              '<t:IsInline>false</t:IsInline>' +
              '</t:FileAttachment>' +
              '<t:FileAttachment>' +
              '<t:AttachmentId Id="ATT-ICS"/>' +
              '<t:Name>invite.ics</t:Name>' +
              '<t:ContentType>text/calendar</t:ContentType>' +
              '<t:Size>' +
              Buffer.byteLength(icsContent, 'utf8') +
              '</t:Size>' +
              '<t:IsInline>false</t:IsInline>' +
              '</t:FileAttachment>' +
              '<t:FileAttachment>' +
              '<t:AttachmentId Id="ATT-INLINE"/>' +
              '<t:Name>logo.png</t:Name>' +
              '<t:ContentType>image/png</t:ContentType>' +
              '<t:ContentId>logo@cid</t:ContentId>' +
              '<t:Size>10</t:Size>' +
              '<t:IsInline>true</t:IsInline>' +
              '</t:FileAttachment>' +
              '</t:Attachments>' +
              '</t:Message></m:Items>'
          )
        )
      }
    }
    if (op === 'GetAttachment') {
      assert(raw.includes('AttachmentId Id="ATT-ICS"'))
      assert(raw.includes('AttachmentShape'))
      assert(raw.includes('<t:IncludeMimeContent>false</t:IncludeMimeContent>'))
      return {
        status: 200,
        xml: soap(
          singleResponse(
            'GetAttachment',
            'GetAttachmentResponseMessage',
            '<m:Attachments><t:FileAttachment>' +
              '<t:AttachmentId Id="ATT-ICS"/>' +
              '<t:Name>invite.ics</t:Name>' +
              `<t:Content>${Buffer.from(icsContent, 'utf8').toString('base64')}</t:Content>` +
              '</t:FileAttachment></m:Attachments>'
          )
        )
      }
    }
    throw new Error(`unexpected operation ${op}`)
  }
  const detail = await ews.fetchEwsMessage(account, 'inbox-id', 'DETAIL-ITEM-1')
  assert.equal(detail.remoteId, 'DETAIL-ITEM-1')
  assert.equal(detail.subject, 'Detailed & rich message')
  assert.equal(detail.html, expectedHtml)
  assert.equal(detail.text, 'Hello & welcome')
  assert.equal(detail.unread, true)
  assert.equal(detail.starred, true)
  assert.deepEqual(detail.bcc, [{ name: '', email: 'bcc1@example.com' }])
  assert.deepEqual(detail.replyTo, [{ name: '', email: 'reply@example.com' }])
  assert.equal(detail.rawHeaders['in-reply-to'], '<orig@example.com>')
  assert.equal(detail.rawHeaders['list-unsubscribe'], '<mailto:unsub@example.com>')
  assert.equal(detail.inReplyTo, '<orig@example.com>')
  assert.deepEqual(detail.references, ['<a@example.com>', '<b@example.com>'])
  assert.equal(detail.listUnsubscribe, '<mailto:unsub@example.com>')
  assert.equal(detail.listUnsubscribePost, 'List-Unsubscribe=One-Click')
  assert.equal(detail.remoteImagesBlocked, true)
  assert.equal(detail.calendarText, icsContent)
  assert.equal(detail.attachments.length, 3)
  assert.deepEqual(detail.attachments[0], {
    id: 'ATT-PDF',
    filename: 'report.pdf',
    contentType: 'application/pdf',
    size: 2048
  })
  assert.equal(detail.attachments[1].id, 'ATT-ICS')
  assert.equal(detail.attachments[2].contentId, 'logo@cid')
  assert.equal(detail.attachments[2].inline, true)
  const storedDetail = ews.getMessage(detail.id)
  assert(storedDetail, 'fetchEwsMessage upserted detail into DB')
  assert.equal(storedDetail.html, expectedHtml)
  assert.equal(storedDetail.calendarText, icsContent)
  console.log('OK fetchEwsMessage maps HTML body, headers, attachments and .ics calendarText')

  /* ------------------------- ewsDownloadAttachment ---------------------- */

  reset()
  currentHandler = ({ op, raw }) => {
    assert.equal(op, 'GetAttachment')
    assert(raw.includes('<t:AttachmentId Id="ATT-1"/>'))
    assert(raw.includes('AttachmentShape'))
    assert(raw.includes('<t:IncludeMimeContent>false</t:IncludeMimeContent>'))
    return {
      status: 200,
      xml: soap(
        singleResponse(
          'GetAttachment',
          'GetAttachmentResponseMessage',
          '<m:Attachments><t:FileAttachment>' +
            '<t:AttachmentId Id="ATT-1"/>' +
            '<t:Name>doc.bin</t:Name>' +
            '<t:Content>AQIDBAU=</t:Content>' +
            '</t:FileAttachment></m:Attachments>'
        )
      )
    }
  }
  const downloaded = await ews.ewsDownloadAttachment(account, 'ATT-1')
  assert(downloaded.equals(Buffer.from([1, 2, 3, 4, 5])))
  console.log('OK ewsDownloadAttachment decodes GetAttachment Content base64')

  /* ------------------------------- ewsSend ------------------------------ */

  reset()
  currentHandler = ({ op }) => {
    assert.equal(op, 'CreateItem')
    return {
      status: 200,
      xml: soap(singleResponse('CreateItem', 'CreateItemResponseMessage', ''))
    }
  }
  const sendMessage = {
    from: { emailAddress: { address: 'alice@example.com', name: 'Alice' } },
    subject: 'Q&A <test>',
    body: { contentType: 'HTML', content: '<p>Hi & bye</p>' },
    toRecipients: [
      { emailAddress: { address: 'bob@example.com', name: 'Bob' } },
      { emailAddress: { address: 'carol@example.com' } }
    ],
    ccRecipients: [{ emailAddress: { address: 'cc@example.com', name: 'CC User' } }],
    bccRecipients: [{ emailAddress: { address: 'bcc@example.com' } }],
    attachments: [
      {
        name: 'a&b.txt',
        contentType: 'text/plain',
        contentBytes: Buffer.from('hello').toString('base64'),
        contentId: 'inline-1'
      }
    ],
    internetMessageHeaders: [{ name: 'X-Custom', value: 'v&1' }]
  }
  await ews.ewsSend(account, sendMessage)
  const sendBody = lastRequest('CreateItem').raw
  assert(sendBody.includes('<m:CreateItem MessageDisposition="SendAndSaveCopy">'))
  assert(sendBody.includes('<m:SavedItemFolderId><t:DistinguishedFolderId Id="sentitems"/></m:SavedItemFolderId>'))
  assert(sendBody.includes('<t:ItemClass>IPM.Note</t:ItemClass>'))
  assert(sendBody.includes('<t:Subject>Q&amp;A &lt;test&gt;</t:Subject>'))
  assert(sendBody.includes('<t:Body BodyType="HTML">&lt;p&gt;Hi &amp; bye&lt;/p&gt;</t:Body>'))
  assert(sendBody.includes('<t:Name>Bob</t:Name>'))
  assert(sendBody.includes('<t:EmailAddress>bob@example.com</t:EmailAddress>'))
  assert(sendBody.includes('<t:EmailAddress>carol@example.com</t:EmailAddress>'))
  assert(sendBody.includes('<t:EmailAddress>cc@example.com</t:EmailAddress>'))
  assert(sendBody.includes('<t:EmailAddress>bcc@example.com</t:EmailAddress>'))
  assert(sendBody.includes('<t:From><t:Mailbox><t:Name>Alice</t:Name><t:EmailAddress>alice@example.com</t:EmailAddress>'))
  assert(sendBody.includes('<t:FileAttachment>'))
  assert(sendBody.includes('<t:Name>a&amp;b.txt</t:Name>'))
  assert(sendBody.includes('<t:ContentType>text/plain</t:ContentType>'))
  assert(sendBody.includes('<t:ContentId>inline-1</t:ContentId>'))
  assert(sendBody.includes('<t:IsInline>true</t:IsInline>'))
  assert(sendBody.includes('<t:Content>aGVsbG8=</t:Content>'))
  assert(sendBody.includes('<t:InternetMessageHeader HeaderName="X-Custom">v&amp;1</t:InternetMessageHeader>'))
  assert(
    sendBody.indexOf('<t:Subject>') < sendBody.indexOf('<t:Body ') &&
      sendBody.indexOf('<t:Body ') < sendBody.indexOf('<t:Attachments>') &&
      sendBody.indexOf('<t:Attachments>') < sendBody.indexOf('<t:ToRecipients>') &&
      sendBody.indexOf('<t:ToRecipients>') < sendBody.indexOf('<t:From>'),
    'CreateItem Message fields follow EWS schema order'
  )
  console.log('OK ewsSend CreateItem XML carries recipients/body/attachments/headers')

  const rawMime = Buffer.from(
    'From: alice@example.com\r\nTo: bob@example.com\r\nSubject: MIME test\r\nMIME-Version: 1.0\r\n\r\nHello MIME\r\n',
    'utf8'
  )
  await ews.ewsSendMime(account, rawMime)
  const mimeBody = lastRequest('CreateItem').raw
  assert(mimeBody.includes('<m:CreateItem MessageDisposition="SendAndSaveCopy">'))
  assert(mimeBody.includes(`<t:MimeContent CharacterSet="UTF-8">${rawMime.toString('base64')}</t:MimeContent>`))

  currentHandler = () => ({
    status: 200,
    xml: soap(errorResponse('CreateItem', 'CreateItemResponseMessage', 'ErrorInvalidRequest', 'MIME not supported'))
  })
  await assert.rejects(
    () => ews.ewsSendMime(account, rawMime),
    (error) => /CreateItem \(MIME\) failed: ErrorInvalidRequest - MIME not supported/.test(error.message)
  )
  console.log('OK ewsSendMime sends MimeContent and surfaces server errors informatively')

  /* ------------------------------ drafts -------------------------------- */

  reset()
  currentHandler = ({ op, raw }) => {
    if (op === 'CreateItem') {
      assert(raw.includes('MessageDisposition="SaveOnly"'))
      assert(raw.includes('<m:SavedItemFolderId><t:FolderId Id="drafts-id"/></m:SavedItemFolderId>'))
      return {
        status: 200,
        xml: soap(
          singleResponse(
            'CreateItem',
            'CreateItemResponseMessage',
            '<m:Items><t:Message><t:ItemId Id="DRAFT-NEW" ChangeKey="CK-NEW"/></t:Message></m:Items>'
          )
        )
      }
    }
    throw new Error(`unexpected operation ${op}`)
  }
  const draftId = await ews.ewsCreateDraft(account, 'drafts-id', {
    subject: 'Draft & subject',
    body: { contentType: 'Text', content: 'draft body' },
    toRecipients: [{ emailAddress: { address: 'to@example.com' } }]
  })
  assert.equal(draftId, 'DRAFT-NEW')

  reset()
  currentHandler = ({ op, raw }) => {
    assert.equal(op, 'UpdateItem')
    assert(raw.includes('MessageDisposition="SaveOnly"'))
    assert(raw.includes('ConflictResolution="AlwaysOverwrite"'))
    assert(raw.includes('<t:ItemId Id="DRAFT-OLD"/>'))
    assert(raw.includes('FieldURI="item:Subject"'))
    assert(raw.includes('FieldURI="item:Body"'))
    assert(raw.includes('FieldURI="message:ToRecipients"'))
    assert(raw.includes('FieldURI="message:CcRecipients"'))
    assert(raw.includes('FieldURI="message:BccRecipients"'))
    assert(raw.includes('FieldURI="message:From"'))
    assert(raw.includes('<t:EmailAddress>to@example.com</t:EmailAddress>'))
    assert(raw.includes('<t:From><t:Mailbox>'))
    return {
      status: 200,
      xml: soap(singleResponse('UpdateItem', 'UpdateItemResponseMessage', ''))
    }
  }
  const updatedId = await ews.ewsUpdateDraft(account, 'DRAFT-OLD', 'drafts-id', {
    subject: 'Updated',
    body: { contentType: 'HTML', content: '<b>Updated</b>' },
    from: { emailAddress: { address: 'alice@example.com', name: 'Alice' } },
    toRecipients: [{ emailAddress: { address: 'to@example.com' } }],
    ccRecipients: [],
    bccRecipients: [{ emailAddress: { address: 'bcc@example.com' } }]
  })
  assert.equal(updatedId, 'DRAFT-OLD')

  reset()
  const fallbackOps = []
  currentHandler = ({ op, raw }) => {
    fallbackOps.push(op)
    if (op === 'UpdateItem') {
      return {
        status: 200,
        xml: soap(errorResponse('UpdateItem', 'UpdateItemResponseMessage', 'ErrorItemNotFound', 'Draft vanished'))
      }
    }
    if (op === 'CreateItem') {
      assert(raw.includes('MessageDisposition="SaveOnly"'))
      return {
        status: 200,
        xml: soap(
          singleResponse(
            'CreateItem',
            'CreateItemResponseMessage',
            '<m:Items><t:Message><t:ItemId Id="DRAFT-REPLACED"/></t:Message></m:Items>'
          )
        )
      }
    }
    if (op === 'DeleteItem') {
      assert(raw.includes('<t:ItemId Id="DRAFT-OLD"/>'))
      assert(raw.includes('DeleteType="MoveToDeletedItems"'))
      return { status: 200, xml: soap(singleResponse('DeleteItem', 'DeleteItemResponseMessage', '')) }
    }
    throw new Error(`unexpected operation ${op}`)
  }
  const replacedId = await ews.ewsUpdateDraft(account, 'DRAFT-OLD', 'drafts-id', {
    subject: 'Replaced',
    body: { contentType: 'Text', content: 'new body' }
  })
  assert.equal(replacedId, 'DRAFT-REPLACED')
  assert.deepEqual(fallbackOps, ['UpdateItem', 'CreateItem', 'DeleteItem'])

  reset()
  const attachmentOps = []
  currentHandler = ({ op, raw }) => {
    attachmentOps.push(op)
    if (op === 'CreateItem') {
      assert(raw.includes('<t:FileAttachment>'))
      return {
        status: 200,
        xml: soap(
          singleResponse(
            'CreateItem',
            'CreateItemResponseMessage',
            '<m:Items><t:Message><t:ItemId Id="DRAFT-WITH-ATT"/></t:Message></m:Items>'
          )
        )
      }
    }
    if (op === 'DeleteItem') {
      assert(raw.includes('<t:ItemId Id="DRAFT-OLD2"/>'))
      return { status: 200, xml: soap(singleResponse('DeleteItem', 'DeleteItemResponseMessage', '')) }
    }
    throw new Error(`unexpected operation ${op}`)
  }
  const withAttachmentId = await ews.ewsUpdateDraft(account, 'DRAFT-OLD2', 'drafts-id', {
    subject: 'With attachment',
    body: { contentType: 'Text', content: 'body' },
    attachments: [{ name: 'a.txt', contentType: 'text/plain', contentBytes: 'aGk=' }]
  })
  assert.equal(withAttachmentId, 'DRAFT-WITH-ATT')
  assert.deepEqual(attachmentOps, ['CreateItem', 'DeleteItem'], 'attachments skip UpdateItem and replace draft')
  console.log('OK ewsCreateDraft/ewsUpdateDraft (UpdateItem + create/delete fallback for errors/attachments)')

  /* ----------------- flags / move / delete / folder ops ----------------- */

  reset()
  currentHandler = ({ op, raw }) => {
    if (op === 'UpdateItem') {
      return { status: 200, xml: soap(singleResponse('UpdateItem', 'UpdateItemResponseMessage', '')) }
    }
    if (op === 'MoveItem') {
      assert(raw.includes('<m:ToFolderId><t:FolderId Id="dest-id"/></m:ToFolderId>'))
      assert(raw.includes('<t:ItemId Id="M1"/>'))
      assert(raw.includes('<t:ItemId Id="M2"/>'))
      return { status: 200, xml: soap(singleResponse('MoveItem', 'MoveItemResponseMessage', '')) }
    }
    if (op === 'DeleteItem') {
      assert(raw.includes('<m:DeleteItem DeleteType="MoveToDeletedItems">'))
      assert(raw.includes('<t:ItemId Id="X1"/>'))
      return { status: 200, xml: soap(singleResponse('DeleteItem', 'DeleteItemResponseMessage', '')) }
    }
    if (op === 'CreateFolder') {
      assert(raw.includes('<t:FolderClass>IPF.Note</t:FolderClass>'))
      assert(raw.includes('<t:DisplayName>New &amp; Shiny</t:DisplayName>'))
      assert(raw.includes('<m:ParentFolderId><t:DistinguishedFolderId Id="msgfolderroot"/></m:ParentFolderId>'))
      return {
        status: 200,
        xml: soap(
          singleResponse(
            'CreateFolder',
            'CreateFolderResponseMessage',
            `<m:Folders>${folderXml({ id: 'NEW-FOLDER', name: 'New & Shiny' })}</m:Folders>`
          )
        )
      }
    }
    if (op === 'UpdateFolder') {
      assert(raw.includes('<t:FolderId Id="F1"/>'))
      assert(raw.includes('FieldURI="folder:DisplayName"'))
      assert(raw.includes('<t:DisplayName>Renamed</t:DisplayName>'))
      return { status: 200, xml: soap(singleResponse('UpdateFolder', 'UpdateFolderResponseMessage', '')) }
    }
    if (op === 'DeleteFolder') {
      assert(raw.includes('<m:DeleteFolder DeleteType="MoveToDeletedItems">'))
      assert(raw.includes('<t:FolderId Id="F1"/>'))
      return { status: 200, xml: soap(singleResponse('DeleteFolder', 'DeleteFolderResponseMessage', '')) }
    }
    throw new Error(`unexpected operation ${op}`)
  }
  await ews.ewsSetFlags(account, ['F1', 'F2'], { seen: true, flagged: false })
  const flagRequests = requests.filter((entry) => entry.op === 'UpdateItem')
  assert.equal(flagRequests.length, 2)
  assert(flagRequests[0].raw.includes('<t:ItemId Id="F1"/>'))
  assert(flagRequests[1].raw.includes('<t:ItemId Id="F2"/>'))
  assert(flagRequests[0].raw.includes('FieldURI="message:IsRead"'))
  assert(flagRequests[0].raw.includes('<t:IsRead>true</t:IsRead>'))
  assert(flagRequests[0].raw.includes('FieldURI="item:Flag"'))
  assert(flagRequests[0].raw.includes('<t:FlagStatus>NotFlagged</t:FlagStatus>'))
  requests.length = 0
  await ews.ewsSetFlags(account, ['F3'], { seen: false })
  assert.equal(requests.length, 1)
  assert(requests[0].raw.includes('<t:IsRead>false</t:IsRead>'))
  assert(!requests[0].raw.includes('item:Flag'))

  await ews.ewsMove(account, ['M1', 'M2'], 'dest-id')
  await ews.ewsDelete(account, ['X1'])
  const newFolderId = await ews.ewsCreateFolder(account, 'New & Shiny')
  assert.equal(newFolderId, 'NEW-FOLDER')
  await ews.ewsRenameFolder(account, 'F1', 'Renamed')
  await ews.ewsDeleteFolder(account, 'F1')
  console.log('OK ewsSetFlags/ewsMove/ewsDelete/ewsCreateFolder/ewsRenameFolder/ewsDeleteFolder')

  /* ------------------------------ raw MIME ------------------------------ */

  reset()
  currentHandler = ({ op, raw }) => {
    assert.equal(op, 'GetItem')
    assert(raw.includes('<t:BaseShape>IdOnly</t:BaseShape>'))
    assert(raw.includes('<t:IncludeMimeContent>true</t:IncludeMimeContent>'))
    assert(raw.includes('<t:ItemId Id="RAW-1"/>'))
    return {
      status: 200,
      xml: soap(
        singleResponse(
          'GetItem',
          'GetItemResponseMessage',
          '<m:Items><t:Message><t:ItemId Id="RAW-1"/>' +
            `<t:MimeContent CharacterSet="UTF-8">${rawMime.toString('base64')}</t:MimeContent>` +
            '</t:Message></m:Items>'
        )
      )
    }
  }
  const rawResult = await ews.ewsRawMessage(account, 'RAW-1')
  assert(rawResult.equals(rawMime))
  console.log('OK ewsRawMessage decodes GetItem MimeContent')

  /* ----------------------------- auto-reply ----------------------------- */

  reset()
  currentHandler = ({ op, raw }) => {
    assert.equal(op, 'GetUserOofSettingsRequest')
    assert(raw.includes('<t:Address>alice@example.com</t:Address>'))
    return {
      status: 200,
      xml: soap(
        '<m:GetUserOofSettingsResponse xmlns:m="http://schemas.microsoft.com/exchange/services/2006/messages">' +
          '<m:ResponseMessage ResponseClass="Success"><m:ResponseCode>NoError</m:ResponseCode></m:ResponseMessage>' +
          '<m:OofSettings xmlns:m="http://schemas.microsoft.com/exchange/services/2006/messages" xmlns:t="http://schemas.microsoft.com/exchange/services/2006/types">' +
          '<t:OofState>Enabled</t:OofState>' +
          '<t:ExternalAudience>All</t:ExternalAudience>' +
          '<t:Duration><t:StartTime>2026-12-20T09:00:00.000Z</t:StartTime><t:EndTime>2026-12-27T18:00:00.000Z</t:EndTime></t:Duration>' +
          '<t:InternalReply><t:Message>Out of office &amp; back soon</t:Message></t:InternalReply>' +
          '<t:ExternalReply><t:Message>External reply</t:Message></t:ExternalReply>' +
          '</m:OofSettings>' +
          '</m:GetUserOofSettingsResponse>'
      )
    }
  }
  const autoReply = await ews.ewsGetAutoReply(account)
  assert.deepEqual(autoReply, {
    status: 'alwaysEnabled',
    externalAudience: 'all',
    internalReplyMessage: 'Out of office & back soon',
    externalReplyMessage: 'External reply',
    scheduledStartDateTime: '2026-12-20T09:00:00.000Z',
    scheduledEndDateTime: '2026-12-27T18:00:00.000Z'
  })

  reset()
  currentHandler = ({ op, raw }) => {
    assert.equal(op, 'SetUserOofSettingsRequest')
    assert(raw.includes('<t:Address>alice@example.com</t:Address>'))
    assert(raw.includes('<t:OofState>Scheduled</t:OofState>'))
    assert(raw.includes('<t:ExternalAudience>Known</t:ExternalAudience>'))
    assert(raw.includes('<t:Duration><t:StartTime>2026-12-20T09:00:00.000Z</t:StartTime><t:EndTime>2026-12-27T18:00:00.000Z</t:EndTime></t:Duration>'))
    assert(raw.includes('<t:InternalReply><t:Message>Internal &amp; reply</t:Message></t:InternalReply>'))
    assert(raw.includes('<t:ExternalReply><t:Message>External reply</t:Message></t:ExternalReply>'))
    return {
      status: 200,
      xml: soap(
        '<m:SetUserOofSettingsResponse xmlns:m="http://schemas.microsoft.com/exchange/services/2006/messages">' +
          '<m:ResponseMessage ResponseClass="Success"><m:ResponseCode>NoError</m:ResponseCode></m:ResponseMessage>' +
          '</m:SetUserOofSettingsResponse>'
      )
    }
  }
  const scheduledConfig = {
    status: 'scheduled',
    externalAudience: 'contactsOnly',
    internalReplyMessage: 'Internal & reply',
    externalReplyMessage: 'External reply',
    scheduledStartDateTime: '2026-12-20T09:00:00.000Z',
    scheduledEndDateTime: '2026-12-27T18:00:00.000Z'
  }
  const setResult = await ews.ewsSetAutoReply(account, scheduledConfig)
  assert.deepEqual(setResult, scheduledConfig)

  reset()
  currentHandler = ({ op, raw }) => {
    assert.equal(op, 'SetUserOofSettingsRequest')
    assert(raw.includes('<t:OofState>Disabled</t:OofState>'))
    assert(raw.includes('<t:ExternalAudience>None</t:ExternalAudience>'))
    assert(!raw.includes('<t:Duration>'), 'Duration omitted unless scheduled')
    return {
      status: 200,
      xml: soap(
        '<m:SetUserOofSettingsResponse xmlns:m="http://schemas.microsoft.com/exchange/services/2006/messages">' +
          '<m:ResponseMessage ResponseClass="Success"><m:ResponseCode>NoError</m:ResponseCode></m:ResponseMessage>' +
          '</m:SetUserOofSettingsResponse>'
      )
    }
  }
  const disabledResult = await ews.ewsSetAutoReply(account, {
    status: 'disabled',
    externalAudience: 'none',
    internalReplyMessage: '',
    externalReplyMessage: ''
  })
  assert.deepEqual(disabledResult, {
    status: 'disabled',
    externalAudience: 'none',
    internalReplyMessage: '',
    externalReplyMessage: ''
  })
  console.log('OK ewsGetAutoReply/ewsSetAutoReply map OOF states and audiences')

  /* ---------------------------- searchEws ------------------------------ */

  reset()
  fs.writeFileSync(
    path.join(dataDir, 'folders.json'),
    JSON.stringify(
      [
        { accountId: ACCOUNT_ID, path: 'inbox-id', name: 'Inbox', delimiter: '/', kind: 'inbox', total: 2, unread: 1 },
        { accountId: ACCOUNT_ID, path: 'sent-id', name: 'Sent Items', delimiter: '/', kind: 'sent', total: 1, unread: 0 }
      ],
      null,
      2
    ),
    'utf8'
  )
  currentHandler = ({ op, raw }) => {
    assert.equal(op, 'FindItem')
    assert(raw.includes('<m:QueryString>needle &amp; thread</m:QueryString>') || raw.includes('<m:QueryString>needle &amp;amp; thread</m:QueryString>'))
    const isInbox = raw.includes('<t:FolderId Id="inbox-id"/>')
    assert(raw.includes(`MaxEntriesReturned="20"`), 'search caps per-folder count at 20')
    const message = isInbox
      ? '<t:Message><t:ItemId Id="SEARCH-INBOX"/><t:Subject>Inbox match</t:Subject>' +
        '<t:DateTimeReceived>2026-12-10T10:00:00Z</t:DateTimeReceived><t:Body BodyType="Text">needle</t:Body></t:Message>'
      : '<t:Message><t:ItemId Id="SEARCH-SENT"/><t:Subject>Sent match</t:Subject>' +
        '<t:DateTimeReceived>2026-12-12T10:00:00Z</t:DateTimeReceived><t:Body BodyType="Text">thread</t:Body></t:Message>'
    return {
      status: 200,
      xml: soap(
        singleResponse(
          'FindItem',
          'FindItemResponseMessage',
          `<m:RootFolder TotalItemsInView="1" IncludesLastItemInFolder="true"><t:Items>${message}</t:Items></m:RootFolder>`
        )
      )
    }
  }
  const searchResults = await ews.searchEws(account, 'needle & thread', 50)
  assert.equal(searchResults.length, 2)
  assert.deepEqual(
    searchResults.map((item) => item.remoteId),
    ['SEARCH-SENT', 'SEARCH-INBOX'],
    'results merged newest first across folders'
  )
  assert.equal(new Set(searchResults.map((item) => item.id)).size, 2)
  const searchFindRequests = requests.filter((entry) => entry.op === 'FindItem')
  assert.equal(searchFindRequests.length, 2)
  assert(searchFindRequests.every((entry) => entry.raw.includes('<m:QueryString>needle &amp; thread</m:QueryString>')))
  assert.equal(await ews.searchEws(account, '   ', 10).then((items) => items.length), 0)
  console.log('OK searchEws queries cached folders, merges newest first and caps limit')

  /* ------------------------------ NTLM v2 ------------------------------- */

  function buildType2() {
    const flags = 0x00000001 | 0x00000200 | 0x00008000 | 0x00080000 | 0x00800000
    const challenge = Buffer.from('12345678', 'latin1')
    const targetName = Buffer.from('CORP', 'utf16le')
    const targetInfo = Buffer.concat([
      Buffer.from([0x02, 0x00, 0x0c, 0x00]),
      Buffer.from('CORP', 'utf16le'),
      Buffer.from([0x00, 0x00, 0x00, 0x00])
    ])
    const header = Buffer.alloc(48)
    Buffer.from('NTLMSSP\0', 'latin1').copy(header, 0)
    header.writeUInt32LE(2, 8)
    header.writeUInt16LE(targetName.length, 12)
    header.writeUInt16LE(targetName.length, 14)
    header.writeUInt32LE(48, 16)
    header.writeUInt32LE(flags >>> 0, 20)
    challenge.copy(header, 24)
    header.writeUInt16LE(targetInfo.length, 40)
    header.writeUInt16LE(targetInfo.length, 42)
    header.writeUInt32LE(48 + targetName.length, 44)
    return Buffer.concat([header, targetName, targetInfo])
  }

  const type2Buffer = buildType2()
  const ntlmEvents = []
  let ntlmConnections = 0
  let ntlmRejectType3 = false
  const ntlmServer = http.createServer((request, response) => {
    const chunks = []
    request.on('data', (chunk) => chunks.push(chunk))
    request.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      const authorization = request.headers.authorization
      if (!authorization || !authorization.startsWith('NTLM ')) {
        ntlmEvents.push('missing-auth')
        response.statusCode = 401
        response.setHeader('WWW-Authenticate', 'NTLM')
        response.end('auth required')
        return
      }
      const message = Buffer.from(authorization.slice(5), 'base64')
      const messageType = message.readUInt32LE(8)
      if (messageType === 1) {
        ntlmEvents.push('type1')
        assert.equal(message.toString('latin1', 0, 7), 'NTLMSSP')
        const type1Flags = message.readUInt32LE(12)
        assert(type1Flags & 0x00000001, 'Type1 negotiates Unicode')
        assert(type1Flags & 0x00000200, 'Type1 negotiates NTLM')
        response.statusCode = 401
        response.setHeader('WWW-Authenticate', `Negotiate, NTLM ${type2Buffer.toString('base64')}`)
        response.end('challenge')
        return
      }
      if (messageType === 3) {
        ntlmEvents.push('type3')
        const field = (position) => ({
          length: message.readUInt16LE(position),
          offset: message.readUInt32LE(position + 4)
        })
        const lm = field(12)
        const nt = field(20)
        const domainField = field(28)
        const userField = field(36)
        const domain = message.subarray(domainField.offset, domainField.offset + domainField.length).toString('utf16le')
        const user = message.subarray(userField.offset, userField.offset + userField.length).toString('utf16le')
        assert.equal(domain, 'CORP')
        assert.equal(user, 'alice')
        const ntResponse = message.subarray(nt.offset, nt.offset + nt.length)
        const lmResponse = message.subarray(lm.offset, lm.offset + lm.length)
        assert.equal(ntResponse.length > 24, true, 'NTLMv2 NT response contains proof + blob')
        assert.equal(lmResponse.length, 24)
        const ntProof = ntResponse.subarray(0, 16)
        const blob = ntResponse.subarray(16)
        assert.deepEqual(Array.from(blob.subarray(0, 8)), [1, 1, 0, 0, 0, 0, 0, 0])
        const responseKey = crypto
          .createHmac('md5', test.md4(Buffer.from(PASSWORD, 'utf16le')))
          .update(Buffer.from('ALICE' + 'CORP', 'utf16le'))
          .digest()
        const expectedProof = crypto
          .createHmac('md5', responseKey)
          .update(Buffer.concat([Buffer.from('12345678', 'latin1'), blob]))
          .digest()
        assert(ntProof.equals(expectedProof), 'NTLMv2 NTProofStr verified independently')
        if (ntlmRejectType3) {
          response.statusCode = 401
          response.end('denied')
          return
        }
        response.statusCode = 200
        response.setHeader('Content-Type', 'text/xml; charset=utf-8')
        response.end(
          soap(
            singleResponse(
              'GetFolder',
              'GetFolderResponseMessage',
              `<m:Folders>${folderXml({ id: 'inbox-id', name: 'Inbox' })}</m:Folders>`
            )
          )
        )
        return
      }
      response.statusCode = 400
      response.end('bad ntlm message')
    })
  })
  ntlmServer.on('connection', () => {
    ntlmConnections += 1
  })
  await new Promise((resolve) => ntlmServer.listen(0, '127.0.0.1', resolve))
  const ntlmUrl = `http://127.0.0.1:${ntlmServer.address().port}/EWS/Exchange.asmx`
  const ntlmAccount = { ...account, ews: { url: ntlmUrl, auth: 'ntlm', username: 'CORP\\alice' } }
  await ews.testEwsConnection(ntlmAccount)
  assert.deepEqual(ntlmEvents, ['type1', 'type3'])
  assert.equal(ntlmConnections, 1, 'Type1 challenge and Type3 authenticate reuse one keep-alive socket')

  ntlmEvents.length = 0
  ntlmConnections = 0
  ntlmRejectType3 = true
  await assert.rejects(
    () => ews.testEwsConnection(ntlmAccount),
    (error) => /NTLM authentication failed \(HTTP 401\)/.test(error.message)
  )
  assert.deepEqual(ntlmEvents, ['type1', 'type3'])
  await new Promise((resolve) => ntlmServer.close(resolve))
  console.log('OK NTLMv2 handshake (Type1 -> Type2 -> Type3, keep-alive socket reuse, 401 auth error)')

  currentHandler = ({ op }) => {
    if (op === 'GetFolder') {
      return {
        status: 200,
        xml: soap(
          singleResponse(
            'GetFolder',
            'GetFolderResponseMessage',
            `<m:Folders>${folderXml({ id: 'inbox-id', name: 'Inbox' })}</m:Folders>`
          )
        )
      }
    }
    return null
  }
  requests.length = 0
  const integratedAccount = {
    ...account,
    ews: { url: baseUrl, auth: 'integrated' }
  }
  await ews.testEwsConnection(integratedAccount)
  assert.equal(lastRequest('GetFolder')?.op, 'GetFolder')
  console.log('OK Windows integrated auth proxies EWS through the current-user helper')

  console.log('ALL EWS TESTS PASSED')
}

main()
  .catch((error) => {
    console.error('EWS TEST FAILED:', error && error.stack ? error.stack : error)
    process.exitCode = 1
  })
  .finally(() => {
    try {
      server.close()
    } catch {
      // ignore
    }
    Module._load = originalLoad
  })
