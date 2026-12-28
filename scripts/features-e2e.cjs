const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { _electron: electron } = require('playwright-core')
const sql = require('sql.js')
const { SMTPServer } = require('smtp-server')
const JSZip = require('jszip')
const received = []
const smtp = new SMTPServer({
  authOptional:true,
  disabledCommands:['AUTH','STARTTLS'],
  onData(stream, _, done) {
    const chunks = []
    stream.on('data',chunk=>chunks.push(chunk))
    stream.on('end',()=>{
      received.push(Buffer.concat(chunks).toString())
      setTimeout(done,1500)
    })
  }
})

const root = path.resolve(__dirname, '..')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'onemail-features-'))
const data = path.join(profile, 'data')
fs.mkdirSync(data)
const save = (name, value) => fs.writeFileSync(path.join(data, `${name}.json`), JSON.stringify(value))

async function seed(port) {
  const SQL = await sql()
  const db = new SQL.Database()
  db.run(`CREATE TABLE messages (id TEXT PRIMARY KEY,account_id TEXT,folder_path TEXT,uid INTEGER,remote_id TEXT,date INTEGER,
    subject TEXT,from_name TEXT,from_email TEXT,snippet TEXT,unread INTEGER,starred INTEGER,draft INTEGER,
    has_attachments INTEGER,labels TEXT,category TEXT,pinned INTEGER,snoozed_until INTEGER,size INTEGER,json TEXT)`)
  const owner = { name: '工作室', email: 'studio@example.test' }
  const client = { name: '客户甲', email: 'client@example.test' }
  const accounts = [
    { id: 'studio', email: owner.email, displayName: owner.name, fullName: owner.name, color: '#2f72d6', provider: 'imap',
      auth: 'password', sync: 'imap', imap: { host: 'demo.invalid' }, smtp: { host: '127.0.0.1', port, secure:false, starttls:false },
      signature: '', aliases: ['sales@example.test'], enabled: true, hidden: false, notifications: false, createdAt: Date.now() }
  ]
  save('accounts', accounts)
  save('scheduled',[{
    id:'interrupted-send',status:'sending',sendAt:Date.now()-60000,subject:'网络中断前的发送',to:[client],
    request:{accountId:'studio',to:[client],cc:[],bcc:[],subject:'网络中断前的发送',text:'待核实',html:'<p>待核实</p>',references:[],attachments:[]}
  }])
  save('workspaces', [{ id: 'space-studio', name: '网站改版', description: '官网设计与上线', keywords: ['合同', '网站'], color: '#2f72d6', accountIds: ['studio'], icon: 'rocket' }])
  save('folders', ['INBOX', 'Sent', 'Drafts', 'Archive', 'Trash', 'Junk'].map((name) => ({
    accountId: 'studio', name, path: name, kind: { INBOX: 'inbox', Sent: 'sent', Drafts: 'drafts', Archive: 'archive', Trash: 'trash', Junk: 'spam' }[name],
    total: 0, unread: 0
  })))
  save('settings', {
    general: { closeToTray: false, language: 'zh-CN', sendUndoSeconds: 0 },
    notifications: { enabled: false, floatingPanel: false },
    sync: { syncOnLaunch: false, idle: false, intervalSeconds: 9999 },
    ai: { dailyBrief: { enabled: false, time: '08:30' }, smartCategory: { enabled: false } }
  })
  const invoiceFile = path.join(profile, '发票.pdf')
  fs.copyFileSync(path.join(__dirname,'fixtures','searchable.pdf'),invoiceFile)
  const textFile = path.join(profile, '扫描件.txt')
  fs.writeFileSync(textFile, '合同回款编号 ZX88，付款期限为下周五。')
  const pdfFile = path.join(__dirname, 'fixtures', 'searchable.pdf')
  const now = Date.now()
  const calendar = [
    'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:review-20261214@example.test',
    'DTSTART;TZID=America/New_York:20261214T090000', 'DTEND;TZID=America/New_York:20261214T094500',
    'SUMMARY:冬季新品评审会', 'LOCATION:云杉会议室', 'END:VEVENT', 'END:VCALENDAR'
  ].join('\r\n')
  const records = [
    { subject: '登录你的北岸账户', from: { name: '北岸安全中心', email: 'security@example.test' }, folder: 'INBOX',
      text: '你正在 Windows 设备上登录。验证码 083 216，5 分钟内有效。', category: 'Updates', unread: true },
    { subject: '11 月电子发票已开具', from: { name: '云栖财务', email: 'billing@example.test' }, folder: 'INBOX',
      text: '价税合计人民币 1,280.00 元。电子发票随信附上，请下载 PDF 原件。开票日期：2026 年 12 月 14 日。如需更改发票抬头，请直接回复这封邮件。',
      category: 'Receipts', unread: true, attachments: [{ id: 'inv-pdf', filename: '发票.pdf', contentType: 'application/pdf', size: 1234, path: invoiceFile }] },
    { subject: '邀请你参加冬季新品评审会', from: { name: '林遥', email: 'lin@example.test' }, folder: 'INBOX',
      text: '会议安排在 12 月 14 日周一下午两点，地点是云杉会议室。', category: 'Primary', unread: true, calendarText: calendar },
    { subject: '网站合同请确认', from: client, folder: 'INBOX', text: '请在明天 16:00 前确认网站合同附件是否可以签署。',
      category: 'Primary', unread: true, attachments: [
        { id: 'scan', filename: '扫描件.txt', contentType: 'text/plain', size: 80, path: textFile },
        { id: 'searchable-pdf', filename: 'searchable.pdf', contentType: 'application/pdf', size: fs.statSync(pdfFile).size, path: pdfFile }
      ] },
    { subject: '设计周刊 小屏幕上的图标', from: { name: '设计周刊', email: 'weekly@example.test' }, folder: 'INBOX',
      text: '本周讨论小屏幕上的图标设计。', category: 'Newsletters', unread: false, listUnsubscribe: '<https://example.test/u>' },
    { subject: '网站改版报价已发送', from: owner, folder: 'Sent', text: '合同我会稍后发给您。', category: 'Primary', unread: false },
    { subject: '已送到清风驿站', from:client, folder:'INBOX',text:'包裹已放在清风驿站，取件码 5-8102。' },
    { subject: '请评审页面文案',from:client,folder:'INBOX',text:'请在明天 15:00 前确认首页文案是否可用。' },
    { subject: 'Design update',from:client,folder:'INBOX',text:'The new layouts are available in the shared design folder. The team finished the handoff yesterday.' },
    { subject: '周末随笔',from:client,folder:'INBOX',text:'这个周末去看了展览。\n\n> 验证码 333444' },
    { subject: '两个设备登录验证',from:client,folder:'INBOX',text:'验证码 003344。另一台设备的验证码 005566。' },
    { subject: '评审正式邀请',from:client,folder:'INBOX',text:'会议邀请',calendarText:calendar
      .replace('BEGIN:VEVENT','METHOD:REQUEST\r\nBEGIN:VEVENT\r\nORGANIZER:mailto:client@example.test\r\nATTENDEE:mailto:studio@example.test')
      .replace('review-20261214','studio-meet') },
    { subject:'评审已取消',from:client,folder:'INBOX',text:'取消通知',calendarText:calendar
      .replace('BEGIN:VEVENT','METHOD:CANCEL\r\nBEGIN:VEVENT\r\nSEQUENCE:2\r\nORGANIZER:mailto:client@example.test')
      .replace('review-20261214','studio-meet') },
    { subject:'发票开通通知',from:client,folder:'INBOX',text:'电子发票服务已启用。下载客户端 https://example.test/app' },
    { subject:'邀请的时区未识别',from:client,folder:'INBOX',text:'会议邀请',calendarText:calendar
      .replaceAll('America/New_York','Unknown/Region').replace('review-20261214','invalid-tz') },
    { subject:'收件测试',from:client,folder:'INBOX',text:'普通邮件。' },
    { subject:'失效登录凭证',from:client,folder:'INBOX',text:'验证码 001289，5 分钟内有效。' },
    { subject:'会议邀请 · 设计复盘',from:client,folder:'INBOX',text:'会议时间是明天下午两点，地点是青山会议室。' },
    { subject:'年度工作坊',from:client,folder:'INBOX',text:'全天会议',calendarText:calendar.replace('review-20261214','all-day')
      .replace('DTSTART;TZID=America/New_York:20261214T090000','DTSTART;VALUE=DATE:20261214')
      .replace('DTEND;TZID=America/New_York:20261214T094500','DTEND;VALUE=DATE:20261216') },
    {subject:'网站改版报价单 A',from:client,folder:'INBOX',text:'含税报价：人民币 15,600.00 元。交付日期：2027年1月15日。付款条件：签约后 30 天内付清。'},
    {subject:'网站改版报价单 B',from:{name:'北岸',email:'north@example.test'},folder:'INBOX',text:'含税价 ¥12,000。交付周期：21 天。'},
    ...[0,1,2,3].map(index=>({
      subject:`供应商票据 ${index}`,from:{name:'供应商',email:index===3?'other@example.test':'vendor@example.test'},folder:'INBOX',
      text:`电子发票。发票号码：20261215112233。${index===2?'':'开票日期：2026 年 11 月 8 日。'}`,
      attachments:[{id:`monthly-${index}`,filename:'电子票据.pdf',contentType:'application/pdf',size:fs.statSync(pdfFile).size,path:pdfFile}]
    }))
  ]
  for (let i=0;i<100;i++) {
    records.push({
      subject:`切换样本 ${i}`,from:client,folder:'Archive',
      text:i%2===0?`登录验证码 ${String(900000+i)}，仅用于本次登录。`:`请在明天 16:00 前确认第 ${i} 版文案。`,
      category:'Primary'
    })
  }
  records.forEach((record, index) => {
    const id = `studio|${record.folder}|${index}`
    const date = now - (index===16?48:index) * 3600_000
    const to = record.folder === 'Sent' ? [client] : [owner]
    const mail = {
      id, accountId: 'studio', folderPath: record.folder, uid: index, messageId: `<fixture-${index}@example.test>`,
      threadId: record.folder === 'Sent' ? 'project-thread' : undefined, subject: record.subject, from: record.from, to, cc: [], bcc: [], replyTo: [],
      date, snippet: record.text, text: record.text, html: `<p>${record.text}</p>`, rawHeaders: {}, references: [],
      unread: !!record.unread, starred: false, answered: false, draft: false, hasAttachments: !!record.attachments?.length,
      labels: [], category: record.category, attachments: record.attachments || [], calendarText: record.calendarText,
      listUnsubscribe: record.listUnsubscribe, remoteImagesBlocked: true
    }
    db.run(`INSERT INTO messages VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
      id, 'studio', record.folder, index, null, date, record.subject, record.from.name, record.from.email, record.text,
      Number(mail.unread), 0, 0, Number(mail.hasAttachments), '[]', record.category || 'Primary', 0, null, 200 + index, JSON.stringify(mail)
    ])
  })
  fs.writeFileSync(path.join(data, 'mail.sqlite'), db.export())
  db.close()
}

async function checkCardSwitching(application,page) {
  const samples=await page.evaluate(()=>window.onemail.listMessages({unified:'archive',limit:100,newestFirst:true}))
  assert.equal(samples.length,100)
  const times=[]
  for (const [index,mail] of samples.entries()) {
    const start=performance.now()
    await application.evaluate(({BrowserWindow},id)=>{
      BrowserWindow.getAllWindows().find(item=>item.isVisible()).webContents.send('app:open-message',id)
    },mail.id)
    await page.waitForFunction(({subject,kind,text})=>{
      const frame=document.querySelector('iframe.html-frame')
      return document.querySelector('.reader-subject')?.textContent===subject &&
        frame?.contentDocument?.body?.textContent.includes(text) &&
        document.querySelector('.core-info-card')?.dataset.kind===kind
    },{subject:mail.subject,kind:index%2?'request':'otp',text:mail.snippet})
    times.push(performance.now()-start)
    if (index%2===0) {
      const digits=(await page.locator('.core-info-value').innerText()).replace(/\s/g,'')
      assert.equal(digits,String(900000+index))
    }
  }
  const p95=times.sort((a,b)=>a-b)[94]
  console.log('100 cached mail switches including IPC, body and card, p95 ms',Math.ceil(p95))
  assert(p95<=200)
}

async function exerciseRules(application, page, folder, screenshot) {
  await page.locator('.account-rail [title="设置"]').click()
  await page.locator('.settings-nav button').filter({hasText:'规则'}).click()
  await page.getByRole('button',{name:'用自然语言生成'}).click()
  await page.locator('.mini-modal textarea').fill('保存发票附件并标记已读')
  await page.locator('.mini-modal button.primary').click()
  await page.getByRole('button',{name:'选择目录'}).click()
  await page.getByRole('button',{name:'预览匹配邮件'}).click()
  await page.locator('.rule-results label').first().waitFor()
  assert.equal(await page.locator('.rule-editor .rule-line').count(),5)
  assert.equal(await page.locator('.rule-results label').count(),1)
  await screenshot('rule-preview')
  await page.getByRole('button',{name:'保存并启用'}).click()
  await page.locator('.rule-entry .rule-name').first().waitFor()
  await page.keyboard.press('Escape')
  const invoice = (await page.evaluate(()=>window.onemail.listRules()))[0]
  assert.deepEqual(invoice.actions.map(action=>action.type),['saveInvoice','markRead'])
  const outcomes = await page.evaluate(async rule=>{
    const api = window.onemail
    const ids=['studio|INBOX|1']
    const first=await api.applyRules(rule,ids)
    const next=await api.applyRules(rule,ids)
    const edit={...rule,id:'regression',conditions:[{field:'subject',operator:'is',value:'收件测试'},{field:'from',operator:'notContains',value:'unknown'}],
      actions:[{type:'star'},{type:'pin'},{type:'label',value:'确认'}]}
    await api.saveRule(edit)
    const matches=await api.previewRule(edit)
    const [saved]=await api.applyRules(edit,matches.map(mail=>mail.id))
    const marked=await api.getMessage(saved.messageId)
    await api.undoRule(saved.id)
    const restored=await api.getMessage(saved.messageId)
    let invalid=false
    try {await api.saveRule({...edit,conditions:[{field:'subject',operator:'contains',value:' '}]})} catch {invalid=true}
    const manual=await api.saveRule({...edit,id:'move-rule',enabled:true,actions:[{type:'delete'}]})
    return {first,next,matched:matches.length,marked,restored,invalid,manual}
  },invoice)
  assert.equal(outcomes.first[0].status,'done')
  assert.equal(outcomes.next[0].id,outcomes.first[0].id)
  assert.equal(fs.readdirSync(folder).filter(file=>file.endsWith('.pdf')).length,2)
  assert.equal(outcomes.matched,1)
  assert(outcomes.marked.pinned && outcomes.marked.starred && outcomes.marked.labels.includes('确认'))
  assert(!outcomes.restored.pinned && !outcomes.restored.starred && !outcomes.restored.labels.length)
  assert(outcomes.invalid && !outcomes.manual.enabled)
  const monthly=await page.evaluate(async base=>{
    const api=window.onemail
    const rule={...base,id:'monthly',conditions:[
      {field:'from',operator:'oneOf',value:'vendor@example.test, another@example.test'},
      {field:'subject',operator:'contains',value:'供应商票据'}
    ], actions:[{type:'saveInvoice',value:base.actions[0].value,groupByMonth:true},{type:'label',value:'财务'}]}
    await api.saveRule(rule)
    const candidates=await api.previewRule(rule)
    const completed=await api.applyRules(rule,candidates.map(mail=>mail.id))
    const fresh=await api.previewRule(rule)
    const mail=await api.getMessage('studio|INBOX|21')
    return {candidates,completed,fresh,labels:mail.labels}
  },invoice)
  assert.equal(monthly.candidates.length,3)
  assert.deepEqual(monthly.candidates.map(item=>item.skip),[undefined,'duplicateInvoice','missingDate'])
  assert.equal(monthly.completed.length,1)
  assert.equal(monthly.candidates[0].destinations[0],path.join(folder,'2026-11','电子票据.pdf'))
  assert.equal(fs.readdirSync(path.join(folder,'2026-11')).length,1)
  assert(monthly.labels.includes('财务') && monthly.fresh.every(item=>item.skip))
  console.log('OK Verified suppliers, issue month, preflight paths, duplicates and missing dates')
  const unavailable=path.join(folder,'later')
  await application.evaluate(({dialog},name)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[name]})},unavailable)
  const failed=await page.evaluate(async rule=>{
    const api=window.onemail
    const value=await api.chooseRuleFolder()
    const retry=await api.saveRule({...rule,id:'retry-save',enabled:false,actions:[{type:'pin'},{type:'saveInvoice',value}]})
    return (await api.applyRules(retry,['studio|INBOX|1']))[0]
  },invoice)
  assert.equal(failed.status,'failed')
  assert.equal(failed.completed,1)
  fs.mkdirSync(unavailable)
  const retried=await page.evaluate(id=>window.onemail.retryRule(id),failed.id)
  assert.equal(retried.status,'done')
  assert.equal(retried.completed,2)
  assert(fs.existsSync(path.join(unavailable,'发票.pdf')))
  console.log('OK Natural-language invoice rule, preview, idempotent files, exact and negative matching, undo, manual delete')
}

async function exerciseNotification(application,page) {
  await application.evaluate(({Notification})=>{ Notification.isSupported=()=>false })
  const [panel] = await Promise.all([
    application.waitForEvent('window',{timeout:6000}),
    page.evaluate(async()=>{
      const api=window.onemail
      const settings=await api.getSettings()
      await api.saveSettings({...settings,notifications:{...settings.notifications,enabled:true,floatingPanel:true,showPreview:true,onlyVip:false,quietHours:{...settings.notifications.quietHours,enabled:false}}})
      const rule={id:'notify-test',name:'浮窗',enabled:false,match:'all',accountIds:['studio'],
        conditions:[{field:'subject',operator:'contains',value:'北岸账户'}],actions:[{type:'notify'}]}
      await api.applyRules(rule,['studio|INBOX|0'])
    })
  ])
  panel.setDefaultTimeout(4500)
  await panel.locator('#copy').waitFor()
  assert(!/083\s*216/.test(await panel.locator('body').innerText()))
  await panel.locator('#copy').click()
  await panel.locator('#copy').filter({hasText:'已复制'}).waitFor()
  assert.equal(await application.evaluate(({clipboard})=>clipboard.readText()),'083216')
  await page.evaluate(async()=>{
    const settings=await window.onemail.getSettings()
    await window.onemail.saveSettings({...settings,notifications:{...settings.notifications,enabled:false,floatingPanel:false}})
  })
  console.log('OK Floating notification masks the code and copies only on request')
}

async function exerciseDelivery(page, check) {
  const request={accountId:'studio',subject:'Transport check',from:'sales@example.test',to:[{name:'',email:'client@example.test'}],cc:[],bcc:[],
    text:'I will send the files.',html:'<p>I will send the files.</p>',attachments:[],references:[],keepTask:true,followUpDays:2}
  const invalid = await page.evaluate(async request=>{
    try {await window.onemail.scheduleMail({...request,sendAt:Date.now()+60000,from:'unknown@example.test'})}
    catch {return true}
    return false
  },request)
  check('Invalid sender blocked',invalid)
  const first=await page.evaluate(mail=>window.onemail.scheduleMail({...mail,sendAt:Date.now()}),request)
  const waitForDelivery = async status=>{
    const deadline = Date.now()+20000
    while (Date.now()<deadline) {
      const queue=await page.evaluate(()=>window.onemail.listScheduled())
      const current=queue.find(row=>row.id===first.id)
      if (current?.status===status) return
      if (current?.lastError) throw new Error(current.lastError)
      await page.waitForTimeout(100)
    }
    throw new Error('Local SMTP delivery timed out')
  }
  await waitForDelivery('sending')
  const second=await page.evaluate(mail=>window.onemail.scheduleMail({...mail,sendAt:Date.now()+60000}),request)
  await page.evaluate(id=>window.onemail.rescheduleMail(id,Date.now()+7200000),second.id)
  await waitForDelivery(undefined)
  const queue=await page.evaluate(()=>window.onemail.listScheduled())
  check('Slow local SMTP submits exactly once without clobbering queue',received.length===1 && received[0].includes('sales@example.test') && queue.length===1 && queue[0].sendAt>Date.now()+7100000)
  await page.evaluate(id=>window.onemail.cancelScheduled(id),second.id)
  const flow=await page.evaluate(()=>window.onemail.listFlow({accountIds:['studio']}))
  check('Delivery preserves independent promise and waiting records',new Set(flow.items
    .filter(item=>item.source==='manual' && ['promise','waiting'].includes(item.kind)).map(item=>item.kind)).size===2)
  const result=await page.evaluate(async mail=>{
    const api=window.onemail
    const messageId='studio|INBOX|11'
    await api.addInvitation(messageId)
    const response={...mail,from:'studio@example.test',calendarReply:{messageId,response:'ACCEPTED'},keepTask:false,followUpDays:undefined}
    const results=await Promise.allSettled([api.sendMail(response),api.sendMail(response)])
    const status=await api.inviteStatus(messageId)
    await api.inviteStatus('studio|INBOX|12')
    const old=await api.inviteStatus(messageId)
    return {accepted:results.filter(item=>item.status==='fulfilled').length,status,old}
  },request)
  check('Concurrent RSVP writes one MIME response',result.accepted===1 && result.status.response==='ACCEPTED' && received.length===2 && /method=REPLY/i.test(received[1]))
  check('Cancellation removes event and makes original stale',result.old.stale && !result.old.added)
}

async function main() {
  await new Promise(resolve=>smtp.listen(0,'127.0.0.1',resolve))
  await seed(smtp.server.address().port)
  console.log('Profile', profile)
  const application = await electron.launch({
    executablePath: process.argv[2] || require('electron'),
    args: process.argv[2] ? [] : [root],
    env: { ...process.env, ONEMAIL_USER_DATA: profile },
    timeout: 30_000
  })
  const page = await application.firstWindow()
  const errors = []
  page.on('console',event=>{if (/violates.*Content Security Policy/i.test(event.text())) errors.push(event.text())})
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(7_000)
  const check = (label, condition) => {
    assert(condition, label)
    console.log('OK', label)
  }
  const row = (subject) => page.locator('.message-row').filter({ hasText: subject }).first()
  const screenshot = async (name) => {
    await page.waitForTimeout(180)
    await page.screenshot({ path: path.join(profile, `${name}.png`) })
  }
  const waitOpened = async suffix => {
    const deadline = Date.now() + 12000
    while (Date.now() < deadline) {
      const paths = await application.evaluate(() => globalThis.__openedPaths || [])
      if (paths.some(file => file.toLowerCase().endsWith(suffix))) return paths
      await page.waitForTimeout(100)
    }
    throw new Error(`Expected ${suffix} to open with the system app`)
  }
  try {
    const exportsDir = path.join(profile,'exports')
    fs.mkdirSync(exportsDir)
    await application.evaluate(({dialog,shell}, folder)=>{
      dialog.showOpenDialog = async()=>({canceled:false,filePaths:[folder]})
      dialog.showSaveDialog = async()=>({canceled:false,filePath:`${folder}/invoice.xlsx`})
      globalThis.__openedPaths = []
      shell.openPath = async filePath => { globalThis.__openedPaths.push(filePath); return '' }
    },exportsDir)
    await page.locator('.ah-board').waitFor()
    await page.locator('.mail-tab:not(.assistant-tab) .mail-tab-main').first().click()
    await page.locator('.today-home').waitFor()
    await page.locator('.nav-link[data-view="inbox"]').click()
    await page.locator('.message-row').first().waitFor()
    await page.waitForTimeout(1200)
    check('Automatic preview keeps unread state', await page.evaluate(async () => (await window.onemail.getMessage('studio|INBOX|0')).unread))
    const recovery = await page.evaluate(async()=>{
      const api=window.onemail
      const [mail]=await api.listScheduled()
      let blocked=false
      try {await api.rescheduleMail(mail.id,Date.now()+60000,false)} catch {blocked=true}
      const draft=await api.cancelScheduled(mail.id)
      return {blocked, status:mail.status, restored:(await api.listDrafts()).some(row=>row.id===draft.id && row.text==='待核实')}
    })
    check('Interrupted send requires review and can be recovered without resubmission',recovery.blocked && recovery.status==='uncertain' && recovery.restored && received.length===0)
    await row('登录你的北岸账户').click()
    await page.locator('.core-info-card[data-kind="otp"] .core-info-value').filter({ hasText: '083 216' }).waitFor()
    check('OTP card preserves leading zero', true)
    await page.locator('.core-info-card[data-kind="otp"] .core-info-actions .btn.primary').click()
    await page.locator('.core-info-card button').filter({hasText:'已复制'}).waitFor()
    assert.equal(await application.evaluate(({clipboard})=>clipboard.readText()),'083216')
    await screenshot('otp-card')

    await row('11 月电子发票已开具').click()
    await page.locator('.core-info-card[data-kind="invoice"] .core-info-value').filter({ hasText: '1,280.00' }).waitFor()
    check('Invoice card shows amount', true)
    const invoiceMail=await page.evaluate(()=>window.onemail.getMessage('studio|INBOX|1'))
    check('Optional invoice support instructions stay out of tasks',invoiceMail.task==='other')
    const geometry = () => page.locator('.reader-body-with-core').evaluate(container=>{
      const card = container.querySelector('aside').getBoundingClientRect()
      const body = container.querySelector('.html-frame').getBoundingClientRect()
      return {gap:card.left-body.right,body:body.width,width:card.width,above:card.bottom<=body.top+1,overflow:container.scrollWidth>container.clientWidth+1}
    })
    const wide = await geometry()
    check('Wide card sits alongside readable body',wide.width===216 && wide.body>=388 && wide.gap>=19 && !wide.overflow)
    await screenshot('invoice-card')
    await page.locator('.core-info-actions button').filter({hasText:'打开'}).first().click()
    await waitOpened('.pdf')
    check('Invoice attachment opens with the system PDF app',await page.locator('.file-preview').count()===0)
    await page.locator('.core-info-actions .primary').click()
    await page.locator('.toast').filter({hasText:'已保存'}).waitFor()
    check('Invoice download is byte-identical',fs.readFileSync(path.join(exportsDir,'发票.pdf')).equals(fs.readFileSync(path.join(profile,'发票.pdf'))))
    const resize = width => application.evaluate(({BrowserWindow},w)=>BrowserWindow.getAllWindows().find(win=>win.isVisible()).setSize(w,800),width)
    await resize(1150)
    await page.waitForTimeout(380)
    const compact = await geometry()
    check('Compact card precedes body',compact.above && !compact.overflow)
    await screenshot('compact-invoice')
    await resize(935)
    await page.waitForTimeout(350)
    const narrow = await geometry()
    check('Small reader stacks actions without horizontal overflow',narrow.above && !narrow.overflow && narrow.width<440 &&
      await page.locator('.core-info-card').evaluate(card=>getComputedStyle(card).display==='flex'))
    await screenshot('narrow-invoice')
    for (const [width,zoom] of [[1240,1.25],[1420,1.5]]) {
      await resize(width)
      await application.evaluate(({BrowserWindow},factor)=>BrowserWindow.getAllWindows().find(win=>win.isVisible()).webContents.setZoomFactor(factor),zoom)
      await page.waitForTimeout(260)
      const layout=await geometry()
      check(`Reader stays clear at ${zoom*100}%`,!layout.overflow && (layout.above || layout.gap>=19))
    }
    await application.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(win=>win.isVisible()).webContents.setZoomFactor(1))
    await resize(1480)
    await page.waitForTimeout(300)
    await page.locator('.core-info-hide').click()
    await page.locator('.attachment-chip').filter({hasText:'发票.pdf'}).waitFor()
    await row('登录你的北岸账户').click()
    await page.locator('[data-kind="otp"]').waitFor()
    await row('11 月电子发票已开具').click()
    await page.locator('.attachment-chip').filter({hasText:'发票.pdf'}).waitFor()
    check('Card dismissal survives reopening and restores file actions',await page.locator('.core-info-card').count()===0)
    await page.locator('.reader-pane .pill-button').filter({hasText:'信息'}).click()
    await page.locator('.core-info-card').waitFor()
    const setReading = patch=>page.evaluate(async update=>{
      const settings=await window.onemail.getSettings()
      await window.onemail.saveSettings({...settings,reading:{...settings.reading,...update}})
    },patch)
    await setReading({hiddenCards:['invoice']})
    await page.locator('.core-info-card').waitFor({state:'hidden'})
    await setReading({hiddenCards:[],cardDisabledAccounts:['studio']})
    await page.locator('.attachment-chip').filter({hasText:'发票.pdf'}).waitFor()
    await setReading({cardDisabledAccounts:[]})
    await page.locator('.core-info-card[data-kind="invoice"]').waitFor()
    check('Per-kind and per-account preferences apply live',true)

    await row('邀请你参加冬季新品评审会').click()
    await page.locator('.core-info-card[data-kind="meeting"]').waitFor()
    await page.getByRole('button', { name: '加入本地日历' }).click()
    await page.locator('.toast').filter({ hasText: '已加入本地日历' }).waitFor()
    const savedEvent = (await page.evaluate(() => window.onemail.listCalendar()))[0]
    check('Meeting card adds local event', savedEvent?.start === Date.UTC(2026, 11, 14, 14, 0))
    await page.getByRole('button', { name: '回复接受' }).click()
    await page.locator('.composer').waitFor()
    check('Meeting acceptance starts a reply draft', (await page.locator('.composer').innerText()).includes('接受'))
    await page.locator('.composer [title="关闭"]').click()
    for (const [subject,kind] of [['已送到清风驿站','parcel'],['请评审页面文案','request'],['Design update','foreign'],['设计周刊','digest']]) {
      await row(subject).click()
      await page.locator(`.core-info-card[data-kind="${kind}"]`).waitFor()
      check(`Card kind ${kind}`,await page.locator('.core-info-card').count()===1)
    }
    for (const subject of ['周末随笔','发票开通通知']) {
      await row(subject).click()
      await page.locator('.reader-subject').filter({hasText:subject}).waitFor()
      check('Ordinary and quoted mail have no false card',await page.locator('.core-info-card').count()===0)
    }
    await row('两个设备登录验证').click()
    await page.locator('.core-info-card select').waitFor()
    check('Multiple codes require a choice',await page.locator('.core-info-actions .primary').isDisabled())
    await page.locator('.core-info-card select').selectOption('005566')
    await page.locator('.core-info-actions .primary').click()
    await page.locator('.core-info-card button').filter({hasText:'已复制'}).waitFor()
    assert.equal(await application.evaluate(({clipboard})=>clipboard.readText()),'005566')
    await row('邀请的时区未识别').click()
    await page.locator('.core-info-card[data-kind="meeting"]').waitFor()
    check('Unknown time zone suppresses RSVP',await page.locator('.core-info-actions button').count()===0)
    await row('会议邀请 · 设计复盘').click()
    await page.locator('.core-info-value').filter({hasText:'14:00'}).waitFor()
    check('Chinese meeting time and place recognized', (await page.locator('.core-info-card').innerText()).includes('青山会议室'))
    await row('失效登录凭证').click()
    await page.locator('.core-info-card').filter({hasText:'已过期'}).waitFor()
    check('Expired OTP cannot be copied',await page.locator('.core-info-card .primary').isDisabled())
    await row('年度工作坊').click()
    await page.locator('.core-info-card[data-kind="meeting"]').waitFor()
    const allDay=await page.locator('.core-info-value').innerText()
    check('All-day event respects exclusive end date',allDay.includes('14') && allDay.includes('15') && !allDay.includes('16'))

    await page.locator('.list-scroll').evaluate(element=>element.scrollTop=0)
    await row('网站合同请确认').click()
    await page.locator('.core-info-card[data-kind="contract"]').waitFor()
    await page.locator('.card-choice summary').click()
    await page.locator('.card-options button').filter({hasText:'待处理'}).click()
    await page.locator('.core-info-card[data-kind="request"]').waitFor()
    await row('请评审页面文案').click()
    await page.locator('.reader-subject').filter({hasText:'请评审页面文案'}).waitFor()
    await row('网站合同请确认').click()
    await page.locator('.reader-subject').filter({hasText:'网站合同请确认'}).waitFor()
    await page.locator('.core-info-card[data-kind="request"]').waitFor()
    check('Manual choice overrides competing card after reopening',(await page.evaluate(()=>window.onemail.getMessage('studio|INBOX|3'))).cardPreference==='request')
    await page.locator('.card-choice summary').click()
    await page.getByRole('button',{name:'恢复自动识别'}).click()
    await page.locator('.core-info-card[data-kind="contract"]').waitFor()
    const textSearch = await page.evaluate(() => window.onemail.listAttachmentItems({ text: 'ZX88', limit: 50 }))
    check('Cached text attachment content is searchable', textSearch.some((item) => item.attachment.filename === '扫描件.txt'))
    const pdfSearch = await page.evaluate(() => window.onemail.listAttachmentItems({ text: 'ZZPDF2026', limit: 50 }))
    check('Cached PDF search identifies the page and source excerpt', pdfSearch.some((item) => item.attachment.filename === 'searchable.pdf' && item.match?.page===1 && item.match.excerpt.includes('ZZPDF2026')))
    await checkCardSwitching(application,page)

    await page.locator('.nav-link[title="已发送"]').click()
    await row('网站改版报价已发送').click()
    await page.locator('.reader-subject').filter({ hasText: '网站改版报价已发送' }).waitFor()
    await page.locator('.reply-actions .primary').click()
    await page.locator('.inline-compose header').filter({ hasText: '客户甲' }).waitFor()
    check('Reply to sent mail targets the external recipient', !(await page.locator('.inline-compose header').innerText()).includes('工作室'))
    await page.locator('.inline-compose [title="收起并保存"]').click()

    await page.locator('.nav-link[title="今日"]').click()
    await page.locator('.day-all-tasks').first().click()
    await page.locator('.today-item').first().waitFor()
    const completedSubject = await page.locator('.today-item').first().locator('b').innerText()
    await page.locator('.today-item').first().click()
    await page.locator('.today-actions').getByRole('button',{name:'完成',exact:true}).click()
    await page.locator('.today-tabs button').filter({hasText:'已完成'}).locator('span').filter({ hasText: /[1-9]/ }).waitFor()
    check('Today completion moves item to Done', !(await page.locator('.today-list').innerText()).includes(completedSubject))
    await page.getByRole('button',{name:'新建事项',exact:true}).click()
    await page.locator('.mini-modal input').fill('准备下周演示环境')
    await page.locator('.mini-modal button.primary').click()
    await page.locator('.today-item').filter({hasText:'准备下周演示环境'}).waitFor()
    check('Manual task does not require a source email',true)

    await page.locator('.nav-link[title="附件中心"]').click()
    await page.locator('.attachment-center').waitFor()
    await page.locator('.attachment-search input').fill('ZZPDF2026')
    await page.locator('.attachment-match').filter({hasText:'ZZPDF2026'}).waitFor()
    await application.evaluate(() => { globalThis.__openedPaths = [] })
    await page.locator('.attachment-center-row').first().click()
    await waitOpened('.pdf')
    check('Attachment center opens the matched file with the default app',await page.locator('.attachment-preview-area').count()===0)
    await page.locator('.attachment-search input').clear()
    await page.locator('.attachment-kinds button').filter({ hasText: '发票' }).click()
    await page.locator('.attachment-center-row').filter({ hasText: '发票.pdf' }).waitFor()
    check('Attachment center filters invoices',await page.locator('.attachment-center-head button').innerText()==='导出清单')
    await page.getByRole('button',{name:'标记已报销'}).click()
    await page.getByRole('button',{name:'撤回报销标记'}).waitFor()
    await page.locator('.attachment-center-head .btn').click()
    await page.locator('.toast').filter({hasText:'invoice.xlsx'}).waitFor()
    const zip=await JSZip.loadAsync(fs.readFileSync(path.join(exportsDir,'invoice.xlsx')))
    const sheet=await zip.file('xl/worksheets/sheet1.xml').async('string')
    check('XLSX includes invoice date and reimbursement',sheet.includes('已报销') && sheet.includes('1,280.00') && sheet.includes('发票.pdf') && sheet.includes('2026年12月14日'))
    await screenshot('attachment-center')
    const batch = await page.evaluate(()=>window.onemail.saveAttachmentBatch([
      {messageId:'studio|INBOX|3',part:'scan'},{messageId:'studio|INBOX|3',part:'scan'},{messageId:'studio|INBOX|3',part:'missing'}
    ]))
    check('Batch saves successful parts once and identifies failures',batch.count===1 && batch.failed.length===1 && batch.failed[0].includes('missing'))

    await page.locator('.nav-link[title="发件箱"]').click()
    await page.locator('.outbox-view').waitFor()
    await page.evaluate(async () => window.onemail.scheduleMail({
      accountId: 'studio', to: [{ name: '客户甲', email: 'client@example.test' }], cc: [], bcc: [], subject: '待发送测试',
      text: '测试', html: '<p>测试</p>', references: [], attachments: [], sendAt: Date.now() + 3_600_000
    }))
    await page.locator('.today-header button').click()
    await page.locator('.outbox-row').filter({ hasText: '待发送测试' }).waitFor()
    check('Outbox lists queued mail', true)
    await page.locator('.outbox-row').filter({ hasText: '待发送测试' }).locator('[title="取消发送"]').click()
    await page.locator('.outbox-row').filter({ hasText: '待发送测试' }).waitFor({ state: 'hidden' })

    await page.locator('.nav-link[title="清理中心"]').click()
    await page.locator('.cleanup-view').waitFor()
    await page.locator('.cleanup-categories button').filter({ hasText: '过期验证码' }).click()
    await page.locator('.cleanup-row').filter({hasText:'失效登录凭证'}).click()
    await page.locator('.cleanup-actions .btn').filter({hasText:'归档'}).click()
    await page.locator('.toast').filter({hasText:'7 秒'}).locator('.undo-action').click()
    check('Cleanup undo preserves source and masks OTP',await page.locator('.cleanup-row').count()===1 && !(await page.locator('.cleanup-view').innerText()).includes('001289'))

    await page.locator('.nav-link[title="项目"]').click()
    await page.locator('.projects-view').waitFor()
    await page.locator('.project-mail-list button').first().waitFor()
    check('Project view aggregates matching mail', true)
    await page.locator('.project-stats button').filter({hasText:'报价对照'}).click()
    await page.locator('.project-comparison tr').filter({hasText:'15,600'}).waitFor()
    check('Quote comparison keeps missing terms visible',await page.locator('.project-comparison tbody tr').count()===2 && (await page.locator('.project-comparison').innerText()).includes('待核实'))
    await screenshot('quotes')
    await page.locator('.project-comparison button').filter({hasText:'15,600'}).click()
    await page.frameLocator('.html-frame').locator('mark[data-source]').first().waitFor()
    await page.locator('.nav-link[title="项目"]').click()
    await page.getByRole('button',{name:'关联邮件',exact:true}).click()
    await page.locator('.project-picker label').filter({hasText:'周末随笔'}).click()
    await page.locator('.project-picker button.primary').click()
    await page.locator('.project-mail-list button').filter({hasText:'周末随笔'}).waitFor()
    check('A manually linked message supplements keyword results',true)

    const saved = { id: 'saved-e2e', name: '合同搜索', text: 'from:example.test 合同', createdAt: Date.now() }
    await page.evaluate((item) => window.onemail.saveSavedSearch(item), saved)
    await page.evaluate(() => window.onemail.listSavedSearches())
    await page.reload()
    await page.locator('.sidebar').waitFor()
    await page.getByText('智能视图', { exact: true }).waitFor()
    check('Saved smart views persist', await page.getByText('合同搜索', { exact: true }).isVisible())

    await page.evaluate(async () => {
      const settings = await window.onemail.getSettings()
      await window.onemail.saveSettings({ ...settings, general: { ...settings.general, sendUndoSeconds: 3 } })
    })
    await page.locator('.new-message').click()
    await page.getByPlaceholder('name@example.com').fill('client@example.test')
    await page.getByPlaceholder('邮件主题').fill('撤销发送测试')
    await page.locator('.composer-editor').fill('这封邮件应先进入短时撤销队列。')
    await page.keyboard.press('Control+Enter')
    await page.locator('.toast').filter({ hasText: '3 秒后发送' }).waitFor()
    await page.locator('.toast .undo-action').click()
    await page.locator('.composer').waitFor()
    check('Undo send cancels queue and restores draft', (await page.evaluate(() => window.onemail.listScheduled())).length === 0)
    await page.locator('.composer [title="关闭"]').click()

    await page.locator('.new-message').click()
    await page.locator('.composer-field select').nth(1).selectOption({ label: 'sales@example.test' })
    await page.getByPlaceholder('name@example.com').fill('client@example.test')
    await page.getByPlaceholder('邮件主题').fill('别名验证')
    await page.locator('.composer-editor').fill('这是一封测试邮件。')
    await page.keyboard.press('Control+Enter')
    await page.locator('.composer').waitFor({state:'hidden'})
    const aliasQueued = (await page.evaluate(()=>window.onemail.listScheduled()))
      .find(item => item.subject === '别名验证')
    check('Direct send uses the selected alias without a preview step',
      aliasQueued?.from === 'sales@example.test' && await page.locator('.send-preview').count() === 0)
    if (aliasQueued) await page.evaluate(id=>window.onemail.cancelScheduled(id),aliasQueued.id)
    await page.locator('.new-message').click()
    await page.getByPlaceholder('name@example.com').fill('client@example.test')
    await page.getByPlaceholder('邮件主题').fill('定时发送保留')
    await page.locator('.composer-editor').fill('这封邮件应保留定时发送时间。')
    await page.locator('.send-caret').click()
    await page.locator('.send-menu button').first().click()
    await page.locator('.composer').waitFor({state:'hidden'})
    const scheduled = (await page.evaluate(()=>window.onemail.listScheduled()))
      .find(item => item.subject === '定时发送保留')
    check('Scheduled send closes the composer directly without losing the chosen time',scheduled && scheduled.sendAt>Date.now()+3500000)
    await page.evaluate(id=>window.onemail.cancelScheduled(id),scheduled.id)
    await page.locator('.new-message').click()
    await page.locator('.composer-editor').press('/')
    await page.locator('.phrase-item button').first().click()
    check('Slash inserts phrase at caret',!(await page.locator('.composer-editor').innerText()).includes('/'))
    await page.getByPlaceholder('name@example.com').fill('client@example.test')
    await page.locator('.composer-editor').fill('/报价')
    await page.locator('.phrase-item b').filter({hasText:'索取报价'}).waitFor()
    await page.locator('.composer-editor').press('Enter')
    check('Named slash command replaces trigger and resolves recipient',(await page.locator('.composer-editor').innerText()).includes('含税报价'))
    await page.getByPlaceholder('邮件主题').fill('含税报价 2300 元')
    await page.locator('.composer-editor').fill('含税报价 2600 元。会议时间 16:30 至 15:00。')
    await page.locator('.composer-check-trigger').click()
    await page.locator('.send-checks').filter({hasText:'2600'}).waitFor()
    check('Inline send checks catch inconsistent totals and reversed meeting times',
      (await page.locator('.send-checks').innerText()).includes('会议结束时间') && await page.locator('.send-preview').count() === 0)
    await page.keyboard.press('Escape')
    await page.locator('.composer').waitFor({state:'hidden'})
    await exerciseRules(application,page, exportsDir, screenshot)
    await exerciseNotification(application,page)
    await exerciseDelivery(page, check)
    await page.evaluate(async()=>{
      const settings=await window.onemail.getSettings()
      await window.onemail.saveSettings({...settings,general:{...settings.general,language:'en'},appearance:{...settings.appearance,theme:'dark'}})
    })
    await page.reload()
    await page.locator('.mail-tab:not(.assistant-tab) .mail-tab-main').first().click()
    await page.locator('html[data-theme="dark"] .today-home').waitFor()
    await screenshot('today-dark')
    await page.locator('.sidebar [data-view="inbox"][title="Inbox"]').click()
    await row('11 月电子发票已开具').click()
    await page.locator('.core-info-card[data-kind="invoice"]').waitFor()
    await screenshot('english-dark')
    check('English and dark theme persist',!/work\.\w+|mail\.core\./.test(await page.locator('body').innerText()))
    assert.deepEqual(errors, [])
  } catch (error) {
    await screenshot('failure')
    console.error('Errors', errors, await page.locator('.toast,.reader-subject,.today-header h1,.attachment-center h1,.outbox-view h1,.cleanup-view h1,.projects-view h1').allTextContents())
    throw error
  } finally {
    await application.close()
  }
}

main().finally(()=>smtp.close()).catch((error) => {
  console.error(error)
  process.exitCode = 1
})
