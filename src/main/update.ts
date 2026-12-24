import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { app } from 'electron'
import type { UpdateInfo } from '../shared/types'
import { emit } from './events'
import { mainT } from './i18n'
import { getSettings } from './store'

export const UPDATE_REPOSITORY = 'dickpy/onemail'
const RELEASES_URL = `https://api.github.com/repos/${UPDATE_REPOSITORY}/releases/latest`
const MAX_INSTALLER_BYTES = 500 * 1024 * 1024
let downloading = false

interface ReleaseAsset {
  name: string
  size: number
  browser_download_url: string
  digest?: string | null
}

interface Release {
  tag_name: string
  published_at?: string
  body?: string
  assets: ReleaseAsset[]
}

function githubHeaders(json = false): Record<string, string> {
  const token = process.env.ONEMAIL_UPDATE_TOKEN?.trim()
  return {
    'User-Agent': 'onemail-updater',
    Accept: json ? 'application/vnd.github+json' : 'application/octet-stream',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  }
}

function normalizeVersion(value: string) {
  return value.trim().replace(/^v/i, '')
}

export function compareVersions(left: string, right: string): number {
  const parse = (value: string) => {
    const normalized = normalizeVersion(value)
    const [core, prerelease = ''] = normalized.split('-', 2)
    return { core: core.split('.').map(part => Number.parseInt(part, 10) || 0), prerelease }
  }
  const a = parse(left)
  const b = parse(right)
  for (let index = 0; index < Math.max(a.core.length, b.core.length); index += 1) {
    const difference = (a.core[index] ?? 0) - (b.core[index] ?? 0)
    if (difference) return difference > 0 ? 1 : -1
  }
  if (a.prerelease === b.prerelease) return 0
  if (!a.prerelease) return 1
  if (!b.prerelease) return -1
  return a.prerelease.localeCompare(b.prerelease, undefined, { numeric: true })
}

async function releaseChecksum(release: Release, asset: ReleaseAsset): Promise<string | undefined> {
  if (asset.digest?.startsWith('sha256:')) return asset.digest.toLowerCase()
  const checksumAsset = release.assets.find(item => item.name === 'SHA256SUMS.txt')
  if (!checksumAsset) return undefined
  try {
    const response = await fetch(checksumAsset.browser_download_url, {
      headers: githubHeaders(), redirect: 'follow', signal: AbortSignal.timeout(15_000)
    })
    if (!response.ok) return undefined
    const line = (await response.text()).split(/\r?\n/).find(row => row.trim().endsWith(`  ${asset.name}`) || row.trim().endsWith(` *${asset.name}`))
    return line?.trim().split(/\s+/)[0]
  } catch {
    return undefined
  }
}

export async function checkForUpdates(current = app.getVersion()): Promise<UpdateInfo> {
  let response: Response
  try {
    response = await fetch(RELEASES_URL, {
      headers: githubHeaders(true), redirect: 'error', signal: AbortSignal.timeout(20_000)
    })
  } catch (error) {
    throw new Error(mainT('update.checkFailed', { detail: error instanceof Error ? error.message : String(error) }))
  }
  if (!response.ok) {
    if (response.status === 404) throw new Error(mainT('update.releaseNotFound'))
    if (response.status === 403 || response.status === 429) throw new Error(mainT('update.rateLimited'))
    throw new Error(mainT('update.checkFailed', { detail: `HTTP ${response.status}` }))
  }
  const release = await response.json() as Release
  const latest = normalizeVersion(release.tag_name)
  if (!latest) throw new Error(mainT('update.invalidRelease'))
  const comparison = compareVersions(latest, current)
  if (comparison <= 0) {
    return { current, latest, updateAvailable: false, message: mainT('update.upToDate', { version: current }) }
  }
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const escaped = latest.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const installer = release.assets.find(asset => new RegExp(`^onemail-Setup-${escaped}-${arch}\\.exe$`, 'i').test(asset.name))
    ?? release.assets.find(asset => new RegExp(`^onemail-Setup-.+-${arch}\\.exe$`, 'i').test(asset.name))
  if (!installer) throw new Error(mainT('update.installerMissing', { version: latest }))
  const digest = await releaseChecksum(release, installer)
  return {
    current,
    latest,
    url: installer.browser_download_url,
    digest: digest?.startsWith('sha256:') ? digest : digest ? `sha256:${digest}` : undefined,
    size: installer.size,
    publishedAt: release.published_at,
    notes: release.body?.slice(0, 1200),
    updateAvailable: true,
    message: mainT('update.available', { version: latest, current })
  }
}

export async function downloadAndInstall(url: string, digest?: string, expectedSize?: number): Promise<{ ok: boolean; message: string }> {
  if (downloading) return { ok: false, message: mainT('update.busy') }
  let file = ''
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'github.com' ||
      !parsed.pathname.startsWith(`/${UPDATE_REPOSITORY}/releases/download/`) || !/\.exe$/i.test(parsed.pathname)) {
      return { ok: false, message: mainT('update.notInstaller') }
    }
    downloading = true
    const response = await fetch(url, {
      headers: githubHeaders(), redirect: 'follow', signal: AbortSignal.timeout(15 * 60_000)
    })
    if (!response.ok) return { ok: false, message: mainT('update.downloadFailed', { status: response.status }) }
    if (!response.body) return { ok: false, message: mainT('update.downloadFailed', { status: 'body' }) }
    const total = Number(response.headers.get('content-length') ?? expectedSize ?? 0)
    if (total > MAX_INSTALLER_BYTES) return { ok: false, message: mainT('update.tooLarge') }
    file = path.join(os.tmpdir(), `onemail-update-${Date.now()}.exe`)
    const handle = await fs.promises.open(file, 'wx')
    const hash = crypto.createHash('sha256')
    const reader = response.body.getReader()
    let downloaded = 0
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        downloaded += value.byteLength
        if (downloaded > MAX_INSTALLER_BYTES) throw new Error(mainT('update.tooLarge'))
        hash.update(value)
        let offset = 0
        while (offset < value.byteLength) {
          const { bytesWritten } = await handle.write(value, offset, value.byteLength - offset)
          offset += bytesWritten
        }
        emit({
          type: 'update-progress',
          payload: { percent: total ? Math.min(100, Math.round(downloaded / total * 100)) : 0, downloaded, total }
        })
      }
    } finally {
      await handle.close()
    }
    if (downloaded < 1024 * 1024) throw new Error(mainT('update.invalidInstaller'))
    const actual = `sha256:${hash.digest('hex')}`
    if (digest && actual.toLowerCase() !== digest.toLowerCase()) throw new Error(mainT('update.integrityFailed'))
    await fs.promises.chmod(file, 0o755).catch(() => undefined)
    const installer = spawn(file, ['/S'], { detached: true, stdio: 'ignore', windowsHide: true })
    installer.once('error', () => undefined)
    installer.unref()
    setTimeout(() => { if (app.isPackaged) app.quit() }, 1000)
    return { ok: true, message: mainT('update.downloaded', { file }) }
  } catch (error) {
    if (file) await fs.promises.rm(file, { force: true }).catch(() => undefined)
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  } finally {
    downloading = false
  }
}

export function scheduleUpdateCheck(delay = 8000): void {
  if (!app.isPackaged || process.env.ONEMAIL_USER_DATA) return
  const timer = setTimeout(async () => {
    if (!getSettings().general.checkUpdates) return
    try {
      const info = await checkForUpdates()
      if (info.updateAvailable) emit({ type: 'update-available', payload: info })
    } catch {
      // Background checks stay silent when offline or when GitHub is unavailable.
    }
  }, delay)
  timer.unref()
}
