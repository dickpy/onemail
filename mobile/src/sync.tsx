import { useEffect, useRef } from 'react'
import { native, local, type Letter } from './data'
export type Page = { list: Letter[]; cursor: string; count?: number }
export const daysKey = 'mail-window'
export function windowDays() {
  return local<number>(daysKey, 60)
}
export async function page(op: 'sync' | 'overview' | 'folderList', params: object) {
  const result = await native<Letter[] | Page>(op, { days: windowDays(), limit: 40, ...params })
  return Array.isArray(result) ? { list: result, cursor: '', count: result.length } : result
}
export function merge(first: Letter[], last: Letter[]) {
  const ids = new Set<string>()
  return [...first, ...last].filter((m) => {
    if (ids.has(m.id)) return false
    ids.add(m.id)
    return true
  })
}
export function NextPage({
  load,
  paused,
  label = '加载更早邮件',
}: {
  load: () => void
  paused: boolean
  label?: string
}) {
  const node = useRef<HTMLButtonElement>(null)
  const latest = useRef(load)
  latest.current = load
  useEffect(() => {
    const target = node.current
    if (paused || !target || !window.IntersectionObserver) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect()
          latest.current()
        }
      },
      { root: target.closest('.scroll'), rootMargin: '0px 0px 300px' },
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [paused])
  return (
    <button className="load" ref={node} disabled={paused} onClick={load}>
      {label}
    </button>
  )
}
type Body = Pick<Letter, 'body' | 'html' | 'files' | 'thread' | 'replyTo' | 'inline' | 'incomplete'>
// An account-scoped, memory-only cache. Background reads never modify flags.
const cache = new Map<string, Body>()
const inFlight = new Map<string, Promise<Body>>()
const key = (email: string, id: string) => email + '|' + id
const epochs = new Map<string, number>()
const BODY_LIMIT = 32
const BODY_BYTES = 24 * 1024 * 1024
let cacheBytes = 0
function weight(value: Body) {
  let n = 4096 + (value.body?.length || 0) + (value.html?.length || 0)
  if (value.inline) for (const [id, src] of Object.entries(value.inline)) n += id.length + (src?.length || 0)
  return n * 2
}
function drop(k: string) {
  const value = cache.get(k)
  if (!value) return
  cacheBytes -= weight(value)
  cache.delete(k)
}
function put(k: string, value: Body) {
  drop(k)
  cache.set(k, value)
  cacheBytes += weight(value)
  while (cache.size > BODY_LIMIT || (cacheBytes > BODY_BYTES && cache.size > 1)) drop(cache.keys().next().value!)
}
export function forgetBodies(email: string) {
  epochs.set(email, (epochs.get(email) || 0) + 1)
  for (const k of [...cache.keys()]) if (k.startsWith(email + '|')) drop(k)
  for (const k of [...inFlight.keys()]) if (k.startsWith(email + '|')) inFlight.delete(k)
}
export function cached(email: string, m: Letter) {
  return cache.get(key(email, m.id))
}
export async function readBody(email: string, m: Letter) {
  const k = key(email, m.id)
  const hit = cache.get(k) || inFlight.get(k)
  if (hit) return hit
  const epoch = epochs.get(email)
  const request = native<Body>('read', { email, id: m.id })
    .then((v) => {
      if (epochs.get(email) === epoch) put(k, v)
      return v
    })
    .finally(() => inFlight.delete(k))
  inFlight.set(k, request)
  return request
}
const warming = new Set<string>()
export async function warm(email: string, list: Letter[]) {
  if (warming.has(email)) return
  const ids = list
    .filter((m) => m.body === undefined && !cached(email, m) && !inFlight.has(key(email, m.id)))
    .slice(0, 5)
    .map((m) => m.id)
  if (!ids.length) return
  const epoch = epochs.get(email)
  try {
    warming.add(email)
    const batch = await native<Record<string, Body>>('prefetch', { email, ids })
    if (epochs.get(email) !== epoch) return
    for (const id of ids) if (batch?.[id] && !cache.has(key(email, id))) put(key(email, id), batch[id])
  } catch {
    /* Reading on tap is always available. */
  } finally {
    warming.delete(email)
  }
}
export function SyncPreferences({
  days,
  change,
  images,
  toggle,
}: {
  days: number
  change: (n: number) => void
  images: boolean
  toggle: (v: boolean) => void
}) {
  return (
    <div className="mail-settings">
      <h3>同步与阅读</h3>
      <label>
        同步时间范围
        <select aria-label="同步时间范围" value={days} onChange={(e) => change(Number(e.target.value))}>
          {[7, 14, 30, 60, 90, 180, 365, 0].map((n) => (
            <option key={n} value={n}>
              {n ? '最近 ' + n + ' 天' : '全部历史'}
            </option>
          ))}
        </select>
      </label>
      <p>所有邮箱按此范围分批加载。不会删除服务器上的邮件。</p>
      <label>
        自动显示远程图片
        <input type="checkbox" role="switch" checked={images} onChange={(e) => toggle(e.target.checked)} />
      </label>
      <p>仅在打开正文时加载 HTTPS 图片。发件人可能据此得知你已读信。</p>
    </div>
  )
}
