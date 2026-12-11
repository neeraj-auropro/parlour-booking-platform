import { useContext, useEffect, useMemo, useState } from 'react'
import { timeLabel } from '../../booking/availability'
import { shortDate } from '../../booking/blocks'
import { formatMinutes } from '../../booking/packages'
import { rupees } from '../../booking/selection'
import { EmptyState, ErrorState, Skeleton } from '../../ui'
import { firebaseRequestStore } from './firebaseRequestStore'
import { expiresAt, menuMinutes, RequestStoreContext, type RequestData } from './requestStore'

/** "2 hr 20 min" until `at` (at least 1 min). */
function left(at: Date, now: Date): string {
  return formatMinutes(Math.max(1, Math.ceil((at.getTime() - now.getTime()) / 60_000)))
}

/**
 * Prototype `#owner-requests` (BKG-006): booking requests waiting for her, oldest first, live (AC-2). A request
 * leaves when it is cancelled (its status changes) or as soon as it has expired (re-checked every 30 s, V-1).
 * Answering them comes with BKG-007/008/009.
 */
export function OwnerRequests() {
  const injected = useContext(RequestStoreContext)
  const store = useMemo(() => injected ?? firebaseRequestStore(), [injected])
  const [data, setData] = useState<RequestData | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [, setTick] = useState(0)

  useEffect(
    () =>
      store.watch(setData, () => {
        setFailed(true)
      }),
    [store, attempt],
  )
  useEffect(() => {
    const id = setInterval(() => {
      setTick((n) => n + 1)
    }, 30_000)
    return () => {
      clearInterval(id)
    }
  }, [])

  const heading = <h1 className="font-heading text-display">Requests</h1>
  if (failed)
    return (
      <div data-area="owner-area" className="flex flex-col gap-4">
        {heading}
        <ErrorState
          message="Couldn't load the requests. Check your connection."
          onRetry={() => {
            setFailed(false)
            setAttempt((n) => n + 1)
          }}
        />
      </div>
    )
  if (!data)
    return (
      <div data-area="owner-area" className="flex flex-col gap-4">
        {heading}
        <Skeleton lines={3} label="Loading requests" />
      </div>
    )

  const now = store.now()
  const waiting = data.requests
    .filter((r) => expiresAt(r, now) > now)
    .sort((a, b) => (a.createdAt ?? now).getTime() - (b.createdAt ?? now).getTime())

  return (
    <div data-area="owner-area" className="flex flex-col gap-4">
      {heading}
      {waiting.length === 0 ? (
        <EmptyState title="All caught up" text="No requests waiting. New ones appear here straight away." />
      ) : (
        <ul className="flex flex-col gap-3">
          {waiting.map((r) => {
            const current = menuMinutes(r.items, data.menu)
            return (
              <li key={r.id}>
                <article
                  aria-label={`${r.customerName}, ${shortDate(r.date)} ${timeLabel(r.start)}`}
                  className="flex flex-col gap-1 rounded-card border border-line bg-surface p-4"
                >
                  <p className="font-semibold">{r.customerName}</p>
                  <p>
                    {shortDate(r.date)} · {timeLabel(r.start)} · {formatMinutes(r.minutes)}
                  </p>
                  <p className="text-small text-muted">
                    {r.items.map((i) => i.name).join(', ')} · {rupees(r.totalPrice)}
                  </p>
                  {current === null && (
                    <p className="rounded-control bg-danger-soft p-2 text-small text-danger">
                      An item is no longer on the menu: check the length before answering
                    </p>
                  )}
                  {current !== null && current !== r.minutes && (
                    <p className="rounded-control bg-danger-soft p-2 text-small text-danger">
                      Length differs from the menu (now {formatMinutes(current)})
                    </p>
                  )}
                  <p className="text-small text-muted">
                    Auto-declines in {left(expiresAt(r, now), now)} if not answered
                  </p>
                </article>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
