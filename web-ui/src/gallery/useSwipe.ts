import { useRef, useState, type PointerEvent } from 'react'

/** At least this far, or this share of the width, whichever is more, to move to the next photo. */
const MIN_DISTANCE = 48
const SHARE = 0.15
/** A quick flick also counts: at least this far and this fast (px per ms). */
const FLICK_DISTANCE = 30
const FLICK_SPEED = 0.5

/**
 * Horizontal swipe with pointer events (finger, pen or mouse). The element should have `touch-action: pan-y`, so the
 * browser leaves sideways moves to us. `dx` follows the finger while dragging (with resistance past the first or last
 * photo); on release it moves one step if the drag was far or fast enough (CX-005 AC-1).
 */
export function useSwipe(step: (by: 1 | -1) => void, canPrev: boolean, canNext: boolean) {
  const start = useRef<{ id: number; x: number; t: number } | null>(null)
  const [dx, setDx] = useState(0)
  const [dragging, setDragging] = useState(false)

  const blocked = (d: number) => (d > 0 && !canPrev) || (d < 0 && !canNext)

  const finish = (e: PointerEvent<HTMLElement>, cancelled: boolean) => {
    const s = start.current
    if (!s || e.pointerId !== s.id) return
    start.current = null
    setDragging(false)
    setDx(0)
    if (cancelled) return
    const d = e.clientX - s.x
    const far = Math.abs(d) > Math.max(MIN_DISTANCE, e.currentTarget.clientWidth * SHARE)
    const flick = Math.abs(d) > FLICK_DISTANCE && Math.abs(d) / Math.max(1, e.timeStamp - s.t) > FLICK_SPEED
    if ((far || flick) && !blocked(d)) step(d < 0 ? 1 : -1)
  }

  return {
    dx,
    dragging,
    handlers: {
      onPointerDown(e: PointerEvent<HTMLElement>) {
        if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return
        start.current = { id: e.pointerId, x: e.clientX, t: e.timeStamp }
        setDragging(true)
        // Capture keeps the moves coming if the finger leaves the area, but a captured pointer's click goes to the
        // capturing element: never capture a press that starts on a button (‹ ›), or its tap would be lost.
        if (e.target instanceof Element && e.target.closest('button')) return
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          // not supported (test DOM): moves still arrive while the pointer stays on the element
        }
      },
      onPointerMove(e: PointerEvent<HTMLElement>) {
        const s = start.current
        if (!s || e.pointerId !== s.id) return
        const d = e.clientX - s.x
        setDx(blocked(d) ? d / 4 : d)
      },
      onPointerUp(e: PointerEvent<HTMLElement>) {
        finish(e, false)
      },
      onPointerCancel(e: PointerEvent<HTMLElement>) {
        finish(e, true)
      },
    },
  }
}
