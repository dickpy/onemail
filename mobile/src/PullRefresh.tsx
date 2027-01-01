import { useRef, useState, type TouchEvent } from 'react'
import { RefreshCw } from 'lucide-react'

// Observe vertical pulls without capturing the pointer used by mail swipes and the assistant.
export function usePullRefresh(enabled: boolean, refresh: () => Promise<void>) {
  const origin = useRef<{ x: number; y: number; distance: number } | null>(null)
  const [pull, set] = useState(0)
  const [pending, wait] = useState(false)
  const threshold = 86
  function clear() {
    origin.current = null
    set(0)
  }
  function onTouchStart(e: TouchEvent<HTMLDivElement>) {
    clear()
    if (
      !enabled ||
      pending ||
      e.touches.length !== 1 ||
      e.currentTarget.scrollTop > 0 ||
      (e.target as HTMLElement).closest('input,textarea,.file-people')
    )
      return
    origin.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, distance: 0 }
  }
  function onTouchMove(e: TouchEvent<HTMLDivElement>) {
    const p = origin.current
    if (!p) return
    if (!enabled || e.touches.length !== 1 || e.currentTarget.scrollTop > 0) return clear()
    const dy = e.touches[0].clientY - p.y,
      dx = Math.abs(e.touches[0].clientX - p.x)
    if (Math.max(Math.abs(dy), dx) < 9) {
      p.distance = 0
      set(0)
      return
    }
    if (dy < dx * 1.6) return clear()
    p.distance = Math.min(125, dy)
    set(p.distance)
  }
  function onTouchEnd() {
    const d = origin.current?.distance || 0
    clear()
    if (!enabled || pending || d < threshold) return
    wait(true)
    void refresh().finally(() => wait(false))
  }
  return {
    handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: clear },
    hint: (pending || pull > 16) && (
      <div
        role="status"
        className="pull-hint"
        style={{ transform: 'translate(-50%,' + (pending ? 10 : Math.round(pull * 0.35)) + 'px)' }}
      >
        <RefreshCw className={pending ? 'spin' : ''} style={{ transform: 'rotate(' + pull * 3 + 'deg)' }} />
        {pending ? '正在刷新…' : pull >= threshold ? '松开刷新' : '下拉刷新'}
      </div>
    ),
  }
}
