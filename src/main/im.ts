import { ipcMain, safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import * as Lark from '@larksuiteoapi/node-sdk'
import { WSClient } from '@wecom/aibot-node-sdk'
import { QQBot } from '@tencent-connect/qqbot-nodejs'
import { startPair } from './imPair'
import { z } from 'zod'
import { readJson, readSecret, writeJson, writeSecret } from './store'
import type { ChatLine, Route } from '../shared/automation'
import { safeMail } from '../shared/automation'
import { redactCodes } from '../shared/mailTasks'
import { activeAccountIds, agentCanAccess, getMessageSummary, listMessages } from './db'
import { deliverMail } from './scheduled'
import { runAI } from './ai'
import { getAccounts } from './accounts'
import type { SendRequest } from '../shared/types'

type Action = { text: string; command: string }
type Connection = {
  close: () => void
  push: (route: Route, title: string, body: string, actions: Action[], replyId?: string) => Promise<void>
}
const schema = z.object({
  id: z.union([z.literal(''), z.uuid()]),
  kind: z.enum(['feishu', 'wecom', 'qq', 'webhook', 'feishuHook', 'wecomHook']),
  name: z.string().trim().min(1).max(60),
  appId: z.string().trim().max(120),
  target: z.string().trim().max(150),
  private: z.boolean(),
  assistant: z.boolean().optional(),
  remote: z.boolean(),
  enabled: z.boolean(),
  summary: z.boolean(),
  accountId: z.string().max(200)
})
const isApp = (r: Route) => r.kind === 'feishu' || r.kind === 'wecom' || r.kind === 'qq'
const creds = (r: Route) => 'im-' + r.id
function checkHook(kind: string, secret: string) {
  const u = new URL(secret)
  if (
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    (kind === 'feishuHook' && (u.hostname !== 'open.feishu.cn' || !u.pathname.startsWith('/open-apis/bot/v2/hook/'))) ||
    (kind === 'wecomHook' && (u.hostname !== 'qyapi.weixin.qq.com' || u.pathname !== '/cgi-bin/webhook/send'))
  )
    throw Error('请检查 HTTPS Webhook 地址')
}
export async function sendHook(route: Route, secret: string, title: string, body: string) {
  checkHook(route.kind, secret)
  const content = [title, body].filter(Boolean).join('\n')
  const payload =
    route.kind === 'feishuHook'
      ? { msg_type: 'text', content: { text: content } }
      : route.kind === 'wecomHook'
        ? { msgtype: 'text', text: { content } }
        : { title, body }
  const response = await fetch(secret, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    redirect: 'error',
    signal: AbortSignal.timeout(12000)
  })
  if (!response.ok) throw Error('HTTP ' + response.status)
  if (route.kind !== 'webhook') {
    const data = (await response.json()) as { code?: number; errcode?: number; StatusCode?: number }
    if ((data.code ?? data.errcode ?? data.StatusCode) !== 0) throw Error('Webhook 拒绝消息')
  }
}
export function registerIM(
  unlocked: () => boolean,
  change: () => void,
  inUse: (id: string) => boolean,
  follow: (id: string, route: string, action: 'later' | 'done' | 'tomorrow') => boolean
) {
  let routes = readJson<Route[]>('im-routes', [])
  const connections = new Map<string, Connection>()
  const statuses = new Map<string, string>()
  const seen = new Set<string>()
  const contexts = new Map<string, { task: string; expires: number }>()
  const pendingMessages = new Map<string,Promise<void>>()
  const results = new Map<string,{ids:string[],until:number}>()
  const turns = new Map<string,string[]>()
  const drafts = new Map<string, { task: string; code: string; expires: number; request: SendRequest }>()
  const group = (r: Route) => r.kind + ':' + r.appId
  const active = (r: Route) => routes.includes(r) && r.enabled && unlocked()
  const chatKey = (r: Route) => 'im-chat-' + r.id
  function history(r: Route): ChatLine[] {
    if (!safeStorage.isEncryptionAvailable()) throw Error('系统密钥存储不可用')
    return JSON.parse(readSecret(chatKey(r)) || '[]')
  }
  function record(r: Route, incoming: boolean, text: string) {
    if (!active(r) || !r.private || !isApp(r)) return
    const clean = redactCodes(text.replace(/确认发送\s+[a-f0-9]{8}/gi, '确认发送 ••••'))
    try {
      const rows = history(r)
      rows.push({at: Date.now(), incoming, text: clean.slice(0, 1500)})
      writeSecret(chatKey(r), JSON.stringify(rows.slice(-200)))
    } catch { console.warn('Unable to save local channel history') }
  }
  const valid = (r: Route) =>
    active(r) && r.private && r.remote && isApp(r) && !!r.accountId && activeAccountIds().includes(r.accountId)
  const push = async (id: string, title: string, body = '', source = '', taskId = '') => {
    const r = routes.find((item) => item.id === id)
    if (!r || !active(r)) throw Error('消息通道不可用')
    const actions: Action[] = []
    if (valid(r) && source && getMessageSummary(source)?.accountId === r.accountId) {
      const reply = '回复 ' + encodeURIComponent(source) + (taskId ? ' ' + taskId : '')
      actions.push({ text: '起草回复', command: reply })
      if (taskId)
        actions.push({ text: '稍后提醒', command: '稍后 ' + taskId }, { text: '结束跟进', command: '完成 ' + taskId })
    }
    await deliver(r, title, r.summary ? body : '', actions)
  }
  async function deliver(r: Route, title: string, body: string, actions: Action[] = [], replyId?: string) {
    if (!active(r)) throw Error('通道已停用')
    title = redactCodes(title).slice(0, 180)
    body = redactCodes(body).slice(0, 1100)
    try {
      if (!isApp(r)) await sendHook(r, readSecret(creds(r)) || '', title, body)
      else {
        const conn = connections.get(group(r))
        if (!conn) throw Error()
        await conn.push(r, title, body, actions, replyId)
        record(r, false, [title, body].filter(Boolean).join('\n'))
      }
      if (r.kind !== 'qq') statuses.set(r.id, 'ok')
    } catch {
      if (r.kind !== 'qq') statuses.set(r.id, 'error')
      throw Error(
        r.kind === 'qq'
          ? 'QQ 发送失败，请检查机器人权限、接收人和主动消息额度'
          : '推送失败，请检查网络、机器人权限和接收会话'
      )
    } finally {
      change()
    }
  }
  async function handle(r: Route, text: string, replyId: string) {
    if (!valid(r)) return
    const reply = (title: string, body = '', actions?: Action[]) =>
      valid(r) ? deliver(r, title, body, actions, replyId) : Promise.resolve()
    const pending = drafts.get(r.id)
    const get = (id: string) => {
      const mail = getMessageSummary(id)
      return mail && mail.accountId === r.accountId && agentCanAccess(mail) && safeMail(mail) ? mail : undefined
    }
    if (/^确认发送 /.test(text)) {
      if (!pending || pending.expires < Date.now() || text !== '确认发送 ' + pending.code)
        return reply('确认已失效，请重新起草')
      const m = get(pending.request.sourceId!)
      if (!m || m.messageId !== pending.request.inReplyTo || m.from.email !== pending.request.to[0].email)
        return reply('原信已变化，请重新起草')
      drafts.delete(r.id)
      try {
        await deliverMail(pending.request)
      } catch {
        return reply('发送结果待核实，请先检查已发送邮件')
      }
      if (pending.task && follow(pending.task, r.id, 'later')) {
        contexts.set(r.id, { task: pending.task, expires: Date.now() + 600000 })
        return reply('催办邮件已发送', pending.request.subject + '\n将在 1 小时后重新检查交付情况。', [
          { text: '明早九点检查', command: '明早 ' + pending.task },
          { text: '结束跟进', command: '完成 ' + pending.task }
        ])
      }
      return reply('邮件已发送', pending.request.subject)
    }
    if (text === '取消') {
      drafts.delete(r.id)
      return reply('已取消草稿')
    }
    const context = contexts.get(r.id)
    if (/^(?:改到|改成)?明早(?:九|9)点$/.test(text) && context && context.expires > Date.now())
      text = '明早 ' + context.task
    if (text.startsWith('明早 '))
      return reply(follow(text.slice(3), r.id, 'tomorrow') ? '明天 09:00 再检查' : '此事项不可用')
    if (/^(稍后|完成) /.test(text))
      return reply(
        follow(text.slice(3), r.id, text.startsWith('稍后') ? 'later' : 'done') ? '已更新跟进事项' : '此事项不可用'
      )
    const recent = results.get(r.id)
    let requestText=''
    const pick=text.match(/^(?:帮我|请)?(查看|回复|起草回复|总结)(?:一下)?第?([一二三四五1-5])(?:封|条)?[，,：: ]*(.*)$/)
    if(pick){
      const index='一二三四五'.indexOf(pick[2])
      const id=recent && recent.until>Date.now() && recent.ids[index<0?Number(pick[2])-1:index]
      if(!id||!get(id))return reply('请先重新查询邮件')
      if(pick[1]==='总结'){
        const out=await runAI({kind:'summary',accountId:r.accountId,messageIds:[id]})
        return get(id)?reply('邮件摘要',out.text):undefined
      }
      requestText=pick[3]
      text=(pick[1]==='查看'?'查看 ':'回复 ')+encodeURIComponent(id)
    }
    const natural=text.match(/^(?:请|帮我|请帮我|麻烦)?(?:查一下|查找|搜一下|看看|查询|搜索|找一下)(.*)$/)
    const today=!!natural && natural[1].includes('今天')
    if(natural)text='查邮件 '+natural[1].replace(/^(今天|最近|最新)(的)?/,'').replace(/^(邮件|信件)[：: ]*/,'').replace(/(相关的?|的)?(邮件|来信)[。？?]?$/,'').trim()
    if (/^(查邮件|查信|最新邮件|搜索邮件)/.test(text)) {
      const q = text.replace(/^(查邮件|查信|最新邮件|搜索邮件)[：: ]*/, '').toLowerCase()
      const list = listMessages({ accountId: r.accountId, unified: 'inbox', limit: 300, newestFirst: true })
        .filter(
          (m) =>
            agentCanAccess(m) &&
            safeMail(m) &&
            (!today||new Date(m.date).toDateString()===new Date().toDateString()) &&
            q.split(/\s+/).every(k=>(m.from.email + ' ' + (m.from.name||'') + ' ' + m.subject + ' ' + m.snippet).toLowerCase().includes(k))
        )
        .slice(0, 5)
      results.set(r.id,{ids:list.map(m=>m.id),until:Date.now()+600000})
      return reply(
        list.length?'匹配邮件 · 可回复「查看第1封」「总结第1封」「回复第1封，确认交期」':'最近匹配的邮件',
        list.map((m, i) => i + 1 + '. ' + m.subject + ' · ' + m.from.email).join('\n') || '未找到匹配邮件',
        list.slice(0, 3).map((m, i) => ({ text: '查看 ' + (i + 1), command: '查看 ' + encodeURIComponent(m.id) }))
      )
    }
    const modifying = !!pending && pending.expires > Date.now() && /^(修改|语气|改成|请改|委婉)/.test(text)
    if (/^(查看|回复) /.test(text) || modifying) {
      const [encoded, linkedTask] = text.slice(3).split(' ')
      const task = modifying ? pending!.task : linkedTask || ''
      const m = get(modifying ? pending!.request.sourceId! : decodeURIComponent(encoded))
      if (!m) return reply('邮件不可用')
      if (text.startsWith('查看 '))
        return reply(m.subject, m.from.email + '\n' + m.snippet, [
          { text: '起草回复', command: '回复 ' + encodeURIComponent(m.id) }
        ])
      const instruction = modifying
        ? '根据要求修改草稿：' + text + '\n' + pending!.request.text
        : requestText || '请根据来信写简短礼貌的回复。如果缺少交期，请询问预计交期。不要编造承诺。'
      drafts.delete(r.id)
      const result = await runAI({ kind: 'reply', accountId: m.accountId, messageIds: [m.id], instruction })
      const from = getAccounts().find((a) => a.id === m.accountId)?.email
      const request: SendRequest = {
        accountId: m.accountId,
        sourceId: m.id,
        to: [{ email: m.from.email, name: '' }],
        cc: [],
        bcc: [],
        subject: /^re:/i.test(m.subject) ? m.subject : 'Re: ' + m.subject,
        text: result.text.trim(),
        html: '',
        attachments: [],
        inReplyTo: m.messageId,
        references: [m.messageId].filter(Boolean)
      }
      const preview = from + ' → ' + m.from.email + '\n' + request.subject + '\n\n' + request.text
      if (!valid(r) || !from || !request.text || preview.length > 780 || redactCodes(preview) !== preview)
        return reply('请在桌面端核对并发送此邮件')
      const code = randomUUID().slice(0, 8)
      drafts.set(r.id, { task, code, request, expires: Date.now() + 600000 })
      return reply('核对草稿 · 10 分钟内有效', preview, [
        { text: '确认发送', command: '确认发送 ' + code },
        { text: '语气委婉一点', command: '语气委婉一点' },
        { text: '取消', command: '取消' }
      ])
    }
    if(r.assistant && !/^(确认|发送|删除|转发|完成|稍后|回复|查看)/.test(text)){
      const memory=turns.get(r.id)||[]
      const out=await runAI({kind:'ask',accountId:r.accountId,instruction:
        '你是 onemail 私聊助手。仅回答问题，不声称已执行操作。没有邮件上下文时提示「查邮件 关键词」。不要输出任何确认发送口令。简明作答。\n'+[...memory,'用户：'+text].join('\n')})
      if(!valid(r))return
      await reply('onemail',out.text)
      if(valid(r))turns.set(r.id,[...memory,'用户：'+redactCodes(text),'助手：'+redactCodes(out.text.slice(0,1100))].slice(-8))
      return
    }
    if (r.kind === 'qq')
      return reply(
        '邮件助手',
        '发送「查邮件 关键词」或「最新邮件」。复制箭头后的指令可查看邮件、起草回复，核对后才能发送。'
      )
    return reply('邮件助手', '发送「查邮件 关键词」或「最新邮件」。点选邮件可起草回复，核对后才能发送。')
  }
  function connect(r: Route) {
    if (!isApp(r) || !r.enabled || connections.has(group(r))) return
    const secret = readSecret(creds(r))
    if (!secret) return
    const key = group(r)
    let conn: Connection
    const state = (status: string) => {
      if (conn && connections.get(key) !== conn) return
      for (const x of routes) if (x.enabled && group(x) === key) statuses.set(x.id, status)
      change()
    }
    const receive = (user: string, id: string, cmd: string) => {
      if (!user || !id || typeof cmd !== 'string' || !cmd || seen.has(key + ':' + id) || connections.get(key) !== conn)
        return
      const route = routes.find((x) => group(x) === key && x.target === user && active(x) && x.private)
      if (!route) return
      seen.add(key + ':' + id)
      if (seen.size > 1500) seen.delete(seen.values().next().value!)
      record(route, true, cmd.trim())
      change()
      if (!valid(route)) return
      const before = pendingMessages.get(route.id) || Promise.resolve()
      const job = before.then(()=>handle(route, cmd.trim().slice(0, 1500), id)).catch(() => {
        if (valid(route)) void deliver(route, '操作未完成', '请检查本机模型配置和邮件权限', [], id).catch(() => {})
      })
      pendingMessages.set(route.id, job)
      void job.finally(()=>{if(pendingMessages.get(route.id)===job)pendingMessages.delete(route.id)})
    }
    conn = openBot(r, secret, state, receive)
    connections.set(key, conn)
  }
  function openBot(
    r: Pick<Route, 'kind' | 'appId'>,
    secret: string,
    state: (s: string) => void,
    receive: (sender: string, id: string, message: string) => void
  ): Connection {
    let conn: Connection
    if (r.kind === 'qq') {
      const bot = new QQBot({
        appId: r.appId,
        appSecret: secret,
        logger: { debug() {}, info() {}, warn() {}, error() {} }
      })
      bot
        .on('ready', () => state('ok'))
        .on('resumed', () => state('ok'))
        .on('disconnected', ({ willReconnect }) => state(willReconnect ? 'offline' : 'disconnected'))
        .on('error', () => state('error'))
        .on('message', (_, msg) => {
          if (msg.kind === 'c2c' && !msg.author.isBot && msg.content) receive(msg.author.id, msg.messageId, msg.content)
        })
      void bot.start().catch(() => state('error'))
      return {
        close: () => bot.stop(),
        push: async (t, title, body, actions, msgId) => {
          const text = [title, body, ...actions.map((a) => a.text + ' → ' + a.command)].filter(Boolean).join('\n')
          await bot.sendText({ scope: t.private ? 'c2c' : 'group', targetId: t.target, msgId }, text)
        }
      }
    }
    if (r.kind === 'wecom') {
      const ws = new WSClient({
        botId: r.appId,
        secret,
        maxReconnectAttempts: -1,
        logger: { debug() {}, info() {}, warn() {}, error() {} }
      })
      ws.on('authenticated', () => state('ok'))
        .on('error', () => state('error'))
        .on('disconnected', () => state('offline'))
      ws.on('message.text', ({ body: b }) => {
        if (b?.chattype === 'single') receive(b.from.userid, b.msgid, b.text.content)
      })
      ws.on('event.template_card_event', ({ body: b }) => {
        if (b && b.chattype !== 'group' && !b.chatid) receive(b.from.userid, b.msgid, b.event.event_key || '')
      })
      conn = {
        close: () => ws.disconnect(),
        push: async (t, title, body, actions) => {
          if (actions.length) {
            await ws.sendMessage(t.target, {
              msgtype: 'template_card',
              template_card: {
                card_type: 'button_interaction',
                task_id: randomUUID(),
                main_title: { title, desc: body },
                button_list: actions.map((a) => ({ text: a.text, key: a.command, style: 1 }))
              }
            })
          } else
            await ws.sendMessage(t.target, {
              msgtype: 'markdown',
              markdown: { content: (title + '\n' + body).replace(/[<>*_~\x60\[\]]/g, ' ') }
            })
        }
      }
      ws.connect()
    } else {
      const options = { appId: r.appId, appSecret: secret, loggerLevel: Lark.LoggerLevel.fatal }
      const api = new Lark.Client(options)
      const ws = new Lark.WSClient({
        ...options,
        onReady: () => state('ok'),
        onError: () => state('error'),
        onReconnecting: () => state('offline'),
        onReconnected: () => state('ok')
      })
      const events = new Lark.EventDispatcher({ loggerLevel: Lark.LoggerLevel.fatal }).register({
        'im.message.receive_v1': async (e) => {
          if (e.message.chat_type !== 'p2p' || e.message.message_type !== 'text') return
          receive(e.sender.sender_id?.open_id || '', e.message.message_id, JSON.parse(e.message.content).text)
        },
        'card.action.trigger': async (e: any) => {
          const cmd = e.action?.value?.command
          if (typeof cmd === 'string')
            receive(e.operator?.open_id, e.event_id || e.token || e.context?.open_message_id, cmd)
          return {}
        }
      })
      conn = {
        close: () => ws.close({ force: true }),
        push: async (t, title, body, actions) => {
          const card = {
            config: { wide_screen_mode: true, enable_forward: false },
            header: { title: { tag: 'plain_text', content: title } },
            elements: [
              ...(body ? [{ tag: 'div', text: { tag: 'plain_text', content: body } }] : []),
              ...(actions.length
                ? [
                    {
                      tag: 'action',
                      actions: actions.map((a) => ({
                        tag: 'button',
                        text: { tag: 'plain_text', content: a.text },
                        value: { command: a.command }
                      }))
                    }
                  ]
                : [])
            ]
          }
          const res = await api.im.message.create({
            params: { receive_id_type: t.private ? 'open_id' : 'chat_id' },
            data: { receive_id: t.target, msg_type: 'interactive', content: JSON.stringify(card), uuid: randomUUID() }
          })
          if (res.code !== 0) throw Error()
        }
      }
      void ws.start({ eventDispatcher: events }).catch(() => state('error'))
    }
    return conn
  }
  function reset() {
    const old = [...connections.values()]
    connections.clear()
    for (const c of old) c.close()
    statuses.clear()
    drafts.clear()
    contexts.clear()
    pendingMessages.clear()
    results.clear()
    turns.clear()
    for (const r of routes) connect(r)
    change()
  }
  function guard() {
    if (!unlocked()) throw Error('请先解锁')
  }
  let pair: ReturnType<typeof startPair> | undefined
  ipcMain.handle('automation:startPair', (_, raw) => {
    guard()
    if (!safeStorage.isEncryptionAvailable()) throw Error('系统密钥存储不可用')
    const kind = z.enum(['feishu', 'wecom', 'qq']).parse(raw)
    pair?.stop()
    pair = startPair(kind, unlocked, (kind, bot, ready, receive) => {
      if (routes.some((x) => x.kind === kind && x.appId === bot.appId && x.enabled)) throw Error()
      return openBot(
        { kind, appId: bot.appId },
        bot.secret,
        (s) => {
          if (s === 'ok') ready()
        },
        receive
      ).close
    })
    return pair.id
  })
  ipcMain.handle('automation:pairState', (_, id) => {
    guard()
    return pair && pair.id === id ? pair.read() : { phase: 'expired' }
  })
  ipcMain.handle('automation:cancelPair', (_, id) => {
    if (pair && pair.id === id) {
      pair.stop()
      pair = undefined
    }
  })
  ipcMain.handle('automation:savePair', (_, id, name) => {
    guard()
    if (!pair || pair.id !== id) throw Error('请重新扫码')
    const { secret, ...bot } = pair.credentials()
    const saved = saveRoute(
      { ...bot, id: '', name, private: true, accountId: '', enabled: true, summary: false, remote: false },
      secret
    )
    pair.stop()
    pair = undefined
    return saved
  })
  ipcMain.handle('automation:route', (_, raw, secret: string) => saveRoute(raw, secret))
  function saveRoute(raw: unknown, secret: string) {
    guard()
    const r: Route = schema.parse(raw)
    if (typeof secret !== 'string') throw Error('请检查通道凭据')
    const previous = routes.find((x) => x.id === r.id)
    if (!previous && r.id) throw Error('无效通道')
    if (previous && previous.kind !== r.kind) throw Error('请新建其他类型的通道')
    if (!previous) r.id = randomUUID()
    if (!safeStorage.isEncryptionAvailable()) throw Error('系统密钥存储不可用')
    if (
      (inUse(r.id) &&
        previous &&
        ['kind', 'target', 'private', 'appId', 'summary', 'accountId'].some(
          (k) => r[k as keyof Route] !== previous[k as keyof Route]
        )) ||
      (inUse(r.id) && !isApp(r) && secret)
    )
      throw Error('请先解除任务绑定，或新建通道')
    const value = secret.trim() || readSecret(creds(r)) || ''
    if (!value || value.length > 2048) throw Error('请填写密钥或 Webhook 地址')
    if (!isApp(r)) {
      checkHook(r.kind, value)
      r.private = r.remote = false
      r.appId = r.target = r.accountId = ''
    } else {
      if (r.kind === 'qq' && (!/^\d+$/.test(r.appId) || !/^[\w-]+$/.test(r.target)))
        throw Error('请填写 QQ 机器人 App ID 和会话 OpenID')
      if (!r.appId || !r.target || (r.kind === 'feishu' && !r.target.startsWith(r.private ? 'ou_' : 'oc_')))
        throw Error('请检查应用与接收人 ID')
      if (r.remote && (!r.private || !r.accountId || !activeAccountIds().includes(r.accountId)))
        throw Error('请限定本人私聊与邮箱')
      if (
        routes.some(
          (t) => t.id !== r.id && group(t) === group(r) && (t.target === r.target || readSecret(creds(t)) !== value)
        )
      )
        throw Error('请检查重复会话或应用密钥')
    }
    if (!r.remote) r.assistant=false
    if (previous && (group(previous) !== group(r) || previous.target !== r.target || previous.private !== r.private || (previous.accountId && previous.accountId !== r.accountId)))
      writeSecret(chatKey(previous), undefined)
    writeSecret(creds(r), value)
    routes = [...routes.filter((x) => x.id !== r.id), r]
    writeJson('im-routes', routes)
    reset()
    return r.id
  }
  function chatRoute(id: string) {
    guard()
    const r = routes.find(x => x.id === id && x.private && isApp(x))
    if (!r) throw Error('请选择已绑定的私聊')
    return r
  }
  ipcMain.handle('automation:history', (_, id: string) => history(chatRoute(id)))
  ipcMain.handle('automation:say', (_, id: string, raw: unknown) => {
    const r = chatRoute(id)
    return deliver(r, z.string().trim().min(1).max(180).parse(raw), '')
  })
  ipcMain.handle('automation:remove', (_, id: string) => {
    guard()
    if (inUse(id)) throw Error('请先解除任务绑定')
    const r = routes.find((x) => x.id === id)
    if (!r) return
    routes = routes.filter((x) => x !== r)
    writeJson('im-routes', routes)
    writeSecret(chatKey(r), undefined)
    writeSecret(creds(r), undefined)
    reset()
  })
  ipcMain.handle('automation:reconnectQQ', (_, id: string) => {
    guard()
    const route = routes.find(r => r.id === id && r.enabled && r.kind === 'qq')
    if (!route || !readSecret(creds(route))) throw Error('请检查 QQ 通道配置')
    const key = group(route)
    const old = connections.get(key)
    connections.delete(key)
    old?.close()
    for (const r of routes) if (group(r) === key) statuses.delete(r.id)
    connect(route)
    change()
  })
  ipcMain.handle('automation:test', (_, id: string) => {
    guard()
    return push(id, 'onemail · 通道测试', '消息通道配置成功')
  })
  for (const r of routes) connect(r)
  return {
    push,
    list: () =>
      routes.map((r) => ({
        ...r,
        state: !r.enabled ? 'off' : statuses.get(r.id) || (isApp(r) ? 'connecting' : 'untested')
      }))
  }
}
