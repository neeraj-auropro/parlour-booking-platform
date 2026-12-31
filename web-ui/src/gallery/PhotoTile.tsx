import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n/useI18n'
import { Button } from '../ui'
import { fallbackSrc, srcSet, type Photo } from './photos'

/** The grid shows two columns inside the content width (16 px sides, 12 px gap): the size the phone should fetch. */
const TILE_SIZES = '(min-width: 400px) 178px, calc(50vw - 22px)'

type State = 'loading' | 'loaded' | 'error'

/**
 * One square in the grid (CX-005 AC-1). The square and the blurred preview are there at once, so nothing moves when
 * the photo arrives; the photo fades in once decoded. A photo that fails says so and can be tried again.
 */
export function PhotoTile({ photo, eager, onOpen }: { photo: Photo; eager: boolean; onOpen: () => void }) {
  const { t } = useI18n()
  const [state, setState] = useState<State>('loading')
  const [attempt, setAttempt] = useState(0)
  const open = useRef<HTMLButtonElement>(null)

  // After Try again, focus goes back to the photo rather than being lost with the removed button.
  useEffect(() => {
    if (attempt > 0) open.current?.focus()
  }, [attempt])

  return (
    <li data-state={state}>
      <div className="relative aspect-square overflow-hidden rounded-control bg-surface-2">
        <div
          data-testid="preview"
          aria-hidden="true"
          className="absolute inset-0 scale-110 bg-cover bg-center blur-md"
          style={{ backgroundImage: `url("${photo.preview}")` }}
        />
        {state === 'error' ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface-2 p-2 text-center">
            <p className="text-small text-muted">{t('gallery.loadFailed')}</p>
            <Button
              variant="secondary"
              onClick={() => {
                setState('loading')
                setAttempt((a) => a + 1)
              }}
            >
              {t('common.retry')}
            </Button>
          </div>
        ) : (
          <button
            ref={open}
            type="button"
            aria-label={t('gallery.openLabel', { alt: photo.alt })}
            onClick={onOpen}
            className="absolute inset-0 rounded-control"
          >
            <img
              key={attempt}
              src={fallbackSrc(photo, 720)}
              srcSet={srcSet(photo)}
              sizes={TILE_SIZES}
              width={photo.width}
              height={photo.height}
              alt={photo.alt}
              loading={eager ? 'eager' : 'lazy'}
              decoding="async"
              draggable={false}
              onLoad={() => {
                setState('loaded')
              }}
              onError={() => {
                setState('error')
              }}
              className={`h-full w-full object-cover transition-opacity duration-[var(--motion)] ${
                state === 'loaded' ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </button>
        )}
      </div>
    </li>
  )
}
