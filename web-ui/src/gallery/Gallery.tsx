import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useI18n } from '../i18n/useI18n'
import { EmptyState } from '../ui'
import { BASE_CONTROL } from '../ui/Button'
import { BeforeAfter } from './BeforeAfter'
import { PhotoTile } from './PhotoTile'
import { PhotoViewer } from './PhotoViewer'
import { categoriesOf, type Pair, type Photo } from './photos'

const CHIP = 'min-h-tap shrink-0 rounded-round border px-4 font-semibold'
/** The first two rows are on screen at once; the rest load as she scrolls near them. */
const EAGER = 4

/**
 * CX-005 gallery (prototype `#gallery`): category chips, a two-column grid, a tap opens the photo full screen.
 * CX-006: before/after pairs follow in their own section; the *Before / after* chip shows only them (C-059).
 */
export function Gallery({ photos, pairs = [] }: { photos: Photo[]; pairs?: Pair[] }) {
  const { t } = useI18n()
  const [category, setCategory] = useState<string | null>(null)
  const [pairsOnly, setPairsOnly] = useState(false)
  const categories = categoriesOf([...photos, ...pairs])
  const shown = pairsOnly ? [] : category === null ? photos : photos.filter((p) => p.category === category)
  const shownPairs = category === null ? pairs : pairs.filter((p) => p.category === category)

  // The open photo lives in the history entry, so the phone's Back closes the viewer instead of leaving the gallery
  // (C-058). Opening adds an entry; moving between photos replaces it. × and Escape close the viewer at once and then
  // step history back to the entry before: Safari ignores a script's history.back() without a tap (Escape is not
  // one), so the screen must not wait for it.
  const location = useLocation()
  const navigate = useNavigate()
  const [closedKey, setClosedKey] = useState<string | null>(null)
  const openId = closedKey === location.key ? undefined : (location.state as { photo?: string } | null)?.photo
  const found = openId === undefined ? -1 : shown.findIndex((p) => p.id === openId)
  const open = found < 0 ? null : found
  const pushed = useRef(false)
  const show = (i: number, replace: boolean) => {
    void navigate(location, { state: { photo: shown[i].id }, replace })
  }
  const close = () => {
    setClosedKey(location.key)
    if (pushed.current) void navigate(-1)
    else void navigate(location, { state: null, replace: true }) // opened from a reloaded entry: nothing to go back to
  }
  const list = useRef<HTMLUListElement>(null)
  const last = useRef<number | null>(null)

  // On closing the viewer, focus the photo she was looking at (set here, not from the tap: Safari does not focus a
  // tapped button, so there may be no opener to return to).
  useEffect(() => {
    if (open !== null) {
      last.current = open
      return
    }
    pushed.current = false // closed, by any route (×, Escape or Back)
    if (last.current === null) return
    const tile = list.current?.querySelectorAll<HTMLButtonElement>('li button')[last.current]
    last.current = null
    tile?.focus()
  }, [open])

  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-heading text-heading">{t('nav.gallery')}</h1>
      {photos.length === 0 && pairs.length === 0 ? (
        <EmptyState
          title={t('gallery.empty.title')}
          text={t('gallery.empty.text')}
          action={
            <Link to="/menu" className={`${BASE_CONTROL} border-line bg-surface text-ink`}>
              {t('gallery.empty.seeServices')}
            </Link>
          }
        />
      ) : (
        <>
          {(categories.length > 1 || pairs.length > 0) && (
            <div
              role="group"
              aria-label={t('gallery.categoriesLabel')}
              className="-mx-4 flex gap-2 overflow-x-auto px-4"
            >
              {[null, ...categories].map((c) => {
                const on = !pairsOnly && category === c
                return (
                  <button
                    key={c ?? 'all'}
                    type="button"
                    aria-pressed={on}
                    className={`${CHIP} ${on ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface'}`}
                    onClick={() => {
                      setCategory(c)
                      setPairsOnly(false)
                    }}
                  >
                    {c ?? t('gallery.filter.all')}
                  </button>
                )
              })}
              {pairs.length > 0 && (
                <button
                  type="button"
                  aria-pressed={pairsOnly}
                  className={`${CHIP} ${pairsOnly ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface'}`}
                  onClick={() => {
                    setCategory(null)
                    setPairsOnly(true)
                  }}
                >
                  {t('gallery.filter.beforeAfter')}
                </button>
              )}
            </div>
          )}
          {shown.length > 0 && (
            <ul
              ref={list}
              role="list"
              aria-label={t('gallery.photosLabel')}
              className="grid grid-cols-2 gap-3"
            >
              {shown.map((p, i) => (
                <PhotoTile
                  key={p.id}
                  photo={p}
                  eager={i < EAGER}
                  onOpen={() => {
                    pushed.current = true
                    show(i, false)
                  }}
                />
              ))}
            </ul>
          )}
          {shownPairs.length > 0 && (
            <section aria-labelledby="before-after" className="flex flex-col gap-4">
              <h2 id="before-after" className="font-heading text-title">
                {t('gallery.pairs.title')}
              </h2>
              {shownPairs.map((p) => (
                <BeforeAfter key={p.id} pair={p} />
              ))}
            </section>
          )}
        </>
      )}
      {open !== null && (
        <PhotoViewer
          photos={shown}
          index={open}
          onIndex={(i) => {
            show(i, true)
          }}
          onClose={close}
        />
      )}
    </section>
  )
}
