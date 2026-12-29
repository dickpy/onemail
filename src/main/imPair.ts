import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { registerApp } from '@larksuiteoapi/node-sdk'
import { startQrConnect } from '@tencent-connect/qqbot-connector'
import QRCode from 'qrcode'
import type { BotKind, PairState } from '../shared/automation'

type Bot = { appId: string; secret: string; target?: string }
type Listen = (
  kind: BotKind,
  bot: Bot,
  ready: () => void,
  receive: (sender: string, id: string, text: string) => void
) => () => void

const wecomBase = 'https://work.weixin.qq.com/ai/qc/'
const qrOrigins = {
  wecom: 'https://work.weixin.qq.com',
  feishu: 'https://open.feishu.cn',
  qq: 'https://q.qq.com'
}

async function authorize(kind: BotKind, signal: AbortSignal, show: (url: string) => void): Promise<Bot> {
  if (kind === 'feishu') {
    const app = await registerApp({
      signal,
      source: 'onemail',
      createOnly: true,
      appPreset: { name: 'onemail', desc: '邮件提醒与私聊跟进' },
      addons: {
        preset: false,
        scopes: { tenant: ['im:message:send_as_bot', 'im:message.p2p_msg:readonly'] },
        events: { items: { tenant: ['im.message.receive_v1'] } },
        callbacks: { items: ['card.action.trigger'] }
      },
      onQRCodeReady: ({ url }) => show(url)
    })
    if (app.user_info?.tenant_brand === 'lark') throw Error()
    return { appId: app.client_id, secret: app.client_secret, target: app.user_info?.open_id }
  }
  if (kind === 'qq') {
    return new Promise((resolve, reject) => {
      startQrConnect(
        {
          onQrDisplayed: show,
          onFailure: reject,
          onSuccess: ([item]) =>
            item ? resolve({ appId: item.appId, secret: item.appSecret, target: item.userOpenid }) : reject()
        },
        { signal, displayQrCodeToConsole: false, source: 'onemail' }
      )
    })
  }
  const get = async (path: string) => {
    const response = await fetch(wecomBase + path, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
      redirect: 'error'
    })
    if (!response.ok) throw Error()
    return (
      (await response.json()) as {
        data?: { scode?: string; auth_url?: string; status?: string; bot_info?: { botid: string; secret: string } }
      }
    ).data
  }
  const qr = await get('generate?source=onemail&plat=2')
  if (!qr?.scode || !qr.auth_url) throw Error()
  show(qr.auth_url)
  for (;;) {
    await wait(2500, undefined, { signal })
    const data = await get('query_result?scode=' + encodeURIComponent(qr.scode))
    if (!data || ['expired', 'cancelled', 'canceled', 'denied', 'failed'].includes(data.status || '')) throw Error()
    if (data.status === 'success') {
      if (!data.bot_info) throw Error()
      return { appId: data.bot_info.botid, secret: data.bot_info.secret }
    }
  }
}

// One foreground authorization per desktop. Never return the platform secret to the renderer.
export function startPair(kind: BotKind, unlocked: () => boolean, listen: Listen) {
  const id = randomUUID()
  const controller = new AbortController()
  const { signal } = controller
  let state: PairState = { phase: 'starting' }
  let secret = ''
  let disconnect: (() => void) | undefined
  let version = 0
  let deadline = Date.now() + 30000
  let lastRead = Date.now()
  const stop = (phase: 'expired' | 'failed' = 'expired') => {
    clearInterval(timer)
    controller.abort()
    secret = ''
    state = { phase }
    disconnect?.()
    disconnect = undefined
  }
  const live = () => {
    if (signal.aborted) return false
    if (Date.now() >= deadline || Date.now() - lastRead > 30000 || !unlocked()) {
      stop()
      return false
    }
    return true
  }
  const timer = setInterval(live, 1000)
  timer.unref()
  const fail = () => {
    if (live()) stop('failed')
  }
  function display(url: string) {
    if (!live()) return
    const current = ++version
    void (async () => {
      const u = new URL(url)
      if (u.origin !== qrOrigins[kind] || u.username || u.password || (kind === 'wecom' && u.pathname !== '/ai/qc/c'))
        throw Error()
      const image = await QRCode.toDataURL(url, { width: 500, margin: 4 })
      if (live() && current === version) {
        state = { phase: 'scan', image }
        deadline = Date.now() + 300000
      }
    })().catch(fail)
  }
  void authorize(kind, signal, display)
    .then((bot) => {
      if (!live()) return
      version++
      if (!bot.appId || !bot.secret) throw Error()
      function bind(target: string) {
        if (!live() || !target || secret) return
        secret = bot.secret
        state = { phase: 'ready', appId: bot.appId, target }
        deadline = Date.now() + 300000
        disconnect?.()
        disconnect = undefined
      }
      if (typeof bot.target === 'string' && bot.target.trim()) return bind(bot.target.trim())
      const code = '绑定 ' + randomBytes(5).toString('hex').toUpperCase()
      state = { phase: 'starting' }
      deadline = Date.now() + 30000
      disconnect = listen(
        kind,
        bot,
        () => {
          if (live() && state.phase === 'starting') {
            state = { phase: 'verify', code }
            deadline = Date.now() + 300000
          }
        },
        (sender, eventId, message) => {
          if (
            state.phase === 'verify' &&
            eventId &&
            typeof message === 'string' &&
            message.trim().toUpperCase() === code
          )
            bind(sender)
        }
      )
    })
    .catch(fail)
  function read(): PairState {
    if (live()) lastRead = Date.now()
    return state
  }
  return {
    id,
    stop,
    read,
    credentials() {
      const result = read()
      if (result.phase !== 'ready' || !secret) throw Error('请重新扫码')
      return { kind, appId: result.appId, target: result.target, secret }
    }
  }
}
