import { LockKeyhole, Unlock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const { t } = useTranslation()
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [hello, setHello] = useState(false)
  useEffect(() => {
    void window.onemail.helloStatus().then((status) => {
      setHello(status.ok && status.result === 'Verified')
    })
  }, [])
  const submit = async () => {
    if (!pin) return
    const ok = await window.onemail.unlock(pin)
    if (ok) onUnlock()
    else {
      setError(t('common.lock.wrong'))
      setPin('')
    }
  }
  return (
    <div className="lock-screen">
      <div className="lock-card">
        <div className="lock-icon"><LockKeyhole size={30} /></div>
        <h1>{t('common.lock.title')}</h1>
        <p>{t('common.lock.hint')}</p>
        {hello ? (
          <button
            className="btn"
            style={{ width: '100%', marginBottom: 12, height: 40 }}
            onClick={async () => {
              const result = await window.onemail.helloVerify()
              if (result.ok && result.result === 'Verified') onUnlock()
              else setError(result.result === 'Canceled' ? t('common.lock.canceled') : t('common.lock.helloFailed'))
            }}
          >
            <LockKeyhole size={15} /> {t('common.lock.hello')}
          </button>
        ) : null}
        <input
          className="input"
          type="password"
          inputMode="numeric"
          autoFocus
          value={pin}
          placeholder={t('common.lock.placeholder')}
          onChange={(event) => { setPin(event.target.value); setError('') }}
          onKeyDown={(event) => { if (event.key === 'Enter') void submit() }}
          style={{ textAlign: 'center', fontSize: 20, letterSpacing: '0.3em', height: 46 }}
        />
        {error ? <div style={{ color: 'var(--red)', fontSize: 12, marginTop: 8 }}>{error}</div> : null}
        <button className="btn primary" style={{ width: '100%', marginTop: 14, height: 42 }} onClick={() => void submit()}>
          <Unlock size={15} /> {t('common.lock.unlock')}
        </button>
      </div>
    </div>
  )
}
