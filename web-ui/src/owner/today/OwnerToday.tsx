import { useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { timeLabel } from '../../booking/availability'
import { shortDate } from '../../booking/blocks'
import { rupees } from '../../booking/selection'
import { parlourDate } from '../../booking/slots'
import { statusChip } from '../../booking/statusSteps'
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
  // The parlour's date, checked every minute so the screen turns over at midnight in India.
  const [date, setDate] = useState(() => parlourDate(store.now()))
  useEffect(() => {
    const id = setInterval(() => {
      setDate(parlourDate(store.now()))
    }, 60_000)
    return () => {
      clearInterval(id)
    }
  }, [store])

  const [list, setList] = useState<{ date: string; rows: TodayAppointment[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(
    () =>
      store.watch(
        date,
        (rows) => {
          setList({ date, rows: [...rows].sort((a, b) => a.start.localeCompare(b.start)) })
        },
        () => {
          setFailed(true)
        },
      ),
    [store, date, attempt],
  )

  let body
  if (failed)
    body = (
      <ErrorState
        message="Couldn't load today. Check your connection."
        onRetry={() => {
          setFailed(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  else if (list?.date !== date) body = <Skeleton lines={3} label="Loading today" />
  else if (!list.rows.length)
    body = <EmptyState title="No bookings today" text="Enjoy a quiet day. New requests will appear here." />
  else {
    const { booked, expected } = todayTotals(list.rows)
    body = (
      <>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-card border border-line bg-surface p-3">
            <p className="text-small text-muted">Booked today</p>
            <p className="font-heading text-title">{booked}</p>
          </div>
          <div className="rounded-card border border-line bg-surface p-3">
            <p className="text-small text-muted">Expected</p>
            <p className="font-heading text-title">{rupees(expected)}</p>
          </div>
        </div>
        <ul aria-label="Today's appointments" className="flex flex-col gap-3">
          {list.rows.map((a) => (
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
                <span className="rounded-round bg-surface-2 px-3 py-1 text-small font-semibold">
                  {statusChip(a.status).label}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </>
    )
  }

  return (
    <div data-area="owner-area" className="flex flex-col gap-4">
      <h1 className="font-heading text-display">Today · {shortDate(date)}</h1>
      <OwnerRequests embedded />
      {body}
    </div>
  )
}
