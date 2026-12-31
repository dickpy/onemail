import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowUpRight,
  Bug,
  Cloud,
  Copy,
  FileText,
  Globe,
  History,
  Lightbulb,
  RefreshCw,
  Send,
  Sparkles
} from 'lucide-react'
import type { Settings, UpdateInfo, UpdateStatusEvent } from '../../../shared/types'
import { useApp } from '../store'
import { cn, formatBytes } from '../utils'
import { BrandMark } from './Brand'
import { SettingsCard, Toggle } from './settings/SettingsUI'

const OFFICIAL_HOME = 'https://onemail.chat/'
const OFFICIAL_CHANGELOG = 'https://onemail.chat/changelog'
const GITHUB_REPO = 'https://github.com/dickpy/onemail'

export function AboutSettings() {
  const { t, i18n } = useTranslation()
  const settings = useApp(state => state.settings)
  const setSettings = useApp(state => state.setSettings)
  const toast = useApp(state => state.toast)
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null)
  const [status, setStatus] = useState<UpdateStatusEvent | null>(null)
  const [progress, setProgress] = useState<{ percent: number; downloaded: number; total: number } | null>(null)
  const [manualBusy, setManualBusy] = useState<'check' | 'download' | null>(null)
  const [downloadFailed, setDownloadFailed] = useState(false)
  const [installFailed, setInstallFailed] = useState(false)
  const [showNotes, setShowNotes] = useState(false)
  const [feedback, setFeedback] = useState<{ kind: 'bug' | 'idea' } | null>(null)
  const notesRef = useRef<HTMLDivElement>(null)
  const general = settings?.general

  useEffect(() => {
    void window.onemail.getUpdateStatus().then(value => {
      if (!value) return
      setStatus(value)
      if (value.info?.latest) setUpdateInfo(value.info)
      if (value.state === 'downloaded') setProgress({ percent: 100, downloaded: value.info?.size ?? 0, total: value.info?.size ?? 0 })
      if (value.state === 'error') setInstallFailed(true)
    }).catch(() => undefined)
    return window.onemail.onEvent(event => {
      if (event.type === 'update-progress') setProgress(event.payload)
      if (event.type === 'update-status') {
        setStatus(event.payload)
        if (event.payload.info?.latest) {
          const info = event.payload.info
          setUpdateInfo(current => ({ ...current, ...info }))
        }
        if (event.payload.state === 'idle') {
          setProgress(null)
        }
        if (event.payload.state === 'error') {
          setProgress(null)
          setDownloadFailed(true)
        }
        if (event.payload.state === 'installing') {
          setInstallFailed(false)
        }
        if (event.payload.state === 'downloaded' || event.payload.state === 'downloading') {
          setDownloadFailed(false)
        }
        if (event.payload.state === 'installing') {
          setDownloadFailed(false)
          setProgress(null)
        }
      }
    })
  }, [])

  useEffect(() => {
    if (showNotes) notesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [showNotes])

  if (!settings || !general) return null

  const applyGeneral = (patch: Partial<Settings['general']>) => {
    const next: Settings = { ...settings, general: { ...settings.general, ...patch } }
    setSettings(next)
    void window.onemail.saveSettings(next).catch(error => toast('error', error instanceof Error ? error.message : String(error)))
  }

  const busy = Boolean(manualBusy) || status?.state === 'checking' || status?.state === 'downloading' || status?.state === 'installing'
  const downloading = manualBusy === 'download' || status?.state === 'downloading'
  const installing = status?.state === 'installing'
  const downloaded = status?.state === 'downloaded'

  const checkNow = async (autoDownload = true) => {
    if (manualBusy || downloading) return
    setManualBusy('check')
    setStatus({ state: 'checking' })
    setDownloadFailed(false)
    try {
      const result = await window.onemail.checkUpdate()
      setUpdateInfo(result)
      setStatus({ state: 'idle', info: result })
      if (result.updateAvailable) {
        if (autoDownload) await startDownload(result, false)
        else toast('info', result.message)
      } else {
        toast('success', result.message)
      }
    } catch (error) {
      const message = error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : String(error)
      setStatus({ state: 'error', message })
      toast('error', message)
    } finally {
      setManualBusy(null)
    }
  }

  const startDownload = async (target = updateInfo, installNow = false) => {
    if (!target?.url || manualBusy === 'download' || status?.state === 'downloading') return
    setManualBusy('download')
    setProgress({ percent: 0, downloaded: 0, total: target.size ?? 0 })
    setStatus({ state: 'downloading', percent: 0, info: target })
    try {
      const result = await window.onemail.downloadUpdate(target.url, target.digest, target.size, installNow)
      if (!result.ok) {
        setStatus({ state: 'error', message: result.message })
        toast('error', result.message)
      } else if (!installNow) {
        setUpdateInfo(current => current ? { ...current, downloaded: true } : current)
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setStatus({ state: 'error', message })
      toast('error', message)
    } finally {
      setManualBusy(null)
    }
  }

  const restartAndInstall = async () => {
    setInstallFailed(false)
    setStatus({ state: 'installing', info: updateInfo ?? undefined })
    try {
      const result = await window.onemail.installUpdate()
      if (!result.ok) {
        setStatus({ state: 'error', message: result.message })
        toast('error', result.message)
      }
    } catch (error) {
      setStatus({ state: 'error', message: error instanceof Error ? error.message : String(error) })
      toast('error', error instanceof Error ? error.message : String(error))
    }
  }

  const statusText = (() => {
    if (manualBusy === 'check' || status?.state === 'checking') return t('settings.about.statusChecking')
    if (downloading) return t('settings.about.statusDownloading', { percent: progress?.percent ?? 0 })
    if (installing) return t('settings.about.statusInstalling')
    if (downloaded || updateInfo?.downloaded) return t('settings.about.statusDownloaded')
    if (status?.state === 'error') return status.message || t('settings.about.statusError')
    if (updateInfo) return updateInfo.updateAvailable
      ? t('settings.about.statusAvailable', { version: updateInfo.latest ?? '' })
      : t('settings.about.statusUpToDate', { version: updateInfo.current })
    return t('settings.about.statusIdle')
  })()

  const remoteNotes = updateInfo?.notes?.trim()
  const latestLabel = remoteNotes && updateInfo?.latest || window.onemail.appVersion
  const localNotes = window.onemail.appVersion === '0.1.15' && (i18n.language.startsWith('zh')
    ? ["修复「重启安装」后应用退出但安装器没有启动的问题（旧版依赖的 PowerShell 启动脚本提前退出）。","改用内置原生「正在安装」窗口：独立运行，安装期间全程置顶显示，安装完成自动重新打开新版，失败时提供「重试安装」。","新增更新日志（data/update.log 与 data/update-helper.log），记录安装器启动与退出码。","从 0.1.11–0.1.14 升级的用户请先手动下载并运行一次本版本安装包覆盖升级。"]
    : ["Fixed “Restart & install” quitting onemail without starting the installer (the old PowerShell helper exited early).","Updates now use a built-in native Installing window that runs independently and stays on screen until installation finishes, then the new version reopens automatically, with retry on failure.","Added update logs (data/update.log and data/update-helper.log) for installer launch and exit codes.","Upgrading from 0.1.11–0.1.14? Run this installer manually once to upgrade cleanly."])

  const linkRow = (Icon: typeof Globe, title: string, description: string, onClick: () => void, key: string) => (
    <button type="button" key={key} className="about-link-row" onClick={onClick}>
      <span className="about-link-icon"><Icon size={18} /></span>
      <span className="about-link-copy"><b>{title}</b><small>{description}</small></span>
      <ArrowUpRight size={16} className="about-link-arrow" />
    </button>
  )

  const beaconState = installing
    ? 'busy'
    : downloaded || updateInfo?.downloaded
    ? 'ready'
    : status?.state === 'error'
      ? 'error'
      : updateInfo?.updateAvailable
        ? 'available'
        : busy ? 'busy' : 'idle'

  return <>
    <div className="about-overview">
      <SettingsCard className="about-identity-card">
        <div className="about-card">
          <span className="about-brand-chip"><BrandMark size={44} /></span>
          <div>
            <b>onemail</b>
            <span>{t('settings.about.tagline')}</span>
            <small>{t('settings.about.version', { version: window.onemail.appVersion })}</small>
          </div>
        </div>
        <p className="about-identity-description">{t('settings.about.description')}</p>
        <div className="about-hero-actions">
          <button type="button" className="btn" data-action="release-notes" aria-expanded={showNotes}
            onClick={() => setShowNotes(value => !value)}>
            <Sparkles size={14} />{t('settings.about.thisRelease')}
          </button>
          <button type="button" className="btn ghost" onClick={() => void window.onemail.openExternal(OFFICIAL_CHANGELOG)}>
            <History size={14} />{t('settings.about.fullChangelog')}
          </button>
        </div>
      </SettingsCard>

      <SettingsCard className="about-update-deck" setting="about.checkUpdate">
        <div data-setting="about.status" className="about-status-row about-update-head">
          <span className={cn('about-update-beacon', `state-${beaconState}`)}><Cloud size={20} /></span>
          <div className="about-update-copy">
            <span>{t('settings.about.softwareUpdate')}</span>
            <h3>{statusText}</h3>
            {installing ? <p className="about-update-hint" role="status" aria-live="polite">{t('settings.about.statusInstallingHint')}</p>
              : installFailed ? <p className="about-update-hint" role="status">{t('settings.about.statusInstallFailedHint')}</p>
              : downloaded || updateInfo?.downloaded ? <p className="about-update-hint">{t('settings.about.statusDownloadedHint')}</p> : null}
          </div>
          <div className="about-update-actions">
            {installing ? <button type="button" className="btn primary" disabled>
              <span className="spinner" />{t('settings.about.installing')}
            </button> : downloaded ? <button type="button" className="btn primary" onClick={() => void restartAndInstall()}>
              <RefreshCw size={14} />{t('settings.about.restartInstall')}
            </button> : updateInfo?.updateAvailable && updateInfo.url && !downloading && !downloadFailed ? (
              <button type="button" className="btn primary" onClick={() => void startDownload(updateInfo, false)}>
                <Cloud size={14} />{t('settings.about.downloadNow', { version: updateInfo.latest })}
              </button>
            ) : downloadFailed && !downloading ? (
              <button type="button" className="btn" onClick={() => void startDownload(updateInfo, false)}>
                <Cloud size={14} />{t('settings.about.retryDownload')}
              </button>
            ) : null}
            <button type="button" className="btn" disabled={busy || downloaded} data-action="check-update" onClick={() => void checkNow(false)}>
              {busy ? <span className="spinner" /> : <RefreshCw size={14} />}
              {t(manualBusy === 'check' || status?.state === 'checking' ? 'settings.about.checking' : 'settings.about.checkUpdate')}
            </button>
          </div>
        </div>
        {progress && (downloading || progress.percent > 0) && !installing ? (
          <div className="update-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}>
            <div><i style={{ width: `${progress.percent}%` }} /></div>
            <span>{progress.percent}%{progress.total ? ` · ${formatBytes(progress.downloaded)} / ${formatBytes(progress.total)}` : ''}</span>
          </div>
        ) : null}
        {installFailed && !installing ? (
          <div className="update-install-failed" role="alert">
            <span>{t('settings.about.statusInstallFailed')}</span>
            <button type="button" className="btn primary" onClick={() => void restartAndInstall()}>
              <RefreshCw size={14} />{t('settings.about.retryInstall')}
            </button>
          </div>
        ) : null}
        <div className="about-control-grid">
          <div className="about-control-tile" data-setting="general.checkUpdates">
            <div>
              <b>{t('settings.about.autoCheck')}</b>
              <p>{t('settings.about.autoCheckDescription')}</p>
            </div>
            <Toggle value={general.checkUpdates} onChange={value => applyGeneral({ checkUpdates: value })} ariaLabel={t('settings.about.autoCheck')} />
          </div>
          <div className="about-control-tile" data-setting="general.autoUpdate">
            <div>
              <b>{t('settings.about.autoUpdate')}</b>
              <p>{t('settings.about.autoUpdateDescription')}</p>
            </div>
            <Toggle value={general.autoUpdate} onChange={value => applyGeneral({ autoUpdate: value })} ariaLabel={t('settings.about.autoUpdate')} />
          </div>
        </div>
        <div className="about-source-strip" data-setting="general.updateSource">
          <div className="about-source-copy">
            <b>{t('settings.about.updateSource')}</b>
            <p>{t('settings.about.updateSourceDescription')}</p>
          </div>
          <div className="about-source-segment" role="group" aria-label={t('settings.about.updateSource')}>
            {([
              ['auto', t('settings.about.sourceAuto')],
              ['official', t('settings.about.sourceOfficial')],
              ['github', 'GitHub']
            ] as const).map(([value, label]) => (
              <button type="button" key={value} aria-pressed={(general.updateSource ?? 'auto') === value}
                className={cn((general.updateSource ?? 'auto') === value && 'active')}
                onClick={() => applyGeneral({ updateSource: value })}>{label}</button>
            ))}
          </div>
        </div>
      </SettingsCard>
    </div>

    {showNotes ? <section className="sc-card about-release-sheet" data-setting="about.notes">
      <header className="about-release-head">
        <span className="about-release-icon"><FileText size={18} /></span>
        <div>
          <small>{t('settings.about.thisRelease')}</small>
          <h3>{t('settings.about.notesTitle', { version: latestLabel })}</h3>
        </div>
        {remoteNotes && updateInfo?.publishedAt ? <time>{updateInfo.publishedAt}</time> : null}
      </header>
      <div ref={notesRef} className="about-notes-preview">
        {remoteNotes ? <pre>{remoteNotes}</pre> : localNotes
          ? <ul>{localNotes.map(line => <li key={line}>{line}</li>)}</ul>
          : <p>{t('settings.about.noPendingNotes')}</p>}
      </div>
      <footer className="about-release-foot">
        <button type="button" className="about-notes-toggle" aria-expanded={showNotes} onClick={() => setShowNotes(value => !value)}>
          <FileText size={14} /><span>{t('settings.about.hideNotes')}</span>
        </button>
        <button type="button" className="about-text-link" onClick={() => void window.onemail.openExternal(OFFICIAL_CHANGELOG)}>
          {t('settings.about.viewChangelogOnline')}<ArrowUpRight size={13} />
        </button>
      </footer>
    </section> : null}

    <section className="about-resource-section">
      <div className="about-resource-head"><h3>{t('settings.about.projectFeedback')}</h3><span /></div>
      <div className="about-resource-grid">
        {linkRow(Globe, t('settings.about.projectSite'), t('settings.about.projectSiteDesc'), () => void window.onemail.openExternal(OFFICIAL_HOME), 'site')}
        {linkRow(FileText, t('settings.about.changelogLink'), t('settings.about.changelogLinkDesc'), () => void window.onemail.openExternal(OFFICIAL_CHANGELOG), 'changelog')}
        {linkRow(Globe, 'GitHub', t('settings.about.githubDesc'), () => void window.onemail.openExternal(GITHUB_REPO), 'github')}
        {linkRow(Bug, t('settings.about.reportBug'), t('settings.about.reportBugDesc'), () => setFeedback({ kind: 'bug' }), 'bug')}
        {linkRow(Lightbulb, t('settings.about.suggestFeature'), t('settings.about.suggestFeatureDesc'), () => setFeedback({ kind: 'idea' }), 'idea')}
      </div>
    </section>
    {feedback ? <FeedbackDialog kind={feedback.kind} onClose={() => setFeedback(null)} /> : null}
  </>
}

function FeedbackDialog({ kind, onClose }: { kind: 'bug' | 'idea'; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const toast = useApp(state => state.toast)
  const [title, setTitle] = useState('')
  const [detail, setDetail] = useState('')
  const [includeDiag, setIncludeDiag] = useState(true)
  const prefix = kind === 'bug' ? t('settings.about.bugPrefix') : t('settings.about.ideaPrefix')

  const buildBody = () => {
    const lines = [
      `${prefix}${title.trim()}`,
      '',
      detail.trim() || t('settings.about.feedbackBodyHint'),
      '',
      kind === 'bug' ? t('settings.about.bugSteps') : t('settings.about.ideaScenario')
    ]
    if (includeDiag) {
      lines.push('', '---', `onemail: ${window.onemail.appVersion}`, `Platform: ${window.onemail.platform} / ${navigator.userAgent}`, `Locale: ${i18n.language}`)
    }
    return lines.join('\n')
  }

  const copyBody = async () => {
    try {
      await navigator.clipboard.writeText(buildBody())
      toast('success', t('settings.about.copiedFeedback'))
    } catch (error) {
      toast('error', String(error))
    }
  }

  const openGithub = async () => {
    await copyBody()
    await window.onemail.openExternal(`${GITHUB_REPO}/issues/new?title=${encodeURIComponent(`${prefix}${title.trim()}`)}`)
  }

  const openMail = async () => {
    await copyBody()
    await window.onemail.openExternal(`mailto:?subject=${encodeURIComponent(`[onemail ${t('settings.about.feedback')}] ${prefix}${title.trim()}`)}&body=${encodeURIComponent(buildBody())}`)
  }

  return <div className="mini-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <form className="mini-modal feedback-modal" onSubmit={event => { event.preventDefault(); void copyBody() }}>
      <div className="feedback-head">
        <h3>{kind === 'bug' ? t('settings.about.reportBug') : t('settings.about.suggestFeature')}</h3>
        <span className="spacer" />
        <button type="button" className="btn ghost" data-cancel onClick={onClose}>{t('settings.common.cancel')}</button>
      </div>
      <p className="settings-sub">{t('settings.about.feedbackHint')}</p>
      <input className="input" value={title} onChange={event => setTitle(event.target.value)}
        placeholder={kind === 'bug' ? t('settings.about.bugTitlePlaceholder') : t('settings.about.ideaTitlePlaceholder')} autoFocus />
      <textarea className="textarea" rows={5} value={detail} onChange={event => setDetail(event.target.value)}
        placeholder={kind === 'bug' ? t('settings.about.bugDetailPlaceholder') : t('settings.about.ideaDetailPlaceholder')} />
      <label className="feedback-diag">
        <input type="checkbox" checked={includeDiag} onChange={event => setIncludeDiag(event.target.checked)} />
        {t('settings.about.includeDiag')}
      </label>
      <div className="feedback-actions">
        <button type="button" className="btn" onClick={() => void copyBody()}><Copy size={14} />{t('settings.about.copyFeedback')}</button>
        <span className="spacer" />
        <button type="button" className="btn" onClick={() => void openMail()}><Send size={14} />{t('settings.about.emailFeedback')}</button>
        <button type="button" className="btn primary" onClick={() => void openGithub()}><ArrowUpRight size={14} />GitHub Issues</button>
      </div>
    </form>
  </div>
}
