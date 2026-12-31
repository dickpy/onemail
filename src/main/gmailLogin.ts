import { proxyConnection, detachEarlyErrorHandler } from 'imapflow/lib/proxy-connection'
import { socketProxy } from './mailRoute'
import tls from 'node:tls'
import type { Account } from '../shared/types'
import { compactGooglePassword } from '../shared/gmailLogin'
import { mainT } from './i18n'

export function mailPassword(account: Account, value: string): string {
  if (account.provider !== 'gmail' || account.sync !== 'imap') return value
  const password = compactGooglePassword(value)
  if (password.length !== 16) throw new Error(mainT('gmail.passwordLength'))
  return password
}

// Retry only the initial connection. Never repeat an authentication rejection or a send.
export async function connectMailServer<T>(account: Account, attempt: (timeout: number) => Promise<T>): Promise<T> {
  if (account.provider !== 'gmail' || account.sync !== 'imap') return attempt(20_000)
  try {
    return await attempt(10_000)
  } catch (error) {
    const detail = error as { code?: string; syscall?: string; timeoutType?: string; authenticationFailed?: boolean }
    const timedOut = detail?.code === 'CONNECT_TIMEOUT' || detail?.timeoutType === 'CONNECT_TIMEOUT' ||
      (detail?.code === 'ETIMEDOUT' && detail.syscall === 'connect')
    if (!timedOut || detail.authenticationFailed) throw error
    return attempt(10_000)
  }
}

export function gmailFailure(error: unknown, endpoint: string): string | undefined {
  const detail = error as { code?: string; message?: string; serverResponseCode?: string; authenticationFailed?: boolean; cause?: { code?: string } }
  const code = detail?.code || detail?.cause?.code || ''
  if (detail?.authenticationFailed || code === 'EAUTH' || detail?.serverResponseCode === 'AUTHENTICATIONFAILED') {
    return mainT('gmail.rejected', { endpoint })
  }
  if (/CERT|TLS|SSL|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code)) return mainT('gmail.tls', { endpoint })
  if (/^(ENOTFOUND|EAI_AGAIN|EDNS)$/.test(code)) return mainT('gmail.dns', { endpoint })
  if (/TIMEOUT|TIMEDOUT|ECONN|EHOST|ENET|ESOCKET/.test(code) || /timed?\s*out/i.test(detail?.message ?? '')) {
    return mainT('gmail.network', { endpoint })
  }
}

// No account data, AUTH command or user-controlled destinations in this check.
async function probe(host: string, port: number, route?: string): Promise<string | null> {
  const endpoint = host + ':' + port
  const proxy = await socketProxy(route, host, port)
  const logger = { info() {}, error() {}, debug() {}, fatal() {}, trace() {}, warn() {} }
  const tunnel = proxy ? await proxyConnection(logger, proxy, host, port, {connectionTimeout:8000}).catch(() => undefined) : undefined
  if (proxy && !tunnel) return mainT('gmail.network', { endpoint })
  if (tunnel) detachEarlyErrorHandler(tunnel)
  return new Promise(resolve => {
    const socket = tls.connect({ host, port, socket:tunnel, servername: host, minVersion: 'TLSv1.2' })
    const timer = setTimeout(() => finish(mainT('gmail.network', { endpoint })), 8000)
    function finish(result: string | null) {
      clearTimeout(timer)
      socket.destroy()
      resolve(result)
    }
    socket.once('secureConnect', () => finish(null))
    socket.once('error', error => finish(gmailFailure(error, endpoint) ?? mainT('gmail.network', { endpoint })))
    socket.once('close', () => {
      clearTimeout(timer)
      resolve(mainT('gmail.network', { endpoint }))
    })
  })
}

export async function checkGmailNetwork(route?: string) {
  const [imap, smtp, auth] = await Promise.all([probe('imap.gmail.com', 993, route), probe('smtp.gmail.com', 465, route), probe('accounts.google.com', 443, route)])
  const status = 'Google OAuth ' + (auth ? '×' : '✓') + ' · IMAP 993 ' + (imap ? '×' : '✓') + ' · SMTP 465 ' + (smtp ? '×' : '✓')
  return { ok: !imap && !smtp && !auth, message: status + ' · ' + (imap || smtp || auth || mainT('gmail.reachable')) }
}
