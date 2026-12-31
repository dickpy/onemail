// No live accounts. All remote calls use fixtures, including send and token exchange.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const net = require('node:net')
const realFetch = globalThis.fetch
const values = new Map()
const messages = new Map()
const cfg = {oauth:{googleClientId:'test',microsoftClientId:'test',tenant:'common',mailClients:{}}}
const origin = 'https://mail.example.invalid'
const email = 'owner@example.invalid'
const row = {accountId:7,emailId:42,type:0,createTime:'2026-12-01 00:05:00',unread:0,isStar:1,
  recipient:JSON.stringify([{address:email}]),sendEmail:'sender@example.invalid',summary:'hello',subject:'hello'}

function mock(file,exports) {
  const filename = require.resolve(file)
  require.cache[filename] = {filename,loaded:true,exports}
}
require.extensions['.ts'] = (module,file) =>
  module._compile(esbuild.transformSync(fs.readFileSync(file,'utf8'),{loader:'ts',format:'cjs'}).code,file)

mock('../src/main/store.ts',{
  getSettings:()=>cfg, loadAccounts:()=>[], readJson:(key,fallback)=>values.get(key) ?? fallback,
  writeJson:(key,value)=>values.set(key,value), readSecret:key=>values.get(key), writeSecret:(key,value)=>values.set(key,value)
})
mock('../src/main/db.ts',{
  getMessage:id=>messages.get(id), getMessageSummary:id=>messages.get(id),
  listMessages:q=>[...messages.values()].filter(m=>m.accountId===q.accountId && m.folderPath===q.folderPath),
  deleteMessages:ids=>ids.forEach(id=>messages.delete(id)), upsertMessage:mail=>messages.set(mail.id,mail)
})
let verification = 'https://login.microsoft.com/device'
let holdCallback = false
mock('electron',{shell:{openExternal:async input=>{
  if (holdCallback || input === verification) return
  const params = new URL(input).searchParams
  assert.equal(params.get('code_challenge_method'),'S256')
  const url = new URL(params.get('redirect_uri'))
  assert.equal(url.hostname,'127.0.0.1')
  url.searchParams.set('code','fixture')
  assert.equal((await realFetch(url,{headers:{connection:'close'}})).status,400)
  url.searchParams.set('state',params.get('state'))
  assert.equal((await realFetch(url,{headers:{connection:'close'}})).status,200)
}}})

const cloud = require('../src/main/cloudMail.ts')
const {buildAccount} = require('../src/main/accounts.ts')
const oauth = require('../src/main/imapOAuth.ts')
const {startOAuth,startMicrosoftDeviceCode,cancelMicrosoftDeviceCode,pollMicrosoftDeviceCode} = require('../src/main/oauth.ts')
const {oauthHosts} = require('../src/shared/imapProviders.ts')
let refreshes = 0
const calls = []
globalThis.fetch = async (url,opts) => {
  const u = new URL(url)
  if(u.pathname.endsWith('/devicecode')) return Response.json({expires_in:600,interval:5,user_code:'fixture-code',device_code:'unused',verification_uri:verification})
  if(u.origin === origin) {
    assert.equal(opts.redirect,'error')
    const body = opts.body && JSON.parse(opts.body)
    const ok = data => Response.json({code:200,data})
    calls.push(u.pathname)
    if(u.pathname === '/api/login') {
      assert.deepEqual(body,{email,password:'fixture-password'})
      return ok({token:'session-only'})
    }
    if(u.pathname === '/oss/attachments/file.txt') {
      assert.equal(opts.headers,undefined)
      return new Response('hello')
    }
    assert.equal(opts.headers.Authorization,'session-only')
    switch(u.pathname) {
      case '/api/logout': assert.equal(opts.method,'DELETE');return ok(null)
      case '/api/my/loginUserInfo': return ok({account:{email,accountId:7}})
      case '/api/email/list':
        assert.equal(u.searchParams.get('accountId'),'7')
        assert.equal(u.searchParams.get('allReceive'),'0')
        return ok(u.searchParams.get('type')==='0' ? {list:[row],total:1} : {list:[],total:0})
      case '/api/email/message':
        return ok({...row,content:'<p>hello</p><script>alert(1)</script>',attList:[{key:'attachments/file.txt',filename:'file.txt',size:5}]})
      case '/api/email/send':
        assert.equal(body.accountId,7)
        assert.deepEqual(body.receiveEmail,['recipient@example.invalid'])
        assert.equal(body.attachments[0].filename,'note.txt')
        return ok([{emailId:43,status:1,messageId:'sent-id'}])
      case '/api/email/read': assert.deepEqual(body,{emailIds:[42],unread:1});return ok(null)
      case '/api/star/add': assert.equal(body.emailId,42);return ok(null)
      case '/api/star/cancel': assert.equal(opts.method,'DELETE');return ok(null)
      case '/api/email/delete': assert.equal(u.searchParams.get('emailIds'),'42');return ok(null)
    }
  }
  if(u.pathname==='/oauth/register') {
    assert.equal(JSON.parse(opts.body).token_endpoint_auth_method,'none')
    return Response.json({client_id:'test-fastmail'})
  }
  if(u.pathname==='/userinfo' || u.hostname==='graph.microsoft.com') return Response.json({email,mail:email})
  if(opts.body instanceof URLSearchParams) {
    if(opts.body.get('grant_type')==='refresh_token') {
      refreshes++
      assert.equal(opts.body.get('refresh_token'),'fixture-refresh')
      return Response.json({access_token:'new-access',refresh_token:'new-refresh',expires_in:3600})
    }
    assert.equal(opts.body.get('code'),'fixture')
    assert.ok(opts.body.get('code_verifier'))
    return Response.json({access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:3600})
  }
  throw new Error('Unexpected endpoint '+u.origin+u.pathname)
}

async function checkRoutes() {
  const {routeValue, socketProxy, withRoute, currentRoute} = require('../src/main/mailRoute.ts')
  const {checkGmailNetwork} = require('../src/main/gmailLogin.ts')
  for (const bad of ['http://user:pass@host:3128','socks5://host:0','http://host:99999','file:///bad']) {
    assert.throws(()=>routeValue(bad))
  }
  assert.equal(await socketProxy('direct','imap.invalid',993),undefined)
  await Promise.all(['direct','socks5://127.0.0.1:1080'].map(proxy=>withRoute(proxy,async()=>{
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(currentRoute(),proxy)
  })))
  for(const protocol of ['http','socks5']) {
    let requests = 0
    const server = net.createServer(socket=>{
      socket.once('data',data=>{
        if(protocol==='http') {
          assert.match(data.toString(),/^CONNECT /)
          socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n')
        } else {
          assert.equal(data[0],5)
          socket.end(Buffer.from([5,255]))
        }
        requests++
      })
    })
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    try {
      const status = await checkGmailNetwork(protocol+'://127.0.0.1:'+server.address().port)
      assert.equal(status.ok,false)
      assert.equal(requests,3)
    } finally { server.close() }
  }
  console.log('Proxy isolation, HTTP CONNECT and SOCKS5 rejection without direct fallback OK')
}

async function run() {
  await checkRoutes()
  const listener = net.createServer()
  await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve))
  cfg.oauth.redirectPort = listener.address().port
  await new Promise(resolve=>listener.close(resolve))
  for(const url of ['http://mail.invalid','https://host.invalid/other','https://user:pass@host.invalid','https://host.invalid?x=3']) {
    assert.throws(()=>cloud.cloudOrigin(url))
  }
  const {account} = await buildAccount({email,provider:'cloudmail',cloudUrl:origin+'/api/'})
  assert.equal(account.sync,'cloudmail')
  assert.equal(account.cloudUrl,origin)
  await cloud.testCloudLogin(account,'fixture-password')
  assert.equal(calls.at(-1),'/api/logout')
  const session = await cloud.loginCloud(account,'fixture-password')
  assert.ok(!session.includes('fixture-password'))
  values.set('account-'+account.id,session)
  await assert.rejects(cloud.syncCloudFolder({...account,cloudUrl:'https://other.invalid'},'INBOX'))
  const folders = await cloud.syncCloud(account,()=>assert.fail('No historical notifications'))
  assert.equal(folders[0].unread,1)
  const [base] = messages.values()
  const detail = await cloud.cloudDetail(account,base)
  assert.equal(detail.to[0].email,email)
  assert.equal(detail.starred,true)
  assert.equal(detail.text,'hello')
  assert.ok(!detail.html.includes('<script'))
  assert.equal(String(await cloud.cloudAttachment(account,detail.attachments[0].id)),'hello')
  await assert.rejects(cloud.cloudAttachment(account,'attachments/../api/login'))
  await cloud.cloudFlags(account,['42'],{seen:true,flagged:true})
  await cloud.cloudFlags(account,['42'],{flagged:false})
  const result = await cloud.sendCloud(account,{to:[{email:'recipient@example.invalid'}],cc:[],bcc:[],subject:'test',text:'hello',
    attachments:[{filename:'note.txt',path:path.join(__dirname,'../package.json'),contentType:'text/plain'}]},email)
  assert.equal(result,'sent-id')
  await cloud.trashCloud(account,['42'])
  console.log('Cloud Mail login, session isolation, sync, detail, attachment, flags, send and trash OK')

  for (const key of ['YAHOO','AOL','ZOHO','FASTMAIL']) {
    delete process.env['ONEMAIL_'+key+'_CLIENT_ID']
    delete process.env['ONEMAIL_'+key+'_CLIENT_SECRET']
  }
  assert.deepEqual(oauth.imapOAuthProviders(),[])
  await assert.rejects(oauth.startImapOAuth('fastmail',''))
  values.set('fastmail-client','test-fastmail')
  assert.deepEqual(oauth.imapOAuthProviders(),['fastmail'])
  cfg.oauth.mailClients = {yahoo:'test',aol:'test',zoho:'test'}
  for(const provider of oauth.imapOAuthProviders()) {
    console.log('Testing',provider)
    const result = await oauth.startImapOAuth(provider,provider==='fastmail'?'':email)
    assert.equal(result.email,email)
    assert.ok(!JSON.stringify(result).includes('fixture-access'))
    const [imap,smtp] = oauthHosts[provider]
    const acct = {id:provider,email,provider,sync:'imap',imap:{host:imap,port:993,secure:true},
      smtp:{host:smtp,port:465,secure:true},oauth:result}
    assert.equal((await oauth.imapOAuthSecret(acct)).accessToken,'fixture-access')
    await assert.rejects(oauth.imapOAuthSecret({...acct,smtp:{...acct.smtp,host:'wrong.invalid'}}))
    oauth.commitImapOAuth(acct)
    const key = 'imap-oauth-'+acct.id
    values.set(key,JSON.stringify({...JSON.parse(values.get(key)),expires:1}))
    const renewed = await Promise.all([oauth.imapOAuthSecret(acct),oauth.imapOAuthSecret(acct)])
    assert.equal(renewed[0].accessToken,'new-access')
    assert.equal(renewed[1].accessToken,'new-access')
    assert.equal(JSON.parse(values.get(key)).refresh,'new-refresh')
  }
  assert.equal(refreshes,4)
  const device = await startMicrosoftDeviceCode()
  assert.match(device.qr,/^data:image\/png;base64,/)
  assert.equal(device.userCode,'fixture-code')
  cancelMicrosoftDeviceCode(device.sessionId)
  await assert.rejects(pollMicrosoftDeviceCode(device.sessionId))
  verification = 'https://login.microsoft.com.invalid/device'
  await assert.rejects(startMicrosoftDeviceCode())
  holdCallback = true
  for (const provider of ['yahoo','microsoft']) {
    const controller = new AbortController()
    const pending = provider === 'microsoft' ? startOAuth(provider,controller.signal) : oauth.startImapOAuth(provider,email,controller.signal)
    setTimeout(()=>controller.abort(),50)
    await assert.rejects(pending)
  }
  holdCallback = false
  console.log('Microsoft device QR, cancelled sessions and callback port reuse OK')
  assert.equal((await startOAuth('microsoft')).email,email)
  console.log('Microsoft, Fastmail, Yahoo, AOL, Zoho callbacks, PKCE, host pinning and concurrent refresh OK')
}
run().catch(error=>{console.error(error);process.exitCode=1})
