import { useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { timeLabel } from '../../booking/availability'
import { shortDate } from '../../booking/blocks'
import { rupees } from '../../booking/selection'
import { parlourDate } from '../../booking/slots'
import { CHIP_TONE, statusChip } from '../../booking/statusSteps'
import { serverGate } from '../../firebase/serverAnswer'
import { EmptyState, ErrorState, Skeleton } from '../../ui'
import { OwnerRequests } from '../requests/OwnerRequests'
import { firebaseTodayStore } from './firebaseTodayStore'
import { todayTotals, TodayStoreContext, type TodayAppointment } from './todayStore'

/**
 * Prototype `#owner-today` (ADM-001): requests waiting for her answer at the top, with Confirm and Decline (the
 * Requests screen's own cards), then today's appointments in time order. Each opens the booking (Done / No-show).
 */
export function OwnerToday() {
  const injected = useContext(TodayStoreContext)
  const store = useMemo(() => injected ?? firebaseTodayStore(), [injected])
  // The parlour's date, checked every minute and whenever the app comes back to the front (a phone in the
  // background slows timers), so the screen turns over at midnight in India.
  const [date, setDate] = useState(() => parlourDate(store.now()))
  useEffect(() => {
    const check = () => {
      setDate(parlourDate(store.now()))
    }
    const id = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', check)
    }
  }, [store])

  const [list, setList] = useState<{ date: string; rows: TodayAppointment[] } | null>(null)
  // The day whose watch failed: a new day starts clean.
  const [failedOn, setFailedOn] = useState<string | null>(null)
  // The day the phone could not reach the server for, with nothing kept on it; a later answer clears it (CX-013).
  const [offlineOn, setOfflineOn] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  // An empty day from the phone's cache is not an answer: never "No bookings today" before the server says so;
  // offline (or "online" with no internet, after a while) the error state instead (CX-013).
  useEffect(() => {
    const gate = serverGate(() => {
      setOfflineOn(date)
    })
    const stop = store.watch(
      date,
      (rows, meta) => {
        if (!gate.shows(!rows.length, meta)) return
        setOfflineOn(null)
        setList({ date, rows: [...rows].sort((a, b) => a.start.localeCompare(b.start)) })
      },
      () => {
        setFailedOn(date)
      },
    )
    return () => {
      gate.stop()
      stop()
    }
  }, [store, date, attempt])

  const rows = list?.date === date ? list.rows : null
  const failed = failedOn === date || offlineOn === date
  const error = failed && (
    <ErrorState
      message={
        rows
          ? "Couldn't refresh. Showing the last saved list."
          : "Couldn't load today. Check your connection."
      }
      onRetry={() => {
        setFailedOn(null)
        setOfflineOn(null)
        setAttempt((n) => n + 1)
      }}
    />
  )

  let body
  if (!rows) body = error || <Skeleton lines={3} label="Loading today" />
  else {
    const { booked, expected } = todayTotals(rows)
    body = (
      <>
        {error}
        <dl className="grid grid-cols-2 gap-3 wide:grid-cols-4">
          <div className="rounded-card border border-line bg-surface p-3">
            <dt className="text-small text-muted">Booked today</dt>
            <dd className="font-heading text-title">{booked}</dd>
          </div>
          <div className="rounded-card border border-line bg-surface p-3">
            <dt className="text-small text-muted">Expected</dt>
            <dd className="font-heading text-title">{rupees(expected)}</dd>
          </div>
        </dl>
        <h2 id="appointments" className="sr-only">
          Today's appointments
        </h2>
        {rows.length ? (
          <ul
            aria-labelledby="appointments"
            className="flex flex-col gap-3 wide:grid wide:grid-cols-2 wide:items-start"
          >
            {rows.map((a) => (
              <li key={a.id}>
                <Link
                  to={`/owner/booking/${a.id}`}
                  className="flex min-h-tap items-center gap-3 rounded-card border border-line bg-surface p-3 text-ink no-underline"
                >
                  <span className="min-w-16 font-semibold">{timeLabel(a.start)}</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{a.customerName}</span>
                    <span className="text-small text-muted">{a.items.map((i) => i.name).join(', ')}</span>
                  </span>
                  <span
                    className={`shrink-0 rounded-round px-3 py-1 text-small font-semibold ${CHIP_TONE[statusChip(a.status).tone]}`}
                  >
                    {statusChip(a.status).label}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No bookings today" text="Enjoy a quiet day. New requests will appear here." />
        )}
      </>
    )
  }

  return (
    <div data-area="owner-area" className="flex flex-col gap-4">
      <h1 className="font-heading text-display">Today · {shortDate(date)}</h1>
      <OwnerRequests embedded />
      {body}
      {/* Prototype: Earnings, Customers and Reviews; Customers (ADM-003) and Reviews (CX-007) exist so far (C-070). */}
      <nav aria-label="More" className="flex justify-end">
        <Link to="/owner/customers" className="inline-flex min-h-tap items-center px-2">
          Customers
        </Link>
        <Link to="/owner/reviews" className="inline-flex min-h-tap items-center px-2">
          Reviews
        </Link>
      </nav>
    </div>
  )
}
