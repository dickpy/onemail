// Exercise all IM adapters with local protocol doubles, including confirmation replay.
const { transformSync } = require('esbuild')
const { readFileSync } = require('node:fs')
const { EventEmitter } = require('node:events')
const path = require('node:path')
const assert = require('node:assert/strict')
function load(file, stubs) {
  const { code } = transformSync(readFileSync(path.join(__dirname, '../src', file), 'utf8'), {
    format: 'cjs',
    loader: 'ts'
  })
  const mod = { exports: {} }
  new Function('require', 'module', 'exports', code)((name) => stubs[name] || require(name), mod, mod.exports)
  return mod.exports
}
const mailTasks = load('shared/mailTasks.ts', {})
const auto = load('shared/automation.ts', { './mailTasks': mailTasks })
const wait = () => new Promise((resolve) => setTimeout(resolve, 20))
const mail = {
  id: 'studio|INBOX|22',
  accountId: 'a',
  from: { email: 'a@example.test' },
  subject: '采购报价',
  snippet: '含税报价 ¥300，交期待定',
  messageId: 'm'
}
const filter = {...auto.ruleFromPrompt('报价'), subject:'采购|询价', contains:'报价|含税', all:true, attachment:'yes'}
assert(auto.match(filter,{...mail,hasAttachments:true}))
assert(!auto.match(filter,mail))
assert(!auto.match({...filter,subject:'交期'},{...mail,hasAttachments:true}))
assert(!auto.match({...filter,contains:'报价|运费'},{...mail,hasAttachments:true}))
assert(auto.match({...filter,contains:'报价|运费',all:false,attachment:'no'},mail))
const compound = {...filter,attachment:'any',filters:[{field:'subject',op:'starts',value:'采购'},{field:'sender',op:'equals',value:'nobody@example.test'}]}
assert(!auto.match(compound,mail))
assert(auto.match({...compound,anyFilter:true},mail))
assert(!auto.match({...compound,anyFilter:true,weekdaysOnly:true},{...mail,date:+new Date(2026,11,26)}))
assert.equal(auto.ruleFromPrompt('工作日收到带附件的报价邮件，排除广告，推送到飞书').kind,'mail')
const guard = { locked: false }
async function run(kind) {
  const ipc = {},
    store = {},
    pushes = [],
    sent = []
  let client, events
  class WS extends EventEmitter {
    constructor() {
      super()
      client = this
    }
    connect() {
      this.emit('authenticated')
    }
    stop() {}
    async sendText(to, text) {
      pushes.push({ to, text })
    }
    async start({ eventDispatcher } = {}) {
      events = eventDispatcher
    }
    async sendMessage(to, payload) {
      pushes.push(payload.template_card)
    }
    close() {}
    disconnect() {}
  }
  let scan, finish
  const pairing = load('main/imPair.ts', {
    '@larksuiteoapi/node-sdk': {
      registerApp: ({ onQRCodeReady }) =>
        new Promise((resolve) => {
          onQRCodeReady({ url: 'https://open.feishu.cn/page/launcher?test=1' })
          finish = () => resolve({ client_id: 'cli_test', client_secret: 'qr-secret', user_info: { open_id: 'ou_me' } })
        })
    },
    '@tencent-connect/qqbot-connector': {
      startQrConnect: ({ onQrDisplayed, onSuccess }) => {
        onQrDisplayed('https://q.qq.com/qqbot/openclaw/connect.html?test=1')
        finish = () => onSuccess([{ appId: '12345678', appSecret: 'qr-secret', userOpenid: 'myqq' }])
      }
    }
  })
  const { registerIM } = load('main/im.ts', {
    './imPair': pairing,
    '@tencent-connect/qqbot-nodejs': { QQBot: WS },
    electron: {
      ipcMain: { handle: (k, fn) => (ipc[k] = (...args) => fn(null, ...args)) },
      safeStorage: { isEncryptionAvailable: () => true }
    },
    '@larksuiteoapi/node-sdk': {
      LoggerLevel: { fatal: 0 },
      WSClient: WS,
      Client: class {
        im = {
          message: {
            create: async ({ data }) => {
              pushes.push(JSON.parse(data.content))
              return { code: 0 }
            }
          }
        }
      },
      EventDispatcher: class {
        register(e) {
          return e
        }
      }
    },
    '@wecom/aibot-node-sdk': { WSClient: WS },
    './store': {
      readJson: (k, d) => store[k] || d,
      writeJson: (k, v) => (store[k] = v),
      readSecret: (k) => store[k],
      writeSecret: (k, v) => (store[k] = v)
    },
    './db': {
      activeAccountIds: () => ['a'],
      agentCanAccess: () => true,
      listMessages: () => [mail],
      getMessageSummary: (id) => (id === mail.id ? mail : undefined)
    },
    './scheduled': { deliverMail: async (r) => sent.push(r) },
    './accounts': { getAccounts: () => [{ id: 'a', email: 'me@example.test' }] },
    './ai': { runAI: async () => ({ text: '请确认交期' }) },
    '../shared/automation': auto,
    '../shared/mailTasks': mailTasks
  })
  const steps = []
  const im = registerIM(
    () => !guard.locked,
    () => {},
    () => false,
    (id, r, action) => {
      steps.push([id, r, action])
      return true
    }
  )
  const route = {
    kind,
    name: 'test',
    target: 'ou_123',
    appId: kind === 'qq' ? '123456' : 'bot',
    id: '',
    private: true,
    remote: true,
    enabled: true,
    accountId: 'a',
    summary: true
  }
  const id = await ipc['automation:route'](route, 'secret')
  assert(!JSON.stringify(im.list()).includes('secret'))
  if (kind === 'qq') {
    client.emit('disconnected', { willReconnect: true })
    assert.equal(im.list()[0].state, 'offline')
    client.emit('disconnected', { willReconnect: false })
    assert.equal(im.list()[0].state, 'disconnected')
    const old = client
    await ipc['automation:reconnectQQ'](id)
    assert.notEqual(client, old)
    old.emit('disconnected', { willReconnect: true })
    assert.equal(im.list()[0].state, 'connecting')
    client.emit('resumed')
    assert.equal(im.list()[0].state, 'ok')
  }
  const command = (msg, user = route.target, group = false) => {
    const msgid = crypto.randomUUID()
    if (kind === 'qq')
      client.emit(
        'message',
        {},
        { messageId: msgid, author: { id: user }, content: msg, kind: group ? 'group' : 'c2c' }
      )
    else if (kind === 'wecom')
      client.emit('message.text', {
        body: { msgid, from: { userid: user }, text: { content: msg }, chattype: group ? 'group' : 'single' }
      })
    else
      events['im.message.receive_v1']({
        sender: { sender_id: { open_id: user } },
        message: {
          message_id: msgid,
          chat_type: group ? 'group' : 'p2p',
          content: JSON.stringify({ text: msg }),
          message_type: 'text'
        }
      })
  }
  const button = (index = 0) => {
    const card = pushes.at(-1)
    if (kind === 'qq')
      return card.text
        .split('\n')
        .filter((s) => s.includes(' → '))
        .filter((s) => !s.includes('@'))
        [index].split(' → ')[1]
    return kind === 'wecom' ? card.button_list[index].key : card.elements.at(-1).actions[index].value.command
  }
  const click = (cmd) => {
    if (kind === 'qq') return command(cmd)
    const msgid = crypto.randomUUID()
    if (kind === 'wecom')
      client.emit('event.template_card_event', {
        body: { msgid, from: { userid: route.target }, chattype: 'single', event: { event_key: cmd } }
      })
    else
      events['card.action.trigger']({
        operator: { open_id: route.target },
        event_id: msgid,
        action: { value: { command: cmd } }
      })
  }
  command('查邮件', 'ou_stranger')
  command('查邮件', route.target, true)
  guard.locked = true
  command('查邮件')
  guard.locked = false
  await wait()
  assert.equal(pushes.length, 0)
  assert.deepEqual(ipc['automation:history'](id), [])
  command('查邮件 采购')
  await wait()
  if (kind === 'qq') assert(pushes.at(-1).to.msgId)
  click(button())
  await wait()
  click(button())
  await wait()
  assert.equal(sent.length, 0)
  const token = button()
  assert(token.startsWith('确认发送 '))
  click(token)
  click(token)
  await wait()
  assert.equal(sent.length, 1)
  assert.equal(sent[0].to[0].email, mail.from.email)
  assert.equal(sent[0].text, '请确认交期')
  await im.push(id, 'test', 'body', mail.id, 'task')
  if (kind === 'qq') assert.equal(pushes.at(-1).to.msgId, undefined)
  assert(button().startsWith('回复 '))
  click(button())
  await wait()
  click(button())
  await wait()
  command('改到明早九点')
  await wait()
  assert.deepEqual(steps, [
    ['task', id, 'later'],
    ['task', id, 'tomorrow']
  ])
  const history = () => ipc['automation:history'](id)
  assert(history().some(row => row.incoming && row.text === '查邮件 采购'))
  assert(!JSON.stringify(history()).includes(token))
  await ipc['automation:route']({...route,id,remote:false}, 'secret')
  const count = pushes.length
  command('查邮件')
  await wait()
  assert.equal(pushes.length,count)
  assert.equal(history().at(-1).text,'查邮件')
  await ipc['automation:say'](id, '已收到')
  assert.equal(history().at(-1).text,'已收到')
  assert.equal(history().at(-1).incoming,false)
  guard.locked = true
  assert.throws(history)
  guard.locked = false
  await ipc['automation:route']({...route,id,remote:true,assistant:true},'secret')
  command('帮我查一下采购邮件')
  await wait()
  assert(history().at(-1).text.includes('采购报价'))
  command('查看第1封')
  await wait()
  assert(history().at(-1).text.includes('含税报价'))
  command('你好')
  await wait()
  assert(history().at(-1).text.includes('请确认交期'))
  const original = global.fetch
  if (kind === 'wecom')
    global.fetch = async (url) => ({
      ok: true,
      json: async () => ({
        data: url.includes('generate?')
          ? { scode: 'session', auth_url: 'https://work.weixin.qq.com/ai/qc/c?test=1' }
          : { status: 'success', bot_info: { botid: 'bot-test', secret: 'qr-secret' } }
      })
    })
  const start = () => ipc['automation:startPair'](kind)
  const read = () => ipc['automation:pairState'](scan)
  scan = start()
  const stale = scan
  scan = start()
  assert.equal(ipc['automation:pairState'](stale).phase, 'expired')
  for (let i = 0; i < 30 && read().phase === 'starting'; i++) await wait()
  assert.match(read().image, /^data:image\/png;base64,/)
  assert.throws(() => ipc['automation:savePair'](scan, 'Test'))
  if (kind === 'wecom') {
    await new Promise((r) => setTimeout(r, 2600))
    assert.equal(read().phase, 'verify')
    const code = read().code
    command(code, 'stranger', true)
    command('绑定 ABC', 'stranger')
    assert.equal(read().phase, 'verify')
    command(code, 'user_me')
  } else finish()
  await wait()
  assert.equal(read().phase, 'ready')
  assert(!JSON.stringify(read()).includes('qr-secret'))
  const saved = ipc['automation:savePair'](scan, 'Paired')
  const paired = im.list().find((r) => r.id === saved)
  assert(paired.private && !paired.remote && !paired.summary)
  assert.equal(paired.target, { wecom: 'user_me', qq: 'myqq', feishu: 'ou_me' }[kind])
  assert.equal(store['im-' + saved], 'qr-secret')
  assert.throws(() => ipc['automation:savePair'](scan, 'Replay'))
  scan = start()
  ipc['automation:cancelPair'](scan)
  if (finish) finish()
  await wait()
  assert.equal(read().phase, 'expired')
  scan = start()
  guard.locked = true
  assert.throws(read)
  await new Promise((r) => setTimeout(r, 1050))
  guard.locked = false
  assert.equal(read().phase, 'expired')
  scan = start()
  const savedNow = Date.now
  Date.now = () => savedNow() + 601000
  try {
    assert.equal(read().phase, 'expired')
  } finally {
    Date.now = savedNow
  }
  global.fetch = original
  console.log(
    'OK',
    kind,
    'QR, cancellation, private pairing,',
    'scope, search, preview, draft, confirmation, duplicate clicks, push'
  )
}
run('feishu')
  .then(() => run('wecom'))
  .then(() => run('qq'))
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
