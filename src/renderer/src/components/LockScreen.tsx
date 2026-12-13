import { LockKeyhole, Unlock } from 'lucide-react'
import { useEffect, useState } from 'react'

export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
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
      setError('PIN 不正确')
      setPin('')
    }
  }
  return (
    <div className="lock-screen">
      <div className="lock-card">
        <div className="lock-icon"><LockKeyhole size={30} /></div>
        <h1>onemail 已锁定</h1>
        <p>输入 PIN 以查看邮件。</p>
        {hello ? (
          <button
            className="btn"
            style={{ width: '100%', marginBottom: 12, height: 40 }}
            onClick={async () => {
              const result = await window.onemail.helloVerify()
              if (result.ok && result.result === 'Verified') onUnlock()
              else setError(result.result === 'Canceled' ? '已取消' : 'Windows Hello 验证失败')
            }}
          >
            <LockKeyhole size={15} /> 使用 Windows Hello
          </button>
        ) : null}
        <input
          className="input"
          type="password"
          inputMode="numeric"
          autoFocus
          value={pin}
          placeholder="PIN"
          onChange={(event) => { setPin(event.target.value); setError('') }}
          onKeyDown={(event) => { if (event.key === 'Enter') void submit() }}
          style={{ textAlign: 'center', fontSize: 20, letterSpacing: '0.3em', height: 46 }}
        />
        {error ? <div style={{ color: 'var(--red)', fontSize: 12, marginTop: 8 }}>{error}</div> : null}
        <button className="btn primary" style={{ width: '100%', marginTop: 14, height: 42 }} onClick={() => void submit()}>
          <Unlock size={15} /> 解锁
        </button>
      </div>
    </div>
  )
}
