import { WriteAssist } from './WriteAssist'
import { MailBody } from './MailBody'
import { dueLabel } from './data'
import { Snippets } from './Writing'
import { Clock3, Feather, MessagesSquare } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  FileText,
  FileSpreadsheet,
  FileImage,
  Paperclip,
  Reply,
  Send,
  Star,
  Trash2,
  X,
  MailOpen,
  RotateCcw,
} from 'lucide-react'
import {
  native,
  blank,
  reply,
  DEMO,
  examples,
  sizeLabel,
  type Letter,
  type Draft,
  type FileItem,
  type Attachment,
} from './data'

export const hasDraft = (d: Draft) =>
  !!(d.to || d.cc || d.bcc || d.subject || d.body || d.attachments?.length)
const release = (file: Attachment) => {
  if (file.token && window.Onemail) void native('forget', { token: file.token }).catch(() => {})
}

export function useDraft(email: string, notify: (s: string) => void) {
  const [draft, set] = useState<Draft>(blank)
  const [status, label] = useState('正在读取草稿')
  const [ready, loaded] = useState(false)
  const version = useRef(0)
  const queued = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latest = useRef<Draft | undefined>(undefined)
  const demo = examples && email === DEMO
  function persist() {
    clearTimeout(queued.current)
    if (!latest.current) return
    const n = version.current
    const clean = {
      ...latest.current,
      attachments: latest.current.attachments?.map(({ name, size, source }) => ({ name, size, source })),
    }
    latest.current = undefined
    const save = async () => {
      if (demo) localStorage.setItem('demo-draft', JSON.stringify(clean))
      else await native('draftWrite', { email, draft: clean })
    }
    void save()
      .then(() => {
        if (n === version.current) label(hasDraft(clean) ? '草稿已保存' : '')
      })
      .catch(() => {
        if (n === version.current) {
          label('保存失败')
          notify('草稿未能保存，请检查存储空间')
        }
      })
  }
  useEffect(() => {
    let active = true
    const load = async () =>
      demo
        ? JSON.parse(localStorage.getItem('demo-draft') || '{}')
        : await native<Draft>('draftRead', { email })
    void load()
      .then((value) => {
        if (active) {
          const d = { ...blank, ...value }
          set(d)
          loaded(true)
          label(hasDraft(d) ? '草稿已恢复' : '')
        }
      })
      .catch(() => {
        if (active) {
          notify('无法读取草稿')
          label('草稿读取失败')
          loaded(true)
        }
      })
    function hide() {
      if (document.hidden) persist()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', persist)
    return () => {
      active = false
      persist()
      window.removeEventListener('pagehide', persist)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [email])
  function edit(next: Draft) {
    draft.attachments?.filter((a) => !next.attachments?.includes(a)).forEach(release)
    version.current++
    latest.current = next
    set(next)
    label('正在保存…')
    clearTimeout(queued.current)
    if (!hasDraft(next) || demo) persist()
    else queued.current = setTimeout(persist, 350)
  }
  return { draft, edit, status, ready, persist }
}

export function Avatar({ m }: { m: Letter }) {
  return m.avatar ? (
    <img className="face" src={m.avatar} alt="" />
  ) : (
    <span className="avatar" data-tone={(m.email.charCodeAt(0) || 0) % 4}>
      {m.name[0] || '邮'}
    </span>
  )
}
export function FileIcon({ name }: { name: string }) {
  const table = /\.(csv|xlsx?)$/i.test(name)
  const img = /\.(jpe?g|png|gif|webp|heic)$/i.test(name)
  const Icon = table ? FileSpreadsheet : img ? FileImage : FileText
  return (
    <span className={'doc ' + (table ? 'table' : img ? 'photo' : /\.pdf$/i.test(name) ? 'pdf' : '')}>
      <Icon />
    </span>
  )
}
export function BodySkeleton({ error, retry }: { error?: string; retry: () => void }) {
  return (
    <div className="body-state" role={error ? 'alert' : 'status'}>
      {error ? (
        <>
          <p>正文没有加载出来</p>
          <small>{error}</small>
          <button onClick={retry}>
            <RotateCcw />
            重新读取
          </button>
        </>
      ) : (
        <>
          <p>
            <i className="loading-dot" aria-hidden="true" />
            正在读取正文…
          </p>
          <span className="sk-line shimmer w96" />
          <span className="sk-line shimmer w88" />
          <span className="sk-line shimmer w94" />
          <span className="sk-line shimmer w62" />
          <span className="sk-line shimmer w90" />
          <span className="sk-line shimmer w48" />
        </>
      )}
    </div>
  )
}

function optionsFor(m: Letter) {
  const text = m.subject + ' ' + m.body?.slice(0, 240)
  if (/会议|参会|邀约|邀请|约见|meeting|schedule/i.test(text))
    return [
      ['确认参加', '谢谢邀请，我会按时参加。'],
      ['另约时间', '这个时间我不太方便，可以另约时间吗？'],
      ['婉拒邀请', '感谢邀请，很遗憾这次无法参加。'],
    ]
  if (/报价|合同|方案|评审|确认|审批/.test(text))
    return [
      ['确认收到', '已收到，谢谢。'],
      ['稍后反馈', '我先核对一下细节，稍后给你反馈。'],
      ['需要补充', '能否再补充一些说明，方便我核对？'],
    ]
  return [
    ['确认收到', '已收到，谢谢。'],
    ['稍后回复', '我先了解一下情况，稍后回复你。'],
    ['表示感谢', '感谢分享，这些信息很有帮助。'],
  ]
}
export function Reader({
  suggestion,
  suggest,
  fromSender,
  isVip,
  toggleVip,
  identity,
  later,
  due,
  blocked,
  m,
  busy,
  close,
  prev,
  next,
  star,
  unread,
  task,
  exists,
  attach,
  compose,
  assistant,
  retry,
  error,
}: {
  suggestion: string
  suggest: (s: string) => void
  fromSender: () => void
  isVip: boolean
  toggleVip: () => void
  m: Letter
  busy: boolean
  close: () => void
  prev?: () => void
  next?: () => void
  star: () => void
  unread: () => void
  task: () => void
  exists: boolean
  attach: (m: Letter, f: FileItem) => void
  compose: (d: Draft) => void
  identity: string
  later: () => void
  due?: number
  blocked: boolean
  assistant: () => void
  retry: () => void
  error?: string
}) {
  const [expanded, expand] = useState(false)
  const date = new Date(m.date)
  const sameYear = date.getFullYear() === new Date().getFullYear()
  const dateText = date.toLocaleDateString(
    'zh-CN',
    sameYear ? { month: 'numeric', day: 'numeric' } : { year: 'numeric', month: 'numeric', day: 'numeric' },
  )
  return (
    <>
      <section
        inert={blocked || !!suggestion}
        className="screen pane reader"
        role="dialog"
        aria-label="邮件详情"
      >
        <header>
          <button aria-label="返回" onClick={close}>
            <ArrowLeft />
          </button>
          <b>邮件详情</b>
          <i />
          <button aria-label="稍后处理" onClick={later}>
            <Clock3 />
          </button>
          <button disabled={!prev} onClick={prev} aria-label="上一封">
            <ChevronLeft />
          </button>
          <button disabled={!next} onClick={next} aria-label="下一封">
            <ChevronRight />
          </button>
          <button aria-label={m.star ? '取消星标' : '设为星标'} onClick={star}>
            <Star className={m.star ? 'gold' : ''} />
          </button>
        </header>
        <div className="scroll content">
          <div className="received-by">
            收至 <span>{identity}</span>
          </div>
          <h2>{m.subject}</h2>
          {!!due && (
            <button className="follow-up" onClick={later}>
              <Clock3 />
              {dueLabel(due)} · 调整跟进
              <ChevronRight />
            </button>
          )}
          <button className="from" onClick={() => expand(!expanded)} aria-expanded={expanded}>
            <Avatar m={m} />
            <span>
              <b>{m.name}</b>
              <small>{m.email}</small>
            </span>
            <time>
              {dateText} {date.toTimeString().slice(0, 5)}
            </time>
          </button>
          {expanded && (
            <div className="extra">
              发件人　{m.email}
              <br />
              回复至　{m.replyTo || m.email}
              <br />
              时间　{date.toLocaleString('zh-CN')}
              {m.email && (
                <div className="sender-tools">
                  <button onClick={fromSender}>查看此人来信</button>
                  <button onClick={toggleVip}>{isVip ? '取消重要联系人' : '设为重要联系人'}</button>
                </div>
              )}
            </div>
          )}
          {m.body !== undefined ? (
            <MailBody key={m.id} m={m} />
          ) : (
            <BodySkeleton error={error} retry={retry} />
          )}
          {m.files.length > 0 && <h4>附件 · {m.files.length}</h4>}
          {m.files.map((f) => (
            <button className="row fileline" key={f.path} onClick={() => attach(m, f)}>
              <FileIcon name={f.name} />
              <span>
                {f.name}
                <small>{sizeLabel(f.size)}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
          {m.body !== undefined && !/no[-_.]?reply|do[-_.]?not[-_.]?reply/i.test(m.replyTo || m.email) && (
            <div className="quick-answers">
              {optionsFor(m).map(([label, text]) => (
                <button disabled={busy} key={label} onClick={() => suggest(text)}>
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        <footer className="reader-tools">
          <button onClick={() => compose(reply(m))} disabled={busy || m.body === undefined}>
            <Reply />
            回复
          </button>
          <button onClick={task} disabled={exists}>
            {exists ? <Check /> : <CircleCheck />}
            {exists ? '已添加' : '待办'}
          </button>
          <button onClick={unread}>
            <MailOpen />
            {m.unread ? '设已读' : '设未读'}
          </button>
          <button className="ask" disabled={busy || m.body === undefined} onClick={assistant}>
            <img src="/xiaoyou.png" alt="" />
            问小邮
          </button>
        </footer>
      </section>
      {suggestion && (
        <WriteAssist
          draft={reply(m)}
          range={[0, 0]}
          original={m.body}
          seed={suggestion}
          close={() => suggest('')}
          apply={(_, value) => {
            suggest('')
            compose(reply(m, value))
          }}
        />
      )}
    </>
  )
}

export function Composer({
  active,
  original,
  writing,
  email,
  draft,
  edit,
  status,
  close,
  send,
  busy,
  notify,
}: {
  email: string
  active: boolean
  original?: string
  writing?: { signature: string; replies: string[] }
  draft: Draft
  edit: (d: Draft) => void
  status: string
  close: () => void
  send: (d: Draft) => void
  busy: boolean
  notify: (s: string) => void
}) {
  const sign = !draft.noSignature
  const signing = (on: boolean) => edit({ ...draft, noSignature: !on })
  const [assist, setAssist] = useState<number[]>()
  const [selected, highlight] = useState(false)
  useEffect(() => {
    const el = body.current
    if (!el) return
    const update = () => highlight(el.selectionStart !== el.selectionEnd)
    el.addEventListener('select', update)
    document.addEventListener('selectionchange', update)
    return () => {
      el.removeEventListener('select', update)
      document.removeEventListener('selectionchange', update)
    }
  }, [])
  function openWriter() {
    setAssist([body.current?.selectionStart || 0, body.current?.selectionEnd || 0])
  }
  const [undo, remember] = useState<{ field: 'subject' | 'body'; before: string; after: string }>()
  const signature = writing?.signature.trim() || ''
  const appendSignature = sign && signature && !draft.body.trimEnd().endsWith(signature)
  const [copies, showCopies] = useState(!!draft.cc || !!draft.bcc)
  const [snippets, showSnippets] = useState(false)
  const body = useRef<HTMLTextAreaElement>(null)
  function append(text: string, signature = false) {
    const index = signature ? draft.body.length : (body.current?.selectionStart ?? draft.body.length)
    const tail = signature ? index : (body.current?.selectionEnd ?? index)
    if (signature && draft.body.trimEnd().endsWith(text)) return notify('已包含当前签名')
    const head = draft.body.slice(0, index) + (index && signature ? '\n\n' : '') + text
    edit({ ...draft, body: head + draft.body.slice(tail) })
    showSnippets(false)
    requestAnimationFrame(() => {
      body.current?.focus()
      body.current?.setSelectionRange(head.length, head.length)
    })
  }
  const [confirm, review] = useState<'delete' | 'send'>()
  const input = useRef<HTMLInputElement>(null)
  const [picking, pick] = useState(false)
  const files = draft.attachments || []
  const missing = files.some((f) => !f.token && !f.source)
  const demo = examples && email === DEMO
  const [replaceAt, replace] = useState(-1)
  const size = files.reduce((n, f) => n + Math.max(0, f.size), 0)
  function add(file: Attachment, index: number) {
    const next = [...files]
    if (index < 0) next.push(file)
    else next[index] = file
    if (next.length > 6 || next.reduce((n, f) => n + Math.max(0, f.size), 0) > 8 * 1024 * 1024) {
      release(file)
      notify('最多 6 个附件，合计不超过 8 MB')
      return
    }
    edit({ ...draft, attachments: next })
  }
  async function choose(index = -1) {
    replace(index)
    if (!window.Onemail) {
      input.current?.click()
      return
    }
    pick(true)
    try {
      const file = await native<Attachment | null>('pick')
      if (file) add(file, index)
    } catch (e) {
      notify((e as Error).message)
    } finally {
      pick(false)
    }
  }
  function submit() {
    if (missing) {
      notify('请重新选择或移除失效的附件')
      return
    }
    const seen = new Set<string>()
    const cleaned = { ...draft }
    for (const field of ['to', 'cc', 'bcc'] as const) {
      const list = (draft[field] || '')
        .split(/[,;，；]/)
        .map((v) => v.trim())
        .filter(Boolean)
      if ((field === 'to' && !list.length) || list.some((v) => !/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(v)))
        return notify('请检查' + { to: '收件人', cc: '抄送', bcc: '密送' }[field] + '邮箱地址')
      for (const address of list) {
        const key = address.toLowerCase()
        if (seen.has(key)) return notify('请移除重复地址 ' + address)
        seen.add(key)
      }
      cleaned[field] = list.join(', ')
    }
    if (!draft.subject.trim() || !draft.body.trim()) return notify('主题和正文不能为空')
    edit(cleaned)
    review('send')
  }
  function exit() {
    if (assist) setAssist(undefined)
    else if (snippets) showSnippets(false)
    else if (confirm) review(undefined)
    else if (!busy) close()
  }
  useEffect(() => {
    if (!active) return
    window.mobileBack = () => {
      exit()
      return true
    }
  })
  return (
    <>
      <section inert={!!assist} className="screen pane composer" role="dialog" aria-label="写邮件">
        <header>
          <button aria-label="返回" disabled={busy} onClick={exit}>
            <ArrowLeft />
          </button>
          <b>写邮件</b>
          <small>{status}</small>
          <i />
          <button className="send" disabled={busy || picking} onClick={submit}>
            <Send />
            {busy ? '提交中' : demo ? '模拟发送' : '发送'}
          </button>
        </header>
        <div className="scroll content">
          <div className="address">
            <span>发件人</span>
            <small>{demo ? '体验账号 · 不会实际投递' : email}</small>
          </div>
          <div className="address">
            <span>收件人</span>
            <input
              inputMode="email"
              placeholder="收件人"
              autoComplete="off"
              disabled={busy}
              value={draft.to}
              onChange={(e) => edit({ ...draft, to: e.target.value })}
            />
            <button className="copies" disabled={busy} onClick={() => showCopies(!copies)}>
              {copies ? '收起' : draft.cc || draft.bcc ? '已添加抄密送' : '抄送 / 密送'}
            </button>
          </div>
          {copies &&
            (['cc', 'bcc'] as const).map((key) => (
              <label className="address" key={key}>
                <span>{key === 'cc' ? '抄送' : '密送'}</span>
                <input
                  inputMode="email"
                  autoComplete="off"
                  disabled={busy}
                  placeholder={key === 'cc' ? '抄送地址' : '密送地址'}
                  value={draft[key] || ''}
                  onChange={(e) => edit({ ...draft, [key]: e.target.value })}
                />
              </label>
            ))}
          <input
            className="subject"
            placeholder="主题"
            disabled={busy}
            value={draft.subject}
            onChange={(e) => edit({ ...draft, subject: e.target.value })}
          />
          <div className="draft-tools">
            {selected && (
              <button disabled={busy} onPointerDown={(e) => e.preventDefault()} onClick={openWriter}>
                改写选段
              </button>
            )}
            {undo && draft[undo.field] === undo.after ? (
              <button
                disabled={busy}
                onClick={() => {
                  edit({ ...draft, [undo.field]: undo.before })
                  remember(undefined)
                }}
              >
                撤销采用
              </button>
            ) : (
              <small>{draft.body.length ? draft.body.length + ' 字' : '可选中段落单独修改'}</small>
            )}
          </div>
          <textarea
            disabled={busy}
            ref={body}
            onSelect={(e) => highlight(e.currentTarget.selectionStart !== e.currentTarget.selectionEnd)}
            placeholder="写下正文…"
            value={draft.body}
            onChange={(e) => edit({ ...draft, body: e.target.value })}
          />
          {appendSignature && (
            <div className="signature-preview">
              <button onClick={() => signing(false)} disabled={busy}>
                本次不附签名
              </button>
              {signature}
            </div>
          )}
          {files.map((f, i) => (
            <div className="row fileline" key={i}>
              <FileIcon name={f.name} />
              <span>
                {f.name}
                <small>{sizeLabel(f.size)}</small>
              </span>
              {!f.token && !f.source && (
                <button disabled={busy || picking} className="blue" onClick={() => choose(i)}>
                  重新选择
                </button>
              )}
              <button
                aria-label="移除附件"
                disabled={busy || picking}
                onClick={() => edit({ ...draft, attachments: files.filter((_, j) => j !== i) })}
              >
                <X />
              </button>
            </div>
          ))}
          {!!files.length && (
            <p>
              已添加 {files.length} 个附件 · {sizeLabel(size)} / 8 MB
            </p>
          )}
          {missing && <p>附件需重新授权，请重新选择或移除后再发送。</p>}
        </div>
        <footer className="composer-actions">
          <button disabled={busy || picking} onPointerDown={(e) => e.preventDefault()} onClick={openWriter}>
            <img src="/xiaoyou.png" width="23" height="23" alt="" />
            小邮帮写
          </button>
          <input
            hidden
            ref={input}
            type="file"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) add({ token: 'demo', name: f.name, size: f.size }, replaceAt)
              e.target.value = ''
            }}
          />
          <button disabled={busy || picking} onClick={() => choose()}>
            <Paperclip />
            添加附件
          </button>
          <button disabled={busy || !writing} onClick={() => showSnippets(true)}>
            <MessagesSquare />
            常用回复
          </button>
          <button
            disabled={busy || !writing}
            onClick={() =>
              writing?.signature
                ? !sign
                  ? signing(true)
                  : append(writing.signature, true)
                : notify('请先在「我」中设置签名')
            }
          >
            <Feather />
            签名
          </button>
          <i />
          <button aria-label="丢弃草稿" disabled={busy} onClick={() => review('delete')}>
            <Trash2 />
          </button>
        </footer>
        {snippets && (
          <Snippets
            list={writing?.replies || []}
            insert={(s) => append(s)}
            close={() => showSnippets(false)}
          />
        )}
        {confirm && (
          <div className="scrim" onClick={() => review(undefined)}>
            <section className="sheet" role="alertdialog" onClick={(e) => e.stopPropagation()}>
              <h2>
                {confirm === 'delete' ? '丢弃这份草稿？' : demo ? '模拟发送 · 不会实际投递' : '确认发送邮件'}
              </h2>
              {confirm === 'delete' ? (
                <p>正文和附件选择将从本机移除。</p>
              ) : (
                <div className="delivery">
                  <p>发件人　{demo ? '体验账号' : email}</p>
                  <p>收件人　{draft.to}</p>
                  {draft.cc && <p>抄送　{draft.cc}</p>}
                  {draft.bcc && <p>密送　{draft.bcc}</p>}
                </div>
              )}
              {confirm === 'send' && (
                <>
                  <b>{draft.subject}</b>
                  {!files.length &&
                    /见附件|随信附|附上了|详见附|请查收附件|please find attached|see attached|I.ve attached/i.test(
                      draft.body,
                    ) && (
                      <div className="delivery-risk">
                        正文提到了附件，但还没有添加文件。
                        <button
                          onClick={() => {
                            review(undefined)
                            void choose()
                          }}
                        >
                          补充附件
                        </button>
                      </div>
                    )}
                  {/待补充|待填写|\[姓名\]|XXX|\{姓名\}/i.test(draft.body) && (
                    <p className="delivery-risk">正文可能还有占位文字，请核对。</p>
                  )}
                  <details className="delivery-text">
                    <summary>核对正文 · {draft.body.length} 字</summary>
                    <p>{draft.body}</p>
                  </details>
                  {appendSignature && <p>自动签名　{signature}</p>}
                  {files.map((f, i) => (
                    <p key={i}>
                      {f.name} · {sizeLabel(f.size)}
                    </p>
                  ))}
                </>
              )}
              <button
                className="primary"
                onClick={() => {
                  review(undefined)
                  if (confirm === 'delete') {
                    edit(blank)
                    close()
                  } else
                    send(
                      appendSignature ? { ...draft, body: draft.body.trimEnd() + '\n\n' + signature } : draft,
                    )
                }}
              >
                {confirm === 'delete' ? '确认丢弃' : demo ? '确认模拟发送' : '确认发送'}
              </button>
              <button className="cancel" onClick={() => review(undefined)}>
                继续编辑
              </button>
            </section>
          </div>
        )}
      </section>
      {assist && (
        <WriteAssist
          draft={draft}
          original={original}
          range={assist}
          close={() => setAssist(undefined)}
          apply={(field, value) => {
            highlight(false)
            remember({ field, before: draft[field], after: value })
            edit({ ...draft, [field]: value })
            setAssist(undefined)
          }}
        />
      )}
    </>
  )
}
