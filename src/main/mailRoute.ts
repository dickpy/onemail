import { AsyncLocalStorage } from 'node:async_hooks'
import { session } from 'electron'
import { createHash } from 'node:crypto'

const context = new AsyncLocalStorage<string>()
export const currentRoute = () => context.getStore()
export function withRoute<T>(route: string | undefined, fn: () => T) {
  return context.run(routeValue(route), fn)
}

export function routeValue(value = '') {
  if (!value || value === 'system' || value === 'direct') return value || 'system'
  if (!/^(?:http|socks5):\/\/(?:[\w.-]+|\[[a-fA-F0-9:]+\]):\d{1,5}$/.test(value)) throw new Error('MAIL_PROXY_INVALID')
  if (Number(value.split(':').at(-1)) > 65535) throw new Error('MAIL_PROXY_INVALID')
  const url = new URL(value)
  if (url.port === '0') throw new Error('MAIL_PROXY_INVALID')
  return value
}

const routes = new Map<string, Promise<Electron.Session>>()
function customRoute(proxy: string) {
  let ready = routes.get(proxy)
  if (!ready) {
    const s = session.fromPartition('mail-' + createHash('sha256').update(proxy).digest('hex'), {cache:false})
    ready = s.setProxy({mode:'fixed_servers', proxyRules:proxy, proxyBypassRules:'<-loopback>'}).then(() => s)
    routes.set(proxy, ready)
  }
  return ready
}

export async function mailFetch(proxy: string | undefined, url: string, init: RequestInit) {
  const route = routeValue(proxy)
  if (route === 'direct' || (!session && route === 'system')) return fetch(url, init)
  const s = route === 'system' ? session.defaultSession : await customRoute(route)
  return s.fetch(url, { ...init, credentials:'omit', redirect:'error', cache:'no-store' })
}

export async function socketProxy(proxy: string | undefined, host: string, port: number) {
  const route = routeValue(proxy)
  if (route === 'direct') return undefined
  if (route !== 'system') return route
  if (!session) return undefined
  const result = (await session.defaultSession.resolveProxy('https://' + host + ':' + port)).split(';')[0].trim()
  if (result === 'DIRECT') return undefined
  const match = /^(PROXY|SOCKS5) (\S+)$/i.exec(result)
  if (!match) throw new Error('MAIL_PROXY_INVALID')
  return routeValue((match[1].toUpperCase() === 'PROXY' ? 'http://' : 'socks5://') + match[2])
}
