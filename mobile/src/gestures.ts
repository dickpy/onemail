import { useRef, useState, useEffect, type PointerEvent, type MouseEvent, type UIEvent } from 'react'

type Track = {
  pointer: number
  x: number
  y: number
  start: number
  row: HTMLElement | null
  slider: HTMLElement | null
  width: number
  expanded: boolean
  fromRail: boolean
  axis?: 'row' | 'page'
  hold?: number
}

// Choose one owner for each drag. Native scrolling and zooming keep vertical and multi-touch input.
export function useGestures(
  ai: boolean,
  switchPage: (ai: boolean) => void,
  multi: boolean,
  select: (id: string) => void,
) {
  const [revealed, reveal] = useState('')
  const active = useRef<Track | null>(null)
  const swallow = useRef(false)
  function reset() {
    const t = active.current
    if (!t) return
    clearTimeout(t.hold)
    if (t.axis === 'page' && t.slider) {
      t.slider.style.removeProperty('transform')
      t.slider.style.removeProperty('transition')
    }
    if (t.row) {
      t.row.removeAttribute('data-drag')
      t.row.style.removeProperty('--offset')
    }
    active.current = null
  }
  useEffect(() => {
    const clear = () => {
      reset()
      reveal('')
    }
    window.addEventListener('blur', clear)
    window.addEventListener('resize', clear)
    return () => {
      reset()
      window.removeEventListener('blur', clear)
      window.removeEventListener('resize', clear)
    }
  }, [])
  function onPointerDown(e: PointerEvent) {
    reset()
    if (!e.isPrimary || e.button !== 0) return
    swallow.current = false
    const target = e.target as HTMLElement
    const row = target.closest<HTMLElement>('[data-swipe]')
    const expanded = !!row && row.dataset.swipe === revealed
    if (revealed && !expanded) {
      reveal('')
      if (row) swallow.current = true
    }
    if (target.closest('input,textarea,select,pre') || multi) return
    const slider = target.closest<HTMLElement>('.slider')
    if (!slider && !row) return
    const t: Track = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      start: e.timeStamp,
      row,
      slider,
      expanded,
      fromRail: !!target.closest('.action-rail'),
      width: row?.querySelector<HTMLElement>('.action-rail')?.offsetWidth || 0,
    }
    active.current = t
    if (!expanded && row?.dataset.letter && target.closest('.letter-body')) {
      t.hold = window.setTimeout(() => {
        if (active.current !== t) return
        swallow.current = true
        select(row.dataset.letter!)
        reset()
      }, 490)
    }
  }
  function onPointerMove(e: PointerEvent) {
    const t = active.current
    if (!t || t.pointer !== e.pointerId) return
    const dx = e.clientX - t.x,
      dy = e.clientY - t.y
    if (!t.axis) {
      if (Math.hypot(dx, dy) < 9) return
      clearTimeout(t.hold)
      if (Math.abs(dx) < Math.abs(dy) * 1.45) {
        reset()
        return
      }
      if (t.row && (dx < 0 || t.expanded)) t.axis = 'row'
      else if (t.slider && (ai ? dx < 0 : dx > 0)) t.axis = 'page'
      else {
        reset()
        return
      }
      swallow.current = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    if (t.axis === 'row' && t.row) {
      t.row.dataset.drag = 'true'
      const offset = Math.min(0, dx - (t.expanded ? t.width : 0))
      t.row.style.setProperty('--offset', Math.max(-t.width, offset) + 'px')
    } else if (t.slider) {
      const w = t.slider.clientWidth
      t.slider.style.transition = 'none'
      t.slider.style.transform = 'translateX(' + Math.min(0, Math.max(-w, dx - (ai ? 0 : w))) + 'px)'
    }
  }
  function onPointerUp(e: PointerEvent) {
    const t = active.current
    if (!t || t.pointer !== e.pointerId) return
    const dx = e.clientX - t.x
    reset()
    if (t.axis === 'row' && t.row) {
      const threshold = Math.abs(dx) / Math.max(1, e.timeStamp - t.start) > 0.55 ? 26 : t.width * 0.36
      const shouldOpen = t.expanded ? dx < threshold : dx < -threshold
      reveal(shouldOpen ? t.row.dataset.swipe! : '')
    } else if (t.axis === 'page' && t.slider && (ai ? -dx : dx) > t.slider.clientWidth * 0.19) switchPage(!ai)
    else if (t.expanded && !t.fromRail) {
      swallow.current = true
      reveal('')
    }
  }
  function onClickCapture(e: MouseEvent) {
    if (swallow.current && e.detail !== 0) {
      swallow.current = false
      e.stopPropagation()
      e.preventDefault()
    }
  }
  function onScrollCapture(e: UIEvent) {
    if (!(e.target as HTMLElement).classList.contains('scroll')) return
    if (revealed) reveal('')
    if (!active.current?.axis) reset()
  }
  return {
    revealed,
    reveal,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: reset,
      onClickCapture,
      onScrollCapture,
    },
  }
}
