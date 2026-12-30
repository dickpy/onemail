const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const esbuild = require('esbuild')
const file = 'src/main/db.ts'
const makeMail = uid => ({
  uid, id: 'm'+uid, accountId:'a', folderPath:'INBOX', remoteId:'remote'+uid,
  subject:'test '+uid, date: 1700000000000+uid, snippet:'hello', unread:true,
  from:{name:'A',email:'a@example.org'}, to:[],cc:[],labels:[],attachments:[],
  html:'<p>hello '+ 'body '.repeat(200)+'</p>'
})

async function run(ref) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'onemail-perf-'))
  const input = ref ? require('node:child_process').execFileSync('git',['show',ref+':'+file],{encoding:'utf8'}) : fs.readFileSync(file,'utf8')
  const js = esbuild.buildSync({
    stdin:{contents:input,loader:'ts',resolveDir:path.resolve('src/main')},
    bundle:true, platform:'node',write:false, packages:'external',
    external:['./accounts','./store','./folders','./attachmentText','./i18n']
  }).outputFiles[0].text
  let kind = 'inbox'
  const mocks = {
    electron:{app:{getPath:()=>root}},
    './accounts':{getAccounts:()=>[{id:'a',enabled:true}]},
    './store':{readJson:(_,fallback)=>fallback,getSettings:()=>({sync:{}})},
    './folders':{getFolders:()=>[{kind,accountId:'a',path:'INBOX'}]},
    './attachmentText':{}, './i18n':{}
  }
  const local = Object.assign(name=>mocks[name] || require(name),{resolve:require.resolve})
  const mod = {}
  new Function('module','require',js)(mod,local)
  const db = mod.exports
  const stats = {}
  function measure(name,fn,n=1) {
    const begin = performance.now()
    for (let i=0;i<n;i++) fn(i)
    stats[name] = +((performance.now()-begin)/n).toFixed(3)
  }
  try {
    await db.initDatabase()
    measure('insert3000',i=>{const m=makeMail(i); db.upsertMessage(m,m)},3000)
    stats.insert3000 *= 3000
    db.persistNow()
    measure('flush',()=>db.persistNow(),5)
    const count = ()=>[db.mailCounts({}),db.mailUnreadByAccount()]
    assert.equal(count()[0].inbox,3000)
    measure('counters',count,30)
    measure('inbox',()=>db.listMessages({unified:'inbox'}),30)
    measure('search',()=>db.searchMessages({text:'hello'}),30)
    const ids = Array.from({length:1200},(_,i)=>'m'+i)
    measure('routing',()=>db.messageRoutes ? db.messageRoutes(ids) : ids.map(db.getMessage),5)
    if (db.messageRoutes) assert.equal(db.messageRoutes(ids).get('m1199').remoteId,'remote1199')
    assert.deepEqual(db.listMessages({unified:'inbox'}).map(m=>m.id),db.searchMessages({text:'hello'}).map(m=>m.id))
    kind='sent'
    assert.equal(count()[1].a,0)
    kind='inbox'
    assert.equal(count()[1].a,3000)
    db.setMessageFlags(['m0'],{seen:true})
    assert.equal(count()[1].a,2999)
    const now = Date.now
    try {
      const t = now()
      Date.now=()=>t
      db.setMessageSnooze(['m1'],t+5000)
      assert.equal(count()[0].inbox,2998)
      Date.now=()=>t+5001
      assert.equal(count()[0].inbox,2999)
    } finally { Date.now=now }
    db.persistNow()
    await db.initDatabase()
    assert.equal(db.getMessage('m0').unread,false)
    assert.equal(db.getMessage('m1').html,makeMail(1).html)
    const m=makeMail(3001)
    db.upsertMessage(m,m)
    const rename = fs.renameSync
    try {
      fs.renameSync = () => { throw new Error('simulated rename failure') }
      assert.throws(() => db.persistNow(), /simulated rename failure/)
    } finally { fs.renameSync = rename }
    db.persistNow()
    await db.initDatabase()
    assert.equal(db.getMessage(m.id).html,m.html)
    db.setMessageFlags(['m2'],{seen:true})
    const before = count()[1].a
    db.persistNow()
    db.setMessageFlags(['m3'],{seen:true})
    assert.equal(count()[1].a,before-1)
    console.log(ref || 'current',stats)
  } finally {
    await new Promise(resolve=>setTimeout(resolve,900))
    fs.rmSync(root,{recursive:true,force:true})
  }
}
;(async()=>{if(process.argv[2]) await run(process.argv[2]); await run()})().catch(e=>{console.error(e);process.exitCode=1})
