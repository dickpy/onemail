import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { app } from 'electron'
import type { Settings, UpdateInfo, UpdateStatusEvent } from '../shared/types'
import { emit } from './events'
import { mainT } from './i18n'
import { getSettings } from './store'

export const UPDATE_REPOSITORY = 'dickpy/onemail'
const OFFICIAL_ORIGIN = process.env.ONEMAIL_UPDATE_BASE_URL?.replace(/\/+$/, '') || 'https://onemail.chat'
const OFFICIAL_HOMEPAGE = `${OFFICIAL_ORIGIN}/index.html`
const OFFICIAL_CHANGELOG = `${OFFICIAL_ORIGIN}/changelog.html`
const GITHUB_RELEASES_URL = process.env.ONEMAIL_GITHUB_API_URL || `https://api.github.com/repos/${UPDATE_REPOSITORY}/releases/latest`
const OFFICIAL_DOWNLOAD_HOSTS = new Set(['onemail-files-1259342303.cos.ap-shanghai.myqcloud.com'])
const OFFICIAL_INSTALLER_NAME = /^onemail-(?:Setup|Portable)-[\w.-]+-(?:x64|arm64)\.exe$/i
const MAX_INSTALLER_BYTES = 500 * 1024 * 1024
let downloading = false
let autoCheckedThisRun = false
let lastStatus: UpdateStatusEvent | null = null
let lastCheckedInfo: UpdateInfo | null = null
let downloadedFile = ''
let downloadedInfo: UpdateInfo | null = null
let installingOnQuit = false
let quitHookRegistered = false

function logUpdate(event: string, detail: Record<string, unknown> = {}): void {
  try {
    const dir = path.join(app.getPath('userData'), 'data')
    fs.mkdirSync(dir, { recursive: true })
    fs.appendFileSync(path.join(dir, 'update.log'), `${new Date().toISOString()} ${event} ${JSON.stringify(detail)}\n`, 'utf8')
  } catch {
    // Logging must never break the updater.
  }
}

interface ReleaseAsset {
  name: string
  size: number
  browser_download_url: string
  digest?: string | null
}

interface Release {
  tag_name: string
  html_url?: string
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
  return value.trim().replace(/^v/i, '').split(/[+\s]/, 1)[0]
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

function decodeHtml(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|h\d|li|article)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function officialChangelogEntry(html: string, version: string): { notes?: string; publishedAt?: string } {
  const articles = [...html.matchAll(/<article\b[^>]*\bid="v([\d-]+)"[^>]*>([\s\S]*?)<\/article>/gi)]
  const wanted = version.replace(/\./g, '-')
  const match = articles.find(item => item[1].replace(/^0+/, '') === wanted.replace(/^0+/, '')) ?? articles[0]
  if (!match) return {}
  const block = match[2]
    .replace(/<div class="dateline">[\s\S]*?<\/div>/gi, '')
    .replace(/<div class="letter-art">[\s\S]*?<\/div>\s*<\/div>/gi, '')
    .replace(/<div class="get-options">[\s\S]*?<\/div>/gi, '')
    .replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, '')
  const text = decodeHtml(block).replace(/\n{2,}/g, '\n')
  const date = /datetime="([^"]+)"/.exec(match[2])?.[1]
  return { notes: text ? text.slice(0, 4000) : undefined, publishedAt: date }
}

function sha256FromText(text: string, expectedName: string): string | undefined {
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([a-f0-9]{64})\s+\*?(.+?)\s*$/i.exec(line)
    if (!match) continue
    if (path.basename(match[2]) === expectedName) return match[1].toLowerCase()
  }
  const single = /\b([a-f0-9]{64})\b/i.exec(text)
  return single ? single[1].toLowerCase() : undefined
}

async function fetchText(url: string, timeoutMs = 15_000, headers: Record<string, string> = {}): Promise<string | undefined> {
  try {
    const response = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) })
    if (!response.ok) return undefined
    return await response.text()
  } catch {
    return undefined
  }
}

async function fetchInstallerDigest(baseUrl: string, fileName: string, checksumUrl?: string): Promise<string | undefined> {
  const single = await fetchText(checksumUrl ?? `${baseUrl}/downloads/${fileName}.sha256`, 10_000)
  const fromSingle = single ? sha256FromText(single, fileName) : undefined
  if (fromSingle) return `sha256:${fromSingle}`
  const sums = await fetchText(`${baseUrl}/downloads/SHA256SUMS.txt`, 10_000)
  const fromSums = sums ? sha256FromText(sums, fileName) : undefined
  return fromSums ? `sha256:${fromSums}` : undefined
}

function officialLinks(html: string): URL[] {
  const links: URL[] = []
  for (const match of html.matchAll(/<a\b[^>]*\bhref=(?:"([^"]+)"|'([^']+)')[^>]*>/gi)) {
    const href = (match[1] ?? match[2] ?? '').replace(/&amp;/gi, '&').trim()
    if (!href) continue
    try {
      links.push(new URL(href, `${OFFICIAL_ORIGIN}/`))
    } catch {
      // Ignore malformed links in the marketing page.
    }
  }
  return links
}

interface OfficialInstaller {
  fileName: string
  version: string
  arch: string
  url: string
}

function officialInstallers(html: string): OfficialInstaller[] {
  const installers: OfficialInstaller[] = []
  for (const link of officialLinks(html)) {
    let fileName: string
    try {
      fileName = decodeURIComponent(path.basename(link.pathname))
    } catch {
      continue
    }
    const match = /^onemail-Setup-([0-9]+\.[0-9]+\.[0-9]+(?:-[\w.]+)?)-(x64|arm64)\.exe$/i.exec(fileName)
    if (!match || !isTrustedUpdateUrl(link.href)) continue
    installers.push({
      fileName,
      version: normalizeVersion(match[1]),
      arch: match[2].toLowerCase(),
      url: link.href
    })
  }
  return installers
}

async function checkOfficial(current: string): Promise<UpdateInfo> {
  let response: Response
  try {
    response = await fetch(OFFICIAL_HOMEPAGE, { redirect: 'follow', signal: AbortSignal.timeout(15_000) })
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : String(error))
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const html = await response.text()
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const installers = officialInstallers(html)
  let found = installers.filter(item => item.arch === arch)
    .sort((left, right) => compareVersions(right.version, left.version))[0]
  if (!found) {
    const setups = [...html.matchAll(/onemail-Setup-([0-9]+\.[0-9]+\.[0-9]+(?:-[\w.]+)?)-(x64|arm64)\.exe/gi)]
    const fallback = setups.filter(item => item[2].toLowerCase() === arch)[0] ?? setups[0]
    if (fallback) {
      const version = normalizeVersion(fallback[1])
      const fileName = `onemail-Setup-${version}-${fallback[2].toLowerCase()}.exe`
      found = { fileName, version, arch: fallback[2].toLowerCase(), url: `${OFFICIAL_ORIGIN}/downloads/${fileName}` }
    }
  }
  if (!found) throw new Error(mainT('update.invalidRelease'))
  const latest = found.version
  const fileName = found.fileName
  const url = found.url
  const comparison = compareVersions(latest, current)
  let notes: string | undefined
  let publishedAt: string | undefined
  const changelogHtml = await fetchText(`${OFFICIAL_CHANGELOG}?t=${Date.now()}`, 10_000)
  if (changelogHtml) {
    const entry = officialChangelogEntry(changelogHtml, latest)
    notes = entry.notes
    publishedAt = entry.publishedAt
  }
  let size: number | undefined
  if (comparison > 0) {
    try {
      const head = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(10_000) })
      const length = Number(head.headers.get('content-length') ?? 0)
      if (length > 0) size = length
    } catch {
      // Size is optional and falls back to Content-Length during download.
    }
  }
  const checksumUrl = officialLinks(html).find(link => {
    try { return path.basename(decodeURIComponent(link.pathname)).toLowerCase() === `${fileName}.sha256`.toLowerCase() }
    catch { return false }
  })?.href
  const digest = comparison > 0 ? await fetchInstallerDigest(OFFICIAL_ORIGIN, fileName, checksumUrl) : undefined
  return {
    current,
    latest,
    url: comparison > 0 ? url : undefined,
    digest,
    size,
    publishedAt,
    notes,
    source: 'official',
    updateAvailable: comparison > 0,
    message: comparison > 0
      ? mainT('update.available', { version: latest, current })
      : mainT('update.upToDate', { version: current })
  }
}

async function releaseChecksum(release: Release, asset: ReleaseAsset): Promise<string | undefined> {
  if (asset.digest?.startsWith('sha256:')) return asset.digest.toLowerCase()
  const checksumAsset = release.assets.find(item => item.name === 'SHA256SUMS.txt')
  if (!checksumAsset) return undefined
  const text = await fetchText(checksumAsset.browser_download_url, 15_000, githubHeaders())
  const digest = text ? sha256FromText(text, asset.name) : undefined
  return digest ? `sha256:${digest}` : undefined
}

async function checkGitHub(current: string): Promise<UpdateInfo> {
  let response: Response
  try {
    response = await fetch(GITHUB_RELEASES_URL, {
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
  const latest = normalizeVersion(release.tag_name || '')
  if (!latest || !/^\d+\.\d+\.\d+/.test(latest)) throw new Error(mainT('update.invalidRelease'))
  const comparison = compareVersions(latest, current)
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64'
  const escaped = latest.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const installer = comparison <= 0 ? undefined :
    release.assets.find(asset => new RegExp(`^onemail-Setup-${escaped}-${arch}\\.exe$`, 'i').test(asset.name))
      ?? release.assets.find(asset => new RegExp(`^onemail-Setup-.+-${arch}\\.exe$`, 'i').test(asset.name))
  if (comparison > 0 && !installer) throw new Error(mainT('update.installerMissing', { version: latest }))
  const digest = installer ? await releaseChecksum(release, installer) : undefined
  return {
    current,
    latest,
    url: installer?.browser_download_url,
    digest,
    size: installer?.size,
    publishedAt: release.published_at,
    notes: release.body?.slice(0, 4000),
    source: 'github',
    updateAvailable: comparison > 0,
    message: comparison > 0
      ? mainT('update.available', { version: latest, current })
      : mainT('update.upToDate', { version: current })
  }
}

function errorDetail(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function checkMirror(current: string): Promise<UpdateInfo> {
  if (process.env.ONEMAIL_UPDATE_BASE_URL || process.env.ONEMAIL_GITHUB_API_URL || process.arch !== 'x64')
    throw Error('Custom update source')
  const root = 'https://onemail-files-1259342303.cos.ap-shanghai.myqcloud.com/files/'
  const manifest = await fetchText(root+'latest.yml', 8000)
  const latest = manifest?.match(/^version: (\d+\.\d+\.\d+)\s*$/m)?.[1]
  if (!latest || !manifest) throw Error('更新清单不可用')
  const name = 'onemail-Setup-'+latest+'-x64.exe'
  if (manifest.match(/^path: (.+)$/m)?.[1].trim() !== name) throw Error('安装包名称不一致')
  const updateAvailable = compareVersions(latest,current)>0
  const digest = updateAvailable ? await fetchInstallerDigest(root,name,root+name+'.sha256') : undefined
  if (updateAvailable && !digest) throw Error('缺少安装包校验值')
  return {current,latest,source:'official',updateAvailable,digest,
    url:updateAvailable?root+name:undefined,
    publishedAt:manifest.match(/^releaseDate:\s*['"]?([^'"\r\n]+)/m)?.[1],
    message:updateAvailable?mainT('update.available',{version:latest,current}):mainT('update.upToDate',{version:current})}
}

export async function checkForUpdates(
  current = app.getVersion(),
  source?: Settings['general']['updateSource']
): Promise<UpdateInfo> {
  const preferred = source ?? getSettings().general.updateSource ?? 'auto'
  if (preferred !== 'github') {
    try { return cacheChecked(await checkMirror(current)) } catch { /* Try website, then GitHub. */ }
  }
  if (preferred === 'official') return cacheChecked(await checkOfficial(current))
  if (preferred === 'github') return cacheChecked(await checkGitHub(current))
  try {
    return cacheChecked(await checkOfficial(current))
  } catch (officialError) {
    try {
      return cacheChecked(await checkGitHub(current))
    } catch (githubError) {
      throw new Error(mainT('update.allSourcesFailed', {
        official: errorDetail(officialError).slice(0, 120),
        github: errorDetail(githubError).slice(0, 120)
      }))
    }
  }
}

function cacheChecked(info: UpdateInfo): UpdateInfo {
  lastCheckedInfo = info
  return info
}

function updateDir(): string {
  const dir = path.join(app.getPath('userData'), 'data', 'updates')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function updateIconPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(__dirname, '../../../resources/icon.ico')
}

function publishStatus(status: UpdateStatusEvent): void {
  lastStatus = status
  emit({ type: 'update-status', payload: status })
}

export function getUpdateStatus(): UpdateStatusEvent | null {
  if (lastStatus?.state === 'downloaded' && downloadedFile && !fs.existsSync(downloadedFile)) {
    downloadedFile = ''
    lastStatus = null
  }
  return lastStatus
}

export function isTrustedUpdateUrl(raw: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return false
  }
  if (!/\.exe$/i.test(parsed.pathname)) return false
  if (process.env.ONEMAIL_UPDATE_ALLOW_LOCAL === '1' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')) {
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  }
  if (parsed.protocol !== 'https:') return false
  const origin = `${parsed.protocol}//${parsed.host}`
  if (origin === new URL(OFFICIAL_ORIGIN).origin && parsed.pathname.startsWith('/downloads/')) return true
  if (OFFICIAL_DOWNLOAD_HOSTS.has(parsed.hostname) && parsed.pathname.startsWith('/files/') &&
    OFFICIAL_INSTALLER_NAME.test(path.basename(parsed.pathname))) return true
  return parsed.hostname === 'github.com' && parsed.pathname.startsWith(`/${UPDATE_REPOSITORY}/releases/download/`)
}

export async function downloadAndInstall(
  url: string,
  digest?: string,
  expectedSize?: number,
  install = true
): Promise<{ ok: boolean; message: string }> {
  if (downloading) return { ok: false, message: mainT('update.busy') }
  if (!isTrustedUpdateUrl(url)) return { ok: false, message: mainT('update.notInstaller') }
  if (downloadedFile && fs.existsSync(downloadedFile) && downloadedInfo?.url === url) {
    if (install) launchDownloadedInstaller(true)
    return { ok: true, message: mainT('update.readyToInstall') }
  }
  let file = ''
  try {
    downloading = true
    const response = await fetch(url, {
      headers: url.includes('github.com') ? githubHeaders() : { 'User-Agent': 'onemail-updater' },
      redirect: 'follow',
      signal: AbortSignal.timeout(20 * 60_000)
    })
    if (!response.ok) return { ok: false, message: mainT('update.downloadFailed', { status: response.status }) }
    if (!response.body) return { ok: false, message: mainT('update.downloadFailed', { status: 'body' }) }
    const total = Number(response.headers.get('content-length') ?? expectedSize ?? 0)
    if (total > MAX_INSTALLER_BYTES) return { ok: false, message: mainT('update.tooLarge') }
    const dir = updateDir()
    file = path.join(dir, `onemail-update-${Date.now()}.exe`)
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
    if (downloaded < 1024) throw new Error(mainT('update.invalidInstaller'))
    const actual = `sha256:${hash.digest('hex')}`
    if (digest && actual.toLowerCase() !== digest.toLowerCase()) throw new Error(mainT('update.integrityFailed'))
    await fs.promises.chmod(file, 0o755).catch(() => undefined)
    const previous = downloadedFile
    downloadedFile = file
    const versionFromUrl = /onemail-(?:Setup|Portable)-([\d.]+)/i.exec(url)?.[1]
    const cached = lastCheckedInfo ?? lastStatus?.info
    downloadedInfo = {
      ...cached,
      current: app.getVersion(),
      latest: cached?.latest || versionFromUrl,
      url, digest, size: downloaded, updateAvailable: true, downloaded: true,
      message: mainT('update.readyToInstall')
    }
    if (previous && previous !== file) await fs.promises.rm(previous, { force: true }).catch(() => undefined)
    void fs.promises.readdir(dir).then(names => Promise.all(names
      .filter(name => /^onemail-update-\d+\.exe$/i.test(name) && path.join(dir, name) !== file)
      .map(name => fs.promises.rm(path.join(dir, name), { force: true }).catch(() => undefined)))).catch(() => undefined)
    publishStatus({ state: 'downloaded', percent: 100, info: downloadedInfo })
    logUpdate('downloaded', { file, size: downloaded, version: downloadedInfo.latest })
    if (install && process.env.ONEMAIL_UPDATE_NO_INSTALL !== '1') {
      launchDownloadedInstaller(true)
    }
    return { ok: true, message: install ? mainT('update.downloaded', { file }) : mainT('update.readyToInstall') }
  } catch (error) {
    if (file) await fs.promises.rm(file, { force: true }).catch(() => undefined)
    const message = errorDetail(error)
    logUpdate('download-failed', { message })
    publishStatus({ state: 'error', message })
    return { ok: false, message }
  } finally {
    downloading = false
  }
}

function launchDownloadedInstaller(quitAfterLaunch: boolean): void {
  if (!downloadedFile || !fs.existsSync(downloadedFile)) return
  if (process.env.ONEMAIL_UPDATE_NO_INSTALL === '1') {
    if (quitAfterLaunch) setTimeout(() => { if (process.env.ONEMAIL_UPDATE_NO_INSTALL !== '1') app.quit() }, 600)
    return
  }
  if (quitAfterLaunch && downloadedInfo) {
    publishStatus({ state: 'installing', percent: 100, info: downloadedInfo })
  }
  logUpdate('launch', { file: downloadedFile, quitAfterLaunch, restartAfterInstall: quitAfterLaunch })
  if (process.env.PORTABLE_EXECUTABLE_FILE) {
    const portableInstaller = spawn(downloadedFile, [], { detached: true, stdio: 'ignore', windowsHide: false })
    portableInstaller.once('error', (error) => publishStatus({ state: 'error', message: error.message }))
    portableInstaller.unref()
    if (quitAfterLaunch) setTimeout(() => app.quit(), 1200)
    return
  }
  installingOnQuit = true
  spawnInstaller(downloadedFile, quitAfterLaunch)
  if (quitAfterLaunch) setTimeout(() => {
    logUpdate('quit-for-install')
    app.quit()
  }, 1200)
}

function spawnInstaller(file: string, restartAfterInstall: boolean): void {
  const args = ['/S', '--updated', ...(restartAfterInstall ? ['--force-run'] : [])]
  const onError = (error: Error) => {
    installingOnQuit = false
    logUpdate('spawn-error', { message: error.message })
    publishStatus({ state: 'error', message: error.message })
  }
  if (process.platform === 'win32' && process.env.ONEMAIL_UPDATE_NO_SPLASH !== '1') {
    // Run a standalone copy of our own GUI app as the "installing update" window.
    // It is a native GUI process, so it survives app.quit() and never depends on
    // PowerShell scripts or command-line quoting of the NSIS arguments.
    try {
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        ONEMAIL_UPDATE_HELPER: '1',
        ONEMAIL_USER_DATA: path.join(app.getPath('userData'), 'data', 'updates', 'helper-profile'),
        ONEMAIL_HELPER_INSTALLER: file,
        ONEMAIL_HELPER_ARGS: JSON.stringify(args),
        ONEMAIL_HELPER_USERDATA: app.getPath('userData'),
        ONEMAIL_HELPER_ICON: updateIconPath(),
        ONEMAIL_HELPER_RESTART: restartAfterInstall ? '1' : '0',
        ONEMAIL_HELPER_LANG: getSettings().general.language || 'zh-CN'
      }
      // An empty ELECTRON_RUN_AS_NODE is still truthy on Windows; delete the key.
      delete env.ELECTRON_RUN_AS_NODE
      const helper = spawn(process.execPath, [app.getAppPath()], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        env
      })
      helper.once('error', error => {
        logUpdate('helper-error', { message: error.message })
        const fallback = spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: true })
        fallback.once('error', onError)
        fallback.unref()
      })
      helper.unref()
      logUpdate('helper-spawned', { via: 'electron', pid: helper.pid, args })
      return
    } catch (error) {
      logUpdate('helper-launch-fallback', { message: errorDetail(error) })
    }
  }
  const child = spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: true })
  logUpdate('installer-spawned', { pid: child.pid, args, direct: true })
  child.once('error', onError)
  child.unref()
}

export function installDownloadedAndRestart(): { ok: boolean; message: string } {
  if (!downloadedFile || !fs.existsSync(downloadedFile)) return { ok: false, message: mainT('update.notDownloaded') }
  launchDownloadedInstaller(true)
  return { ok: true, message: mainT('update.restarting') }
}

function registerQuitHook(): void {
  if (quitHookRegistered) return
  quitHookRegistered = true
  app.on('before-quit', () => {
    if (installingOnQuit || !downloadedFile || !fs.existsSync(downloadedFile)) return
    if (!getSettings().general.autoUpdate) return
    installingOnQuit = true
    spawnInstaller(downloadedFile, false)
  })
}

export function scheduleUpdateCheck(delay = 8000): void {
  if (process.env.ONEMAIL_USER_DATA && !process.env.ONEMAIL_AUTO_UPDATE_TEST) return
  // Clean the temporary browser profile used by previous update splash helpers.
  try { void fs.promises.rm(path.join(updateDir(), 'helper-profile'), { recursive: true, force: true }).catch(() => undefined) } catch {}
  registerQuitHook()
  const run = async () => {
    const settings = getSettings().general
    if (!settings.checkUpdates) return
    const first = !autoCheckedThisRun
    autoCheckedThisRun = true
    publishStatus({ state: 'checking' })
    try {
      const info = await checkForUpdates(app.getVersion(), settings.updateSource)
      if (settings.autoUpdate && info.updateAvailable && info.url) {
        publishStatus({ state: 'downloading', percent: 0, info })
        emit({ type: 'update-progress', payload: { percent: 0, downloaded: 0, total: info.size ?? 0 } })
        const result = await downloadAndInstall(info.url, info.digest, info.size, false)
        if (!result.ok) emit({ type: 'update-available', payload: info })
        else if (downloadedInfo) publishStatus({ state: 'downloaded', percent: 100, info: { ...info, downloaded: true } })
        return
      }
      publishStatus({ state: 'idle', info })
      if (info.updateAvailable) {
        emit({ type: 'update-available', payload: info })
        if (first && !info.updateAvailable) publishStatus({ state: 'idle' })
      }
    } catch (error) {
      publishStatus({ state: 'idle' })
    }
  }
  const timer = setTimeout(() => void run(), delay)
  timer.unref()
  const interval = setInterval(() => {
    if (getSettings().general.checkUpdates) void run()
  }, 6 * 60 * 60 * 1000)
  interval.unref()
}
