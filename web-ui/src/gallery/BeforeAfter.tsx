import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useI18n } from '../i18n/useI18n'
import { Button } from '../ui'
import { fallbackSrc, srcSet, type Pair, type Shot } from './photos'

/** The card spans the content width (16 px sides): the size the phone should fetch. */
const CARD_SIZES = '(min-width: 400px) 368px, calc(100vw - 32px)'
const KEY_STEP: Record<string, number> = {
  ArrowLeft: -5,
  ArrowDown: -5,
  ArrowRight: 5,
  ArrowUp: 5,
  PageDown: -10,
  PageUp: 10,
}
/** A finger must move this far sideways (and more sideways than up/down) before it drags the handle. */
const TOUCH_SLOP = 8
function clamp(v: number) {
  return Math.min(100, Math.max(0, v))
}

type Side = 'before' | 'after'
interface Press {
  id: number
  x: number
  y: number
  touch: boolean
  dragging: boolean
  /** the card's left edge and width, read once per press (no layout read on every move) */
  left: number
  width: number
  /** where on the grip she pressed, kept so the handle does not jump under her finger */
  offset: number
}

/**
 * Before/after comparison (CX-006 AC-1). The "after" photo fills the card; the "before" lies on top, clipped to the
 * left of the handle. A mouse or pen press moves the handle there at once and drags it; a finger drags only once it
 * moves sideways, so scrolling the page past the card never moves the handle (a plain tap still moves it). While
 * dragging the handle stays exactly under the finger (no transition). The grip is a WAI-ARIA slider: arrows ±5,
 * Page Up/Down ±10, Home/End.
 */
export function BeforeAfter({ pair }: { pair: Pair }) {
  const { t, fmt } = useI18n()
  const [pos, setPos] = useState(50)
  const [loaded, setLoaded] = useState<ReadonlySet<Side>>(new Set())
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const area = useRef<HTMLDivElement>(null)
  const grip = useRef<HTMLDivElement>(null)
  const press = useRef<Press | null>(null)

  const at = (p: Press, clientX: number) =>
    p.width > 0 ? clamp(((clientX - p.left) / p.width) * 100 + p.offset) : 50
  const startDrag = (e: PointerEvent<HTMLDivElement>, p: Press) => {
    p.dragging = true
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // not supported (test DOM)
    }
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return
    const r = e.currentTarget.getBoundingClientRect()
    const onGrip = e.target instanceof Node && grip.current?.contains(e.target) === true
    const p: Press = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      touch: e.pointerType === 'touch',
      dragging: false,
      left: r.left,
      width: r.width,
      offset: 0,
    }
    if (onGrip && r.width > 0) p.offset = pos - ((e.clientX - r.left) / r.width) * 100
    press.current = p
    if (!p.touch) {
      startDrag(e, p)
      setPos(at(p, e.clientX))
    }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    if (!p.dragging) {
      const dx = Math.abs(e.clientX - p.x)
      const dy = Math.abs(e.clientY - p.y)
      if (dy > TOUCH_SLOP && dy >= dx) {
        press.current = null // she is scrolling the page
        return
      }
      if (dx <= TOUCH_SLOP) return
      startDrag(e, p)
    }
    setPos(at(p, e.clientX))
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) return
    press.current = null
    if (!p.dragging) setPos(at(p, e.clientX)) // a tap
  }
  const onPointerGone = (e: PointerEvent<HTMLDivElement>) => {
    if (press.current?.id === e.pointerId) press.current = null
  }
  // A touch press starts captured by the photo under the finger; its lostpointercapture bubbles up here when the card
  // takes the pointer. Only the card itself losing the pointer ends the drag.
  const onLostCapture = (e: PointerEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) onPointerGone(e)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const next =
      e.key === 'Home' ? 0 : e.key === 'End' ? 100 : e.key in KEY_STEP ? pos + KEY_STEP[e.key] : null
    if (next === null) return
    e.preventDefault()
    setPos(clamp(Math.round(next)))
  }

  const value = Math.round(pos)
  const ready = loaded.size === 2
  const preview = (shot: Shot) =>
    ready ? null : (
      <div
        aria-hidden="true"
        className="absolute inset-0 scale-110 bg-cover bg-center blur-md"
        style={{ backgroundImage: `url("${shot.preview}")` }}
      />
    )
  const picture = (shot: Shot, side: Side) => (
    <img
      key={`${side}-${String(attempt)}`}
      src={fallbackSrc(shot, 720)}
      srcSet={srcSet(shot)}
      sizes={CARD_SIZES}
      width={pair.width}
      height={pair.height}
      alt={t(side === 'before' ? 'gallery.pair.beforeAlt' : 'gallery.pair.afterAlt', { alt: pair.alt })}
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={() => {
        setLoaded((s) => new Set(s).add(side))
      }}
      onError={() => {
        setFailed(true)
      }}
      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-[var(--motion)] ${
        ready ? 'opacity-100' : 'opacity-0'
      }`}
    />
  )

  return (
    <figure className="flex flex-col gap-2">
      <div
        ref={area}
        data-testid="compare-area"
        className="relative touch-pan-y overflow-hidden rounded-card bg-surface-2 select-none"
        style={{ aspectRatio: `${String(pair.width)} / ${String(pair.height)}` }}
        onPointerDown={failed ? undefined : onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerGone}
        onLostPointerCapture={onLostCapture}
      >
        {preview(pair.after)}
        {failed ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface-2 p-2 text-center">
            <p className="text-small text-muted">{t('gallery.loadFailed')}</p>
            <Button
              variant="secondary"
              onClick={() => {
                setFailed(false)
                setLoaded(new Set())
                setAttempt((a) => a + 1)
              }}
            >
              {t('common.retry')}
            </Button>
          </div>
        ) : (
          <>
            {picture(pair.after, 'after')}
            <div
              data-testid="before-layer"
              className="absolute inset-0"
              style={{ clipPath: `inset(0 ${String(100 - pos)}% 0 0)` }}
            >
              {preview(pair.before)}
              {picture(pair.before, 'before')}
            </div>
            <span
              aria-hidden="true"
              className="absolute top-2 left-2 rounded-round bg-surface px-2 text-caption text-ink"
            >
              {t('gallery.pair.before')}
            </span>
            <span
              aria-hidden="true"
              className="absolute top-2 right-2 rounded-round bg-surface px-2 text-caption text-ink"
            >
              {t('gallery.pair.after')}
            </span>
            {/* the line marks the exact edge; the grip follows it but stays inside the card (and its focus ring
                with it), so at the ends it is never cut in half */}
            <div
              data-testid="handle"
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-1 -translate-x-1/2 bg-surface shadow-card"
              style={{ left: `${String(pos)}%` }}
            />
            <div
              ref={grip}
              data-testid="grip"
              role="slider"
              tabIndex={0}
              aria-label={t('gallery.pair.sliderLabel', { alt: pair.alt })}
              aria-orientation="horizontal"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={value}
              aria-valuetext={t('gallery.pair.valueText', { value: fmt.number(value) })}
              onKeyDown={onKeyDown}
              className="absolute top-1/2 flex size-tap -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-round border border-line bg-surface text-ink shadow-card"
              style={{
                left: `clamp(calc(var(--tap) / 2 + var(--space-2)), ${String(pos)}%, calc(100% - var(--tap) / 2 - var(--space-2)))`,
              }}
            >
              <span aria-hidden="true">‹ ›</span>
            </div>
          </>
        )}
      </div>
      <figcaption className="text-small text-muted">{pair.alt}</figcaption>
    </figure>
  )
}
