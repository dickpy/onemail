import { useEffect, useRef, useState, type UIEvent } from 'react'
import { ArrowUpToLine, SlidersHorizontal, SquarePen, FilePenLine } from 'lucide-react'
import './floating.css'

// Integrate small deltas in one direction. Overscroll, a shaky thumb and list resizing
// should not keep flipping between the navigation and the mail controls.
export function useMailScroll(enabled: boolean) {
  const [folded, fold] = useState(false)
  const track = useRef({ last: 0, travel: 0 })
  const origin = useRef(0)
  function reset(y = 0) {
    track.current = { last: y, travel: 0 }
    fold(false)
  }
  useEffect(() => {
    if (!enabled) reset()
  }, [enabled])
  function onScroll(event: UIEvent<HTMLDivElement>) {
    if (!enabled) return
    const el = event.currentTarget
    const max = Math.max(0, el.scrollHeight - el.clientHeight)
    const y = Math.max(0, Math.min(max, el.scrollTop))
    const t = track.current
    const dy = y - t.last
    t.last = y
    if (y < 36 || max < 100) {
      reset(y)
      return
    }
    if (!dy) return
    t.travel = (dy * t.travel < 0 ? 0 : t.travel) + dy
    if (y >= 92 && t.travel >= 36) {
      fold(true)
      t.travel = 0
    } else if (t.travel <= -26) reset(y)
  }
  return { folded: enabled && folded, reset, onScroll, origin }
}

export function FloatingMail({
  folded,
  filter,
  quick,
  advanced,
  compose,
  draft,
  ready,
  top,
  hidden,
}: {
  folded: boolean
  filter: number
  quick: (i: number) => void
  advanced: () => void
  compose: () => void
  draft: boolean
  ready: boolean
  top: () => void
  hidden: boolean
}) {
  return (
    <div className="mail-float" data-folded={folded} data-hidden={hidden} inert={hidden}>
      <div className="mail-quick" inert={!folded} aria-hidden={!folded}>
        <button className="float-top" aria-label="回到顶部" onClick={top}>
          <ArrowUpToLine />
        </button>
        <div className="float-filters" role="group" aria-label="快捷筛选">
          {['未读', '星标', '附件'].map((label, i) => (
            <button
              key={label}
              aria-label={'快捷筛选' + label}
              aria-pressed={filter === i + 1}
              onClick={() => quick(filter === i + 1 ? 0 : i + 1)}
            >
              {label}
            </button>
          ))}
          <button aria-label="更多筛选" aria-pressed={filter === -1} onClick={advanced}>
            <SlidersHorizontal />
          </button>
        </div>
      </div>
      <button
        className="compose-fab"
        aria-label="写邮件"
        title={draft ? '继续草稿' : '写邮件'}
        onClick={compose}
        disabled={!ready}
      >
        {draft ? <FilePenLine /> : <SquarePen />}
      </button>
    </div>
  )
}
