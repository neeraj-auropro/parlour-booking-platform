import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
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
const clamp = (v: number) => Math.min(100, Math.max(0, v))

/**
 * Before/after comparison (CX-006 AC-1). The "after" photo fills the card; the "before" lies on top, clipped to the
 * left of the handle. Pressing anywhere on the photo brings the handle there and it follows the finger exactly (no
 * transition, so it never lags); vertical moves still scroll the page. The handle is a WAI-ARIA slider: arrows ±5,
 * Page Up/Down ±10, Home/End.
 */
export function BeforeAfter({ pair }: { pair: Pair }) {
  const [pos, setPos] = useState(50)
  const [loaded, setLoaded] = useState(0)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const area = useRef<HTMLDivElement>(null)
  const drag = useRef<number | null>(null)

  const at = (clientX: number) => {
    const r = area.current?.getBoundingClientRect()
    return r && r.width > 0 ? clamp(((clientX - r.left) / r.width) * 100) : 50
  }
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return
    drag.current = e.pointerId
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // not supported (test DOM)
    }
    setPos(at(e.clientX))
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current === e.pointerId) setPos(at(e.clientX))
  }
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current === e.pointerId) drag.current = null
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const next =
      e.key === 'Home' ? 0 : e.key === 'End' ? 100 : e.key in KEY_STEP ? pos + KEY_STEP[e.key] : null
    if (next === null) return
    e.preventDefault()
    setPos(clamp(Math.round(next)))
  }

  const value = Math.round(pos)
  const shown = loaded >= 2 ? 'opacity-100' : 'opacity-0'
  const picture = (shot: Shot, side: 'before' | 'after') => (
    <img
      key={`${side}-${String(attempt)}`}
      src={fallbackSrc(shot, 720)}
      srcSet={srcSet(shot)}
      sizes={CARD_SIZES}
      width={pair.width}
      height={pair.height}
      alt={`${pair.alt}, ${side}`}
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={() => {
        setLoaded((n) => n + 1)
      }}
      onError={() => {
        setFailed(true)
      }}
      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-[var(--motion)] ${shown}`}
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
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 scale-110 bg-cover bg-center blur-md"
          style={{ backgroundImage: `url("${pair.after.preview}")` }}
        />
        {failed ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface-2 p-2 text-center">
            <p className="text-small text-muted">Couldn&apos;t load</p>
            <Button
              variant="secondary"
              onClick={() => {
                setFailed(false)
                setLoaded(0)
                setAttempt((a) => a + 1)
              }}
            >
              Try again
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
              <div
                aria-hidden="true"
                className="absolute inset-0 scale-110 bg-cover bg-center blur-md"
                style={{ backgroundImage: `url("${pair.before.preview}")` }}
              />
              {picture(pair.before, 'before')}
            </div>
            <span
              aria-hidden="true"
              className="absolute top-2 left-2 rounded-round bg-surface px-2 text-caption text-ink"
            >
              Before
            </span>
            <span
              aria-hidden="true"
              className="absolute top-2 right-2 rounded-round bg-surface px-2 text-caption text-ink"
            >
              After
            </span>
            <div
              data-testid="handle"
              className="pointer-events-none absolute inset-y-0 w-0"
              style={{ left: `${String(pos)}%` }}
            >
              <div aria-hidden="true" className="absolute inset-y-0 -left-px w-1 bg-surface shadow-card" />
              <div
                role="slider"
                tabIndex={0}
                aria-label={`Before and after: ${pair.alt}`}
                aria-orientation="horizontal"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={value}
                aria-valuetext={`${String(value)}% before`}
                onKeyDown={onKeyDown}
                className="pointer-events-auto absolute top-1/2 flex size-tap -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-round border border-line bg-surface text-ink shadow-card"
              >
                <span aria-hidden="true">‹ ›</span>
              </div>
            </div>
          </>
        )}
      </div>
      <figcaption className="text-small text-muted">{pair.alt}</figcaption>
    </figure>
  )
}
