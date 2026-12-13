import crypto from 'node:crypto'
import http from 'node:http'
import { shell } from 'electron'
import type { Account, OAuthDeviceCode, OAuthTokens } from '../shared/types'
import { getSettings, loadAccounts, saveAccounts } from './store'

const pending = new Map<string, {
  provider: 'microsoft' | 'google'
  verifier: string
  clientId: string
  redirectUri: string
  tokenEndpoint: string
  resolve: (tokens: OAuthTokens) => void
  reject: (error: Error) => void
}>()

function base64url(input: Buffer): string {
  return input.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function pkce(): { verifier: string; challenge: string } {
  const verifier = base64url(crypto.randomBytes(48))
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest())
  return { verifier, challenge }
}

export const MICROSOFT_SCOPES = [
  'offline_access',
  'openid',
  'email',
  'profile',
  'https://outlook.office.com/IMAP.AccessAsUser.All',
  'https://outlook.office.com/SMTP.Send',
  'https://graph.microsoft.com/Mail.ReadWrite',
  'https://graph.microsoft.com/Mail.Send'
].join(' ')

const MICROSOFT_DEVICE_SCOPES = [
  'offline_access',
  'openid',
  'email',
  'profile',
  'https://graph.microsoft.com/Mail.ReadWrite',
  'https://graph.microsoft.com/Mail.Send'
].join(' ')

export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://mail.google.com/'
].join(' ')

const microsoftDeviceSessions = new Map<string, {
  clientId: string
  deviceCode: string
  scope: string
  tokenEndpoint: string
  interval: number
  expiresAt: number
}>()

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function tokensFromJson(json: Record<string, unknown>, previousRefreshToken?: string, previousScope?: string): OAuthTokens {
  return {
    accessToken: String(json.access_token),
    refreshToken: json.refresh_token ? String(json.refresh_token) : previousRefreshToken,
    expiresAt: Date.now() + Number(json.expires_in ?? 3600) * 1000,
    scope: json.scope ? String(json.scope) : previousScope,
    tokenType: json.token_type ? String(json.token_type) : 'Bearer'
  }
}

function callbackHtml(title: string, body: string): string {
  return `<!doctype html><meta charset="utf-8"><title>${title}</title>
  <style>body{font:16px/1.5 system-ui,Segoe UI,sans-serif;background:#111;color:#eee;display:grid;place-items:center;height:100vh;margin:0}
  div{max-width:520px;padding:32px;border:1px solid #333;border-radius:16px;background:#1b1b1b;text-align:center}
  h1{font-size:22px;margin:0 0 8px}p{color:#aaa;margin:0}</style>
  <div><h1>${title}</h1><p>${body}</p></div>`
}

export async function startOAuth(provider: 'microsoft' | 'google'): Promise<OAuthTokens> {
  const settings = getSettings()
  const clientId = provider === 'microsoft' ? settings.oauth.microsoftClientId : settings.oauth.googleClientId
  if (!clientId) throw new Error(provider === 'microsoft' ? '缺少 Microsoft Client ID' : '缺少 Google Client ID，请在设置 → OAuth 中填写')
  const port = settings.oauth.redirectPort
  const redirectUri = `http://127.0.0.1:${port}/oauth/${provider}`
  const { verifier, challenge } = pkce()
  const state = base64url(crypto.randomBytes(18))
  const tokenEndpoint = provider === 'microsoft'
    ? `https://login.microsoftonline.com/${settings.oauth.tenant}/oauth2/v2.0/token`
    : 'https://oauth2.googleapis.com/token'

  return await new Promise<OAuthTokens>((resolve, reject) => {
    const server = http.createServer(async (request, response) => {
      try {
        const url = new URL(request.url ?? '/', `http://127.0.0.1:${port}`)
        if (url.pathname !== `/oauth/${provider}`) {
          response.writeHead(404).end()
          return
        }
        const error = url.searchParams.get('error')
        const code = url.searchParams.get('code')
        const returnedState = url.searchParams.get('state')
        if (error) {
          response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
          response.end(callbackHtml('登录已取消', String(error)))
          reject(new Error(`登录已取消：${error}`))
          server.close()
          return
        }
        if (!code || returnedState !== state) {
          response.writeHead(400, { 'content-type': 'text/html; charset=utf-8' })
          response.end(callbackHtml('登录失败', '回调参数无效'))
          reject(new Error('OAuth 回调参数无效'))
          server.close()
          return
        }
        const tokens = await exchangeCode(provider, tokenEndpoint, clientId, code, verifier, redirectUri)
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  response.end(callbackHtml('登录成功', '可以关闭此窗口，返回 onemail。'))
        pending.delete(state)
        resolve(tokens)
        server.close()
      } catch (exchangeError) {
        response.writeHead(500, { 'content-type': 'text/html; charset=utf-8' })
        response.end(callbackHtml('登录失败', String(exchangeError)))
        reject(exchangeError instanceof Error ? exchangeError : new Error(String(exchangeError)))
        server.close()
      }
    })
    server.on('error', (error) => {
      reject(error)
    })
    server.listen(port, '127.0.0.1', async () => {
      pending.set(state, { provider, verifier, clientId, redirectUri, tokenEndpoint, resolve, reject })
      const authUrl = provider === 'microsoft'
        ? `https://login.microsoftonline.com/${settings.oauth.tenant}/oauth2/v2.0/authorize?${new URLSearchParams({
            client_id: clientId,
            response_type: 'code',
            redirect_uri: redirectUri,
            response_mode: 'query',
            scope: MICROSOFT_SCOPES,
            state,
            code_challenge: challenge,
            code_challenge_method: 'S256',
            prompt: 'select_account'
          })}`
        : `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
            client_id: clientId,
            response_type: 'code',
            redirect_uri: redirectUri,
            scope: GOOGLE_SCOPES,
            state,
            code_challenge: challenge,
            code_challenge_method: 'S256',
            access_type: 'offline',
            prompt: 'consent select_account'
          })}`
      await shell.openExternal(authUrl)
      setTimeout(() => {
        if (pending.has(state)) {
          pending.delete(state)
          reject(new Error('登录超时'))
          server.close()
        }
      }, 300_000)
    })
  })
}

export async function startMicrosoftDeviceCode(): Promise<OAuthDeviceCode> {
  const settings = getSettings()
  const clientId = settings.oauth.microsoftClientId
  if (!clientId) throw new Error('缺少 Microsoft Client ID，请在设置 → OAuth 中填写')
  const endpoint = `https://login.microsoftonline.com/${settings.oauth.tenant}/oauth2/v2.0/devicecode`
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      scope: MICROSOFT_DEVICE_SCOPES
    })
  })
  const json = await response.json() as Record<string, unknown>
  if (!response.ok) throw new Error(String(json.error_description ?? json.error ?? '无法发起 Microsoft 登录'))
  const sessionId = crypto.randomUUID()
  const expiresAt = Date.now() + Number(json.expires_in ?? 900) * 1000
  microsoftDeviceSessions.set(sessionId, {
    clientId,
    deviceCode: String(json.device_code),
    scope: MICROSOFT_DEVICE_SCOPES,
    tokenEndpoint: `https://login.microsoftonline.com/${settings.oauth.tenant}/oauth2/v2.0/token`,
    interval: Number(json.interval ?? 5),
    expiresAt
  })
  const verificationUri = String(json.verification_uri)
  await shell.openExternal(verificationUri)
  return {
    sessionId,
    provider: 'microsoft',
    userCode: String(json.user_code),
    verificationUri,
    expiresAt,
    interval: Number(json.interval ?? 5)
  }
}

export async function pollMicrosoftDeviceCode(sessionId: string): Promise<OAuthTokens> {
  const session = microsoftDeviceSessions.get(sessionId)
  if (!session) throw new Error('登录会话已失效，请重新发起 Microsoft 登录')
  while (Date.now() < session.expiresAt) {
    if (!microsoftDeviceSessions.has(sessionId)) throw new Error('登录已取消')
    await delay(session.interval * 1000)
    if (!microsoftDeviceSessions.has(sessionId)) throw new Error('登录已取消')
    const response = await fetch(session.tokenEndpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: session.clientId,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        device_code: session.deviceCode,
        scope: session.scope
      })
    })
    const json = await response.json() as Record<string, unknown>
    if (response.ok) {
      if (!microsoftDeviceSessions.has(sessionId)) throw new Error('登录已取消')
      microsoftDeviceSessions.delete(sessionId)
      return tokensFromJson(json)
    }
    const error = String(json.error ?? '')
    if (error === 'authorization_pending') continue
    if (error === 'slow_down') {
      session.interval += 5
      continue
    }
    microsoftDeviceSessions.delete(sessionId)
    throw new Error(String(json.error_description ?? error ?? 'Microsoft 登录失败'))
  }
  microsoftDeviceSessions.delete(sessionId)
  throw new Error('Microsoft 登录已超时，请重新发起登录')
}

export function cancelMicrosoftDeviceCode(sessionId: string): void {
  microsoftDeviceSessions.delete(sessionId)
}

async function exchangeCode(
  provider: 'microsoft' | 'google',
  endpoint: string,
  clientId: string,
  code: string,
  verifier: string,
  redirectUri: string
): Promise<OAuthTokens> {
  const body = new URLSearchParams({
    client_id: clientId,
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier
  })
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body
  })
  const json = await response.json() as Record<string, unknown>
  if (!response.ok) throw new Error(String(json.error_description ?? json.error ?? '登录失败'))
  return tokensFromJson(json)
}

export async function refreshOAuth(account: Account): Promise<OAuthTokens> {
  if (!account.oauth?.refreshToken) throw new Error('登录已过期，请重新登录')
  const settings = getSettings()
  const provider = account.provider === 'outlook' || account.sync === 'graph' ? 'microsoft' : 'google'
  const clientId = provider === 'microsoft' ? settings.oauth.microsoftClientId : settings.oauth.googleClientId
  const endpoint = provider === 'microsoft'
    ? `https://login.microsoftonline.com/${settings.oauth.tenant}/oauth2/v2.0/token`
    : 'https://oauth2.googleapis.com/token'
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      grant_type: 'refresh_token',
      refresh_token: account.oauth.refreshToken
    })
  })
  const json = await response.json() as Record<string, unknown>
  if (!response.ok) throw new Error(String(json.error_description ?? json.error ?? '刷新登录失败'))
  return tokensFromJson(json, account.oauth.refreshToken, account.oauth.scope)
}

export async function validAccessToken(account: Account): Promise<string> {
  if (account.oauth?.accessToken && (account.oauth.expiresAt ?? 0) > Date.now() + 60_000) {
    return account.oauth.accessToken
  }
  const refreshed = await refreshOAuth(account)
  account.oauth = refreshed
  const accounts = loadAccounts()
  const stored = accounts.find((item) => item.id === account.id)
  if (stored) {
    stored.oauth = refreshed
    saveAccounts(accounts)
  }
  return refreshed.accessToken
}
