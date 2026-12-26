// Run after `npm run build`. Everything lives in a fresh profile with reserved example addresses.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const http = require('node:http')
const { _electron: electron } = require('playwright-core')
const sql = require('sql.js')
const JSZip = require('jszip')
const root = path.resolve(__dirname,'..')
const profile = fs.mkdtempSync(path.join(os.tmpdir(),'onemail-inbox-'))
const data = path.join(profile,'data')
fs.mkdirSync(data)
const image = file => path.join(profile,file+'.png')
const inlineBodyFile = path.join(profile,'inline-body.png')
const inlineBodyCid = 'inline-body@onemail'
const save = (name,value) => fs.writeFileSync(path.join(data,name+'.json'),JSON.stringify(value))
const fixture = path.join(profile,'合同说明.txt')
fs.writeFileSync(fixture,'附件预览测试 · 合同说明')

async function createOfficeFixtures() {
  const docx = new JSZip()
  docx.file('[Content_Types].xml','<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
  docx.file('_rels/.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
  docx.file('word/document.xml','<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>项目说明</w:t></w:r></w:p><w:p><w:r><w:t>这是内置 Word 预览内容。</w:t></w:r></w:p></w:body></w:document>')

  const xlsx = new JSZip()
  xlsx.file('[Content_Types].xml','<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
  xlsx.file('xl/workbook.xml','<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="预算表" sheetId="1" r:id="rId1"/></sheets></workbook>')
  xlsx.file('xl/_rels/workbook.xml.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
  xlsx.file('xl/sharedStrings.xml','<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>项目</t></si><si><t>预算</t></si><si><t>设计</t></si><si><t>12000</t></si></sst>')
  xlsx.file('xl/worksheets/sheet1.xml','<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c></row></sheetData></worksheet>')

  const pptx = new JSZip()
  pptx.file('ppt/slides/slide1.xml','<?xml version="1.0"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>年度产品规划</a:t></a:r></a:p><a:p><a:r><a:t>第三季度发布内置预览</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>')
  pptx.file('ppt/slides/slide2.xml','<?xml version="1.0"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>下一步</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>')

  const values = [
    ['office-docx','项目说明.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',docx],
    ['office-xlsx','预算表.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',xlsx],
    ['office-pptx','年度规划.pptx','application/vnd.openxmlformats-officedocument.presentationml.presentation',pptx]
  ]
  const files = []
  for (const [id,filename,contentType,zip] of values) {
    const file = path.join(profile,filename)
    fs.writeFileSync(file,await zip.generateAsync({type:'nodebuffer'}))
    files.push({id,path:file,filename,contentType,size:fs.statSync(file).size})
  }
  return files
}
const requests = []
let active = 0
let peak = 0
let failOnce = false
function aiResponseFor(prompt) {
  let content = '知夏，你好。我选择 A 版，请按这版交给印厂。谢谢！'
  if (prompt.includes('一句话概括')) content = JSON.stringify({
    summary:'今天 16:00 前确认发布会主视觉，交给印厂。',intents:['选 A 版','选 B 版','申请延期'],
    points:[{label:'截止时间',value:'今天 16:00',quote:'请在今天 16:00 前确认'},
      {label:'金额',value:'999 元',quote:'无依据的金额'}]
  })
  if (prompt.includes('noticeably shorter')) content = '知夏，请按 A 版定稿。谢谢！'
  if (prompt.includes('more formal')) content = '感谢你们的努力，烦请采用 A 版。'
  if (prompt.includes('Rewrite the text') && prompt.includes('第一句。第二句。') &&
    !prompt.includes('more formal') && !prompt.includes('noticeably shorter')) content = '第一句，表达更清晰。第二句，原意保持不变。'
  if (prompt.includes('Write an email') && prompt.includes('周五')) content = '各位同事：\n\n请于周五前完成发布检查，并确认各项准备工作已经就绪。\n\n谢谢。'
  if (prompt.includes('Translate')) content = '原邮件的译文'
  if (prompt.includes('Convert this email search')) content = JSON.stringify({from:'林知夏',text:'主视觉'})
  if (prompt.includes('three candidate replies')) content = JSON.stringify(['选 A 版','选 B 版','申请延期'].map(label => ({label,text:label+'，谢谢。'})))
  if (prompt.includes('Classify each email')) content = JSON.stringify(prompt.split('\n').filter(line => line.startsWith('{')).map(line =>
    ({id:JSON.parse(line).id,category:'Primary',important:true})))
  if (prompt.includes("today's brief")) content = JSON.stringify({items:[{index:0,section:'reply',text:'确认主视觉',quote:'请在今天 16:00 前确认'}]})
  return content
}
const server = http.createServer(async (req,res) => {
  if (req.url === '/v1/models') return res.end(JSON.stringify({data:[{id:'local'}]}))
  if (req.url === '/anthropic/v1/messages') {
    let raw = ''
    for await (const chunk of req) raw += chunk.toString()
    const payload = JSON.parse(raw)
    requests.push({prompt:payload.messages.at(-1).content,model:payload.model,stream:Boolean(payload.stream)})
    if (payload.stream) {
      res.writeHead(200,{'content-type':'text/event-stream'})
      res.write(`event: message_start\ndata: ${JSON.stringify({type:'message_start',message:{usage:{input_tokens:12}}})}\n\n`)
      res.write(`event: content_block_start\ndata: ${JSON.stringify({type:'content_block_start',index:0,content_block:{type:'text',text:''}})}\n\n`)
      for (const delta of ['Anthropic ','流式','回答。']) {
        res.write(`event: content_block_delta\ndata: ${JSON.stringify({type:'content_block_delta',index:0,delta:{type:'text_delta',text:delta}})}\n\n`)
      }
      res.write(`event: message_delta\ndata: ${JSON.stringify({type:'message_delta',usage:{output_tokens:5}})}\n\n`)
      res.write(`event: message_stop\ndata: ${JSON.stringify({type:'message_stop'})}\n\n`)
      return res.end()
    }
    return res.end(JSON.stringify({content:[{type:'text',text:'Anthropic 回答。'}],usage:{input_tokens:12,output_tokens:5}}))
  }
  let raw = ''
  for await (const chunk of req) raw += chunk.toString()
  const payload = JSON.parse(raw)
  const prompt = payload.messages.at(-1).content
  requests.push({prompt,model:payload.model,stream:Boolean(payload.stream)})
  if (failOnce) {
    failOnce = false
    return res.writeHead(503).end()
  }
  if (payload.stream) {
    res.writeHead(200,{'content-type':'text/event-stream'})
    if (payload.tools) {
      const tools = payload.messages.filter(message => message.role === 'tool')
      const name = !tools.length ? 'list_mail' : tools.length === 1 ? 'pin_mail' : ''
      const ids = tools.length ? JSON.parse(tools[0].content).map(item => item.id).slice(0,2) : []
      const args = !tools.length ? {limit:2} : {ids,pinned:true}
      const delta = name ? {tool_calls:[{index:0,id:`call-${tools.length}`,type:'function',function:{name,arguments:JSON.stringify(args)}}]} :
        {content:'已经处理所选邮件。[mail:' + JSON.parse(tools[0].content)[1].source + ':' + JSON.parse(tools[0].content)[1].snippet.slice(0, 8) + ']'}
      res.write(`data: ${JSON.stringify({choices:[{delta}]})}\n\n`)
      return res.end('data: [DONE]\n\n')
    }
    const content = aiResponseFor(prompt)
    for (let index = 0; index < content.length; index += 4) {
      const delta = content.slice(index, index + 4)
      res.write(`data: ${JSON.stringify({choices:[{delta:{content:delta}}]})}\n\n`)
      await new Promise(resolve => setTimeout(resolve, 28))
    }
    res.write(`data: ${JSON.stringify({choices:[],usage:{prompt_tokens:70,completion_tokens:30}})}\n\n`)
    return res.end('data: [DONE]\n\n')
  }
  active++
  peak = Math.max(active,peak)
  await new Promise(resolve => setTimeout(resolve,/Translate|slow/.test(prompt) ? 800 : 45))
  active--
  const content = aiResponseFor(prompt)
  res.end(JSON.stringify({choices:[{message:{content}}],usage:{prompt_tokens:70,completion_tokens:30}}))
})

async function seed() {
  const officeFixtures = await createOfficeFixtures()
  fs.writeFileSync(inlineBodyFile,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'))
  const SQL = await sql()
  const db = new SQL.Database()
  db.run(`CREATE TABLE messages (id TEXT PRIMARY KEY,account_id TEXT,folder_path TEXT,uid INTEGER,remote_id TEXT,date INTEGER,
    subject TEXT,from_name TEXT,from_email TEXT,snippet TEXT,unread INTEGER,starred INTEGER,draft INTEGER,
    has_attachments INTEGER,labels TEXT,category TEXT,pinned INTEGER,snoozed_until INTEGER,size INTEGER,json TEXT)`)
  const accounts = ['studio','home'].map((id,index) => ({
    id,email:`${id}@example.test`,displayName:index?'个人邮箱':'工作室',fullName:'陈安',color:'#367adf',
    provider:'imap',auth:'password',sync:'imap',imap:{host:'demo.invalid'},smtp:{host:'demo.invalid'},
    signature:'',aliases:[],enabled:true,hidden:false,notifications:false,createdAt:Date.now()-index
  }))
  save('accounts',accounts)
  save('folders',accounts.flatMap(item => ['INBOX','Sent','Drafts','Archive','Trash','Junk','Projects'].map((name,i) =>
    ({accountId:item.id,name,path:name,kind:['inbox','sent','drafts','archive','trash','spam','custom'][i],total:0,unread:0}))))
  save('labels',accounts.map(item => ({id:'work-'+item.id,accountId:item.id,name:'工作',color:'#2365d0',serverName:'Work',kind:'label'})))
  save('settings',{
    ai:{channels:[{id:'test',name:'本地测试',baseUrl:`http://127.0.0.1:${server.address().port}/v1`,models:['short','long','draft','sort'],apiKey:''}],
      activeChannelId:'test',model:'short',draftModel:'draft',analysisModel:'long',classificationModel:'sort',
      allowMailContent:true,localOnly:true,autoInsights:true,dailyBrief:{enabled:true,time:'23:59'}},
    appearance:{theme:'light'}, reading:{markReadOnOpen:false}, general:{closeToTray:false},
    notifications:{enabled:false,floatingPanel:false},sync:{syncOnLaunch:false,intervalSeconds:9999,idle:false},
    oauth:{microsoftClientId:'11111111-1111-4111-8111-111111111111',googleClientId:'legacy-google-client',tenant:'common'}
  })
  save('contacts',[{
    id:'saved-alice',name:'Alice Zhang',email:'alice@example.test',vip:true,blocked:false,
    messageCount:12,lastSeenAt:Date.now()-3600000,company:'Acme Robotics',accountIds:['studio','home']
  }])
  const weekStart = new Date()
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7))
  weekStart.setHours(0,0,0,0)
  const calendarStart = new Date(weekStart)
  calendarStart.setDate(calendarStart.getDate() + 1)
  calendarStart.setHours(22,0,0,0)
  const calendarEnd = new Date(calendarStart)
  calendarEnd.setDate(calendarEnd.getDate() + 1)
  calendarEnd.setHours(2,0,0,0)
  const timedStart = new Date()
  timedStart.setHours(10,30,0,0)
  const timedEnd = new Date(timedStart)
  timedEnd.setHours(11,30,0,0)
  save('calendar',[
    {
      id:'cross-day-e2e',calendarName:'Personal',color:'#4b6bfb',title:'跨天部署',
      start:calendarStart.getTime(),end:calendarEnd.getTime(),allDay:false,attendees:[],status:'confirmed'
    },
    {
      id:'timed-e2e',calendarName:'Personal',color:'#10b981',title:'项目周会',
      start:timedStart.getTime(),end:timedEnd.getTime(),allDay:false,attendees:[],status:'confirmed'
    }
  ])
  const records = [
    ['林知夏','发布会主视觉定稿确认','阿辰，早上好！\n\n两版主视觉都改好了。A 版保留产品特写，B 版改用团队合照。\n\n请在今天 16:00 前确认选 A 还是 B，我好把定稿交给印厂。\n\n谢谢！\n知夏','Primary'],
    ['周砚','明天的评审能改到下午吗？','明天下午三点你能参加吗？请在今天 17:30 前告诉我。','Primary'],
    ['云栖财务','11 月差旅报销已到账','11 月差旅报销 1,280 元已到账，感谢配合。','Receipts'],
    ['孟可','官网改版 · 文案更新记录','官网首页的品牌故事已经调整为短版。','Updates'],
    ['山野书店','你预订的书到了','请在周三闭店前凭订单到一楼服务台取书。','Updates'],
    ['设计周刊','小屏幕上的图标设计','我们选了三个案例，聊聊尺寸和视觉平衡。','Newsletters'],
    ['云空间','冬季会员优惠','购买会员享八折优惠。','Promotions'],
    ['通知中心','登录验证码 123456','验证码 123456。','Updates'],
    ['王经理','合同附件','请查收合同。','Primary'],
    ['产品团队','Office 文档预览','Word、Excel 和 PowerPoint 附件已整理完成。','Updates'],
    ['项目群','引用内容展示测试','顶部是本次邮件内容。','Primary']
  ]
  const now = Date.now()
  function add(i,account,folder,name,subject,text,category,time,threadId) {
    const id = `${account}|${folder}|${i}`
    const attachments = i === 10 ? [{id:'inline-image',path:inlineBodyFile,filename:'inline-body.png',contentType:'image/png',size:fs.statSync(inlineBodyFile).size,contentId:inlineBodyCid,inline:true}] : i === 0 || i === 8
      ? [{id:'part',path:fixture,filename:'合同说明.txt',contentType:'text/plain',size:36}]
      : i === 9 ? officeFixtures : []
    const file = attachments.length > 0
    const sender = folder==='Sent' ? `${account}@example.test` : `user${i}@example.test`
    const recipient = folder==='Sent' ? `user${i+1}@example.test` : `${account}@example.test`
    const quoted = i === 10
      ? `<p>顶部是本次邮件内容。</p><blockquote type="cite">${Array(5).fill('这是一段需要折叠的历史引用内容，用于保持正文干净和易读。').map(item => `<p>${item}</p>`).join('')}</blockquote>`
      : text.split('\n\n').map(line => `<p>${line}</p>`).join('')
    const mail = {id,accountId:account,folderPath:folder,uid:i,remoteId:null,date:new Date(time).toISOString(),subject,
      from:{name,email:sender},to:[{name:folder==='Sent'?'客户':'陈安',email:recipient}],cc:[],bcc:[],replyTo:[],date:time,
      snippet:text.slice(0,100),text,html:quoted,rawHeaders:{},references:[],
      unread:i%3 === 1,starred:i===3,answered:false,draft:false,hasAttachments:file,labels:[],category,
      attachments}
    if (i === 10) mail.html = mail.html.replace('<blockquote',`<p><img src="cid:${inlineBodyCid}" alt="inline-body.png"></p><blockquote`)
    db.run('INSERT INTO messages VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [id,account,folder,i,null,time,subject,name,sender,mail.snippet,Number(mail.unread),Number(mail.starred),0,Number(file),'[]',category,0,null,500,JSON.stringify(mail)])
  }
  records.forEach(([name,subject,text,category],i) => add(i,'studio','INBOX',name,subject,text,category,now-i*1900000))
  add(150,'home','INBOX','家人','周末见','个人账户独有内容','Primary',now-13000000)
  add(151,'home','INBOX','商店','电子发票','十一月发票','Receipts',new Date(new Date().getFullYear(),new Date().getMonth()-1,15).getTime())
  add(20,'studio','Sent','陈安','报价确认','历史写作片段，仅工作室使用。','Primary',now-5*86400000,'waiting')
  add(21,'studio','Sent','陈安','已答复的会话','请确认','Primary',now-6*86400000,'answered')
  add(22,'studio','INBOX','客户','已确认','好的。','Primary',now-4*86400000,'answered')
  db.run('BEGIN')
  for(let i=1000;i<11000;i++) add(i,'studio','INBOX','产品团队',`历史记录 ${i}`,'往期产品同步','Updates',now-i*864000)
  db.run('COMMIT')
  fs.writeFileSync(path.join(data,'mail.sqlite'),db.export())
  db.close()
}

async function main() {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
  await seed()
  console.log('Profile',profile)
  const executablePath = process.argv[2] || require('electron')
  const opts = {executablePath, args:process.argv[2]?[]:[root],env:{...process.env,ONEMAIL_USER_DATA:profile},timeout:30000}
  const started = Date.now()
  const app = await electron.launch(opts)
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror',error => errors.push(error.message))
  page.setDefaultTimeout(6000)
  await app.evaluate(({shell}) => {
    globalThis.__openedPaths = []
    shell.openPath = async filePath => { globalThis.__openedPaths.push(filePath); return '' }
  })
  const openedPaths = () => app.evaluate(() => globalThis.__openedPaths || [])
  const waitOpened = async predicate => {
    const deadline = Date.now() + 12000
    while (Date.now() < deadline) {
      const paths = await openedPaths()
      if (paths.some(predicate)) return paths
      await page.waitForTimeout(100)
    }
    throw new Error('Attachment did not open with the system application')
  }
  const screenshot = async name => {
    await page.waitForTimeout(350)
    await page.screenshot({path:image(name), timeout:15000})
  }
  const hit = selector => page.locator(selector).first().click()
  const button = name => page.getByRole('button',{name,exact:true}).first().click()
  const nav = name => hit(`.nav-link[title="${name}"]`)
  const select = async value => {
    if (!value) await page.locator('.account-rail .rail-scope-button').first().click()
    else await page.locator(`.account-rail [data-account-id="${value.slice(2)}"]`).click()
    await page.waitForTimeout(230)
  }
  const resize = async (width,height) => {
    await app.evaluate(({BrowserWindow},size) => BrowserWindow.getAllWindows()[0].setSize(...size),[width,height])
    await page.waitForTimeout(150)
  }
  const config = patch => page.evaluate(async patch => {
    const current = await window.onemail.getSettings()
    for (const [section,options] of Object.entries(patch)) Object.assign(current[section],options)
    await window.onemail.saveSettings(current)
  },patch)
  const mail = id => `.message-row[data-mail="studio|INBOX|${id}"]`
  const waitTitle = text => page.locator('.reader-subject').filter({hasText:text}).waitFor()
  const clickText = (selector,text) => page.locator(selector).filter({hasText:text}).first().click()
  const check = (label,condition) => {assert(condition,label);console.log('OK',label)}
  try {
    await page.locator('.today-home').waitFor()
    if (process.env.ONEMAIL_TEST_THEMES) {
      await hit('.nav-link[data-view="inbox"]')
      await page.locator('.reader-subject').waitFor()
      const open = () => page.locator('.rail-theme-button').last().click()
      const close = async () => {
        await page.keyboard.press('Escape')
        await page.locator('.settings-screen').waitFor({state:'detached'})
      }
      await open()
      await page.locator('.theme-plugin-card').first().waitFor()
      assert.equal(await page.locator('.theme-plugin-card').count(),4)
      await page.waitForFunction(()=>[...document.querySelectorAll('.theme-plugin-card img')].every(img=>img.naturalWidth>0))
      await screenshot('appearance')
      await hit('.adjustments summary')
      await page.locator('.adjustments select').nth(2).selectOption('cards')
      await page.locator('.app-shell[data-rows=cards]').waitFor()
      await close()
      for (const id of ['coast','enoden','liquid','orbit','pure','stationery','paper','sand','carbon','forest','iris','codex','claude','mist']) {
        await open()
        const plugin = ['coast','enoden','liquid','orbit'].includes(id)
        if (plugin) {
          await hit('.theme-plugin-card:has(img[src*="theme-'+id+'"])')
          await page.locator('html[data-theme-plugin="theme-'+id+'"]').waitFor()
          assert.equal(await page.locator('.adjustments').count(),0)
        } else {
          await hit('.style-picker button[data-style="'+id+'"]')
          await page.locator('html[data-style="'+id+'"]:not([data-theme-plugin])').waitFor()
        }
        await close()
        for (const mode of ['dark','light']) {
          await page.locator('.rail-theme-button').nth(mode==='dark'?1:0).click()
          await page.locator('html[data-theme="'+mode+'"]').waitFor()
          await page.locator('.reader-subject').waitFor()
          if (plugin) await page.waitForFunction(()=>document.querySelector('.theme-backdrop')?.style.backgroundImage.includes('onemail-plugin'))
          await screenshot(id+'-'+mode)
        }
        console.log('OK',id)
      }
      await page.reload()
      await page.locator('.app-shell[data-rows=cards]').waitFor()
      await open()
      await hit('.adjustments summary')
      await hit('.adjustments button')
      assert.equal(await page.locator('.app-shell[data-rows]').count(),0)
      assert.deepEqual(errors,[])
      console.log('Themes passed')
      return
    }
    assert.deepEqual(await page.locator('.nav-scroll > .nav-link').evaluateAll(nodes => nodes.slice(0,2).map(node => node.dataset.view)), ['today','inbox'])
    await page.locator('.day-accounts button').nth(1).click()
    await page.locator('.day-mail').first().waitFor()
    await hit('.day-accounts button')
    await hit('.day-metrics button:nth-of-type(2)')
    await page.locator('.day-mail').first().waitFor()
    await hit('.day-metrics button:nth-of-type(3)')
    await page.locator('.day-mail').first().waitFor()
    await hit('.day-metrics button:first-of-type')
    await page.locator('.day-mail').first().waitFor()
    await screenshot('today')
    const subject = await page.locator('.day-mail > span').first().innerText()
    await hit('.day-mail')
    await page.locator('h3:has(+ .peek-meta)').filter({hasText:subject}).waitFor()
    await page.reload()
    await page.locator('.today-home').waitFor()
    await hit('.nav-link[data-view="inbox"]')
    await page.locator('.reader-subject').waitFor()
    console.log('First mail after migration (ms)',Date.now()-started)
    assert.equal(await page.locator('.mail-insights').count(),0)
    assert.equal(await page.locator('.core-info-card').count(),0)
    const navTitles = await page.locator('.inbox-nav .nav-link').evaluateAll(nodes => nodes.map(node => node.getAttribute('title')))
    assert(navTitles.includes('星标'))
    assert(navTitles.includes('重要联系人'))
    assert.equal(navTitles.indexOf('重要联系人'),navTitles.indexOf('星标') + 1)
    assert.equal(navTitles.indexOf('联系人'),navTitles.indexOf('重要联系人') + 1)
    assert.equal(await page.locator('.account-rail [title="通讯录"], .account-rail [title="联系人"]').count(),0)
    assert(!navTitles.includes('更多') && !navTitles.includes('所有邮件') && !navTitles.includes('待回复') && !navTitles.includes('重要邮件'))
    assert.equal(await page.locator('.inbox-nav .nav-section').filter({hasText:'任务'}).count(),0)
    check('Sidebar uses the simplified VIP navigation',true)
    check('Summary panels are removed',true)
    const railDestinations = await page.locator('.rail-footer .rail-app-button').evaluateAll(nodes => nodes.map(node => node.title))
    const themeButtons = page.locator('.rail-theme-switch .rail-theme-button')
    assert.deepEqual(railDestinations,['插件市场','日历'])
    assert.equal(await themeButtons.count(),3)
    assert.deepEqual(await themeButtons.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label'))),['浅色','深色','桌面主题'])
    const footerBox = await page.locator('.rail-footer').boundingBox()
    const bottomBox = await page.locator('.rail-bottom').boundingBox()
    assert(footerBox && bottomBox && footerBox.y + footerBox.height <= bottomBox.y)
    await themeButtons.nth(1).click()
    await page.locator('html[data-theme="dark"]').waitFor()
    await themeButtons.nth(0).click()
    await page.locator('html[data-theme="light"]').waitFor()
    await themeButtons.nth(2).click()
    await page.locator('.settings-head h1').filter({hasText:'外观'}).waitFor()
    await page.keyboard.press('Escape')
    await page.locator('.settings-screen').waitFor({state:'detached'})
    check('Left rail moves app shortcuts up and adds light, dark and theme buttons',true)
    await hit(mail(7))
    await waitTitle('登录验证码')
    await page.locator('.core-info-card[data-kind="otp"]').waitFor()
    await button('复制验证码')
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()),'123456')
    check('Only OTP keeps an actionable quick-copy card',true)
    await hit('.inbox-nav [data-view="contacts"]')
    await page.locator('.contacts-view').waitFor()
    await screenshot('contacts')
    assert.equal(await page.locator('.contacts-accounts').count(),0)
    assert.equal(await page.locator('.contact-stats').count(),0)
    assert.equal(await page.locator('.contacts-detail > .input, .contacts-detail > .textarea').count(),0)
    await page.locator('.contact-row-mail').filter({hasText:'user0@example.test'}).waitFor()
    await page.locator('.contacts-detail .contact-mail-direction.received').first().waitFor()
    await page.locator('.contacts-detail .contact-mail-group[data-period="today"]').waitFor()
    check('Contact detail removes account strip, statistics and notes',true)
    await page.locator('.contacts-search input:not([type="file"])').fill('Acme')
    await page.locator('.contact-row-mail').filter({hasText:'alice@example.test'}).waitFor()
    assert.match(await page.locator('.contact-row.active').innerText(),/alice@example\.test/)
    await page.locator('.contact-search-clear').click()
    assert.equal(await page.locator('.contacts-search input:not([type="file"])').inputValue(),'')
    check('Contact search covers company and auto-selects the filtered result',true)
    await page.locator('.contacts-search input:not([type="file"])').fill('user21@example.test')
    await page.locator('.contact-row.active').filter({hasText:'user21@example.test'}).waitFor()
    await page.locator('.contacts-detail .contact-mail-direction.sent').waitFor()
    await page.locator('.contacts-detail .contact-mail-group[data-period="sevenDays"]').waitFor()
    await page.locator('.contact-search-clear').click()
    check('Contact emails show sent or received direction and date groups',true)
    await hit('.account-rail [title="设置"]')
    await page.locator('.settings-screen').waitFor()
    await hit('.settings-nav [data-tab="accounts"]')
    await hit('[data-setting="accounts.add"]')
    await page.locator('.settings-screen .acct-provider-option').first().waitFor()
    await hit('.acct-back')
    await page.locator('.settings-nav [data-tab="accounts"][aria-current]').waitFor()
    await hit('.settings-done')
    await page.locator('.contact-row-mail').filter({hasText:'user151@example.test'}).waitFor()
    check('Settings and account setup preserve the current contacts filter',true)
    await select('a:studio')
    await page.locator('.reader-subject').waitFor()
    const oauth = await page.evaluate(async () => (await window.onemail.getSettings()).oauth)
    assert(oauth.microsoftClientId && oauth.microsoftClientId !== '11111111-1111-4111-8111-111111111111')
    assert.equal(oauth.googleClientId, '')
    check('Legacy OAuth client settings are cleared',true)
    const officePreviews = await page.evaluate(async () => {
      const ids = ['office-docx','office-xlsx','office-pptx']
      const result = {}
      for (const id of ids) result[id] = await window.onemail.previewAttachment('studio|INBOX|9',id)
      return result
    })
    assert.equal(officePreviews['office-docx'].kind,'document')
    assert.match(officePreviews['office-docx'].content,/内置 Word 预览内容/)
    assert.equal(officePreviews['office-xlsx'].kind,'document')
    assert.match(officePreviews['office-xlsx'].content,/预算表/)
    assert.equal(officePreviews['office-pptx'].kind,'document')
    assert.match(officePreviews['office-pptx'].content,/年度产品规划/)
    check('Word, Excel and PowerPoint previews render internally',true)
    const officeRow = page.locator(mail(9))
    await officeRow.scrollIntoViewIfNeeded()
    assert.equal(await officeRow.locator('.message-file-preview').count(),0)
    assert.equal(await officeRow.locator('.message-attachment-indicator').count(),1)
    await app.evaluate(() => { globalThis.__openedPaths = [] })
    await officeRow.locator('.message-attachment-indicator').click()
    await waitOpened(file => file.toLowerCase().endsWith('.docx'))
    assert.equal(await page.locator('.quick-preview-modal,.file-preview').count(),0)
    check('Mail list uses a paperclip indicator instead of attachment filenames',true)
    await hit(mail(9))
    const attachmentBox = await page.locator('.reader-attachments').boundingBox()
    const bodyBox = await page.locator('.reader-body-with-core').boundingBox()
    check('Attachments appear above the message body',!!attachmentBox && !!bodyBox && attachmentBox.y + attachmentBox.height <= bodyBox.y + 1)
    await waitTitle('Office 文档预览')
    await app.evaluate(() => { globalThis.__openedPaths = [] })
    await page.locator('.attachment-chip').first().click()
    await waitOpened(file => file.toLowerCase().endsWith('.docx'))
    assert.equal(await page.locator('.file-preview').count(),0)
    check('Office attachments open with the system application',true)
    await hit(mail(10))
    await waitTitle('引用内容展示测试')
    const quoteFrame = page.frameLocator('.html-frame')
    await quoteFrame.locator('.onemail-quote-toggle').waitFor()
    assert.equal(await quoteFrame.locator('.onemail-quoted.open').count(),0)
    await quoteFrame.locator('.onemail-quote-toggle').click()
    assert.equal(await quoteFrame.locator('.onemail-quoted.open').count(),1)
    const bodyBreak = await quoteFrame.locator('body').evaluate(node => getComputedStyle(node).overflowWrap)
    assert.equal(bodyBreak,'anywhere')
    const bodyImage = quoteFrame.locator('img[alt="inline-body.png"]')
    await bodyImage.waitFor()
    await page.waitForFunction(() => {
      const img=document.querySelector('.html-frame')?.contentDocument?.querySelector('img[alt="inline-body.png"]')
      return Boolean(img && img.complete && img.naturalWidth > 0 && img.src.startsWith('data:image/png;base64,'))
    })
    assert.equal(await page.locator('.reader-status').count(),0)
    check('Inline CID images render in the mail body without being treated as remote content',true)
    check('Mail body normalization and quote folding work',true)
    await hit('.rail-add-button')
    await page.locator('.account-onboarding').waitFor()
    assert.equal(await page.locator('.acct-shortcuts .acct-provider-option').count(), 4)
    await hit('.acct-manual-card')
    await hit('.acct-sidebar [aria-expanded="false"]')
    const providers = page.locator('.acct-sidebar .acct-provider-option')
    assert.equal(await providers.count(), 18)
    for (const id of ['outlook','exchange','feishu','aliyun','exmail','neteaseEnterprise','mail189']) {
      const icon = providers.locator(`[data-provider="${id}"] img`)
      assert.equal(await icon.count(),1)
      await icon.evaluate(node => node.decode())
    }
    check('Mail providers use their official brand images',true)
    check('Provider buttons are borderless with one selected provider',
      await providers.evaluateAll(nodes => nodes.every(node => {
        const style = getComputedStyle(node)
        return style.borderTopWidth === '0px' && style.boxShadow === 'none'
      })) && await page.locator('.acct-provider-option[aria-pressed="true"]').count() === 1)
    const newProviders = await page.evaluate(async () => {
      const emails = ['demo@feishu.cn','demo@aliyun.com','demo@exmail.qq.com','demo@qiye.163.com','demo@189.cn']
      return Promise.all(emails.map(async email => {
        const config = await window.onemail.detectAccount(email)
        return [config.provider, config.imap.host, config.sync]
      }))
    })
    assert.deepEqual(newProviders,[
      ['feishu','imap.feishu.cn','imap'],
      ['aliyun','imap.aliyun.com','imap'],
      ['exmail','imap.exmail.qq.com','imap'],
      ['netease-enterprise','imap.qiye.163.com','imap'],
      ['mail189','imap.189.cn','imap']
    ])
    check('New mailbox providers resolve their IMAP and SMTP servers',true)
    await providers.filter({hasText:'Gmail'}).click()
    await hit('.acct-oauth')
    await page.locator('.acct-hint').filter({hasText:'应用专用密码'}).waitFor()
    await screenshot('provider-import')
    assert.match(await page.locator('.acct-seg button[aria-pressed="true"]').innerText(),/IMAP/)
    assert.equal(await page.locator('.acct-oauth').count(),0)
    check('Gmail without an OAuth client falls back to app-password sign-in',true)
    await providers.filter({hasText:'Exchange'}).click()
    assert.match(await page.locator('.acct-seg button[aria-pressed="true"]').innerText(), /EWS/)
    await hit('[data-panel="server"]')
    await page.locator('#acct-ews-url').waitFor()
    check('Corporate Exchange account setup is available',true)
    await page.locator('.acct-back').click()
    await page.locator('.acct-provider-option').first().waitFor()
    await page.locator('.acct-back').click()
    await page.locator('.list-scroll').evaluate(node => { node.scrollTop = 0 })
    await page.waitForTimeout(220)
    await hit(mail(0))
    await waitTitle('发布会')
    await screenshot('inbox')
    const sender = page.locator(mail(0)).locator('.message-from')
    await sender.click({ button: 'right' })
    const senderMenu = page.locator('.sender-context-menu')
    await senderMenu.waitFor()
    assert.deepEqual(await senderMenu.locator('.context-item span').allTextContents(),[
      '复制邮箱地址','复制姓名与地址','保存为联系人','撰写邮件','查看此联系人的邮件','搜索相关邮件'
    ])
    await screenshot('sender-menu')
    await senderMenu.locator('.context-item').first().click()
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()),'user0@example.test')
    await sender.click({ button: 'right' })
    await page.locator('.sender-context-menu .context-item').filter({hasText:'保存为联系人'}).click()
    await page.waitForFunction(async () => (await window.onemail.listContacts()).some(contact => contact.email === 'user0@example.test'))
    check('Sender context menu copies the address and saves the sender as a contact',true)
    await hit('.account-rail [data-account-id="studio"]')
    await page.locator('.account-rail [data-account-id="studio"][aria-pressed="true"]').waitFor()
    await page.locator(mail(8)).evaluate(row => row.scrollIntoView({ block: 'center' }))
    await hit(mail(8))
    await waitTitle('合同附件')
    await page.waitForTimeout(260)
    const firstTabScroll = await page.locator('.list-scroll').evaluate(node => node.scrollTop)
    assert(firstTabScroll > 0)
    await hit('.mail-tab-new')
    await page.locator('.account-rail .rail-all-mail[aria-pressed="true"]').waitFor()
    await hit('.account-rail [data-account-id="home"]')
    await page.locator('.message-row[data-mail="home|INBOX|150"]').waitFor()
    await hit('.message-row[data-mail="home|INBOX|150"]')
    await waitTitle('周末见')
    assert.equal(await page.locator('.mail-tab').count(), 2)
    await page.locator('.mail-tab-main').first().click()
    await page.locator('.account-rail [data-account-id="studio"][aria-pressed="true"]').waitFor()
    await waitTitle('合同附件')
    await page.waitForTimeout(320)
    const restoredScroll = await page.locator('.list-scroll').evaluate(node => node.scrollTop)
    check('Each tab keeps its own account, selected message and list position',
      Math.abs(restoredScroll - firstTabScroll) < 4 &&
      await page.locator('.account-rail .rail-all-mail').getAttribute('aria-pressed') === 'false')
    await page.locator('.mail-tab').nth(1).locator('.mail-tab-close').click()
    await page.locator('.mail-tab').first().waitFor()
    assert.equal(await page.locator('.mail-tab').count(),1)
    await page.locator('.mail-tab-close').first().click()
    await page.locator('.toast').filter({hasText:'至少保留一个标签页'}).waitFor()
    assert.equal(await page.locator('.mail-tab').count(),1)
    check('Closing the only tab keeps it open and explains why',true)
    await hit('.account-rail .rail-all-mail')
    const customFolders = page.locator('.nav-link[data-folder-key]')
    const folderOrder = await customFolders.evaluateAll(nodes => nodes.map(node => node.dataset.folderKey))
    assert(folderOrder.length >= 2)
    await customFolders.nth(1).click()
    await page.waitForTimeout(180)
    assert.deepEqual(await customFolders.evaluateAll(nodes => nodes.map(node => node.dataset.folderKey)),folderOrder)
    assert.equal(await customFolders.nth(1).getAttribute('aria-current'),'page')
    await customFolders.nth(0).click()
    await page.waitForTimeout(180)
    assert.deepEqual(await customFolders.evaluateAll(nodes => nodes.map(node => node.dataset.folderKey)),folderOrder)
    assert.equal(await customFolders.nth(0).getAttribute('aria-current'),'page')
    check('Selecting a custom folder keeps the folder list order stable',true)
    await page.locator('.folder-nav-row').nth(1).hover()
    await page.locator('.folder-nav-row').nth(1).locator('.folder-pin-button').click()
    await page.waitForTimeout(180)
    assert.equal(await customFolders.first().getAttribute('data-folder-key'),folderOrder[1])
    assert.equal(await page.locator('.folder-nav-row').first().locator('.folder-pin-button').getAttribute('aria-pressed'),'true')
    await page.locator('.folder-nav-row').first().locator('.folder-pin-button').click()
    await page.waitForTimeout(180)
    assert.deepEqual(await customFolders.evaluateAll(nodes => nodes.map(node => node.dataset.folderKey)),folderOrder)
    check('Pinned folders move to the top and can be unpinned',true)
    await hit('.account-rail .rail-all-mail')
    await page.locator('.message-row[data-mail="studio|INBOX|0"]').waitFor()
    await hit(mail(0))
    await waitTitle('发布会')
    const chromeLayout = await page.evaluate(() => {
      const top = document.querySelector('.inbox-top')?.getBoundingClientRect()
      const tabs = document.querySelector('.top-tabs .mail-tab-bar')?.getBoundingClientRect()
      const list = document.querySelector('.list-pane')?.getBoundingClientRect()
      const search = document.querySelector('.list-pane .list-search-box')?.getBoundingClientRect()
      const toggle = document.querySelector('.list-pane .sidebar-toggle')?.getBoundingClientRect()
      const activeTab = document.querySelector('.mail-tab.active')
      const plusButton = document.querySelector('.mail-tab-new')?.getBoundingClientRect()
      const activeRect = activeTab?.getBoundingClientRect()
      const activeStyle = activeTab ? getComputedStyle(activeTab) : null
      const topStyle = document.querySelector('.inbox-top') ? getComputedStyle(document.querySelector('.inbox-top')) : null
      const appRegion = selector => {
        const node = document.querySelector(selector)
        if (!node) return ''
        const style = getComputedStyle(node)
        return (style.getPropertyValue('-webkit-app-region') || style.webkitAppRegion || '').trim()
      }
      return {
        tabsInTop: !!top && !!tabs && tabs.top >= top.top - 1 && tabs.bottom <= top.bottom + 1,
        searchInListTop: !!list && !!search && search.top >= list.top && search.bottom <= list.top + 62,
        toggleInListTop: !!list && !!toggle && toggle.top >= list.top && toggle.bottom <= list.top + 62,
        topSearchRemoved: !document.querySelector('.top-search-center'),
        plusAligned: !!plusButton && !!activeRect && Math.abs((activeRect.top + activeRect.bottom) / 2 - (plusButton.top + plusButton.bottom) / 2) <= 1.1,
        activeDistinct: !!activeStyle && !!topStyle && activeStyle.backgroundColor !== topStyle.backgroundColor &&
          activeStyle.boxShadow !== 'none' && Number(getComputedStyle(activeTab.querySelector('.mail-tab-main')).fontWeight) >= 600,
        dragRegions: {
          tabs: appRegion('.top-tabs'),
          track: appRegion('.mail-tab-track'),
          tab: appRegion('.mail-tab'),
          actions: appRegion('.top-actions'),
          actionButton: appRegion('.top-actions button')
        }
      }
    })
    check('Tabs integrated in top bar', chromeLayout.tabsInTop)
    check('Selected tab stands out and the plus button aligns with the tab row', chromeLayout.activeDistinct && chromeLayout.plusAligned)
    check('Top bar blank areas are draggable while tabs and buttons stay interactive',
      chromeLayout.dragRegions.tabs === 'drag' && chromeLayout.dragRegions.track === 'drag' &&
      chromeLayout.dragRegions.actions === 'drag' && chromeLayout.dragRegions.tab === 'no-drag' &&
      chromeLayout.dragRegions.actionButton === 'no-drag')
    check('Search and sidebar toggle live in list-pane top', chromeLayout.searchInListTop && chromeLayout.toggleInListTop && chromeLayout.topSearchRemoved)
    const allMailStyle = await page.locator('.rail-all-mail').evaluate(node => {
      const button = getComputedStyle(node)
      const icon = getComputedStyle(node.querySelector('.rail-all-icon'))
      return { border: button.borderTopWidth, shadow: button.boxShadow, background: button.backgroundColor,
        iconBorder: icon.borderTopWidth, iconShadow: icon.boxShadow }
    })
    check('All-mail rail button is borderless',
      allMailStyle.border === '0px' && allMailStyle.shadow === 'none' && allMailStyle.background === 'rgba(0, 0, 0, 0)' &&
      allMailStyle.iconBorder === '0px' && allMailStyle.iconShadow === 'none')
    const unread = await page.evaluate(() => window.onemail.mailUnreadByAccount())
    const allUnread = Object.values(unread).reduce((sum,value) => sum + value,0)
    assert.equal(await page.locator('.account-rail .rail-scope-button').first().locator('.rail-unread').getAttribute('aria-label'),`${allUnread} 封未读`)
    assert.equal(await page.locator('.account-rail [data-account-id="studio"] .rail-unread').getAttribute('aria-label'),`${unread.studio} 封未读`)
    check('Account rail unread totals',true)
    await hit('.reader-display-trigger')
    await hit('.reader-zoom .icon-button:last-child')
    assert.equal(await page.locator('.reader-zoom-value').innerText(), '110%')
    await hit('.reader-zoom-value')
    await page.keyboard.press('Escape')
    await page.locator('.reader-display').waitFor({state:'hidden'})
    await waitTitle('发布会')
    check('Escape dismisses reading settings and keeps the message open',true)
    await page.keyboard.press('Control+,')
    await page.locator('.settings-screen').waitFor()
    const dialog = await page.locator('.settings-screen').boundingBox()
    assert(dialog && dialog.x > 0 && dialog.y > 0)
    await resize(1180,800)
    const compactSettings = await page.locator('.settings-screen').evaluate(node => ({ width: node.offsetWidth, height: node.offsetHeight }))
    check('Settings defaults to 960 by 738', compactSettings.width === 960 && compactSettings.height === 738)
    await resize(1600,950)
    const settingsGrip = await page.locator('.settings-resize').boundingBox()
    await page.mouse.move(settingsGrip.x + 8, settingsGrip.y + 8)
    await page.mouse.down()
    await page.mouse.move(settingsGrip.x - 270, settingsGrip.y + 8, { steps: 5 })
    await page.mouse.up()
    const wideSettings = await page.locator('.settings-screen').boundingBox()
    await resize(1480,920)
    const navSelection = await page.locator('.settings-nav [aria-current="page"]').evaluate(node => {
      const style = getComputedStyle(node)
      return { background: style.backgroundColor, shadow: style.boxShadow }
    })
    check('Settings dialog grows by dragging the grip and keeps a flat navigation selection',
      compactSettings && wideSettings && wideSettings.width > compactSettings.width + 250 &&
      navSelection.background === 'rgba(0, 0, 0, 0)' && navSelection.shadow === 'none')
    assert(await page.locator('.workspace').isVisible())
    for (const id of ['appearance','accounts','folders','signatures','rules','ai','mcp','privacy']) {
      assert.equal(await page.locator(`.settings-nav [data-tab="${id}"]`).count(),1)
    }
    await hit('.settings-nav [data-tab="appearance"]')
    for (const style of ['claude', 'codex', 'mist']) {
      await hit('.style-picker button[data-style="' + style + '"]')
      await page.locator('html[data-style="' + style + '"]').waitFor()
    }
    await hit('.settings-nav [data-tab="ai"]')
    const savedAI = await page.evaluate(async () => (await window.onemail.getSettings()).ai)
    await hit('[data-setting="ai.summaryModel"] .model-choice')
    await page.locator('.model-picker:popover-open .model-id').first().waitFor()
    assert.equal(await page.locator('.mini-modal-backdrop').count(), 0)
    assert.equal(await page.locator('.model-group-option:not(:has(.ai-provider-icon))').count(), 0)
    await page.locator('.model-search input').fill('lon')
    await page.keyboard.press('Enter')
    assert.equal(await page.evaluate(async () => (await window.onemail.getSettings()).ai.summaryModel), 'long')
    await hit('.model-roles .sc-card-actions button')
    const unifiedAI = await page.evaluate(async () => (await window.onemail.getSettings()).ai)
    check('One model can drive all mail tasks', unifiedAI.model === savedAI.model &&
      !unifiedAI.summaryModel && !unifiedAI.draftModel && !unifiedAI.analysisModel && !unifiedAI.classificationModel)
    await config({ai:savedAI})
    await page.locator('.settings-search input').fill('主题')
    await page.locator('.settings-nav-results button').first().click()
    await page.locator('.settings-head h1').filter({hasText:'外观'}).waitFor()
    check('Settings dialog exposes pages directly and finds the theme',true)
    await page.locator('.settings-nav [data-tab="about"]').click()
    await page.locator('.settings-page .about-card').waitFor()
    const aboutText = await page.locator('.settings-page').innerText()
    assert.equal(/polar|购买|授权码|结账|license|checkout/i.test(aboutText),false)
    assert.equal(await page.locator('.license-card').count(),0)
    assert.equal(await page.evaluate(() => typeof window.onemail.licenseStatus),'undefined')
    check('Settings About page has no legacy licensing or purchase entries',true)
    await page.keyboard.press('Escape')
    await page.locator('.settings-screen').waitFor({state:'detached'})
    await waitTitle('发布会')
    console.log('Layout',await page.locator('.inbox-nav,.list-pane,.reader-pane').evaluateAll(nodes=>nodes.map(node=>[node.className,node.clientWidth,node.clientHeight])))
    const cardStyles = await page.locator('.account-rail,.inbox-nav,.list-pane,.reader-pane').evaluateAll(nodes =>
      nodes.map(node => {
        const style = getComputedStyle(node)
        return {className:node.className,radius:Number.parseFloat(style.borderRadius),border:style.borderStyle}
      }))
    const gaps = await page.locator('.account-rail,.inbox-nav,.list-pane,.reader-pane').evaluateAll(nodes => {
      const boxes = nodes.map(node => node.getBoundingClientRect())
      return [boxes[0].top - document.querySelector('.inbox-top').getBoundingClientRect().bottom,
        ...boxes.slice(1).map((box, index) => box.left - boxes[index].right)]
    })
    check('Workspace cards use compact, equal spacing below the tabs and between columns',
      cardStyles.every(item => item.radius > 0 && item.border !== 'none') && gaps.every(gap => gap === 4))
    const railAdd = await page.locator('.rail-add-button').evaluate(node => {
      const style = getComputedStyle(node)
      const box = node.getBoundingClientRect()
      return {width:box.width,height:box.height,radius:Number.parseFloat(style.borderRadius),border:style.borderStyle}
    })
    check('Rail add-account button is circular',Math.abs(railAdd.width - railAdd.height) <= 1 &&
      railAdd.radius >= railAdd.width / 2 - 1 && railAdd.border !== 'dashed')
    await hit('.list-pane .sidebar-toggle')
    await page.waitForTimeout(180)
    const collapsedNav = await page.locator('.inbox-nav').evaluate(node => getComputedStyle(node).display)
    const railRight = await page.locator('.account-rail').evaluate(node => node.getBoundingClientRect().right)
    const listLeft = await page.locator('.list-pane').evaluate(node => node.getBoundingClientRect().left)
    check('Collapsing second column hides it completely', collapsedNav === 'none' &&
      listLeft >= railRight && listLeft - railRight <= 10)
    await hit('.list-pane .sidebar-toggle')
    await page.waitForTimeout(160)
    check('Sidebar reopens from list-pane toggle', await page.locator('.inbox-nav').isVisible())
    assert.equal(await page.locator('.assistant-peek').count(), 0)
    const dock = await page.locator('.reply-dock').boundingBox()
    const actions = await page.locator('.reply-actions').boundingBox()
    assert(dock && actions && Math.abs(actions.x + actions.width / 2 - dock.x - dock.width / 2) < 1)
    await screenshot('reader-actions')
    await hit('.reply-assistant')
    await page.locator('.agent-panel').waitFor()
    await screenshot('agent')
    const panelBox = await page.locator('.agent-panel').boundingBox()
    const resizeHandle = await page.locator('.agent-float-grip').boundingBox()
    assert(panelBox && resizeHandle)
    check('Assistant defaults to 564 by 792', panelBox.width === 564 && panelBox.height === 792)
    check('Assistant collapses just the folder sidebar', await page.locator('.inbox-nav').isHidden() &&
      await page.locator('.list-pane').isVisible() && await page.locator('.account-rail').isVisible())
    await hit('.list-pane .sidebar-toggle')
    assert(await page.locator('.inbox-nav').isVisible())
    await hit('.list-pane .sidebar-toggle')
    for (const trigger of ['.agent-engine-trigger', '.agent-model-pill', '.agent-effort-chip']) {
      await hit(trigger)
      await page.locator('.agent-choices').waitFor()
      assert(await page.locator('.agent-feed').isVisible())
      await page.keyboard.press('Escape')
    }
    await page.mouse.move(resizeHandle.x + resizeHandle.width / 2,resizeHandle.y + resizeHandle.height / 2)
    await page.mouse.down()
    await page.mouse.move(resizeHandle.x - 72,resizeHandle.y + resizeHandle.height / 2,{steps:6})
    await page.mouse.up()
    await page.waitForTimeout(180)
    const resizedPanel = await page.locator('.agent-panel').boundingBox()
    assert(resizedPanel)
    check('AI panel can be resized',resizedPanel.width > panelBox.width + 50)
    const storedAgentWidth = await page.evaluate(() => JSON.parse(localStorage.getItem('onemail.assistant-panel-size')).width)
    check('AI panel width is remembered',Math.abs(storedAgentWidth - resizedPanel.width) < 2)
    await screenshot('agent-resized')
    await resize(1024,720)
    await screenshot('small-agent')
    await hit('.agent-head button:last-child')
    assert(await page.locator('.inbox-nav').isVisible())
    await screenshot('small')
    await resize(1480,920)
    await app.evaluate(() => { globalThis.__openedPaths = [] })
    await hit('.attachment-chip')
    await waitOpened(file => file.toLowerCase().endsWith('.txt'))
    assert.equal(await page.locator('.file-preview').count(),0)
    check('Reader attachment cards open files with the default app',true)
    const savedDir = path.join(profile,'downloads')
    fs.mkdirSync(savedDir)
    await app.evaluate(({dialog},folder) => {
      dialog.showOpenDialog = async () => ({canceled:false,filePaths:[folder]})
    },savedDir)
    await button('全部下载')
    await page.waitForTimeout(180)
    check('Download copies into chosen directory',fs.existsSync(path.join(savedDir,'合同说明.txt')))
    assert.equal(await page.locator('.reply-dock .quick-reply-mark, .reply-dock .intent').count(), 0)
    await app.evaluate(({dialog}, file) => {
      dialog.showOpenDialog = async () => ({canceled:false,filePaths:[file]})
    },fixture)
    await hit('.reply-assistant')
    await page.locator('.agent-floating').waitFor()
    await page.waitForTimeout(250)
    const visibleActions = await page.locator('.reply-actions').boundingBox()
    const assistantRect = await page.locator('.agent-floating').boundingBox()
    assert(visibleActions && assistantRect && visibleActions.x + visibleActions.width <= assistantRect.x)
    await hit('.reply-actions .primary')
    await page.locator('.agent-floating').waitFor({state:'hidden'})
    const inline = page.locator('.inline-compose .reply-rich-editor')
    await inline.waitFor()
    assert((await page.locator('.reply-recipient-chip').count()) >= 1)
    const replyResizeHandle = page.locator('.reply-resize-handle')
    const beforeResize = await page.locator('.inline-compose').boundingBox()
    const resizeBox = await replyResizeHandle.boundingBox()
    assert(beforeResize && resizeBox)
    await page.mouse.move(resizeBox.x + resizeBox.width / 2, resizeBox.y + resizeBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(resizeBox.x - 70, resizeBox.y + resizeBox.height / 2, {steps:5})
    await page.mouse.up()
    const afterResize = await page.locator('.inline-compose').boundingBox()
    check('Reply pane width can be dragged and is remembered',
      afterResize && afterResize.width > beforeResize.width + 45 &&
      Number(await page.evaluate(() => localStorage.getItem('onemail.reply.width'))) > beforeResize.width)
    await hit('.reply-attach-trigger')
    await page.locator('.reply-files b').filter({hasText:'合同说明.txt'}).waitFor()
    await app.evaluate(() => { globalThis.__openedPaths = [] })
    await hit('.reply-file-open')
    await waitOpened(file => file.toLowerCase().endsWith('.txt'))
    assert.equal(await page.locator('.reply-file-preview').count(),0)
    check('Reply text attachments open with the default app',true)
    const pdfFixture = path.join(root,'scripts','fixtures','searchable.pdf')
    await app.evaluate(({dialog}, file) => {
      dialog.showOpenDialog = async () => ({canceled:false,filePaths:[file]})
    },pdfFixture)
    await app.evaluate(({shell}) => {
      globalThis.__onemailOpenedLocation = ''
      shell.openPath = async location => {
        globalThis.__onemailOpenedLocation = location
        return ''
      }
    })
    await hit('.reply-attach-trigger')
    const pdfRow = page.locator('.reply-file').filter({hasText:'searchable.pdf'})
    await pdfRow.waitFor()
    await pdfRow.locator('.reply-file-open').click()
    await page.waitForTimeout(200)
    check('PDF attachments open with the Windows default application',
      await app.evaluate(() => globalThis.__onemailOpenedLocation) === pdfFixture &&
      await page.locator('.reply-file-preview').count() === 0)
    await pdfRow.locator('.reply-file-remove').click()
    const recipientCountBefore = await page.locator('.reply-address-field').first().locator('.reply-recipient-chip').count()
    await page.locator('.reply-contact-button').first().click()
    const recipientPicker = page.locator('.reply-recipient-popover').first()
    await recipientPicker.locator('.recipient-suggestion').first().waitFor()
    await screenshot('reply-recipient-picker')
    await recipientPicker.locator('.recipient-suggestion').first().click()
    await recipientPicker.waitFor()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    check('Recipient picker supports continuous multi-select with avatars and keyboard selection',
      await page.locator('.reply-address-field').first().locator('.reply-recipient-chip').count() === recipientCountBefore + 2 &&
      await page.locator('.reply-address-field').first().locator('.reply-recipient-chip .avatar').count() === recipientCountBefore + 2 &&
      await recipientPicker.locator('.recipient-suggestion').count() > 0)
    await page.keyboard.press('Escape')
    await recipientPicker.waitFor({state:'hidden'})
    const ccInput = page.locator('.inline-compose input[aria-label="抄送"]')
    await ccInput.fill('cc@example.test')
    await ccInput.press('Enter')
    await page.locator('.reply-recipient-chip').filter({hasText:'cc@example.test'}).waitFor()
    await ccInput.press('Escape')
    await page.locator('.reply-add-bcc').click()
    const bccInput = page.locator('.inline-compose input[aria-label="密送"]')
    await bccInput.waitFor()
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '密送')
    check('Adding Bcc reveals and focuses a compact recipient field',
      await bccInput.evaluate(node => document.activeElement === node))
    await bccInput.fill('audit@example.test')
    await bccInput.press('Enter')
    await page.locator('.reply-recipient-chip').filter({hasText:'audit@example.test'}).waitFor()
    check('Recipient, Cc and Bcc use the unified chip layout', await page.locator('.reply-recipient-chip .reply-recipient-chip-copy').count() >= 5)
    const subjectInput = page.locator('#reply-subject')
    await subjectInput.fill('Re: 发布会主视觉｜确认 A 版')
    const originalBox = await page.locator('.reader-scroll').boundingBox()
    const replyBox = await page.locator('.inline-compose').boundingBox()
    check('Reply keeps the original beside the editor and hides both navigation columns',
      originalBox && replyBox && originalBox.x + originalBox.width <= replyBox.x + 1 &&
      !await page.locator('.inbox-nav').isVisible() && !await page.locator('.list-pane').isVisible())
    const attachBox = await page.locator('.reply-attach-trigger').boundingBox()
    const saveBox = await page.locator('.reply-save-draft').boundingBox()
    const previewBox = await page.locator('.reply-preview').boundingBox()
    check('Attach sits above the editor while save and preview share the footer without a standalone AI button',
      attachBox && saveBox && previewBox && attachBox.y + attachBox.height < saveBox.y &&
      await page.locator('.reply-ai-trigger').count() === 0 &&
      Math.abs((saveBox.y + saveBox.height / 2) - (previewBox.y + previewBox.height / 2)) < 2)
    const initialText = '你好，我们已经仔细看过两版主视觉方案，最终决定采用 A 版，并会按约定时间完成后续工作，非常感谢。'
    await inline.fill(initialText)
    await inline.evaluate(node => {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
      const text = walker.nextNode()
      const range = document.createRange()
      range.setStart(text, 0)
      range.setEnd(text, 8)
      window.getSelection().removeAllRanges()
      window.getSelection().addRange(range)
    })
    await page.locator('.reply-format-icon[title="粗体"]').click()
    check('Outlook-style formatting toolbar applies rich text formatting to the selection',
      /font-weight\s*:\s*bold|<b>|<strong/i.test(await inline.innerHTML()))
    await inline.click()
    await page.keyboard.press('Control+End')
    const initial = await inline.innerText()
    await page.keyboard.type('/精简')
    await page.locator('.reply-slash-menu').filter({hasText:'删去重复表达'}).waitFor()
    await page.keyboard.press('Enter')
    const replyAiResult = page.locator('.inline-compose .composer-ai-result')
    await replyAiResult.waitFor()
    await replyAiResult.locator('.composer-ai-caret[data-running="true"]').waitFor()
    await replyAiResult.locator('.composer-ai-copy').filter({hasText:'请按 A 版定稿'}).waitFor()
    await screenshot('rewrite')
    await button('采用并替换')
    check('Shorter reply', (await inline.innerText()).trim().length < initial.trim().length)
    await hit('.inline-compose .composer-ai-undo')
    assert.equal((await inline.innerText()).trim(),initial.trim())
    await inline.fill('')
    await inline.click()
    await page.keyboard.type('/帮我回：确认采用 A 版')
    await page.locator('.reply-slash-menu').filter({hasText:'AI 起草回复'}).waitFor()
    await page.keyboard.press('Enter')
    await replyAiResult.locator('.composer-ai-copy').filter({hasText:'知夏'}).waitFor()
    await button('采用并替换')
    assert.match(await inline.innerText(),/知夏/)
    await hit('.inline-compose .composer-ai-undo')
    assert.equal((await inline.innerText()).trim(),'')
    await inline.fill(initialText)
    await button('预览')
    await page.locator('.inline-review').waitFor()
    assert.equal(await page.locator('.reply-files b').innerText(), '合同说明.txt')
    await button('返回编辑')
    await hit('.reply-file-remove')
    check('Reply drawer retains attachments through preview and allows removal',await page.locator('.reply-files').count()===0)
    await inline.fill('草稿一，保留这个内容。')
    await hit('.inline-compose [title="收起并保存"]')
    await page.locator('.inbox-nav').waitFor()
    await hit(mail(1))
    await waitTitle('评审')
    await hit('.reply-actions .primary')
    assert.equal((await inline.innerText()).trim(),'')
    await inline.fill('草稿二')
    await page.keyboard.press('Escape')
    await page.locator('.list-pane').waitFor()
    await hit(mail(0))
    await waitTitle('发布会')
    await button('继续编辑')
    assert.equal((await inline.innerText()).trim(),'草稿一，保留这个内容。')
    assert.equal(await page.locator('.reply-recipient-chip').filter({hasText:'cc@example.test'}).count(), 1)
    assert.equal(await page.locator('.reply-recipient-chip').filter({hasText:'audit@example.test'}).count(), 1)
    assert.equal(await subjectInput.inputValue(), 'Re: 发布会主视觉｜确认 A 版')
    await hit('[title="打开完整撰写窗口"]')
    const editor = page.locator('.composer-editor')
    await editor.waitFor()
    assert.match(await editor.innerText(),/草稿一/)
    check('The obsolete persistent AI polish toolbar is removed', await page.locator('.composer .composer-ai-bar').count() === 0 &&
      await page.locator('.composer .format-bar [title="AI 起草"]').count() === 0)
    await editor.fill('第一句。第二句。')
    await editor.click()
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Tab')
    const tabMarkup = await editor.innerHTML()
    check('Tab inserts undoable body indentation instead of moving focus',
      /(?:&nbsp;|\u00a0| ){4}/.test(tabMarkup))
    await page.keyboard.press('Shift+Tab')
    assert.equal(await editor.innerText(),'第一句。第二句。')
    await editor.fill('')
    await editor.click()
    await page.keyboard.type('## ')
    check('Markdown-style heading shortcut creates a rich heading', await editor.locator('h2').count() === 1)
    await editor.fill('')
    await editor.click()
    await editor.evaluate(node => {
      const transfer = new DataTransfer()
      transfer.setData('text/html','<div style="font-family:Comic Sans MS"><b>粘贴内容</b><script>window.__pastedScript = true</script></div>')
      transfer.setData('text/plain','粘贴内容')
      node.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:transfer}))
    })
    const pastedMarkup = await editor.innerHTML()
    check('Pasting an external rich fragment keeps structure and strips unsafe styles and scripts',
      /<b>粘贴内容<\/b>/.test(pastedMarkup) && !/Comic Sans|script/i.test(pastedMarkup) &&
      await page.evaluate(() => window.__pastedScript !== true))
    await editor.fill('第一句。第二句。')
    await editor.click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type('/正式')
    await page.locator('.composer-slash-menu').waitFor()
    await screenshot('composer-slash')
    await page.keyboard.press('Enter')
    const composeAiResult = page.locator('.composer-ai-result')
    await composeAiResult.waitFor()
    await page.locator('.composer-ai-caret[data-running="true"]').waitFor()
    const partialLength = (await page.locator('.composer-ai-copy').innerText()).length
    check('Slash AI writes progressively into the composer result surface', partialLength > 0 &&
      await composeAiResult.getAttribute('aria-busy') === 'true')
    await page.screenshot({path:image('composer-ai-stream'),timeout:15000})
    await composeAiResult.locator('.composer-ai-copy').filter({hasText:'烦请采用 A 版'}).waitFor()
    await button('采用并替换')
    assert.equal((await editor.innerText()).trim(),'感谢你们的努力，烦请采用 A 版。')
    await page.locator('.composer-ai-undo').click()
    assert.equal(await editor.innerText(),'第一句。第二句。')
    await editor.click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type('/润色')
    await page.locator('.composer-slash-menu').filter({hasText:'更清晰'}).waitFor()
    await page.keyboard.press('Enter')
    await page.locator('.composer-ai-result').filter({hasText:'原意保持不变'}).waitFor()
    await button('采用并替换')
    assert.match(await editor.innerText(),/第一句，表达更清晰。第二句，原意保持不变。/)
    await page.locator('.composer-ai-undo').click()
    await editor.fill('')
    await editor.click()
    await page.keyboard.type('/给团队写一封周五发布提醒')
    await page.locator('.composer-slash-menu').filter({hasText:'让 AI 写'}).waitFor()
    await page.keyboard.press('Enter')
    await page.locator('.composer-ai-result').filter({hasText:'发布检查'}).waitFor()
    await button('插入正文')
    assert.match(await editor.innerText(),/请于周五前完成发布检查/)
    await page.locator('.composer-ai-undo').click()
    await page.waitForTimeout(1550)
    await editor.fill('更新同一份草稿')
    await page.waitForTimeout(1550)
    await page.keyboard.press('Control+Enter')
    await page.locator('.send-preview').waitFor()
    await button('返回编辑')
    await page.keyboard.press('Escape')
    await page.locator('.composer').waitFor({state:'hidden'})
    check('One id per draft',await page.evaluate(async () => (await window.onemail.listDrafts()).length === 2))
    check('Slash writing commands use streamed requests and distinct instructions',
      requests.some(item => item.stream && item.prompt.includes('more formal')) &&
      requests.some(item => item.stream && item.prompt.includes('周五')))
    await button('翻译正文')
    await hit(mail(1))
    await waitTitle('评审')
    await page.waitForTimeout(900)
    assert.equal(await page.locator('.translation-body').count(),0)
    await hit(mail(0))
    await waitTitle('发布会')
    await hit('.reader-actions [title="归档"]')
    await waitTitle('评审')
    await hit('.undo-action')
    await waitTitle('发布会')
    check('Archive undo reinstates selection',await page.locator(mail(0)).count() === 1)
    await page.keyboard.press('Delete')
    await waitTitle('评审')
    await hit('.undo-action')
    await waitTitle('发布会')
    await page.locator(mail(0)).click({modifiers:['Control']})
    await page.locator(mail(1)).click({modifiers:['Control']})
    await page.locator('.bulk-actions').filter({hasText:'2 封'}).waitFor()
    await hit('.bulk-actions [title="清除选择"]')
    await page.locator(mail(0)).dragTo(page.locator('.nav-link[title="工作室 · 工作"]'))
    await page.waitForTimeout(300)
    check('Tag drop',await page.evaluate(async () => (await window.onemail.getMessage('studio|INBOX|0')).labels.includes('工作')))
    await clickText('.inbox-tabs button','主要')
    await waitTitle('发布会')
    assert.equal(await page.locator(mail(6)).count(),0)
    await clickText('.inbox-tabs button','推广')
    await waitTitle('冬季会员')
    await clickText('.inbox-tabs button','全部')
    await waitTitle('发布会')
    await select('a:studio')
    await hit(mail(1))
    await waitTitle('评审')
    await select('a:home')
    await waitTitle('周末见')
    check('Inbox opens without a daily brief strip', await page.locator('.brief-button').count() === 0)
    await select('a:studio')
    await waitTitle('评审')
    await nav('今日')
    await hit('.day-all-tasks')
    await clickText('.today-tabs button','等待对方')
    await page.locator('.today-item').filter({hasText:'报价确认'}).waitFor()
    assert.equal(await page.locator('.today-item').filter({hasText:'报价确认'}).count(),1)
    await page.locator('.today-quote .link-button').click()
    await waitTitle('报价确认')
    await select('')
    const search = async text => {
      await page.keyboard.press('Control+k')
      const input = page.locator('.palette-input input')
      await input.fill(text)
      await input.press('Enter')
      await page.locator('.palette-card').waitFor({state:'hidden'})
      await page.waitForTimeout(260)
    }
    await search('找出上个月收到的所有发票')
    await waitTitle('电子发票')
    await search('哪些客户超过三天没有回复我？')
    await waitTitle('报价确认')
    await search('找到王经理上次发来的合同附件')
    await waitTitle('合同附件')
    const detailed=await page.evaluate(()=>window.onemail.interpretSearch('上个月北岸发来的合同附件',{},'scope-regression'))
    check('Sender, date window and attachment intent coexist',detailed.from==='北岸' && detailed.text==='合同' && detailed.hasAttachment && detailed.before>detailed.after)
    await page.locator('.result-filters button').filter({hasText:'王经理'}).click()
    await page.locator('.mini-modal input').fill('user0@example.test')
    await hit('.mini-modal button.primary')
    await page.locator('.result-filters button').filter({hasText:'user0@example.test'}).waitFor()
    await search('帮我查一下主视觉的决定')
    await waitTitle('发布会')
    check('Natural language search',requests.some(item => item.model === 'long' && item.prompt.includes('Convert this email search')))
    await select('a:home')
    await page.keyboard.press('Control+k')
    await page.locator('.palette-input input').fill('from:example.test')
    await page.locator('.search-chips span button').first().click()
    await page.locator('.mini-modal input').fill('example.test')
    await hit('.mini-modal button.primary')
    await clickText('.palette-item','保存为智能视图')
    await page.locator('.mini-modal input').fill('仅个人往来')
    await hit('.mini-modal button.primary')
    await page.locator('.palette').waitFor({state:'hidden'})
    await select('a:studio')
    check('Saved view hidden from unrelated account',await page.getByText('仅个人往来',{exact:true}).count()===0)
    await select('')
    await clickText('.nav-section-toggle','智能视图')
    await page.getByText('仅个人往来',{exact:true}).click()
    await page.locator('.message-row[data-mail^="home|"]').first().waitFor()
    check('Saved view keeps account filter in unified inbox',await page.locator('.message-row[data-mail^="studio|"]').count()===0)
    const contact = await page.evaluate(()=>window.onemail.searchMessages({text:'',person:'user22@example.test'}))
    check('Contact finds both directions',contact.length===2 && new Set(contact.map(mail=>mail.folderPath)).size===2)
    await select('a:studio')
    await nav('收件箱')
    await hit(mail(0))
    await waitTitle('发布会')
    await page.locator('.list-scroll').evaluate(node => node.scrollTop=node.scrollHeight)
    await page.waitForTimeout(450)
    const virtual = await page.locator('.list-scroll').evaluate(node => ({height:node.scrollHeight,rows:node.querySelectorAll('.message-row').length}))
    check('Bounded DOM after paging',virtual.height > 15000 && virtual.rows < 55)
    await page.locator('.list-scroll').evaluate(node => node.scrollTop=0)
    await select('a:studio')
    await hit(mail(0))
    await waitTitle('发布会')
    await page.evaluate(() => localStorage.setItem('onemail.assistant-panel-size', JSON.stringify({width:360,height:620})))
    await hit('.reply-assistant')
    const agentInput = page.locator('.agent-composer textarea')
    await agentInput.fill('把最近两封邮件置顶，先列出来让我确认。')
    await agentInput.press('Enter')
    await page.locator('.approval-list input').first().waitFor()
    await page.locator('.approval-list input').nth(1).uncheck()
    await screenshot('approval')
    await page.getByRole('button',{name:/^(?:批准|允许)$/}).first().click()
    await page.locator('.agent-msg.assistant').waitFor()
    await page.locator('.agent-usage-trigger').waitFor()
    const agentBar = await page.evaluate(() => {
      const bar = document.querySelector('.agent-composer-bar')
      const composer = document.querySelector('.agent-composer').getBoundingClientRect()
      const send = document.querySelector('.agent-send').getBoundingClientRect()
      const rects = [...bar.children].filter(node => node.getClientRects().length).map(node => node.getBoundingClientRect())
      return {
        overflow: bar.scrollWidth - bar.clientWidth,
        sendInside: send.right <= composer.right - 7 && send.left >= composer.left + 7,
        itemsInside: rects.every(rect => rect.left >= composer.left - 1 && rect.right <= composer.right + 1),
        overlap: rects.some((rect, index) => index > 0 && rect.left < rects[index - 1].right - 0.5)
      }
    })
    check('Assistant send stays visible in a narrow composer after a turn', agentBar.overflow === 0 && agentBar.sendInside && agentBar.itemsInside && !agentBar.overlap)
    await hit('.agent-usage-trigger')
    await page.locator('.agent-usage-pop').waitFor()
    assert((await page.locator('.agent-usage-pop').innerText()).includes('总消耗'))
    await page.keyboard.press('Escape')
    await page.locator('.agent-usage-pop').waitFor({state:'detached'})
    assert(await page.locator('.agent-panel').isVisible())
    check('Usage details open in a popover and Escape keeps the assistant open', true)
    await hit('.agent-sources summary')
    await page.locator('.agent-sources button').first().waitFor()
    const pinned = await page.evaluate(async () => (await window.onemail.listMessages({accountId:'studio',limit:2})).map(item => item.pinned))
    assert.deepEqual(pinned,[true,false])
    const citation = page.locator('.agent-citation').first()
    const sourceTitle = await citation.getAttribute('aria-label')
    await citation.hover()
    await page.locator('.agent-cite-preview').waitFor()
    await citation.click()
    await waitTitle(sourceTitle)
    await page.frameLocator('.html-frame').locator('mark[data-source]').first().waitFor()
    await hit('.agent-head button:last-child')
    await hit('.reply-assistant')
    await citation.waitFor()
    check('Citations restore against the same message after reopening', await citation.getAttribute('aria-label') === sourceTitle)
    await hit('.agent-head button:last-child')
    await select('a:home')
    const sessions = await page.evaluate(() => window.onemail.agentSessions(20,{accountIds:['home']}))
    check('Scoped history',sessions.length === 0)
    await select('a:studio')
    await config({appearance:{theme:'dark',density:'compact'},ai:{autoInsights:false}})
    await screenshot('dark')
    assert.equal(await page.locator('.message-row').first().evaluate(node => node.offsetHeight),60)
    await page.locator('.message-row').first().click()
    await page.locator('.message-row.selected').first().waitFor()
    await config({appearance:{desktopStyle:'paper'}})
    const paperSelection = await page.locator('.message-row.selected').first().evaluate(node => {
      const style = getComputedStyle(node)
      return { shadow: style.boxShadow, radius: style.borderTopLeftRadius, marginLeft: style.marginLeft, before: getComputedStyle(node,'::before').display }
    })
    check('Non-mist themes use a flat traditional mail selection',
      paperSelection.shadow === 'none' && paperSelection.radius === '0px' && paperSelection.marginLeft === '0px' && paperSelection.before === 'none')
    await config({appearance:{desktopStyle:'mist'}})
    const mistSelection = await page.locator('.message-row.selected').first().evaluate(node => getComputedStyle(node).borderTopLeftRadius)
    check('Mist theme keeps its rounded mail selection', mistSelection !== '0px')
    await config({appearance:{theme:'light',density:'comfortable'}})
    assert.equal(await page.locator('.message-row').first().evaluate(node => node.offsetHeight),98)
    await hit('.account-rail [title="设置"]')
    await page.locator('.settings-search input').fill('预算')
    await page.locator('.settings-search input').press('Enter')
    await page.locator('.settings-page').waitFor()
    await page.locator('[data-setting="ai.options.dailyBudget"] input:focus').waitFor()
    await screenshot('settings')
    check('Budget search focuses the editable control directly',true)
    await page.keyboard.press('Escape')
    const call = instruction => page.evaluate(instruction => window.onemail.ai({kind:'draft',instruction,accountId:'studio'}),instruction)
    await config({ai:{writing:{studio:{learn:true,tone:'亲切友好'}},concurrency:2}})
    await call('style check')
    check('Opt-in writing examples and task model',requests.some(item => item.model === 'draft' && item.prompt.includes('历史写作片段') && item.prompt.includes('亲切友好')))
    const recorded = requests.length
    await call('style check')
    assert.equal(requests.length,recorded)
    failOnce = true
    await call('retry check')
    assert.equal(requests.length,recorded+2)
    peak = 0
    await Promise.all([call('batch1'),call('batch2'),call('batch3'),call('batch4')])
    check('Concurrency cap',peak <= 2)
    const originalAIForStream = await page.evaluate(async () => (await window.onemail.getSettings()).ai)
    await config({ai:{
      channels:[{id:'anthropic-stream',name:'Anthropic test',baseUrl:`http://127.0.0.1:${server.address().port}/anthropic/v1`,models:['claude-stream'],apiKey:'test-key'}],
      activeChannelId:'anthropic-stream',model:'claude-stream'
    }})
    const anthropicStream = await page.evaluate(async () => {
      const deltas = []
      const off = window.onemail.onEvent(event => {
        if (event.type === 'ai-stream' && event.payload.requestId === 'anthropic-stream') deltas.push(event.payload.delta)
      })
      try {
        const result = await window.onemail.ai({kind:'draft',instruction:'Anthropic stream check',requestId:'anthropic-stream',accountId:'studio',stream:true})
        return {result,deltas}
      } finally {
        off()
      }
    })
    check('Anthropic compatible channels stream incremental text', anthropicStream.deltas.join('') === anthropicStream.result.text &&
      anthropicStream.result.text === 'Anthropic 流式回答。')
    await config({ai:originalAIForStream})
    const cancel = await page.evaluate(async () => {
      const pending = window.onemail.ai({kind:'draft',requestId:'cancel-1',instruction:'slow'})
      setTimeout(() => window.onemail.cancelAI('cancel-1'),100)
      return pending.then(() => false,() => true)
    })
    assert(cancel)
    await config({ai:{dailyTokenBudget:1}})
    await assert.rejects(call('over budget'),/预算/)
    await config({ai:{dailyTokenBudget:0,smartCategory:{enabled:true}}})
    const classified = await page.evaluate(() => window.onemail.classifyMail(12))
    check('Classification route',classified.updated > 0 && requests.some(item => item.model === 'sort'))
    await config({ai:{channels:[{id:'cloud',baseUrl:'https://127.0.0.1.example.test/v1',name:'cloud',apiKey:'',models:['test']}],activeChannelId:'cloud'}})
    await assert.rejects(call('local only'),/本地模型/)
    await assert.rejects(page.evaluate(() => window.onemail.agentStart({engine:'codex',prompt:'test'})),/本地模型/)
    await config({ai:{localOnly:false,localAccountIds:['studio']}})
    await assert.rejects(call('sensitive'),/本地模型/)
    await config({ai:{allowMailContent:false}})
    await assert.rejects(page.evaluate(() => window.onemail.suggestReplies('studio|INBOX|0')),/允许/)

    const composerImage = path.join(profile,'截图预览.png')
    fs.copyFileSync(path.join(__dirname,'..','resources','icon.png'),composerImage)
    const composerPdf = path.join(profile,'预览文档.pdf')
    fs.copyFileSync(path.join(__dirname,'fixtures','searchable.pdf'),composerPdf)
    const composerFiles = [composerImage,composerPdf,path.join(profile,'项目说明.docx'),path.join(profile,'预算表.xlsx'),path.join(profile,'年度规划.pptx')]
    await app.evaluate(({dialog,shell},{files})=>{
      globalThis.__openedPaths=[]
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:files})
      shell.openPath=async filePath=>{ globalThis.__openedPaths.push(filePath); return '' }
    },{files:composerFiles})
    await page.locator('.new-message').click()
    await page.locator('.composer').waitFor()
    await page.locator('.recipient-pick').first().click()
    const picker = page.locator('.contact-picker')
    await picker.waitFor()
    await picker.locator('.contact-picker-search input').fill('Acme')
    await picker.locator('.contact-pick-row').filter({hasText:'Alice Zhang'}).waitFor()
    await picker.locator('.contact-picker-search input').press('Enter')
    await picker.locator('.contact-picker-chip').filter({hasText:'Alice Zhang'}).waitFor()
    await picker.locator('.contact-picker-foot .btn.primary').click()
    await picker.waitFor({state:'detached'})
    assert((await page.getByPlaceholder('name@example.com').inputValue()).includes('alice@example.test'))
    check('Contact picker searches company and supports keyboard selection',true)
    await page.getByPlaceholder('name@example.com').fill('client@example.test')
    await page.getByPlaceholder('邮件主题').fill('草稿附件预览')
    await page.locator('.format-bar button[title="添加附件"]').click()
    await page.locator('.compose-attachment-chip').first().waitFor()
    assert.equal(await page.locator('.compose-attachment-chip').count(),5)
    const imageChip=page.locator('.compose-attachment-chip').filter({hasText:'截图预览.png'})
    const thumb=imageChip.locator('img.attachment-thumb')
    await thumb.waitFor()
    assert((await thumb.getAttribute('src') || '').startsWith('data:image/png;base64,'))
    check('Composer image attachment shows a thumbnail preview',true)
    const previewModal=page.locator('.compose-file-preview')
    await imageChip.locator('.compose-attachment-open').click()
    await waitOpened(file => file === composerImage)
    assert.equal(await previewModal.count(),0)
    check('Composer image attachment opens with the system app',true)
    await page.locator('.compose-attachment-chip').filter({hasText:'预览文档.pdf'}).locator('.compose-attachment-open').click()
    await waitOpened(file => file === composerPdf)
    assert.equal(await previewModal.count(),0)
    check('Composer PDF attachment opens with the system app',true)
    for (const name of ['项目说明.docx','预算表.xlsx','年度规划.pptx']) {
      await page.locator('.compose-attachment-chip').filter({hasText:name}).locator('.compose-attachment-open').click()
      await page.waitForTimeout(120)
    }
    await waitOpened(file => file === composerFiles[4])
    assert.deepEqual(await openedPaths(),composerFiles)
    assert.equal(await previewModal.count(),0)
    check('Composer opens every attachment through the associated system app',true)
    await page.locator('.composer-editor').click()
    await page.locator('.format-bar input[type="file"][accept="image/*"]').setInputFiles(composerImage)
    const inlineImg=page.locator('.composer-editor img[data-onemail-cid]')
    await inlineImg.waitFor()
    assert((await inlineImg.getAttribute('src') || '').startsWith('data:image/png;base64,'))
    await page.waitForFunction(() => {
      const img=document.querySelector('.composer-editor img[data-onemail-cid]')
      return Boolean(img && img.complete && img.naturalWidth > 0)
    })
    await inlineImg.click()
    await page.locator('.composer-image-toolbar').waitFor()
    await page.locator('.composer-image-outline').waitFor()
    assert.equal(await previewModal.count(),0)
    const contentWidth=await page.locator('.composer-editor').evaluate(el=>el.clientWidth-40)
    await page.locator('.composer-image-toolbar button').filter({hasText:'50%'}).click()
    const halfWidth=await inlineImg.evaluate(img=>img.getBoundingClientRect().width)
    assert(Math.abs(halfWidth-contentWidth*.5)<=2)
    const imageHandle=page.locator('.composer-image-handle')
    const handleBox=await imageHandle.boundingBox()
    assert(handleBox)
    await page.mouse.move(handleBox.x+handleBox.width/2,handleBox.y+handleBox.height/2)
    await page.mouse.down()
    await page.mouse.move(handleBox.x+handleBox.width/2+60,handleBox.y+handleBox.height/2)
    await page.mouse.up()
    const draggedWidth=await inlineImg.evaluate(img=>img.getBoundingClientRect().width)
    assert(draggedWidth>halfWidth+45)
    await page.locator('.composer-image-toolbar button').filter({hasText:'预览'}).click()
    await previewModal.locator('img').waitFor()
    await page.keyboard.press('Escape')
    await previewModal.waitFor({state:'detached'})
    check('Inline image renders, resizes and previews inside the editor',true)
    await page.locator('.composer-foot .send-wrap > .btn.primary:not(.send-caret)').click()
    await page.locator('.send-preview').waitFor()
    const sendPreview = page.frameLocator('.send-preview-frame')
    const sendPreviewImage = sendPreview.locator('img').first()
    await sendPreviewImage.waitFor()
    await page.waitForFunction(() => {
      const img=document.querySelector('.send-preview-frame')?.contentDocument?.querySelector('img')
      return Boolean(img && img.complete && img.naturalWidth > 0)
    })
    check('Send preview renders rich content and inline images',true)
    await page.locator('.send-preview .modal-foot .btn').first().click()
    await page.locator('.send-preview').waitFor({state:'hidden'})
    await page.waitForTimeout(2200)
    const savedDraft=await page.evaluate(async()=> (await window.onemail.listDrafts()).find(item=>item.subject==='草稿附件预览'))
    assert(savedDraft && savedDraft.html.includes('src="cid:') && !savedDraft.html.includes('data:image/'))
    assert(savedDraft.html.includes('width:') && !savedDraft.html.includes('data-onemail-cid'))
    assert(savedDraft.attachments.some(item=>item.filename==='截图预览.png' && item.contentId))
    check('Inline images are stored as cid attachments',true)
    await page.locator('.composer [title="关闭"]').click()
    await page.locator('.composer').waitFor({state:'hidden'})
    await page.locator('.inbox-nav .nav-link[data-view="drafts"]').click()
    const draftRow=page.locator('.message-row').filter({hasText:'草稿附件预览'}).first()
    await draftRow.waitFor()
    await draftRow.click()
    await page.locator('.composer').waitFor()
    await page.waitForFunction(() => {
      const img=document.querySelector('.composer-editor img[data-onemail-cid]')
      return Boolean(img && img.complete && img.naturalWidth > 0 && img.getAttribute('src')?.startsWith('data:image/png;base64,') && img.style.width)
    })
    assert.equal(await page.locator('.compose-attachment-chip').count(),5)
    check('Saved draft restores inline image previews',true)
    await page.locator('.composer [title="关闭"]').click()
    await page.locator('.composer').waitFor({state:'hidden'})
    await page.evaluate(async()=>{
      for (const draft of await window.onemail.listDrafts()) await window.onemail.deleteDraft(draft.id)
    })
    await page.locator('.new-message').click()
    await page.locator('.composer').waitFor()
    const baseBox=await page.locator('.composer').boundingBox()
    await page.locator('.composer button[aria-label="放大撰写窗口"]').click()
    await page.locator('.modal.composer.expanded').waitFor()
    const expandedBox=await page.locator('.composer').boundingBox()
    assert(baseBox && expandedBox && expandedBox.width>baseBox.width+80 && expandedBox.height>baseBox.height+40)
    await page.locator('.composer button[aria-label="还原撰写窗口"]').click()
    await page.locator('.modal.composer.expanded').waitFor({state:'detached'})
    check('Composer window can be maximized and restored',true)
    const richEditor=page.locator('.composer-editor')
    const selectAllRich=()=>page.evaluate(()=>{
      const editor=document.querySelector('.composer-editor')
      const range=document.createRange()
      range.selectNodeContents(editor)
      const selection=window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
    })
    await richEditor.click()
    await richEditor.fill('富文本测试')
    await selectAllRich()
    await page.locator('.format-bar select[aria-label="段落样式"]').selectOption('h1')
    assert.match(await richEditor.innerHTML(),/<h1[^>]*>/i)
    await selectAllRich()
    await page.locator('.format-bar select[aria-label="字体"]').selectOption({label:'Georgia'})
    assert.match(await richEditor.innerHTML(),/Georgia/i)
    await selectAllRich()
    await page.locator('.format-bar select[aria-label="字号"]').selectOption('24')
    assert.match(await richEditor.innerHTML(),/font-size:\s*24px/i)
    await selectAllRich()
    await page.locator('.format-bar button[aria-label="文字颜色"]').click()
    await page.locator('.color-popover button[aria-label="#dc2626"]').click()
    assert.match(await richEditor.innerHTML(),/color:\s*(?:rgb\(220,\s*38,\s*38\)|#dc2626)/i)
    await selectAllRich()
    await page.locator('.format-bar button[aria-label="高亮颜色"]').click()
    await page.locator('.color-popover button[aria-label="#fef08a"]').click()
    assert.match(await richEditor.innerHTML(),/background-color:\s*(?:rgb\(254,\s*240,\s*138\)|#fef08a)/i)
    await selectAllRich()
    await page.locator('.format-bar button[title="居中对齐"]').click()
    assert.match(await richEditor.innerHTML(),/text-align:\s*center/i)
    await selectAllRich()
    await page.locator('.format-bar button[title="删除线"]').click()
    assert.match(await richEditor.innerHTML(),/line-through/i)
    check('Composer rich text supports headings, fonts, sizes, colors, alignment and strikethrough',true)
    await richEditor.fill('引用内容')
    await selectAllRich()
    await page.locator('.format-bar button[title="引用"]').click()
    assert.match(await richEditor.innerHTML(),/<blockquote/i)
    await richEditor.fill('列表项')
    await selectAllRich()
    await page.locator('.format-bar button[title="项目符号"]').click()
    assert.match(await richEditor.innerHTML(),/<ul/i)
    await richEditor.fill('分隔线前')
    await page.locator('.format-bar button[title="分隔线"]').click()
    assert.match(await richEditor.innerHTML(),/<hr/i)
    await page.locator('.format-bar button[title="表情"]').click()
    await page.locator('.emoji-popover button').first().click()
    assert.match(await richEditor.innerText(),/😀/)
    await richEditor.fill('官网')
    await selectAllRich()
    await page.locator('.format-bar button[title="链接"]').click()
    await page.locator('.mini-modal input.input').fill('https://example.com')
    await page.locator('.mini-modal button[type="submit"]').click()
    assert.match(await richEditor.innerHTML(),/href="https:\/\/example\.com"/i)
    await page.locator('.format-bar button[title="移除链接"]').click()
    assert(!/href="https:\/\/example\.com"/i.test(await richEditor.innerHTML()))
    await richEditor.fill('清除格式测试')
    await selectAllRich()
    await page.locator('.format-bar button[title="粗体"]').click()
    await page.locator('.format-bar button[title="清除格式"]').click()
    assert(!/<b>|font-weight/i.test(await richEditor.innerHTML()))
    check('Composer rich text supports quotes, lists, rules, emoji, links and clear formatting',true)
    await richEditor.fill('撤销测试')
    await selectAllRich()
    await page.locator('.format-bar button[title="粗体"]').click()
    assert.match(await richEditor.innerHTML(),/<b>|font-weight/i)
    await page.locator('.format-bar button[title="撤销"]').click()
    assert(!/<b>|font-weight/i.test(await richEditor.innerHTML()))
    await page.locator('.format-bar button[title="重做"]').click()
    assert.match(await richEditor.innerHTML(),/<b>|font-weight/i)
    check('Composer rich text undo and redo work',true)
    await page.locator('.composer [title="关闭"]').click()
    await page.locator('.composer').waitFor({state:'hidden'})
    await page.evaluate(async()=>{
      for (const draft of await window.onemail.listDrafts()) await window.onemail.deleteDraft(draft.id)
    })
    await hit('.rail-app-button[title="日历"]')
    await page.locator('.calendar-layout').waitFor()
    await page.locator('.calendar-mode-tabs button.active').filter({hasText:'月视图'}).waitFor()
    const monthSpan = page.locator('.calendar-month-span.multi-day')
    await monthSpan.waitFor()
    assert.match(await monthSpan.innerText(),/跨天/)
    const monthSpanBox = await monthSpan.boundingBox()
    const monthWeekBox = await page.locator('.calendar-month-week').filter({has: monthSpan}).boundingBox()
    assert(monthSpanBox && monthWeekBox && Math.abs(monthSpanBox.width - monthWeekBox.width * 2 / 7) < 5)
    const now = new Date()
    const todayKey = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`
    const monthTimed = page.locator(`.calendar-cell[data-date="${todayKey}"] .calendar-chip`).filter({hasText:'项目周会'})
    await monthTimed.waitFor()
    assert.match(await monthTimed.innerText(),/10:30/)
    await monthSpan.click()
    await page.locator('.calendar-cross-day-hint').waitFor()
    const calendarStartInput=page.locator('.modal input[type="datetime-local"]').first()
    const calendarEndInput=page.locator('.modal input[type="datetime-local"]').nth(1)
    await hit('.modal .date-open')
    const calendarPicker = page.locator('.modal .field-popup:popover-open')
    await calendarPicker.waitFor()
    assert.equal(await calendarPicker.locator('.field-days button').count(), 42)
    await calendarPicker.locator('.btn.primary').click()
    await calendarEndInput.fill(await calendarStartInput.inputValue())
    await page.locator('.calendar-editor-warning.error').waitFor()
    assert(await page.locator('.modal-foot .btn.primary').isDisabled())
    check('Month view is default and multi-day events form continuous spanning bars',true)
    await page.locator('.modal-foot .btn').filter({hasText:'取消'}).click()
    await page.locator('.calendar-mode-tabs button').filter({hasText:'周视图'}).click()
    await page.locator('.calendar-day-column').first().waitFor()
    assert.equal(await page.locator('.calendar-day-column').count(),7)
    const timedEvent = page.locator('.calendar-time-event').filter({hasText:'项目周会'})
    await timedEvent.waitFor()
    assert.match(await timedEvent.innerText(),/10:30 - 11:30/)
    const multiDaySpan = page.locator('.calendar-span-event.multi-day')
    await multiDaySpan.waitFor()
    assert.match(await multiDaySpan.innerText(),/跨天/)
    const spanBox = await multiDaySpan.boundingBox()
    const trackBox = await page.locator('.calendar-allday-track').boundingBox()
    assert(spanBox && trackBox && Math.abs(spanBox.width - trackBox.width * 2 / 7) < 5)
    check('Week view shows hourly slots and a connected all-day event bar',true)
    console.log('Privacy, budget, cancellation, cache and retry passed')
    assert.deepEqual(errors,[])
  } catch (error) {
    await screenshot('failure')
    console.error(errors,await page.locator('.toast,.agent-error,.reader-subject,.list-header h2').allTextContents())
    throw error
  } finally {
    await app.close()
  }
}

main().catch(error => {console.error(error);process.exitCode=1}).finally(() => server.close())
