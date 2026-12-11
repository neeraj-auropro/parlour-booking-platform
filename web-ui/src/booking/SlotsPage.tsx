import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { EmptyState, ErrorState, Skeleton } from '../ui'
import { bookingDays, daySlots, timeLabel, type Held } from './availability'
import { shortDate } from './blocks'
import { firebaseSlotStore } from './firebaseSlotStore'
import { formatMinutes } from './packages'
import { rulesForCustomers } from './requestRules'
import { readSelection, selectionTotals } from './selection'
import { readSlot, SlotStoreContext, writeSlot, type SlotData } from './slotStore'

const PRIMARY =
  'inline-flex min-h-tap items-center rounded-round bg-primary px-5 font-semibold text-primary-ink'

type Slot = { date: string; time: string }

/**
 * Prototype `#book-slots` (BKG-002): a strip of days and the free start times that fit the chosen services;
 * full times are greyed out and update live (AC-2). The chosen time is kept for the next step.
 */
export default function SlotsPage() {
  const injected = useContext(SlotStoreContext)
  const store = useMemo(() => injected ?? firebaseSlotStore(), [injected])
  const [data, setData] = useState<SlotData | null>(null)
  const [held, setHeld] = useState<{ date: string; held: Held } | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [date, setDate] = useState<string | null>(() => readSlot()?.date ?? null)
  const [slot, setSlot] = useState<Slot | null>(readSlot)
  const [notice, setNotice] = useState('')
  // Read by the live callbacks (kept current from handlers and callbacks, never during render).
  const dataRef = useRef<SlotData | null>(null)
  const slotRef = useRef<Slot | null>(slot)

  useEffect(
    () =>
      store.watch(
        (next) => {
          dataRef.current = next
          setData(next)
        },
        () => {
          setLoadFailed(true)
        },
      ),
    [store, attempt],
  )

  const now = store.now()
  const minutes = data ? selectionTotals(readSelection(), data.menu).minutes : 0
  const days = data ? bookingDays(now, data.settings.rules) : []
  const plain = (d: string) =>
    data ? daySlots({ date: d, now, settings: data.settings, blocks: data.blocks, held: {}, minutes }) : null
  // Until she picks a day: the first day that has any times at all.
  const active =
    date && days.includes(date) ? date : (days.find((d) => plain(d)?.times.length) ?? days.at(0) ?? null)

  useEffect(() => {
    if (!active) return
    return store.watchHeld(
      active,
      (next) => {
        setHeld({ date: active, held: next })
        // AC-2: if her chosen time has just filled up, clear it and tell her.
        const chosen = slotRef.current
        const d = dataRef.current
        if (!chosen || chosen.date !== active || !d) return
        const mins = selectionTotals(readSelection(), d.menu).minutes
        const day = daySlots({
          date: active,
          now: store.now(),
          settings: d.settings,
          blocks: d.blocks,
          held: next,
          minutes: mins,
        })
        if (day.times.some((t) => t.time === chosen.time && !t.full)) return
        slotRef.current = null
        writeSlot(null)
        setSlot(null)
        setNotice(`${timeLabel(chosen.time)} was just taken. Please pick another time.`)
      },
      () => {
        setLoadFailed(true)
      },
    )
  }, [store, active, attempt])

  if (loadFailed)
    return (
      <ErrorState
        title="We couldn't load free times."
        message="Check your connection and try again."
        onRetry={() => {
          setLoadFailed(false)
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

  const today = active
    ? daySlots({
        date: active,
        now,
        settings: data.settings,
        blocks: data.blocks,
        held: held?.date === active ? held.held : {},
        minutes,
      })
    : null

  function pick(time: string) {
    if (!active) return
    const next = { date: active, time }
    slotRef.current = next
    writeSlot(next)
    setSlot(next)
    setNotice('')
  }

  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-heading text-heading">Pick a time</h1>
      <div role="group" aria-label="Day" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {days.map((d) => {
          const closed = daySlots({
            date: d,
            now,
            settings: data.settings,
            blocks: data.blocks,
            held: {},
            minutes,
          }).closed
          const [weekday, num] = shortDate(d).split(' ')
          return (
            <button
              key={d}
              type="button"
              disabled={Boolean(closed)}
              aria-pressed={d === active}
              aria-label={closed ? `${weekday} ${num} closed` : undefined}
              title={closed ?? undefined}
              className={`flex min-h-tap min-w-tap shrink-0 flex-col items-center rounded-control border px-3 py-1 disabled:opacity-50 ${
                d === active ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface'
              }`}
              onClick={() => {
                setDate(d)
                setNotice('')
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
      ) : today && today.times.length === 0 ? (
        <EmptyState title="No times left this day" text="Try another day." />
      ) : today && today.times.every((t) => t.full) ? (
        <EmptyState title="Fully booked this day" text="Try another day." />
      ) : null}
      {today && today.times.length > 0 && (
        <div role="group" aria-label="Free times" className="grid grid-cols-3 gap-2">
          {today.times.map(({ time, full }) => {
            const on = slot?.date === active && slot.time === time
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
          <p className="font-semibold">{slot ? timeLabel(slot.time) : 'No time chosen'}</p>
          <p className="text-small text-muted">{slot ? shortDate(slot.date) : 'Pick a day and a time'}</p>
        </div>
        {slot ? (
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
