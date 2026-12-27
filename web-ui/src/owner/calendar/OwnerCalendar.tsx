import { useContext, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { timeLabel } from '../../booking/availability'
import { shortDate, type Block } from '../../booking/blocks'
import { parlourDate, type WeekHours } from '../../booking/slots'
import { CHIP_TONE, statusChip } from '../../booking/statusSteps'
import { serverGate } from '../../firebase/serverAnswer'
import { Button, ErrorState, Skeleton } from '../../ui'
import { firebaseBlockStore } from '../blocks/firebaseBlockStore'
import { BlockStoreContext } from '../blocks/blockStore'
import { firebaseHoursStore } from '../hours/firebaseHoursStore'
import { HoursStoreContext } from '../hours/hoursStore'
import { CalendarStoreContext } from './calendarStore'
import { firebaseCalendarStore } from './firebaseCalendarStore'
import { calendarDays, weekOf, type CalendarBooking } from './week'

const plusDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const monthOf = (date: string) =>
  new Intl.DateTimeFormat('en-IN', { month: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))

/**
 * Prototype `#owner-calendar` (ADM-002): the parlour week, Monday to Sunday. Each day shows whether it is closed,
 * its blocked times (to Days off) and its bookings in time order (each opens the booking).
 */
export function OwnerCalendar() {
  const injected = useContext(CalendarStoreContext)
  const store = useMemo(() => injected ?? firebaseCalendarStore(), [injected])
  const injectedBlocks = useContext(BlockStoreContext)
  const blockStore = useMemo(() => injectedBlocks ?? firebaseBlockStore(), [injectedBlocks])
  const injectedHours = useContext(HoursStoreContext)
  const hoursStore = useMemo(() => injectedHours ?? firebaseHoursStore(), [injectedHours])

  const today = parlourDate(store.now())
  const [offset, setOffset] = useState(0)
  const week = useMemo(() => weekOf(plusDays(today, offset * 7)), [today, offset])
  const from = week[0] ?? today
  const to = week[6] ?? today

  const [list, setList] = useState<{ from: string; rows: CalendarBooking[] } | null>(null)
  const [blocks, setBlocks] = useState<Block[] | null>(null)
  const [hours, setHours] = useState<WeekHours | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  // An empty week from the phone's cache is not an answer (CX-013).
  useEffect(() => {
    const gate = serverGate(() => {
      setFailed(true)
    })
    const stop = store.watch(
      from,
      to,
      (rows, meta) => {
        if (!gate.shows(!rows.length, meta)) return
        setList({ from, rows })
      },
      () => {
        setFailed(true)
      },
    )
    return () => {
      gate.stop()
      stop()
    }
  }, [store, from, to, attempt])
  useEffect(
    () =>
      blockStore.watch(setBlocks, () => {
        setFailed(true)
      }),
    [blockStore, attempt],
  )
  useEffect(
    () =>
      hoursStore.watch(setHours, () => {
        setFailed(true)
      }),
    [hoursStore, attempt],
  )

  const rows = list?.from === from ? list.rows : null
  let body
  if (failed && !rows)
    body = (
      <ErrorState
        message="Couldn't load the week. Check your connection."
        onRetry={() => {
          setFailed(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  else if (!rows || !blocks) body = <Skeleton lines={4} label="Loading the week" />
  else
    body = calendarDays(week, rows, blocks, hours).map((day) => (
      <section
        key={day.date}
        aria-labelledby={`day-${day.date}`}
        className="flex flex-col gap-2 rounded-card border border-line bg-surface p-3"
      >
        <h2 id={`day-${day.date}`} className="font-semibold">
          {shortDate(day.date)}
          {day.date === today && <span className="text-small text-muted"> · Today</span>}
        </h2>
        {day.closed && (
          <span className="self-start rounded-round bg-surface-2 px-3 py-1 text-small font-semibold">
            {day.closed}
          </span>
        )}
        {day.blocks.map((b) => (
          <Link
            key={b.id}
            to="/owner/blocks"
            className="flex min-h-tap items-center rounded-card bg-surface-2 px-3 text-small text-ink no-underline"
          >
            Blocked {timeLabel(b.start)} – {timeLabel(b.end)} · {b.reason}
          </Link>
        ))}
        {day.bookings.map((a) => {
          const chip = statusChip(a.status)
          return (
            <Link
              key={a.id}
              to={`/owner/booking/${a.id}`}
              className="flex min-h-tap items-center gap-3 rounded-card border border-line p-2 text-ink no-underline"
            >
              <span className="min-w-16 font-semibold">{timeLabel(a.start)}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold">{a.customerName}</span>
                <span className="text-small text-muted">{a.items.map((i) => i.name).join(', ')}</span>
              </span>
              <span
                className={`shrink-0 rounded-round px-3 py-1 text-small font-semibold ${CHIP_TONE[chip.tone]}`}
              >
                {chip.label}
              </span>
            </Link>
          )
        })}
        {!day.closed && !day.bookings.length && <p className="text-small text-muted">No bookings</p>}
      </section>
    ))

  return (
    <div data-area="owner-area" className="flex flex-col gap-4">
      <h1 className="font-heading text-display">Calendar · {monthOf(from)}</h1>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          onClick={() => {
            setOffset((n) => n - 1)
          }}
        >
          Previous week
        </Button>
        {offset !== 0 && (
          <Button
            variant="secondary"
            onClick={() => {
              setOffset(0)
            }}
          >
            This week
          </Button>
        )}
        <Button
          variant="secondary"
          onClick={() => {
            setOffset((n) => n + 1)
          }}
        >
          Next week
        </Button>
      </div>
      {body}
    </div>
  )
}
