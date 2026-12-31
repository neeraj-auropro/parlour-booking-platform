import { useContext, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { serverGate } from '../firebase/serverAnswer'
import { LOCALE, type Language } from '../i18n/languages'
import { useI18n } from '../i18n/useI18n'
import { EmptyState, ErrorState, Skeleton } from '../ui'
import { bookingDays, daySlots, type Held } from './availability'
import { firebaseSlotStore } from './firebaseSlotStore'
import { formatMinutes } from './packages'
import { rulesForCustomers } from './requestRules'
import { leftOutNote, type RebookState } from './rebook'
import { readSelection, selectionTotals } from './selection'
import { mayBeEmptyCache, readSlot, SlotStoreContext, writeSlot, type SlotData } from './slotStore'

const PRIMARY =
  'inline-flex min-h-tap items-center rounded-round bg-primary px-5 font-semibold text-primary-ink'

type Slot = { date: string; time: string }

/**
 * A day chip's short weekday and day number ("Sun" and "20"), in the parlour's calendar (UTC instant, never the
 * phone's zone) with the digits 0–9 (C-082). `fmt` has no short weekday on its own yet (LNG-001's format.ts).
 */
function chipParts(date: string, lang: Language): [string, string] {
  const [y, m, d] = date.split('-').map(Number)
  const weekday = new Intl.DateTimeFormat(LOCALE[lang], {
    weekday: 'short',
    timeZone: 'UTC',
    numberingSystem: 'latn',
  }).format(new Date(Date.UTC(y, m - 1, d)))
  return [weekday, String(d)]
}

/**
 * Prototype `#book-slots` (BKG-002): a strip of days and the free start times that fit the chosen services;
 * full times are greyed out and update live (AC-2). The chosen time is kept for the next step.
 */
export default function SlotsPage() {
  const { t, fmt, lang } = useI18n()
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
    data
      ? daySlots({ date: d, now, settings: data.settings, blocks: data.blocks, held: {}, minutes, lang })
      : null
  // Until she picks a day: the first day that has any times at all.
  const active =
    date && days.includes(date) ? date : (days.find((d) => plain(d)?.times.length) ?? days.at(0) ?? null)
  const watched = [
    ...new Set([active, slot?.date].filter((d): d is string => typeof d === 'string' && d !== '')),
  ].join(',')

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
        title={t('slots.loadFailed')}
        message={t('common.retryHint')}
        onRetry={() => {
          setLoadFailed(false)
          setUnreachable({})
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (!data) return <Skeleton lines={4} label={t('slots.loadingLabel')} />

  if (!minutes)
    return (
      <section className="flex flex-col gap-4">
        <h1 className="font-heading text-heading">{t('slots.title')}</h1>
        <EmptyState
          title={t('slots.noService.title')}
          text={t('slots.noService.text')}
          action={
            <Link to="/menu" className={PRIMARY}>
              {t('slots.seeServices')}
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
      lang,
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
      ? t('slots.taken', { time: fmt.time(slot.time) })
      : slot && slotState === 'gone'
        ? t('slots.gone', { time: fmt.time(slot.time), date: fmt.date(slot.date) })
        : ''

  function pick(time: string) {
    if (!active) return
    const next = { date: active, time }
    writeSlot(next)
    setSlot(next)
  }

  return (
    <section className="flex flex-col gap-4">
      <h1 className="font-heading text-heading">{t('slots.title')}</h1>
      {left.length > 0 && (
        <p className="rounded-control bg-info-soft p-3 text-info">{leftOutNote(left, lang)}</p>
      )}
      <div
        role="group"
        aria-label={t('slots.dayLabel')}
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
      >
        {days.map((d) => {
          const closed = plain(d)?.closed
          const [weekday, num] = chipParts(d, lang)
          return (
            <button
              key={d}
              type="button"
              aria-pressed={d === active}
              aria-label={closed ? t('slots.dayClosedLabel', { date: fmt.date(d) }) : fmt.date(d)}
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
        <EmptyState title={t('slots.closedDay.title')} text={today.closed} />
      ) : today && today.times.length > 0 && !heldReady ? (
        <Skeleton lines={2} label={t('slots.checkingLabel')} />
      ) : today && today.times.length === 0 ? (
        <EmptyState title={t('slots.noTimes.title')} text={t('slots.tryAnotherDay')} />
      ) : today && today.times.every((t) => t.full) ? (
        <EmptyState title={t('slots.fullyBooked.title')} text={t('slots.tryAnotherDay')} />
      ) : null}
      {today && today.times.length > 0 && heldReady && (
        <div role="group" aria-label={t('slots.timesLabel')} className="grid grid-cols-3 gap-2">
          {today.times.map(({ time, full }) => {
            const on = chosen?.date === active && chosen.time === time
            return (
              <button
                key={time}
                type="button"
                disabled={full}
                aria-pressed={on}
                aria-label={full ? t('slots.fullTimeLabel', { time: fmt.time(time) }) : undefined}
                className={`min-h-tap rounded-control border font-semibold disabled:cursor-not-allowed disabled:border-line disabled:bg-surface disabled:text-muted disabled:line-through ${
                  on ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface'
                }`}
                onClick={() => {
                  pick(time)
                }}
              >
                {fmt.time(time)}
              </button>
            )
          })}
        </div>
      )}
      {today?.closures.map((c) => (
        <p key={c.start} className="text-small text-muted">
          {t('slots.closure', { start: fmt.time(c.start), end: fmt.time(c.end), reason: c.reason })}
        </p>
      ))}
      <p className="text-small text-muted">
        {`${t('slots.fitNote', { duration: formatMinutes(minutes, lang) })} ${rulesForCustomers(data.settings.rules, lang)[0]}`}
      </p>
      <section
        aria-label={t('slots.yourTimeLabel')}
        className="sticky bottom-above-tabbar z-30 -mx-4 flex items-center gap-3 border-t border-line bg-surface px-4 py-3"
      >
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{chosen ? fmt.time(chosen.time) : t('slots.noTime')}</p>
          <p className="text-small text-muted">{chosen ? fmt.date(chosen.date) : t('slots.noTimeHint')}</p>
        </div>
        {slotState === 'ok' ? (
          <Link to="/book/details" className={PRIMARY}>
            {t('common.continue')}
          </Link>
        ) : (
          <span role="link" aria-disabled="true" className={`${PRIMARY} cursor-not-allowed opacity-50`}>
            {t('common.continue')}
          </span>
        )}
      </section>
    </section>
  )
}
