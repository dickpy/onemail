import { useEffect, useState } from 'react'
import { Feather, Plus, Trash2 } from 'lucide-react'
import { examples, DEMO, native, local } from './data'

type Stationery = { signature: string; replies: string[] }
const initial: Stationery = {
  signature: '',
  replies: [
    '已收到，谢谢。我会尽快核对并回复。',
    '这个时间可以，我们到时见。',
    '方便的话，请再发一份可编辑的源文件，谢谢。',
  ],
}

export function useWriting(email: string) {
  const [saved, set] = useState<Stationery>()
  const [error, fail] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let alive = true
    fail(false)
    const read = async () =>
      examples && email === DEMO
        ? local('demo-writing', initial)
        : await native<Partial<Stationery>>('writingRead', { email })
    void read()
      .then((data) => {
        if (alive) set({ ...initial, ...data })
      })
      .catch(() => {
        if (alive) fail(true)
      })
    return () => {
      alive = false
    }
  }, [email, attempt])
  async function save(data: Stationery) {
    if (examples && email === DEMO) localStorage.setItem('demo-writing', JSON.stringify(data))
    else await native('writingWrite', { email, data })
    set(data)
  }
  return { saved, save, error, retry: () => retry((n) => n + 1) }
}
export function WritingSettings({
  email,
  data,
  save,
  busy,
}: {
  email: string
  data: Stationery
  save: (value: Stationery) => void
  busy: boolean
}) {
  const [signature, sign] = useState(data.signature)
  const [replies, change] = useState(data.replies)
  return (
    <form
      className="writing-config"
      onSubmit={(e) => {
        e.preventDefault()
        save({
          signature: signature.trim(),
          replies: [...new Set(replies.map((r) => r.trim()).filter(Boolean))],
        })
      }}
    >
      <p>{examples && email === DEMO ? '体验账号' : email} · 仅用于当前邮箱</p>
      <label>
        邮件签名
        <textarea
          placeholder="姓名、团队、联系方式…"
          value={signature}
          maxLength={1200}
          onChange={(e) => sign(e.target.value)}
        />
      </label>
      <small>新邮件和回复会自动附上签名，写信时可单独关闭。</small>
      <div className="writing-title">
        常用回复
        <i />
        <small>{replies.length} / 12</small>
      </div>
      {replies.map((r, i) => (
        <div key={i} className="reply-input">
          <textarea
            aria-label={'常用回复 ' + (i + 1)}
            maxLength={2000}
            placeholder="输入常用回复"
            value={r}
            onChange={(e) => change(replies.map((s, j) => (i === j ? e.target.value : s)))}
          />
          <button
            disabled={busy}
            aria-label={'移除回复 ' + (i + 1)}
            type="button"
            onClick={() => change(replies.filter((_, j) => j !== i))}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      {replies.length < 12 && (
        <button disabled={busy} className="secondary" type="button" onClick={() => change([...replies, ''])}>
          <Plus />
          添加常用回复
        </button>
      )}
      <button className="primary" disabled={busy}>
        {busy ? '保存中…' : '保存'}
      </button>
    </form>
  )
}
export function Snippets({
  list,
  insert,
  close,
}: {
  list: string[]
  insert: (s: string) => void
  close: () => void
}) {
  return (
    <div className="scrim" onClick={close}>
      <section
        className="sheet snippets"
        role="dialog"
        aria-label="选择常用回复"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>常用回复</h2>
        {list.map((s, i) => (
          <button className="menu-line" key={i} onClick={() => insert(s)}>
            <Feather />
            <span>{s}</span>
          </button>
        ))}
        <p>在「我 → 签名与常用回复」里编辑。</p>
        <button className="cancel" onClick={close}>
          取消
        </button>
      </section>
    </div>
  )
}
