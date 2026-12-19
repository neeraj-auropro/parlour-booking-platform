import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { trapTab, useModal } from '../ui'
import { BASE_CONTROL } from '../ui/Button'
import { fallbackSrc, srcSet, type Photo } from './photos'
import { useSwipe } from './useSwipe'

const ROUND = `${BASE_CONTROL} px-0 bg-surface text-ink border-line shadow-card`

/**
 * Full-screen photo (CX-005 AC-1): fills the screen, swipe left or right (or arrow keys, or ‹ ›) to move, stops at the
 * first and last photo; Escape or × closes (the gallery then focuses the photo she was on). The neighbours are mounted too, so
 * they are already loading when she swipes, and the same image elements slide into place.
 */
export function PhotoViewer({
  photos,
  index,
  onIndex,
  onClose,
}: {
  photos: Photo[]
  index: number
  onIndex: (i: number) => void
  onClose: () => void
}) {
  const panel = useRef<HTMLDivElement>(null)
  const [host] = useState(() => document.createElement('div'))
  useModal(true, host, panel)

  const n = photos.length
  const canPrev = index > 0
  const canNext = index < n - 1
  const step = (by: 1 | -1) => {
    const to = index + by
    if (to >= 0 && to < n) onIndex(to)
  }
  const swipe = useSwipe(step, canPrev, canNext)

  // Keys are heard on the whole document: after a touch swipe focus may not be inside the viewer (CX-005 AC-1).
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined)
  useEffect(() => {
    keys.current = (e) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'ArrowLeft') step(-1)
    }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      keys.current(e)
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  const slides = [index - 1, index, index + 1].filter((i) => i >= 0 && i < n)
  return createPortal(
    <div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-label={`Photo ${String(index + 1)} of ${String(n)}`}
      tabIndex={-1}
      onKeyDown={(e) => {
        trapTab(e, panel.current)
      }}
      className="viewer fixed inset-0 z-50 flex flex-col"
    >
      <div className="flex items-center justify-between gap-3 px-4 pt-2">
        <p aria-hidden="true" className="text-small font-semibold">
          {index + 1} / {n}
        </p>
        <button type="button" aria-label="Close" onClick={onClose} className={ROUND}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <div
        data-testid="viewer-stage"
        className="relative flex-1 touch-pan-y overflow-hidden select-none"
        {...swipe.handlers}
      >
        {slides.map((i) => {
          const p = photos[i]
          const current = i === index
          return (
            <div
              key={p.id}
              data-testid="viewer-slide"
              data-photo={p.id}
              aria-hidden={current ? undefined : true}
              className={`absolute inset-0 flex items-center justify-center ${
                swipe.dragging ? '' : 'transition-transform duration-[var(--motion)] ease-out'
              }`}
              style={{ transform: `translateX(calc(${String((i - index) * 100)}% + ${String(swipe.dx)}px))` }}
            >
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-contain bg-center bg-no-repeat blur-md"
                style={{ backgroundImage: `url("${p.preview}")` }}
              />
              <img
                src={fallbackSrc(p, 1080)}
                srcSet={srcSet(p)}
                sizes="100vw"
                width={p.width}
                height={p.height}
                alt={p.alt}
                decoding="async"
                draggable={false}
                className="relative max-h-full max-w-full object-contain"
              />
            </div>
          )
        })}
        <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-between px-2">
          <button
            type="button"
            aria-label="Previous photo"
            disabled={!canPrev}
            onClick={() => {
              step(-1)
            }}
            className={`${ROUND} pointer-events-auto`}
          >
            <span aria-hidden="true">‹</span>
          </button>
          <button
            type="button"
            aria-label="Next photo"
            disabled={!canNext}
            onClick={() => {
              step(1)
            }}
            className={`${ROUND} pointer-events-auto`}
          >
            <span aria-hidden="true">›</span>
          </button>
        </div>
      </div>
    </div>,
    host,
  )
}
