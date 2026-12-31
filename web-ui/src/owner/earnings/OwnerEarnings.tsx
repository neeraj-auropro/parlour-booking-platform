import { useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { rupees } from '../../booking/selection'
import { parlourDate } from '../../booking/slots'
import { serverGate } from '../../firebase/serverAnswer'
import { ErrorState, Skeleton } from '../../ui'
import { periodsFor, summarise, type EarningBooking, type PeriodKey } from './earnings'
import { EarningsStoreContext } from './earningsStore'
import { firebaseEarningsStore } from './firebaseEarningsStore'

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const PERIODS: { key: PeriodKey; label: string; empty: string }[] = [
  { key: 'today', label: 'Today', empty: 'today' },
  { key: 'week', label: 'This week', empty: 'this week' },
  { key: 'month', label: 'This month', empty: 'this month' },
]
const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`

/**
 * Prototype `#owner-earnings` (ADM-005): money from completed visits today, this week and this month, and the
 * services that brought it. A record, not a payment system. Periods and what counts: C-077.
 */
export function OwnerEarnings() {
  const injected = useContext(EarningsStoreContext)
  const store = useMemo(() => {
    try {
      return injected ?? firebaseEarningsStore()
    } catch {
      return null
    }
  }, [injected])
  const clock = useCallback(() => parlourDate(store ? store.now() : new Date()), [store])
  const [today, setToday] = useState(clock)
  // The installed app may stay open past midnight: look at the date again when it is shown and once a minute.
  useEffect(() => {
    const check = () => {
      setToday(clock())
    }
    check()
    document.addEventListener('visibilitychange', check)
    const timer = window.setInterval(check, 60_000)
    return () => {
      document.removeEventListener('visibilitychange', check)
      window.clearInterval(timer)
    }
  }, [clock])
  const [bookings, setBookings] = useState<EarningBooking[] | null>(null)
  const [failed, setFailed] = useState(false)
  // The phone could not reach the server, with nothing kept on it; a later answer clears it (CX-013, audit 4).
  const [offline, setOffline] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [chosen, setChosen] = useState<PeriodKey>('month')

  useEffect(() => {
    if (!store) {
      queueMicrotask(() => {
        setFailed(true)
      })
      return
    }
    // Bookings from the phone's cache are not an answer, even when some are there: the cache holds whatever other
    // screens kept (today's requests, say), so totals from it would be too low. Nothing shows before the server has
    // answered; offline (or "online" with no internet, after a while) the error state instead (CX-013, audit 4).
    const gate = serverGate(() => {
      setOffline(true)
    })
    const stop = store.watch(
      periodsFor(today).earliest,
      today,
      (list, meta) => {
        if (!gate.shows(true, meta)) return
        setOffline(false)
        setBookings(list)
      },
      () => {
        setFailed(true)
      },
    )
    return () => {
      gate.stop()
      stop()
    }
  }, [store, today, attempt])

  const summary = useMemo(() => (bookings ? summarise(bookings, today) : null), [bookings, today])

  let body
  if (failed || offline)
    body = (
      <ErrorState
        message="Couldn't load earnings."
        onRetry={() => {
          setFailed(false)
          setOffline(false)
          setBookings(null)
          setAttempt((n) => n + 1)
        }}
      />
    )
  else if (!summary) body = <Skeleton label="Loading earnings" />
  else {
    const s = summary[chosen]
    const meta = PERIODS.find((p) => p.key === chosen) ?? PERIODS[0]
    const title =
      chosen === 'month' ? MONTHS[Number(today.slice(5, 7)) - 1] : chosen === 'week' ? 'This week' : 'Today'
    body = (
      <>
        <div className="grid grid-cols-3 gap-2">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={chosen === p.key}
              onClick={() => {
                setChosen(p.key)
              }}
              className={`flex min-h-tap flex-col items-start justify-center rounded-control border px-3 py-2 text-left ${
                chosen === p.key
                  ? 'border-primary bg-primary text-primary-ink'
                  : 'border-line bg-surface text-ink'
              }`}
            >
              <span className="text-small">{p.label}</span>{' '}
              <span className="font-semibold break-words">{rupees(summary[p.key].total)}</span>
            </button>
          ))}
        </div>
        <section
          aria-labelledby="earnings-period"
          className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
        >
          <h2 id="earnings-period" className="text-small text-muted">
            {`${title} (completed visits)`}
          </h2>
          <p className="font-heading text-display">{rupees(s.total)}</p>
          <p className="text-small text-muted">
            {`${plural(s.visits, 'visit', 'visits')} · ${plural(s.noShows, 'no-show', 'no-shows')}`}
          </p>
          {s.top.length === 0 ? (
            <p className="text-muted">{`No completed visits yet ${meta.empty}.`}</p>
          ) : (
            <>
              <h3 id="earnings-top" className="font-semibold">
                Top services by revenue
              </h3>
              <ul
                aria-labelledby="earnings-top"
                className="flex flex-col gap-3 wide:grid wide:grid-cols-2 wide:items-start"
              >
                {s.top.map((t) => (
                  <li key={t.name} className="flex flex-col gap-1">
                    <span className="flex flex-wrap justify-between gap-x-3 text-small">
                      <span>{t.name}</span>
                      <span>{`${rupees(t.amount)} · ${String(t.share)}%`}</span>
                    </span>
                    <span aria-hidden="true" className="block h-2 overflow-hidden rounded-round bg-surface-2">
                      <span className="block h-full bg-primary" style={{ width: `${String(t.share)}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </>
    )
  }

  return (
    <section data-area="owner-area" className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Link
          to="/owner/settings"
          aria-label="Back to settings"
          className="min-h-tap min-w-tap inline-flex items-center justify-center rounded-round border border-line bg-surface"
        >
          <span aria-hidden="true">‹</span>
        </Link>
        <h1 className="font-heading text-heading">Earnings</h1>
      </div>
      {body}
      <p className="text-small text-muted">
        Money is paid at the parlour; this is a record, not a payment system.
      </p>
    </section>
  )
}
