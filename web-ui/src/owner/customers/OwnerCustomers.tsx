import { useContext, useEffect, useMemo, useState } from 'react'
import { EmptyState, ErrorState, Skeleton, TextField } from '../../ui'
import { CustomerStoreContext, type CustomerData } from './customerStore'
import { customerRows, matches, visitLine } from './customers'
import { firebaseCustomerStore } from './firebaseCustomerStore'

/**
 * Prototype `#owner-customers` (ADM-003): search by name or number; each customer with her visit count and last
 * visit (C-074). Her history (tapping a row) is ADM-004.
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
  else if (shown.length === 0) body = <p className="text-muted">No customer matches “{search.trim()}”.</p>
  else
    body = (
      <ul aria-label="Customers" className="flex flex-col gap-2">
        {shown.map((r) => (
          <li
            key={r.id}
            className="flex min-h-tap items-center gap-3 rounded-card border border-line bg-surface px-4 py-3"
          >
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft font-semibold text-primary"
            >
              {r.name.trim().charAt(0).toUpperCase() || '?'}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{r.name}</span>
              <span className="block text-small text-muted">{visitLine(r)}</span>
            </span>
          </li>
        ))}
      </ul>
    )

  return (
    <div data-area="owner-area" className="flex flex-col gap-4">
      <h1 className="font-heading text-display">Customers</h1>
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
