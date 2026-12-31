import { useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { parlourDate } from '../../booking/slots'
import { EmptyState, ErrorState, Skeleton, TextField } from '../../ui'
import { CustomerStoreContext, type CustomerData } from './customerStore'
import { customerRows, matches, visitLine } from './customers'
import { firebaseCustomerStore } from './firebaseCustomerStore'

/**
 * Prototype `#owner-customers` (ADM-003): search by name or number; each customer with her visit count and last
 * visit (C-086). Tapping a row opens her record (ADM-004).
 */
export function OwnerCustomers() {
  const injected = useContext(CustomerStoreContext)
  const store = useMemo(() => injected ?? firebaseCustomerStore(), [injected])
  const [data, setData] = useState<CustomerData | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [search, setSearch] = useState('')

  useEffect(() => {
    let live = true
    store.load().then(
      (d) => {
        if (live) setData(d)
      },
      () => {
        if (live) setFailed(true)
      },
    )
    return () => {
      live = false
    }
  }, [store, attempt])

  const rows = useMemo(() => (data ? customerRows(data) : []), [data])
  const shown = rows.filter((r) => matches(r, search))
  const today = parlourDate(store.now())

  let body
  if (failed)
    body = (
      <ErrorState
        title="Couldn't load your customers."
        message="Try again in a moment."
        onRetry={() => {
          setFailed(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  else if (!data) body = <Skeleton lines={4} label="Loading customers" />
  else if (rows.length === 0)
    body = <EmptyState title="No customers yet" text="People appear here after their first booking." />
  else if (shown.length === 0)
    body = (
      <p role="status" className="text-muted">
        No customer matches “{search.trim()}”.
      </p>
    )
  else
    body = (
      <>
        {/* Screen readers hear how many match as she types. */}
        <p role="status" className="sr-only">
          {shown.length === 1 ? '1 customer' : `${String(shown.length)} customers`}
        </p>
        <ul
          aria-label="Customers"
          className="flex flex-col gap-2 wide:grid wide:grid-cols-2 wide:items-start"
        >
          {shown.map((r) => (
            <li key={r.id}>
              <Link
                to={`/owner/customers/${r.id}`}
                className="flex min-h-tap items-center gap-3 rounded-card border border-line bg-surface px-4 py-3"
              >
                <span
                  aria-hidden="true"
                  className="flex size-tap shrink-0 items-center justify-center rounded-round bg-primary-soft font-semibold text-primary"
                >
                  {r.name.trim().charAt(0).toUpperCase() || '?'}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{r.name}</span>
                  <span className="block text-small text-muted">{visitLine(r, today)}</span>
                </span>
                <span aria-hidden="true" className="ml-auto text-muted">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </>
    )

  return (
    <div data-area="owner-area" className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Link
          to="/owner"
          aria-label="Back to Today"
          className="min-h-tap min-w-tap inline-flex items-center justify-center rounded-round border border-line bg-surface"
        >
          <span aria-hidden="true">‹</span>
        </Link>
        <h1 className="font-heading text-display">Customers</h1>
      </div>
      <TextField
        label="Search"
        type="search"
        placeholder="Name or phone"
        autoComplete="off"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value)
        }}
      />
      {body}
    </div>
  )
}
