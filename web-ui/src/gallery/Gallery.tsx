import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { EmptyState } from '../ui'
import { BASE_CONTROL } from '../ui/Button'
import { PhotoTile } from './PhotoTile'
import { PhotoViewer } from './PhotoViewer'
import { categoriesOf, type Photo } from './photos'

const CHIP = 'min-h-tap shrink-0 rounded-round border px-4 font-semibold'
/** The first two rows are on screen at once; the rest load as she scrolls near them. */
const EAGER = 4

/** CX-005 gallery (prototype `#gallery`): category chips, a two-column grid, a tap opens the photo full screen. */
export function Gallery({ photos }: { photos: Photo[] }) {
  const [category, setCategory] = useState<string | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const categories = categoriesOf(photos)
  const shown = category === null ? photos : photos.filter((p) => p.category === category)
  const list = useRef<HTMLUListElement>(null)
  const last = useRef<number | null>(null)

  // On closing the viewer, focus the photo she was looking at (set here, not from the tap: Safari does not focus a
  // tapped button, so there may be no opener to return to).
  useEffect(() => {
    if (open !== null) {
      last.current = open
      return
    }
    if (last.current === null) return
    const tile = list.current?.querySelectorAll<HTMLButtonElement>('li button')[last.current]
    last.current = null
    tile?.focus()
  }, [open])

  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-heading text-heading">Gallery</h1>
      {photos.length === 0 ? (
        <EmptyState
          title="Photos coming soon"
          text="Our work will be shown here. Meanwhile, see what we offer."
          action={
            <Link to="/menu" className={`${BASE_CONTROL} border-line bg-surface text-ink`}>
              See services
            </Link>
          }
        />
      ) : (
        <>
          {categories.length > 1 && (
            <div role="group" aria-label="Categories" className="-mx-4 flex gap-2 overflow-x-auto px-4">
              {[null, ...categories].map((c) => {
                const on = category === c
                return (
                  <button
                    key={c ?? 'all'}
                    type="button"
                    aria-pressed={on}
                    className={`${CHIP} ${on ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface'}`}
                    onClick={() => {
                      setCategory(c)
                    }}
                  >
                    {c ?? 'All'}
                  </button>
                )
              })}
            </div>
          )}
          <ul ref={list} role="list" aria-label="Photos" className="grid grid-cols-2 gap-3">
            {shown.map((p, i) => (
              <PhotoTile
                key={p.id}
                photo={p}
                eager={i < EAGER}
                onOpen={() => {
                  setOpen(i)
                }}
              />
            ))}
          </ul>
        </>
      )}
      {open !== null && (
        <PhotoViewer
          photos={shown}
          index={open}
          onIndex={setOpen}
          onClose={() => {
            setOpen(null)
          }}
        />
      )}
    </section>
  )
}
