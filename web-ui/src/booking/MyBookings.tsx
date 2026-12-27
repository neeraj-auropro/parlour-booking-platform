import { useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { serverGate } from '../firebase/serverAnswer'
import { useSessionUid } from '../notifications/useSessionUid'
import { EmptyState, ErrorState, Skeleton } from '../ui'
import { timeLabel } from './availability'
import { shortDate } from './blocks'
import { firebaseHistoryStore } from './firebaseHistoryStore'
import { splitHistory, type HistoryRow } from './history'
import { HistoryStoreContext } from './historyStore'
import { CHIP_TONE, statusChip } from './statusSteps'

/** CX-010: her bookings on this phone's session — upcoming first, then past (C-057). Prototype `#my-bookings`. */
export default function MyBookings() {
  const uid = useSessionUid()
  const injected = useContext(HistoryStoreContext)
  // Firebase may fail to start (no configuration, blocked storage): the page then shows its error state.
  const store = useMemo(() => {
    try {
      return injected ?? firebaseHistoryStore()
    } catch {
      return null
    }
  }, [injected])
  const [rows, setRows] = useState<{ uid: string; rows: HistoryRow[] } | null>(null)
  // An error belongs to the session and attempt that hit it, so it never sticks after a switch of account.
  const [failure, setFailure] = useState<{ uid: string; attempt: number } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [, setTick] = useState(0)

  // Re-check every minute, so a booking whose time has started moves to Past while the page is open.
  useEffect(() => {
    const t = setInterval(() => {
      setTick((n) => n + 1)
    }, 60_000)
    return () => {
      clearInterval(t)
    }
  }, [])

  useEffect(() => {
    if (!uid) return
    const failed = () => {
      setFailure({ uid, attempt })
    }
    if (!store) {
      queueMicrotask(failed)
      return
    }
    // An empty list from the phone's cache is not an answer: never "No bookings yet" before the server says so;
    // offline (or "online" with no internet, after a while) the error state instead (CX-013).
    const gate = serverGate(failed)
    try {
      const stop = store.watch(
        uid,
        (r, meta) => {
          if (!gate.shows(r.length === 0, meta)) return
          setFailure(null)
          setRows({ uid, rows: r })
        },
        failed,
      )
      return () => {
        gate.stop()
        stop()
      }
    } catch {
      queueMicrotask(failed)
      return undefined
    }
  }, [store, uid, attempt])

  let body
  if (uid && failure?.uid === uid && failure.attempt === attempt)
    body = (
      <ErrorState
        message="Couldn't load your bookings. Check your connection."
        onRetry={() => {
          setFailure(null)
          setAttempt((n) => n + 1)
        }}
      />
    )
  else if (uid === undefined || (uid && rows?.uid !== uid)) body = <Skeleton label="Loading your bookings" />
  else {
    const { upcoming, past } = splitHistory(uid && rows ? rows.rows : [], store?.now() ?? new Date())
    body =
      upcoming.length + past.length === 0 ? (
        <EmptyState
          title="No bookings yet"
          text="Your upcoming and past visits appear here."
          action={
            <Link
              to="/menu"
              className="inline-flex min-h-tap items-center justify-center rounded-round bg-primary px-5 font-semibold text-primary-ink"
            >
              Book a visit
            </Link>
          }
        />
      ) : (
        <>
          <Section id="upcoming" title="Upcoming" rows={upcoming} />
          <Section id="past" title="Past" rows={past} again />
        </>
      )
  }
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-heading text-heading">My bookings</h1>
      {body}
    </div>
  )
}

/** Past bookings get Book again (CX-011): the same services, today's prices, straight to Pick a time. */
function Section({
  id,
  title,
  rows,
  again = false,
}: {
  id: string
  title: string
  rows: HistoryRow[]
  again?: boolean
}) {
  if (rows.length === 0) return null
  return (
    <section aria-labelledby={`bookings-${id}`} className="flex flex-col gap-3">
      <h2 id={`bookings-${id}`} className="text-small font-semibold text-muted uppercase">
        {title}
      </h2>
      <ul className="flex flex-col gap-3">
        {rows.map(({ id: bookingId, booking: b }) => {
          const chip = statusChip(b.status)
          return (
            <li
              key={bookingId}
              className={
                again ? 'flex flex-col gap-3 rounded-card border border-line bg-surface p-4' : undefined
              }
            >
              <Link
                to={`/booking/${bookingId}`}
                className={`flex min-h-tap items-center gap-3 text-ink ${
                  again ? '' : 'rounded-card border border-line bg-surface p-4'
                }`}
              >
                <span className="flex flex-1 flex-col gap-1">
                  <span className="font-semibold">{`${shortDate(b.date)} · ${timeLabel(b.start)}`}</span>
                  <span className="text-small text-muted">{b.items.map((i) => i.name).join(', ')}</span>
                </span>
                <span
                  className={`inline-flex shrink-0 items-center rounded-round px-3 py-1 text-small font-semibold ${CHIP_TONE[chip.tone]}`}
                >
                  {chip.label}
                </span>
              </Link>
              {again && (
                <Link
                  to={`/booking/${bookingId}/again`}
                  aria-label={`Book again: ${b.items.map((i) => i.name).join(', ')} (${shortDate(b.date)})`}
                  className="inline-flex min-h-tap items-center justify-center self-end rounded-round border border-line px-5 font-semibold text-ink"
                >
                  Book again
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
