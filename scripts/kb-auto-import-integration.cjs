// Integration coverage for mail attachment auto-import rules, dedup and live new-mail triggers.
// Run: node scripts/kb-auto-import-integration.cjs
const assert = require('node:assert/strict')
const fs = require('node:fs')
const Module = require('node:module')
const os = require('node:os')
const path = require('node:path')
const esbuild = require('esbuild')

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onemail-kb-auto-'))
const ipcHandlers = new Map()
const electronStub = {
  app: {
    isPackaged: false,
    getPath: (name) => (name === 'userData' ? tempDir : path.join(tempDir, name)),
    getName: () => 'onemail',
    getVersion: () => '0.1.4',
  },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (value) => Buffer.from(value, 'utf8'),
    decryptString: (value) => Buffer.from(value).toString('utf8'),
  },
  ipcMain: {
    handle: (channel, handler) => { ipcHandlers.set(channel, handler) },
  },
  shell: { openPath: async () => '' },
  dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }), showSaveDialog: async () => ({ canceled: true }) },
  Notification: class {},
  nativeImage: { createFromBuffer: () => ({}) },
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
      export { initDatabase, upsertMessage, getMessage } from './db'
      export { saveAccounts } from './store'
      export { saveFolders } from './folders'
      export { onEvent, emit } from './events'
      export { registerKbAutoImportHandlers, getAutoImportState, runAutoImportScan } from './kbAutoImport'
      export { registerKbHandlers } from './kbStore'
    `,
    resolveDir: sourceDir,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  packages: 'external',
  external: ['electron'],
  logLevel: 'silent',
}).outputFiles[0].text

const loaded = { exports: {} }
new Function('require', 'module', 'exports', '__dirname', '__filename', bundled)(
  require, loaded, loaded.exports, path.join(sourceDir, 'index.ts'), path.join(sourceDir, 'index.ts'),
)
const app = loaded.exports

const invoke = (channel, ...args) => {
  const handler = ipcHandlers.get(channel)
  assert(handler, `Missing IPC handler ${channel}`)
  return handler({}, ...args)
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))
const waitFor = async (predicate, timeoutMs = 5000) => {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const value = await predicate()
    if (value) return value
    await sleep(50)
  }
  throw new Error('Timed out waiting for condition')
}

async function main() {
  const account = {
    id: 'work', email: 'work@example.test', displayName: 'Work', fullName: 'Test', color: '#367adf',
    provider: 'imap', auth: 'pass', sync: 'imap', imap: { host: 'demo.invalid' }, smtp: { host: 'demo.invalid' },
    signature: '', aliases: [], enabled: true, hidden: false, notifications: false, createdAt: Date.now(),
  }
  app.saveAccounts([account])
  app.saveFolders('work', [{ accountId: 'work', name: 'INBOX', path: 'INBOX', kind: 'inbox', total: 0, unread: 0 }])
  await app.initDatabase()

  // Create real local PDF and Markdown/CSV fixture files referenced by attachments.
  const pdfBuffer = Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R>>endobj 4 0 obj<</Length 44>>stream\nBT /F1 12 Tf 72 720 Td (Contract) Tj ET\nendstream endobj trailer<</Root 1 0 R>>\n%%EOF\n',
    'latin1',
  )
  const pdfPath = path.join(tempDir, '合同模板.pdf')
  fs.writeFileSync(pdfPath, pdfBuffer)
  const mdPath = path.join(tempDir, '需求说明.md')
  fs.writeFileSync(mdPath, '# 产品需求说明书\n\n- 支持自动归档\n- 保留来源邮件\n', 'utf8')
  const zipPath = path.join(tempDir, '压缩包.zip')
  fs.writeFileSync(zipPath, Buffer.from('PK\x03\x04fake', 'binary'))

  const makeMail = (id, subject, fromEmail, attachments, offsetMs = 0) => {
    const now = Date.now() + offsetMs
    return {
      id, accountId: 'work', folderPath: 'INBOX', uid: Math.abs([...id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7)) % 100000 + 1,
      remoteId: null, date: now, subject, from: { name: fromEmail.split('@')[0], email: fromEmail },
      to: [{ name: 'Work', email: 'work@example.test' }], cc: [], bcc: [], replyTo: [], messageId: `${id}@test`,
      snippet: subject, text: subject, html: `<p>${subject}</p>`, rawHeaders: {}, references: [],
      unread: true, starred: false, answered: false, draft: false,
      hasAttachments: attachments.length > 0, labels: [], category: 'Primary',
      attachments: attachments.map((file, i) => ({ ...file, id: file.id || `att-${i}` })),
    }
  }

  // Seed historical messages BEFORE auto-import is enabled.
  app.upsertMessage(makeMail('m-seed-pdf', '供应商合同 2027 年度', 'vendor@example.test', [{ filename: '采购合同.pdf', contentType: 'application/pdf', size: pdfBuffer.length, path: pdfPath }]))
  app.upsertMessage(makeMail('m-seed-md', '内部需求评审资料', 'pm@example.test', [{ filename: '产品需求说明.md', contentType: 'text/markdown', size: fs.statSync(mdPath).size, path: mdPath }]))
  app.upsertMessage(makeMail('m-seed-zip', '压缩包附件不应导入', 'other@example.test', [{ filename: '附件包.zip', contentType: 'application/zip', size: 20, path: zipPath }]))
  app.upsertMessage(makeMail('m-seed-inline', '带内联图片的邮件', 'ad@example.test', [{ filename: 'logo.png', contentType: 'image/png', size: 100, inline: true, contentId: 'c1' }]))

  registerAll()
  let initialState = app.getAutoImportState()
  assert.equal(initialState.enabled, false, 'auto import defaults to disabled')
  assert.equal(initialState.rules.length, 1)

  // Enable with two targeted rules via IPC.
  const saved = invoke('kb:auto-import:save', {
    enabled: true,
    rules: [
      {
        id: 'rule-contract', name: '合同归档', enabled: true, accountIds: ['work'],
        fromContains: '', subjectContains: '合同', excludeContains: '广告',
        extensions: ['pdf'], category: '合同附件库', tags: ['邮件附件', '合同'],
      },
      {
        id: 'rule-spec', name: '需求文档', enabled: true, accountIds: [],
        fromContains: 'pm@', subjectContains: '', excludeContains: '',
        extensions: ['md'], category: '需求资料', tags: ['需求'],
      },
    ],
  })
  assert.equal(saved.enabled, true)
  assert.equal(saved.rules.length, 2)
  assert.deepEqual(saved.recent, [])

  // Scan last 30 days: only the PDF and MD matching rules are imported.
  const scan1 = await invoke('kb:auto-import:scan', 30)
  assert.equal(scan1.scannedMessages, 4, 'scanned messages with attachments are counted')
  assert.equal(scan1.imported, 2, `expected 2 imported, got ${JSON.stringify(scan1)}`)

  const state1 = await invoke('kb:auto-import:get')
  assert.equal(state1.importedCount, 2)
  const listAfterScan1 = await invoke('kb:list')
  const docs1 = listAfterScan1.docs
  assert.equal(docs1.length, 2)
  const contractDoc = docs1.find(d => d.name === '采购合同.pdf')
  assert(contractDoc, 'PDF attachment imported')
  assert.equal(contractDoc.category, '合同附件库')
  assert(contractDoc.tags.includes('合同'))
  assert.equal(contractDoc.sourceMail.subject, '供应商合同 2027 年度')
  assert.equal(contractDoc.sourceMail.messageId, 'm-seed-pdf')
  assert(listAfterScan1.categories.some(c => c.name === '合同附件库'), 'target category auto-created')
  assert(listAfterScan1.categories.some(c => c.name === '需求资料'), 'second target category auto-created')

  // Re-scan: dedup prevents creating new docs.
  const scan2 = await invoke('kb:auto-import:scan', 30)
  assert.equal(scan2.imported, 0, 'second scan must import nothing new')
  assert.equal((await invoke('kb:list')).docs.length, 2)

  // Live new-mail trigger via the real event bus.
  const liveMail = makeMail('m-live-pdf', '紧急合同补充协议', 'legal@example.test',
    [{ filename: '补充协议.pdf', contentType: 'application/pdf', size: pdfBuffer.length + 1, path: pdfPath }])
  // Give live attachment distinct bytes so sha256 differs from the seed PDF.
  const livePdfPath = path.join(tempDir, '补充协议.pdf')
  fs.writeFileSync(livePdfPath, Buffer.concat([pdfBuffer, Buffer.from('% live amendment')]))
  liveMail.attachments[0].path = livePdfPath
  liveMail.attachments[0].size = fs.statSync(livePdfPath).size
  app.upsertMessage(liveMail)
  app.emit({ type: 'new-mail', payload: liveMail })

  await waitFor(async () => (await invoke('kb:list')).docs.find(d => d.name === '补充协议.pdf'))
  const liveDoc = (await invoke('kb:list')).docs.find(d => d.name === '补充协议.pdf')
  assert.equal(liveDoc.category, '合同附件库')
  assert.equal(liveDoc.sourceMail.messageId, 'm-live-pdf')
  console.log('OK live new-mail event automatically imports matching attachment into target category')

  // Non-matching new mail is ignored (wrong subject for PDF rule, from not pm@).
  const ignoreMail = makeMail('m-live-ignore', '周末聚餐通知', 'hr@example.test',
    [{ filename: '菜单.pdf', contentType: 'application/pdf', size: 50, path: pdfPath }])
  app.upsertMessage(ignoreMail)
  app.emit({ type: 'new-mail', payload: ignoreMail })
  await sleep(400)
  assert.equal((await invoke('kb:list')).docs.some(d => d.name === '菜单.pdf'), false, 'non-matching subject not imported')
  console.log('OK non-matching new mail ignored')

  // Turning master switch off stops live imports.
  const stateNow = await invoke('kb:auto-import:get')
  invoke('kb:auto-import:save', { enabled: false, rules: stateNow.rules })
  const afterOff = makeMail('m-live-off', '合同 开关关闭测试', 'vendor@example.test',
    [{ filename: '关闭后合同.pdf', contentType: 'application/pdf', size: 50, path: pdfPath }])
  app.upsertMessage(afterOff)
  app.emit({ type: 'new-mail', payload: afterOff })
  await sleep(400)
  assert.equal((await invoke('kb:list')).docs.some(d => d.name === '关闭后合同.pdf'), false, 'disabled master switch blocks import')
  console.log('OK master switch off disables automatic import')
}

function registerAll() {
  app.registerKbHandlers()
  app.registerKbAutoImportHandlers()
}

main().then(() => {
  console.log('ALL kb auto-import integration checks passed')
  fs.rmSync(tempDir, { recursive: true, force: true })
  process.exit(0)
}).catch(error => {
  console.error(error)
  process.exit(1)
})


