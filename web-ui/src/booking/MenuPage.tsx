import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { EmptyState, ErrorState, Skeleton } from '../ui'
import { bookableServices } from './bookable'
import { firebaseMenuStore } from './firebaseMenuStore'
import { MenuStoreContext } from './menuStore'
import { formatMinutes, packageView } from './packages'
import {
  readSelection,
  rupees,
  selectionTotals,
  writeSelection,
  type MenuData,
  type Selection,
  MAX_ITEMS,
  FULL_NOTE,
} from './selection'

const ROW = 'flex min-h-tap w-full items-start gap-3 border-b border-line bg-transparent px-1 py-3 text-left'
const CHIP = 'min-h-tap shrink-0 rounded-round border px-4 font-semibold'

function Tick({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex size-6 shrink-0 items-center justify-center rounded-round border ${
        on ? 'border-primary bg-primary text-primary-ink' : 'border-muted'
      }`}
    >
      {on ? '✓' : ''}
    </span>
  )
}

/** What customers may book now: visible services in visible categories, and the packages shown. */
function offered(data: MenuData) {
  return {
    services: bookableServices(data.services, data.categories),
    packages: data.packages
      .map((p) => ({ p, view: packageView(p, data.services, data.categories) }))
      .filter(({ view }) => view.shown),
  }
}

/** How long an "online" phone waits for the server before being told the menu couldn't load. */
const SERVER_WAIT_MS = 10_000

function menuIsEmpty(data: MenuData) {
  const { services, packages } = offered(data)
  return !services.length && !packages.length
}

/**
 * Prototype `#menu` (BKG-001): services by category and the packages customers may see; tap to add or
 * remove. Totals always come from the live menu (V-1). The selection is kept for the booking steps.
 */
export default function MenuPage() {
  const injected = useContext(MenuStoreContext)
  const store = useMemo(() => injected ?? firebaseMenuStore(), [injected])
  const [data, setData] = useState<MenuData | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  // Offline with nothing kept on the phone: the menu cannot be known yet (CX-013).
  const [offline, setOffline] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [selection, setSelection] = useState<Selection>(readSelection)
  const [category, setCategory] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  // The callback below reads the selection from here (one source with the screen, even if storage is blocked).
  const selectionRef = useRef(selection)
  const lastDropped = useRef('')

  useEffect(() => {
    let wait: ReturnType<typeof setTimeout> | undefined
    const stop = store.watch(
      (next, meta) => {
        // An empty menu from the phone's cache is not an answer: keep loading until the server answers, or say the
        // menu couldn't load when offline. Never "No services yet" before the server says so (CX-013). A phone that
        // says "online" with no internet (data pack over, a Wi-Fi sign-in page) is told the same after a while.
        if (meta?.fromCache && menuIsEmpty(next)) {
          if (!navigator.onLine) setOffline(true)
          else
            wait ??= setTimeout(() => {
              setOffline(true)
            }, SERVER_WAIT_MS)
          return
        }
        clearTimeout(wait)
        wait = undefined
        setOffline(false)
        // Anything picked that is not offered now stops counting — and she is told (V-1). The ids stay in the
        // selection, so an item that comes back moments later (an owner mid-edit) counts again.
        const { dropped } = selectionTotals(selectionRef.current, next)
        const key = dropped.join('|')
        if (key && key !== lastDropped.current)
          setNotice(
            `${dropped.join(', ')} ${dropped.length > 1 ? 'are' : 'is'} no longer offered, so ${
              dropped.length > 1 ? "they aren't" : "it isn't"
            } counted.`,
          )
        lastDropped.current = key
        setData(next)
      },
      () => {
        setLoadFailed(true)
      },
    )
    return () => {
      clearTimeout(wait)
      stop()
    }
  }, [store, attempt])

  if (loadFailed || offline)
    return (
      <ErrorState
        title="Couldn't load the menu."
        message="Check your connection and try again."
        onRetry={() => {
          setLoadFailed(false)
          setOffline(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (!data) return <Skeleton lines={5} label="Loading the menu" />

  const { services, packages } = offered(data)
  const categories = data.categories.filter((c) => services.some((s) => s.categoryId === c.id))
  const totals = selectionTotals(selection, data)
  const count = totals.items.length

  const nameOf = (id: string) => services.find((s) => s.id === id)?.name ?? ''

  function save(next: Selection, message = '') {
    selectionRef.current = next
    setSelection(next)
    writeSelection(next)
    setNotice(message)
  }

  // A service is never counted twice: picking a package takes off the services it already includes, and a
  // service already inside a picked package is not added again (C-034).
  function toggleService(id: string) {
    if (selection.services.includes(id)) {
      save({ ...selection, services: selection.services.filter((x) => x !== id) })
      return
    }
    const inside = packages.find(({ p }) => selection.packages.includes(p.id) && p.serviceIds.includes(id))
    if (inside) {
      setNotice(`${nameOf(id)} is already included in ${inside.p.name}.`)
      return
    }
    if (count >= MAX_ITEMS) {
      setNotice(FULL_NOTE)
      return
    }
    save({ ...selection, services: [...selection.services, id] })
  }

  function togglePackage(id: string) {
    if (selection.packages.includes(id)) {
      save({ ...selection, packages: selection.packages.filter((x) => x !== id) })
      return
    }
    const pkg = packages.find(({ p }) => p.id === id)?.p
    const covered = selection.services.filter((s) => pkg?.serviceIds.includes(s))
    if (count - covered.length + 1 > MAX_ITEMS) {
      setNotice(FULL_NOTE)
      return
    }
    save(
      {
        services: selection.services.filter((s) => !covered.includes(s)),
        packages: [...selection.packages, id],
      },
      covered.length && pkg
        ? `${pkg.name} already includes ${covered.map(nameOf).join(', ')}, so ${
            covered.length > 1 ? 'they were' : 'it was'
          } taken off.`
        : '',
    )
  }

  if (menuIsEmpty(data))
    return (
      <section className="flex flex-col gap-4">
        <h1 className="font-heading text-heading">Services &amp; prices</h1>
        <EmptyState title="No services yet" text="The menu is being updated. Please check back soon." />
      </section>
    )

  // A chosen category that has since gone (hidden or deleted) falls back to All, never a blank page.
  const active = categories.some((c) => c.id === category) ? category : null
  const shownCategories = active ? categories.filter((c) => c.id === active) : categories

  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-heading text-heading">Services &amp; prices</h1>
      <p role="status" className={notice ? 'rounded-control bg-warning-soft p-3' : 'sr-only'}>
        {notice}
      </p>
      <div role="group" aria-label="Categories" className="-mx-4 flex gap-2 overflow-x-auto px-4">
        {[{ id: null, name: 'All' }, ...categories].map((c) => {
          const on = active === c.id
          return (
            <button
              key={c.id ?? 'all'}
              type="button"
              aria-pressed={on}
              className={`${CHIP} ${on ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface'}`}
              onClick={() => {
                setCategory(c.id)
              }}
            >
              {c.name}
            </button>
          )
        })}
      </div>
      {shownCategories.map((c) => (
        <section key={c.id} aria-labelledby={`cat-${c.id}`}>
          <h2 id={`cat-${c.id}`} className="text-small font-semibold text-muted uppercase">
            {c.name}
          </h2>
          <ul>
            {services
              .filter((s) => s.categoryId === c.id)
              .map((s) => {
                const on = selection.services.includes(s.id)
                return (
                  <li key={s.id}>
                    {/* CX-002 (C-085): the whole row is the toggle, with Add to booking / Added ✓ on it. */}
                    <button
                      type="button"
                      aria-pressed={on}
                      className={ROW}
                      onClick={() => {
                        toggleService(s.id)
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{s.name}</span>
                        <span className="block text-small text-muted">{formatMinutes(s.minutes)}</span>
                        {s.description?.trim() && (
                          <span
                            data-testid="service-description"
                            className="block pt-1 text-small text-muted"
                          >
                            {s.description}
                          </span>
                        )}
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-2">
                        <span className="font-semibold">{rupees(s.price)}</span>
                        <span
                          className={`rounded-round border px-3 py-1 text-small font-semibold ${
                            on ? 'border-primary bg-primary text-primary-ink' : 'border-primary text-primary'
                          }`}
                        >
                          {/* One name for the toggle (a11y): the pressed state says it was added. */}
                          {on ? (
                            <>
                              <span aria-hidden="true">Added ✓</span>
                              <span className="sr-only">Add to booking</span>
                            </>
                          ) : (
                            'Add to booking'
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
          </ul>
        </section>
      ))}
      {active === null && packages.length > 0 && (
        <section aria-labelledby="packages">
          <h2 id="packages" className="text-small font-semibold text-muted uppercase">
            Bridal &amp; festival packages
          </h2>
          <ul className="flex flex-col gap-2 pt-2">
            {packages.map(({ p, view }) => {
              const on = selection.packages.includes(p.id)
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    className="flex min-h-tap w-full items-start gap-3 rounded-card border border-line bg-surface p-3 text-left"
                    onClick={() => {
                      togglePackage(p.id)
                    }}
                  >
                    <Tick on={on} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{p.name}</span>
                      <span className="block text-small text-muted">
                        {view.items.map((i) => i.name).join(', ')}
                      </span>
                      <span className="block text-small text-muted">
                        {`${formatMinutes(view.minutes)} · save ${rupees(view.saving)}`}
                      </span>
                    </span>
                    <span className="font-semibold">{rupees(p.price)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      <section
        aria-label="Your selection"
        className="sticky bottom-above-tabbar z-30 -mx-4 flex items-center gap-3 border-t border-line bg-surface px-4 py-3"
      >
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{count ? `${String(count)} selected` : 'Nothing selected'}</p>
          <p className="text-small text-muted">{totals.label}</p>
        </div>
        {count ? (
          <Link
            to="/book/slots"
            className="inline-flex min-h-tap items-center rounded-round bg-primary px-5 font-semibold text-primary-ink"
          >
            Pick a time
          </Link>
        ) : (
          // Not a real link until something is picked, so even "open in new tab" cannot skip the menu.
          <span
            role="link"
            aria-disabled="true"
            className="inline-flex min-h-tap cursor-not-allowed items-center rounded-round bg-primary px-5 font-semibold text-primary-ink opacity-50"
          >
            Pick a time
          </span>
        )}
      </section>
    </section>
  )
}
