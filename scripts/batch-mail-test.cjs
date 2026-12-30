const assert = require('node:assert/strict')
const esbuild = require('esbuild')
const fs = require('node:fs')
const file = 'src/renderer/src/mailActions.ts'
const source = fs.readFileSync(file, 'utf8')

function fixture(code, messages) {
  const calls = []
  const state = {
    messages, hiddenIds: [], selectedMessage: { id: 'outside', unread: true, pinned: true },
    closeMessage() {}, openMessage() {}, loadMail: async () => {},
    toast: (level, text, undo) => { state.undo = undo }
  }
  const store = {
    useApp: { getState: () => state, setState: patch => Object.assign(state, typeof patch === 'function' ? patch(state) : patch) },
    cancelMarkRead() {}, positionKey() { return '' }
  }
  const api = {}
  for (const method of ['setFlags','pinMessages','moveMessages','setLabels']) {
    api[method] = async (...args) => { calls.push([method,...args]) }
  }
  const actions = {}
  const js = esbuild.transformSync(code, { loader: 'ts', format: 'cjs' }).code
  new Function('module','require','window',js)(actions, name => name === './store' ? store : { t: key => key }, { onemail: api })
  return { actions: actions.exports, state, calls }
}

function drop(actions, ids, account) {
  actions.handleDrop({
    dataTransfer: { types: [actions.dragType], getData: () => JSON.stringify(ids) },
    preventDefault() {}, stopPropagation() {}
  }, 'label', 'test', account)
}

async function main() {
  const rows = Array.from({length:10000}, (_,i) => ({
    id: 'mail-' + String(i).padStart(6,'0'), accountId: i%2 ? 'a':'b',
    folderPath: i%2 ? 'in':'out', pinned: !!(i%2), unread: !!(i%2)
  }))
  const { actions, state, calls } = fixture(source, [...rows.slice(0,8), {...rows[0], pinned:true, unread:true}, {id:'draft:1',localDraftId:'1'}])
  const ids = [...rows.slice(0,8).map(row => row.id),'outside','missing']
  drop(actions,ids,'a')
  assert.equal(calls.length,0)
  drop(actions,[ids[1],'draft:1',ids[1]])
  assert.deepEqual(calls.pop()[1],[ids[1]])
  drop(actions,[ids[5],ids[2]])
  assert.deepEqual(calls.pop()[1],[ids[2],ids[5]])
  const tick = () => new Promise(resolve => setImmediate(resolve))
  await actions.changeFlags(ids,{seen:true})
  state.undo()
  await tick()
  assert.deepEqual(calls.slice(1).map(c => c[1]),[[ids[1],ids[3],ids[5],ids[7],'outside'],[ids[0],ids[2],ids[4],ids[6]]])
  await actions.changePinned(ids,true)
  state.undo()
  await tick()
  assert.deepEqual(calls.at(-1)[1],[ids[0],ids[2],ids[4],ids[6],'missing'])
  state.hiddenIds = [ids[0]]
  actions.moveOut([...ids,ids[1],'draft:1'],'move','dest')
  await tick()
  assert.deepEqual(state.hiddenIds,[ids[0]])
  assert.deepEqual(calls.at(-1)[1],ids.slice(1))
  state.undo()
  await tick()
  assert.deepEqual(calls.slice(-2).map(c => c[1]),[[ids[1],ids[3],ids[5],ids[7]],[ids[2],ids[4],ids[6]]])
  console.log('Batch regression passed')
  if (!process.argv[2]) return
  const old = require('node:child_process').execFileSync('git',['show',process.argv[2]+':'+file],{encoding:'utf8'})

  for (const size of [10000,20000]) {
    const data = Array.from({length:size}, (_,i) => ({id: "mail-" + String(i).padStart(6,"0")}))
    const all = data.map(row => row.id)
    console.log(size)
    for (const code of [old,source]) {
      const f = fixture(code,data)
      const times = []
      for (let i=0;i<6;i++) {
        const start = performance.now()
        drop(f.actions,all)
        times.push(performance.now()-start)
        assert.deepEqual(f.calls.pop()[1],all)
      }
      console.log(code === source ? 'current':'baseline',times.slice(1).sort((a,b)=>a-b)[2],'ms median')
    }
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
