import { useContext, useEffect, useMemo, useState } from 'react'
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
} from './selection'

const ROW = 'flex min-h-tap w-full items-center gap-3 border-b border-line bg-transparent px-1 py-3 text-left'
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

/**
 * Prototype `#menu` (BKG-001): services by category and the packages customers may see; tap to add or
 * remove. Totals always come from the live menu (V-1). The selection is kept for the booking steps.
 */
export default function MenuPage() {
  const injected = useContext(MenuStoreContext)
  const store = useMemo(() => injected ?? firebaseMenuStore(), [injected])
  const [data, setData] = useState<MenuData | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [selection, setSelection] = useState<Selection>(readSelection)
  const [category, setCategory] = useState<string | null>(null)
  const [notice, setNotice] = useState('')

  useEffect(
    () =>
      store.watch(
        (next) => {
          // Anything picked that is no longer offered drops out — and she is told (V-1).
          const { dropped, kept } = selectionTotals(readSelection(), next)
          if (dropped.length) {
            writeSelection(kept)
            setSelection(kept)
            setNotice(
              `${dropped.join(', ')} ${dropped.length > 1 ? 'are' : 'is'} no longer offered and ${
                dropped.length > 1 ? 'were' : 'was'
              } removed from your selection.`,
            )
          }
          setData(next)
        },
        () => {
          setLoadFailed(true)
        },
      ),
    [store, attempt],
  )

  if (loadFailed)
    return (
      <ErrorState
        title="Couldn't load the menu."
        message="Check your connection and try again."
        onRetry={() => {
          setLoadFailed(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (!data) return <Skeleton lines={5} label="Loading the menu" />

  const services = bookableServices(data.services, data.categories)
  const packages = data.packages
    .map((p) => ({ p, view: packageView(p, data.services, data.categories) }))
    .filter(({ view }) => view.shown)
  const categories = data.categories.filter((c) => services.some((s) => s.categoryId === c.id))
  const totals = selectionTotals(selection, data)
  const count = totals.items.length

  function toggle(kind: keyof Selection, id: string) {
    const list = selection[kind]
    const next = { ...selection, [kind]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] }
    setSelection(next)
    writeSelection(next)
    setNotice('')
  }

  if (!services.length && !packages.length)
    return (
      <section className="flex flex-col gap-4">
        <h1 className="font-heading text-heading">Services &amp; prices</h1>
        <EmptyState title="No services yet" text="The menu is being updated. Please check back soon." />
      </section>
    )

  const shownCategories = category ? categories.filter((c) => c.id === category) : categories

  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-heading text-heading">Services &amp; prices</h1>
      <p role="status" className={notice ? 'rounded-control bg-warning-soft p-3' : 'sr-only'}>
        {notice}
      </p>
      <div role="group" aria-label="Categories" className="-mx-4 flex gap-2 overflow-x-auto px-4">
        {[{ id: null, name: 'All' }, ...categories].map((c) => {
          const on = category === c.id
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
                    <button
                      type="button"
                      aria-pressed={on}
                      className={ROW}
                      onClick={() => {
                        toggle('services', s.id)
                      }}
                    >
                      <Tick on={on} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{s.name}</span>
                        <span className="block text-small text-muted">{formatMinutes(s.minutes)}</span>
                      </span>
                      <span className="font-semibold">{rupees(s.price)}</span>
                    </button>
                  </li>
                )
              })}
          </ul>
        </section>
      ))}
      {category === null && packages.length > 0 && (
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
                      toggle('packages', p.id)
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
        <Link
          to="/book/slots"
          aria-disabled={count ? undefined : 'true'}
          onClick={(e) => {
            if (!count) e.preventDefault()
          }}
          className={`inline-flex min-h-tap items-center rounded-round bg-primary px-5 font-semibold text-primary-ink ${
            count ? '' : 'cursor-not-allowed opacity-50'
          }`}
        >
          Pick a time
        </Link>
      </section>
    </section>
  )
}
