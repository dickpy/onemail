import { useState, useEffect } from 'react'
import { ArrowDownToLine, RefreshCw, ShieldCheck, CheckCircle2 } from 'lucide-react'
import { local, native, sizeLabel } from './data'
import release from './release.json'

type Offer = {
  checked: number
  available: boolean
  version: string
  code: number
  size: number
  notes: string
  ready: boolean
}
export function useUpdates() {
  const [offer, update] = useState<Offer>()
  const [auto, toggle] = useState(() => local('auto-update', true))
  const [step, stage] = useState('')
  const [hint, explain] = useState('')
  const [progress, percent] = useState(0)
  async function run(action: 'check' | 'download' | 'install', silent = false) {
    if (step || !window.Onemail) return
    explain('')
    stage(action)
    percent(0)
    try {
      if (action === 'check') {
        const result = await native<Offer | null>('updateCheck', { auto: silent })
        if (result) update(result)
      } else if (offer) {
        if (action === 'download') {
          await native('updateDownload', { code: offer.code })
          update({ ...offer, ready: true })
        } else {
          const started = await native<boolean>('updateInstall', { code: offer.code })
          explain(
            started ? '请在系统安装窗口中确认。' : '请允许 onemail 安装应用，返回后再次点「安装更新」。',
          )
        }
      }
    } catch (e) {
      if (action === 'install' && offer) update({ ...offer, ready: false })
      explain((e as Error).message)
    } finally {
      stage('')
    }
  }
  useEffect(() => {
    if (!window.Onemail) return
    const track = (e: Event) => percent((e as CustomEvent<number>).detail)
    window.addEventListener('updateProgress', track)
    if (auto) void run('check', true)
    return () => window.removeEventListener('updateProgress', track)
  }, [])
  return {
    offer,
    auto,
    setAuto: () => {
      localStorage.setItem('auto-update', JSON.stringify(!auto))
      toggle(!auto)
      if (!auto) void run('check')
    },
    step,
    hint,
    progress,
    run,
  }
}

export function Updates({ state }: { state: ReturnType<typeof useUpdates> }) {
  const { offer, auto, setAuto, step, hint, progress, run } = state
  return (
    <div className="connect update-view">
      <div className="build-tag">
        <img src="/xiaoyou.png" alt="" />
        <b>onemail</b>
        <small>Android · {release.version}</small>
      </div>
      {offer?.available && (
        <div className="release-card">
          <h3>
            发现新版本 <small>{sizeLabel(offer.size)}</small>
          </h3>
          <b>{offer.version}</b>
          <p>{offer.notes}</p>
          {step === 'download' && <progress max={100} value={progress} />}
          <button
            className="primary"
            disabled={!!step}
            onClick={() => run(offer.ready ? 'install' : 'download')}
          >
            {offer.ready ? <ShieldCheck /> : <ArrowDownToLine />}
            {step === 'download'
              ? progress === 100
                ? '校验安装包…'
                : '正在下载 ' + progress + '%'
              : step === 'install'
                ? '正在准备安装…'
                : offer.ready
                  ? '安装更新'
                  : '下载更新'}
          </button>
        </div>
      )}
      {hint && (
        <p className="update-note" role="status">
          {hint}
        </p>
      )}
      {!offer?.available && offer && !hint && (
        <div className="connect-info">
          <CheckCircle2 />
          当前已是最新版本
        </div>
      )}
      <button className="secondary" disabled={!window.Onemail || !!step} onClick={() => run('check')}>
        <RefreshCw className={step === 'check' ? 'spin' : ''} />
        {step === 'check' ? '检查中…' : '检查更新'}
      </button>
      <div className="row pref">
        <span>
          自动检查更新<small>启动时检查，每天一次</small>
        </span>
        <button
          role="switch"
          aria-label="自动检查更新"
          aria-checked={auto}
          disabled={!window.Onemail}
          onClick={setAuto}
        />
      </div>
      {offer && <p>上次检查　{new Date(offer.checked).toLocaleString('zh-CN')}</p>}
      <h3>本次更新</h3>
      <p>{release.notes}</p>
      <div className="connect-info">
        <ShieldCheck />
        <span>
          {window.Onemail
            ? '从官网下载 Android 正式版，校验文件和安装签名后由系统确认安装。'
            : '在线检查和安装仅在 Android 客户端可用。'}
        </span>
      </div>
    </div>
  )
}
