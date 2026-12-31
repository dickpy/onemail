import { mailFetch, currentRoute, withRoute } from './mailRoute'
import crypto from 'node:crypto'
import http from 'node:http'
import { shell } from 'electron'
import type { Account, ImapOAuthProvider } from '../shared/types'
import { mainT } from './i18n'
import { getSettings, readJson, readSecret, writeSecret } from './store'
import { pkce } from './oauth'
import { oauthHosts } from '../shared/imapProviders'

type Provider = ImapOAuthProvider
type Grant = { provider: Provider; email: string; client: string; access: string; refresh: string; expires: number; handle: string }
const staged = new Map<string, Grant>()
const refreshing = new Map<string, Promise<Grant>>()
const endpoints = {
  fastmail: ['https://api.fastmail.com/oauth/authorize', 'https://api.fastmail.com/oauth/refresh', 'openid email offline_access urn:ietf:params:oauth:scope:mail'],
  yahoo: ['https://api.login.yahoo.com/oauth2/request_auth', 'https://api.login.yahoo.com/oauth2/get_token', 'mail-w'],
  aol: ['https://api.login.aol.com/oauth2/request_auth', 'https://api.login.aol.com/oauth2/get_token', 'mail-w'],
  zoho: ['https://accounts.zoho.com/oauth/v2/auth', 'https://accounts.zoho.com/oauth/v2/token', 'ZOHOMAIL.PROTOCOL.IMAP']
}
const failed = () => new Error(mainT('oauth.loginFailed'))
const expired = () => new Error(mainT('oauth.expired'))

function configured(p: Provider) {
  return getSettings().oauth.mailClients?.[p]?.trim() || process.env['ONEMAIL_' + p.toUpperCase() + '_CLIENT_ID']?.trim() ||
    (p === 'fastmail' ? readJson<string>('fastmail-client', '') : '')
}
export function imapOAuthProviders() {
  return (Object.keys(endpoints) as Provider[]).filter(p => !!configured(p))
}

async function tokens(p: Provider, client: string, params: Record<string,string>, previous?: Grant) {
  const form = new URLSearchParams({client_id: client, ...params})
  const secret = process.env['ONEMAIL_' + p.toUpperCase() + '_CLIENT_SECRET']
  if (secret && p !== 'fastmail') form.set('client_secret', secret)
  const res = await mailFetch(currentRoute(), endpoints[p][1], {
    method: 'POST', body: form, redirect: 'error', signal: AbortSignal.timeout(20000)
  })
  const data = await res.json() as {access_token?: string; refresh_token?: string; expires_in?: number}
  if (!res.ok || !data.access_token) throw new Error((previous ? expired() : failed()).message + ' · OAuth HTTP ' + res.status)
  return { access: data.access_token, refresh: data.refresh_token || previous?.refresh || '',
    expires: Date.now() + Number(data.expires_in || 3600) * 1000 }
}

async function authorize(p: Provider, client: string, email: string, signal?: AbortSignal) {
  const {verifier, challenge} = pkce()
  const state = crypto.randomBytes(24).toString('base64url')
  const path = '/oauth/' + p
  const port = getSettings().oauth.redirectPort
  const redirect = 'http://127.0.0.1:' + port + path
  const params = new URLSearchParams({
    client_id: client, response_type: 'code', redirect_uri: redirect, scope: endpoints[p][2],
    state, code_challenge: challenge, code_challenge_method: 'S256'
  })
  if (email) params.set('login_hint', email)
  if (p === 'zoho') { params.set('access_type','offline'); params.set('prompt','consent') }
  const code = await new Promise<string>((resolve, reject) => {
    const server = http.createServer((req,res) => {
      if (!req.url?.startsWith(path + '?')) { res.writeHead(404).end(); return }
      const url = new URL(req.url, redirect)
      if (req.method !== 'GET' || url.pathname !== path || url.searchParams.get('state') !== state) {
        res.writeHead(400).end()
        return
      }
      const code = url.searchParams.get('code')
      const issuer = url.searchParams.get('iss')
      const ok = code && !url.searchParams.has('error') &&
        (!issuer || p !== 'fastmail' || issuer === 'https://api.fastmail.com')
      res.writeHead(200, {'content-type':'text/plain; charset=utf-8','cache-control':'no-store'})
      res.end(mainT(ok ? 'oauth.successBody' : 'oauth.canceled'))
      server.close()
      if (ok && code) resolve(code)
      else reject(failed())
    })
    const timer = setTimeout(() => { server.close(); reject(new Error(mainT('oauth.timeout'))) }, 180000)
    const cancel = () => { server.close(); reject(new Error(mainT('oauth.canceled'))) }
    signal?.addEventListener('abort', cancel, {once:true})
    server.once('close', () => { clearTimeout(timer); signal?.removeEventListener('abort', cancel) })
    server.once('error', error => { clearTimeout(timer); reject(error) })
    server.listen(port, '127.0.0.1', () => {
      void shell.openExternal(endpoints[p][0] + '?' + params).catch(error => { server.close(); reject(error) })
    })
  })
  return tokens(p, client, {grant_type:'authorization_code', code, redirect_uri:redirect, code_verifier:verifier})
}

export async function startImapOAuth(provider: Provider, address: string, signal?: AbortSignal) {
  if (!imapOAuthProviders().includes(provider)) throw failed()
  let email = address.trim().toLowerCase()
  if (provider !== 'fastmail' && !email.includes('@')) throw failed()
  const client = configured(provider)
  if (!client) throw failed()
  signal?.throwIfAborted()
  const grant = await authorize(provider, client, email, signal)
  signal?.throwIfAborted()
  if (provider === 'fastmail') {
    const res = await mailFetch(currentRoute(), 'https://api.fastmail.com/userinfo', {
      headers: { authorization: 'Bearer ' + grant.access }, signal: AbortSignal.timeout(15000), redirect:'error'
    })
    if (!res.ok) throw failed()
    const info = await res.json() as {email?: string}
    if (!info.email?.includes('@')) throw failed()
    email = info.email.toLowerCase()
  }
  signal?.throwIfAborted()
  // The renderer only receives a reference. Raw tokens stay in the main process.
  const handle = crypto.randomUUID()
  staged.set(handle, { ...grant, provider, client, email, handle })
  setTimeout(() => staged.delete(handle), 600000).unref()
  return { accessToken: handle, mailProvider: provider, email }
}

function resolveGrant(account: Account): Grant {
  const handle = account.oauth?.accessToken
  if (!handle) throw expired()
  const grant = staged.get(handle) || JSON.parse(readSecret('imap-oauth-' + account.id) || 'null') as Grant | null
  if (!grant || grant.handle !== handle || grant.provider !== account.provider ||
    grant.provider !== account.oauth?.mailProvider || grant.email !== account.email.trim().toLowerCase()) throw expired()
  const hosts = oauthHosts[grant.provider]
  if (account.sync !== 'imap' || account.imap.host !== hosts[0] || account.smtp.host !== hosts[1] ||
      !account.imap.secure || !account.smtp.secure || account.imap.port !== 993 || account.smtp.port !== 465) throw failed()
  return grant
}

export function commitImapOAuth(account: Account) {
  const grant = resolveGrant(account)
  writeSecret('imap-oauth-' + account.id, JSON.stringify(grant))
  staged.delete(grant.handle)
}

async function refresh(account: Account, grant: Grant) {
  if (!grant.refresh) throw expired()
  const next = await tokens(grant.provider, grant.client, {grant_type:'refresh_token', refresh_token: grant.refresh}, grant)
  const current = resolveGrant(account)
  if (current.refresh !== grant.refresh) return current
  const updated = { ...grant, ...next }
  if (staged.has(grant.handle)) staged.set(grant.handle, updated)
  else writeSecret('imap-oauth-' + account.id, JSON.stringify(updated))
  return updated
}

export async function imapOAuthSecret(account: Account) {
  const saved = resolveGrant(account)
  if (saved.expires > Date.now() + 60000) return {user:saved.email, accessToken:saved.access}
  let task = refreshing.get(saved.handle)
  if (!task) {
    task = withRoute(account.mailProxy, () => refresh(account, saved)).finally(() => refreshing.delete(saved.handle))
    refreshing.set(saved.handle, task)
  }
  return { user:saved.email, accessToken:(await task).access }
}
