import http from 'node:http'
import os from 'node:os'
import crypto from 'node:crypto'
import { getSettings, readJson, saveSettings, writeJson } from './store'
import { exportTransfer, importTransfer } from './transfer'
import { emit } from './events'
import { getAccounts } from './accounts'
import { mainT } from './i18n'
import type { LanSyncInfo } from '../shared/types'

let server: http.Server | null = null
let timer: NodeJS.Timeout | null = null
let currentPort = 0

interface LanState {
  version: number
  payload: string
}

function state(): LanState {
  return readJson<LanState>('lan-state', { version: 0, payload: '' })
}

function saveState(next: LanState): void {
  writeJson('lan-state', next)
}

function markSynced(): void {
  const settings = getSettings()
  settings.sync.lan.lastSyncAt = Date.now()
  saveSettings(settings)
  emit({ type: 'settings', payload: settings })
}

function localAddresses(): string[] {
  const list: string[] = []
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family !== 'IPv4' || entry.internal) continue
      if (entry.address.startsWith('169.254.')) continue
      list.push(entry.address)
    }
  }
  return [...new Set(list)].sort((a, b) => {
    const rank = (ip: string) => ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 2 : 3
    return rank(a) - rank(b)
  })
}

function ensureCode(): void {
  const settings = getSettings()
  if (settings.sync.lan.code && settings.sync.lan.code.length >= 16) return
  settings.sync.lan.code = crypto.randomBytes(32).toString('base64url')
  saveSettings(settings)
}

export function lanSyncInfo(): LanSyncInfo {
  ensureCode()
  const settings = getSettings()
  const lan = settings.sync.lan
  const addresses = localAddresses()
  const host = addresses[0] ?? '127.0.0.1'
  const link = `onemail://sync?host=${encodeURIComponent(host)}&port=${lan.port}&key=${encodeURIComponent(lan.code)}`
  return {
    enabled: lan.enabled,
    port: lan.port,
    code: lan.code,
    link,
    addresses,
    peerUrl: lan.peerUrl,
    lastSyncAt: lan.lastSyncAt
  }
}

export async function lanSyncJoin(link: string): Promise<{ ok: boolean; message: string; info?: LanSyncInfo }> {
  try {
    const url = new URL(link.trim())
    const scheme = url.protocol.replace(/:$/, '')
    if (scheme !== 'onemail') throw new Error(mainT('lan.notSyncLink'))
    const key = url.searchParams.get('key') ?? url.searchParams.get('code') ?? ''
    const host = url.searchParams.get('host') ?? url.hostname
    const port = Number(url.searchParams.get('port') ?? 8766)
    if (!key || key.length < 16) throw new Error(mainT('lan.noKey'))
    if (!host || !Number.isFinite(port) || port <= 0) throw new Error(mainT('lan.invalidAddress'))
    const settings = getSettings()
    settings.sync.lan = {
      ...settings.sync.lan,
      enabled: true,
      code: key,
      peerUrl: `http://${host}:${port}`
    }
    if (!settings.sync.lan.port) settings.sync.lan.port = 8766
    saveSettings(settings)
    startLanSync()
    const pulled = await pullLanSync()
    return {
      ok: pulled.ok,
      message: pulled.ok ? mainT('lan.joined') : mainT('lan.joinedPullFailed', { message: pulled.message }),
      info: lanSyncInfo()
    }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

export function lanSyncRegenerate(): LanSyncInfo {
  const settings = getSettings()
  settings.sync.lan.code = crypto.randomBytes(32).toString('base64url')
  saveSettings(settings)
  startLanSync()
  return lanSyncInfo()
}

export async function pushLanSync(): Promise<{ ok: boolean; message: string }> {
  const settings = getSettings()
  const lan = settings.sync.lan
  if (!lan.enabled || !lan.code) return { ok: false, message: mainT('lan.enableFirst') }
  if (!lan.peerUrl) return { ok: false, message: mainT('lan.peerFirst') }
  try {
    const payload = exportTransfer(lan.code)
    const next: LanState = { version: Date.now(), payload }
    const response = await fetch(`${lan.peerUrl.replace(/\/+$/, '')}/state`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(next)
    })
    if (!response.ok) throw new Error(mainT('lan.peerStatus', { status: response.status }))
    saveState(next)
    markSynced()
    return { ok: true, message: mainT('lan.pushed') }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

export async function pullLanSync(): Promise<{ ok: boolean; message: string }> {
  const settings = getSettings()
  const lan = settings.sync.lan
  if (!lan.enabled || !lan.code) return { ok: false, message: mainT('lan.enableFirst') }
  if (!lan.peerUrl) return { ok: false, message: mainT('lan.peerFirst') }
  try {
    const response = await fetch(`${lan.peerUrl.replace(/\/+$/, '')}/state`)
    if (!response.ok) throw new Error(mainT('lan.peerStatus', { status: response.status }))
    const remote = await response.json() as LanState
    const local = state()
    if (!remote.payload || remote.version <= local.version) return { ok: true, message: mainT('lan.upToDate') }
    importTransfer(lan.code, remote.payload)
    saveState(remote)
    markSynced()
    emit({ type: 'accounts', payload: getAccounts() })
    return { ok: true, message: mainT('lan.pulled') }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}

export function startLanSync(): { running: boolean; port: number } {
  const settings = getSettings()
  const lan = settings.sync.lan
  if (!lan.enabled) {
    stopLanSync()
    return { running: false, port: lan.port }
  }
  if (server && currentPort === lan.port) return { running: true, port: lan.port }
  stopLanSync()
  server = http.createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/state') {
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify(state()))
      return
    }
    if (request.method === 'POST' && request.url === '/state') {
      let body = ''
      request.on('data', (chunk) => { body += chunk })
      request.on('end', () => {
        try {
          const remote = JSON.parse(body) as LanState
          if (!remote.payload) throw new Error(mainT('lan.missingPayload'))
          const local = state()
          if (remote.version > local.version) {
            importTransfer(getSettings().sync.lan.code, remote.payload)
            saveState(remote)
            markSynced()
            emit({ type: 'accounts', payload: getAccounts() })
          }
          response.writeHead(200, { 'content-type': 'application/json' })
          response.end(JSON.stringify({ ok: true, version: remote.version }))
        } catch (error) {
          response.writeHead(400, { 'content-type': 'application/json' })
          response.end(JSON.stringify({ ok: false, message: error instanceof Error ? error.message : String(error) }))
        }
      })
      return
    }
    response.writeHead(404).end()
  })
  server.once('error', (error) => {
    emit({ type: 'toast', payload: { kind: 'error', text: mainT('lan.portError', { message: error.message }) } })
  })
  server.listen(lan.port, '0.0.0.0')
  currentPort = lan.port
  timer = setInterval(() => {
    const current = getSettings().sync.lan
    if (current.peerUrl) {
      void pushLanSync()
      void pullLanSync()
    }
  }, 30_000)
  return { running: true, port: lan.port }
}

export function stopLanSync(): void {
  if (timer) clearInterval(timer)
  timer = null
  if (server) {
    server.close()
    server = null
  }
  currentPort = 0
}
