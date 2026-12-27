import { useContext, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { serverGate } from '../firebase/serverAnswer'
import { EmptyState, ErrorState, Skeleton } from '../ui'
import { bookingDays, daySlots, timeLabel, type Held } from './availability'
import { shortDate } from './blocks'
import { firebaseSlotStore } from './firebaseSlotStore'
import { formatMinutes } from './packages'
import { rulesForCustomers } from './requestRules'
import { leftOutNote, type RebookState } from './rebook'
import { readSelection, selectionTotals } from './selection'
import { readSlot, SlotStoreContext, writeSlot, type SlotData } from './slotStore'

const PRIMARY =
  'inline-flex min-h-tap items-center rounded-round bg-primary px-5 font-semibold text-primary-ink'

type Slot = { date: string; time: string }

/**
 * What the phone's empty cache looks like: no hours (a missing settings document reads as closed every day), no
 * blocks, or no menu. From the cache that is not an answer — times could show as free, or the day as closed (CX-013).
 */
function mayBeEmptyCache(d: SlotData) {
  return (
    !d.blocks.length ||
    Object.values(d.settings.hours).every((h) => !h) ||
    (!d.menu.services.length && !d.menu.packages.length)
  )
}

/**
 * Prototype `#book-slots` (BKG-002): a strip of days and the free start times that fit the chosen services;
 * full times are greyed out and update live (AC-2). The chosen time is kept for the next step.
 */
export default function SlotsPage() {
  const injected = useContext(SlotStoreContext)
  const store = useMemo(() => injected ?? firebaseSlotStore(), [injected])
  const [data, setData] = useState<SlotData | null>(null)
  // Live holds per watched date: the day on screen and the day of her chosen time.
  const [heldByDate, setHeldByDate] = useState<Record<string, Held>>({})
  const [loadFailed, setLoadFailed] = useState(false)
  // Which listeners are offline (or had no server answer in time) with nothing usable kept on the phone (CX-013).
  const [unreachable, setUnreachable] = useState<Record<string, boolean>>({})
  const offline = Object.values(unreachable).some((on) => on)
  const mark = (source: string, on: boolean) => {
    setUnreachable((all) => ((all[source] ?? false) === on ? all : { ...all, [source]: on }))
  }
  const [attempt, setAttempt] = useState(0)
  const [date, setDate] = useState<string | null>(() => readSlot()?.date ?? null)
  const [slot, setSlot] = useState<Slot | null>(readSlot)
  const [, setTick] = useState(0)
  // CX-011: Book again names what it had to leave out — once: the note is taken out of this history entry, so
  // Back or a refresh never shows it again out of context.
  const location = useLocation()
  const navigate = useNavigate()
  const [left] = useState(() => {
    const rebook = location.state as Partial<RebookState> | null
    return Array.isArray(rebook?.left) ? rebook.left.filter((n) => typeof n === 'string') : []
  })
  useEffect(() => {
    if (location.state != null) void navigate(location.pathname, { replace: true, state: null })
  }, [location, navigate])

  useEffect(() => {
    const gate = serverGate(() => {
      mark('data', true)
    })
    const stop = store.watch(
      (next, meta) => {
        if (!gate.shows(mayBeEmptyCache(next), meta)) return
        mark('data', false)
        setData(next)
      },
      () => {
        setLoadFailed(true)
      },
    )
    return () => {
      gate.stop()
      stop()
    }
  }, [store, attempt])

  // Re-check every minute, so times that pass (or enter the notice period) disappear on an open screen (V-2).
  useEffect(() => {
    const id = setInterval(() => {
      setTick((n) => n + 1)
    }, 60_000)
    return () => {
      clearInterval(id)
    }
  }, [])

  const now = store.now()
  const minutes = data ? selectionTotals(readSelection(), data.menu).minutes : 0
  const days = data ? bookingDays(now, data.settings.rules) : []
  const plain = (d: string) =>
    data ? daySlots({ date: d, now, settings: data.settings, blocks: data.blocks, held: {}, minutes }) : null
  // Until she picks a day: the first day that has any times at all.
  const active =
    date && days.includes(date) ? date : (days.find((d) => plain(d)?.times.length) ?? days.at(0) ?? null)
  const watched = [...new Set([active, slot?.date].filter((d): d is string => Boolean(d)))].join(',')

  useEffect(() => {
    if (!watched) return
    // No holds from the phone's cache is not "nothing held": wait for the server, as for the data above (CX-013).
    const gates: ReturnType<typeof serverGate>[] = []
    const stops = watched.split(',').map((d) => {
      const gate = serverGate(() => {
        mark(`held:${d}`, true)
      })
      gates.push(gate)
      return store.watchHeld(
        d,
        (next, meta) => {
          if (!gate.shows(Object.keys(next).length === 0, meta)) return
          mark(`held:${d}`, false)
          setHeldByDate((all) => ({ ...all, [d]: next }))
        },
        () => {
          setLoadFailed(true)
        },
      )
    })
    return () => {
      gates.forEach((gate) => {
        gate.stop()
      })
      // A day no longer watched no longer counts.
      setUnreachable((all) => Object.fromEntries(Object.entries(all).filter(([k]) => !k.startsWith('held:'))))
      stops.forEach((stop) => {
        stop()
      })
    }
  }, [store, watched, attempt])

  if (loadFailed || offline)
    return (
      <ErrorState
        title="We couldn't load free times."
        message="Check your connection and try again."
        onRetry={() => {
          setLoadFailed(false)
          setUnreachable({})
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (!data) return <Skeleton lines={4} label="Loading free times" />

  if (!minutes)
    return (
      <section className="flex flex-col gap-4">
        <h1 className="font-heading text-heading">Pick a time</h1>
        <EmptyState
          title="Pick a service first"
          text="Choose what you would like done, then pick a time that fits."
          action={
            <Link to="/menu" className={PRIMARY}>
              See services
            </Link>
          }
        />
      </section>
    )

  const at = (d: string) =>
    daySlots({
      date: d,
      now,
      settings: data.settings,
      blocks: data.blocks,
      held: heldByDate[d] ?? {},
      minutes,
    })
  const today = active ? at(active) : null
  const heldReady = active ? active in heldByDate : false
  // Her chosen time is re-checked against everything current — holds, hours, blocks, rules, duration, the clock.
  const entry =
    slot && days.includes(slot.date) ? at(slot.date).times.find((t) => t.time === slot.time) : undefined
  const slotState = !slot
    ? 'none'
    : !entry
      ? 'gone'
      : !(slot.date in heldByDate)
        ? 'checking'
        : entry.full
          ? 'taken'
          : 'ok'
  const chosen = slotState === 'ok' || slotState === 'checking' ? slot : null
  const notice =
    slot && slotState === 'taken'
      ? `${timeLabel(slot.time)} was just taken. Please pick another time.`
      : slot && slotState === 'gone'
        ? `${timeLabel(slot.time)} on ${shortDate(slot.date)} is no longer available. Please pick another time.`
        : ''

  function pick(time: string) {
    if (!active) return
    const next = { date: active, time }
    writeSlot(next)
    setSlot(next)
  }

  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-heading text-heading">Pick a time</h1>
      {left.length > 0 && <p className="rounded-control bg-info-soft p-3 text-info">{leftOutNote(left)}</p>}
      <div role="group" aria-label="Day" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {days.map((d) => {
          const closed = plain(d)?.closed
          const [weekday, num] = shortDate(d).split(' ')
          return (
            <button
              key={d}
              type="button"
              aria-pressed={d === active}
              aria-label={closed ? `${shortDate(d)}, closed` : shortDate(d)}
              className={`flex min-h-tap min-w-tap shrink-0 flex-col items-center rounded-control border px-3 py-1 ${
                d === active ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface'
              } ${closed ? 'opacity-50' : ''}`}
              onClick={() => {
                setDate(d)
              }}
            >
              <span className="text-small">{weekday}</span> <b>{num}</b>
            </button>
          )
        })}
      </div>
      <p role="status" className={notice ? 'rounded-control bg-warning-soft p-3' : 'sr-only'}>
        {notice}
      </p>
      {today?.closed ? (
        <EmptyState title="Closed this day" text={today.closed} />
      ) : today && today.times.length > 0 && !heldReady ? (
        <Skeleton lines={2} label="Checking free times" />
      ) : today && today.times.length === 0 ? (
        <EmptyState title="No times left this day" text="Try another day." />
      ) : today && today.times.every((t) => t.full) ? (
        <EmptyState title="Fully booked this day" text="Try another day." />
      ) : null}
      {today && today.times.length > 0 && heldReady && (
        <div role="group" aria-label="Free times" className="grid grid-cols-3 gap-2">
          {today.times.map(({ time, full }) => {
            const on = chosen?.date === active && chosen.time === time
            return (
              <button
                key={time}
                type="button"
                disabled={full}
                aria-pressed={on}
                aria-label={full ? `${timeLabel(time)} full` : undefined}
                className={`min-h-tap rounded-control border font-semibold disabled:cursor-not-allowed disabled:border-line disabled:bg-surface disabled:text-muted disabled:line-through ${
                  on ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface'
                }`}
                onClick={() => {
                  pick(time)
                }}
              >
                {timeLabel(time)}
              </button>
            )
          })}
        </div>
      )}
      {today?.closures.map((c) => (
        <p key={c.start} className="text-small text-muted">
          {`Closed ${timeLabel(c.start)}–${timeLabel(c.end)}: ${c.reason}`}
        </p>
      ))}
      <p className="text-small text-muted">
        {`Times fit ${formatMinutes(minutes)} of services. ${rulesForCustomers(data.settings.rules)[0]}`}
      </p>
      <section
        aria-label="Your time"
        className="sticky bottom-above-tabbar z-30 -mx-4 flex items-center gap-3 border-t border-line bg-surface px-4 py-3"
      >
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{chosen ? timeLabel(chosen.time) : 'No time chosen'}</p>
          <p className="text-small text-muted">{chosen ? shortDate(chosen.date) : 'Pick a day and a time'}</p>
        </div>
        {slotState === 'ok' ? (
          <Link to="/book/details" className={PRIMARY}>
            Continue
          </Link>
        ) : (
          <span role="link" aria-disabled="true" className={`${PRIMARY} cursor-not-allowed opacity-50`}>
            Continue
          </span>
        )}
      </section>
    </section>
  )
}
