const assert = require('node:assert/strict')
const fs = require('node:fs')
const esbuild = require('esbuild')
require.extensions['.ts'] = (mod, file) => mod._compile(
  esbuild.transformSync(fs.readFileSync(file,'utf8'), {loader:'ts',format:'cjs'}).code, file)
const {mergeMagpie, syncMagpie} = require('../src/shared/magpie.ts')
const original = {id:'first',preset:'magpie',name:'Magpie',baseUrl:'http://127.0.0.1:3425/v1',models:['a','manual'],manualModels:['manual']}
const other = {...original,id:'second',name:'My Magpie',models:['b'],manualModels:[]}
const separate = [
  {...other,id:'provider',loginProvider:'codex'},
  {...other,id:'custom',preset:'custom'},
  {...other,id:'remote',baseUrl:'https://example.invalid/v1'},
  {...other,id:'secret'}
]
const ai = {channels:[original,other,...separate],activeChannelId:'second',accountChannels:{mail:'first',work:'provider'},
  modelRefs:{default:{channelId:'first',model:'manual'},summary:{channelId:'second',model:'b'}}}
const keys = {secret:'fixture'}
const merged = mergeMagpie(ai,keys)
assert.deepEqual(merged.channels.slice(1),separate)
assert.equal(merged.channels[0].id,'second')
assert.deepEqual(merged.channels[0].models,['a','manual','b'])
assert.deepEqual(merged.accountChannels,{mail:'second',work:'provider'})
assert.deepEqual(merged.modelRefs.default,{channelId:'second',model:'manual'})
assert.equal(mergeMagpie(merged,keys),merged)
let updated = merged
for(let i=0;i<4;i++) updated = syncMagpie(updated,{...original,id:'new'+i,models:['new','new'],baseUrl:'http://localhost:4455/v1'})
assert.equal(updated.channels.length,merged.channels.length)
assert.equal(updated.channels[0].name,'My Magpie')
assert.deepEqual(updated.channels[0].models,['new','manual'])
assert.equal(updated.modelRefs.summary.model,'new')
assert.equal(updated.modelRefs.default.model,'manual')
assert.equal(updated.activeChannelId,'second')
assert.equal(syncMagpie({channels:[]},original).channels.length,1)
console.log('Magpie duplicate migration, account bindings, channel isolation and repeated sync OK')

// Reproduce the old setup wizard sequence using an isolated profile.
async function accountRegression() {
  const path = require('node:path')
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'onemail-magpie-'))
  const electron = require.resolve('electron')
  require.cache[electron] = {loaded:true,exports:{app:{getPath:()=>dir},safeStorage:{isEncryptionAvailable:()=>false}}}
  const store = require('../src/main/store.ts')
  const accounts = require('../src/main/accounts.ts')
  const form = fs.readFileSync(path.join(__dirname,'../src/renderer/src/components/AddAccount.tsx'),'utf8')
  assert.doesNotMatch(form,/AddChannel|addChannelFromSetup|setAddingChannel|\.saveSettings\(/)
  store.writeJson('settings',{ai:{...ai,channels:[original,other]}})
  const settings = store.getSettings()
  assert.equal(settings.ai.channels.length,1)
  assert.equal(settings.ai.accountChannels.mail,'second')
  for(let i=1;i<=5;i++){
    const {account} = await accounts.buildAccount({email:'fixture'+i+'@example.invalid',provider:'imap',sync:'imap',
      imap:{host:'imap.example.invalid'},smtp:{host:'smtp.example.invalid'}})
    accounts.persistAccount(account)
    assert.equal(accounts.getAccounts().length,i)
    const saved = store.readJson('settings',{}).ai
    assert.equal(saved.channels.length,1)
    assert.equal(saved.channels[0].id,'second')
    assert.equal(saved.modelRefs.default.channelId,'second')
    assert.equal(saved.accountChannels.mail,'second')
  }
  console.log('Two existing Magpie entries merged; after adding five mailboxes: one channel, same ID and bindings')
}
accountRegression().catch(error=>{console.error(error);process.exitCode=1})
