import { useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { AuthBackendContext, type AuthUser } from '../auth/backend'
import { firebaseBackend } from '../auth/firebaseBackend'
import { useI18n } from '../i18n/useI18n'
import { Button, ErrorState, Skeleton } from '../ui'
import { daySlots, nearestFree, type Held } from './availability'
import { attemptId, BookingStoreContext, clearAttempt } from './bookingStore'
import { CustomerStoreContext } from './customerStore'
import { firebaseBookingStore } from './firebaseBookingStore'
import { firebaseCustomerStore } from './firebaseCustomerStore'
import { firebaseSlotStore } from './firebaseSlotStore'
import { ItemList } from './ItemList'
import { formatPhone } from './phone'
import { rulesForCustomers } from './requestRules'
import { formatMinutes } from './packages'
import { fullNote, MAX_ITEMS, readSelection, selectionTotals, writeSelection } from './selection'
import { SlotTaken } from './requestBooking'
import { mayBeEmptyCache, readSlot, SlotStoreContext, writeSlot, type SlotData } from './slotStore'
import { serverGate } from '../firebase/serverAnswer'

const CARD = 'flex flex-col gap-2 rounded-card border border-line bg-surface p-4'
const EYEBROW = 'text-small font-semibold text-muted uppercase'
const LINK =
  'inline-flex min-h-tap items-center justify-center rounded-round bg-primary px-5 font-semibold text-primary-ink'

function Back({ to, children, why }: { to: string; children: string; why: string }) {
  return (
    <>
      <p className="text-muted">{why}</p>
      <Link to={to} className={LINK}>
        {children}
      </Link>
    </>
  )
}

/** A sentence with one `<bold>…</bold>` part (CONVENTIONS §4 tag form): the bold word stays inside the sentence. */
function WithBold({ text }: { text: string }) {
  // "before <bold>word</bold> after" splits into [before, word, after]: the middle part is the bold one
  return <>{text.split(/<bold>|<\/bold>/).map((part, i) => (i === 1 ? <b key={i}>{part}</b> : part))}</>
}

type Details =
  | { uid: string; name: string; phone: string }
  | { uid: string; missing: true }
  | { uid: string; failed: true }

/**
 * Prototype `#book-confirm` (BKG-003): the chosen services, day and time, her details and the parlour's rules,
 * then "Request booking". The request is one create with an id kept for this attempt, so tapping twice or
 * retrying after a lost reply never makes two bookings (V-1).
 */
export default function ConfirmPage() {
  const { t, fmt, lang } = useI18n()
  const injectedAuth = useContext(AuthBackendContext)
  const injectedCustomers = useContext(CustomerStoreContext)
  const injectedSlots = useContext(SlotStoreContext)
  const injectedBookings = useContext(BookingStoreContext)
  const auth = useMemo(() => injectedAuth ?? firebaseBackend(), [injectedAuth])
  const customers = useMemo(() => injectedCustomers ?? firebaseCustomerStore(), [injectedCustomers])
  const slots = useMemo(() => injectedSlots ?? firebaseSlotStore(), [injectedSlots])
  const bookings = useMemo(() => injectedBookings ?? firebaseBookingStore(), [injectedBookings])
  const navigate = useNavigate()
  const state: unknown = useLocation().state
  const rawNote = state && typeof state === 'object' ? (state as { note?: unknown }).note : undefined
  const note = typeof rawNote === 'string' ? rawNote.slice(0, 300) : ''

  const [user, setUser] = useState<AuthUser | null | undefined>(undefined)
  const [details, setDetails] = useState<Details | null>(null)
  const [data, setData] = useState<SlotData | null>(null)
  const [held, setHeld] = useState<{ date: string; held: Held } | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  // No answer from the server yet for the slot data or the day's holds (CX-013); each clears when its answer comes.
  const [unreachable, setUnreachable] = useState({ data: false, held: false })
  const mark = (part: 'data' | 'held', on: boolean) => {
    setUnreachable((u) => (u[part] === on ? u : { ...u, [part]: on }))
  }
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<'offline' | 'changed' | null>(null)
  const [, setTick] = useState(0)
  const [slot, setSlot] = useState(readSlot)
  // Her time was refused because someone else's request took it first (BKG-005).
  const [justTaken, setJustTaken] = useState(false)

  // Re-check every minute, so a time that enters the notice period stops being offered on an open screen.
  useEffect(() => {
    const id = setInterval(() => {
      setTick((n) => n + 1)
    }, 60_000)
    return () => {
      clearInterval(id)
    }
  }, [])

  useEffect(() => auth.watch(setUser), [auth])
  const uid = user?.uid ?? null
  useEffect(() => {
    if (!uid) return
    let live = true
    void customers.loadDetails(uid).then(
      (d) => {
        if (live)
          setDetails(d?.name && d.phone ? { uid, name: d.name, phone: d.phone } : { uid, missing: true })
      },
      () => {
        if (live) setDetails({ uid, failed: true })
      },
    )
    return () => {
      live = false
    }
  }, [customers, uid, attempt])
  // An empty answer from the phone's cache (settings, blocks, menu or the day's holds) is not an answer (CX-013): a
  // request made on it could carry the default expiry hours or a time already held. Wait for the server, or fail.
  useEffect(() => {
    const gate = serverGate(() => {
      mark('data', true)
    })
    const stop = slots.watch(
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
  }, [slots, attempt])
  const slotDate = slot?.date ?? null
  useEffect(() => {
    if (!slotDate) return
    const gate = serverGate(() => {
      mark('held', true)
    })
    const stop = slots.watchHeld(
      slotDate,
      (h, meta) => {
        if (!gate.shows(Object.keys(h).length === 0, meta)) return
        mark('held', false)
        setHeld({ date: slotDate, held: h })
      },
      () => {
        setLoadFailed(true)
      },
    )
    return () => {
      gate.stop()
      stop()
    }
  }, [slots, slotDate, attempt])

  const totals = data ? selectionTotals(readSelection(), data.menu, lang) : null
  const mine = details?.uid === uid ? details : null

  let body: ReactNode
  if (loadFailed || unreachable.data || unreachable.held || (mine && 'failed' in mine))
    body = (
      <ErrorState
        message={t('confirm.loadFailed')}
        onRetry={() => {
          setLoadFailed(false)
          setUnreachable({ data: false, held: false })
          setDetails(null)
          setAttempt((n) => n + 1)
        }}
      />
    )
  else if (!data || !totals || user === undefined || (uid && !mine))
    body = <Skeleton label={t('confirm.loadingLabel')} />
  else if (!totals.items.length)
    body = (
      <Back to="/menu" why={t('confirm.nothingPicked')}>
        {t('confirm.chooseServices')}
      </Back>
    )
  else if (totals.items.length > MAX_ITEMS)
    body = (
      <Back to="/menu" why={fullNote(lang)}>
        {t('confirm.changeServices')}
      </Back>
    )
  else if (!slot)
    body = (
      <Back to="/book/slots" why={t('confirm.noTime')}>
        {t('confirm.pickTime')}
      </Back>
    )
  else if (!uid || !mine || 'missing' in mine)
    body = (
      <Back to="/book/details" why={t('confirm.noDetails')}>
        {t('confirm.addDetails')}
      </Back>
    )
  else if (held?.date !== slot.date) body = <Skeleton label={t('confirm.checkingLabel')} />
  else {
    const day = (now: Date, holds: Held) =>
      daySlots({
        date: slot.date,
        now,
        settings: data.settings,
        blocks: data.blocks,
        held: holds,
        minutes: totals.minutes,
        lang,
      })
    // The screen's own check, also handed to the request so it decides on the holds the server has (V-2).
    const isFree = (now: Date, holds: Held = held.held) =>
      day(now, holds).times.some((t) => t.time === slot.time && !t.full)
    const free = isFree(slots.now())
    const when = `${fmt.date(slot.date)} · ${fmt.time(slot.time)}`
    if (!free) {
      const nearest = nearestFree(day(slots.now(), held.held).times, slot.time)
      body = (
        <>
          <p role="status" className="rounded-control bg-danger-soft p-3 text-danger">
            {justTaken
              ? t('confirm.justTaken', { time: fmt.time(slot.time), date: fmt.date(slot.date) })
              : t('confirm.unavailable', { date: fmt.date(slot.date), time: fmt.time(slot.time) })}
          </p>
          {nearest.length > 0 ? (
            <div role="group" aria-label={t('confirm.nearestLabel')} className="flex flex-col gap-2">
              <p className="text-muted">{t('confirm.nearestIntro')}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {nearest.map((time) => (
                  <button
                    key={time}
                    type="button"
                    onClick={() => {
                      const next = { date: slot.date, time }
                      writeSlot(next)
                      setSlot(next)
                      setJustTaken(false)
                      setFailed(null)
                      // The chosen button goes away: move focus to the new time so it isn't lost.
                      requestAnimationFrame(() => {
                        document.getElementById('when')?.focus()
                      })
                    }}
                    className="min-h-tap rounded-control border border-line bg-surface px-3 font-semibold"
                  >
                    {fmt.time(time)}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-muted">{t('confirm.noneNearby')}</p>
          )}
          <Link to="/book/slots" className={LINK}>
            {t('confirm.pickAnother')}
          </Link>
        </>
      )
    } else {
      const done = (id: string) => {
        clearAttempt()
        writeSlot(null)
        writeSelection({ services: [], packages: [] })
        void navigate(`/booking/${id}`, { replace: true })
      }
      const request = async () => {
        // Checked again at the tap: the screen may have been open for a while.
        if (!isFree(slots.now())) {
          setTick((n) => n + 1)
          return
        }
        setBusy(true)
        setFailed(null)
        const id = attemptId(bookings.newId)
        try {
          await bookings.request(
            id,
            {
              customerId: uid,
              date: slot.date,
              start: slot.time,
              minutes: totals.minutes,
              items: totals.items,
              totalPrice: totals.price,
              note,
              expiryHours: data.settings.rules.requestExpiryHours,
            },
            (holds) => isFree(slots.now(), holds),
          )
          done(id)
        } catch (e) {
          // The reply may have been lost after the booking was made (V-1): if it exists and is hers, it worked.
          const made = await bookings.find(id).catch(() => null)
          if (made?.customerId === uid) {
            done(id)
            return
          }
          if (e instanceof SlotTaken) {
            // Show her time as the server saw it, with the nearest free times (AC-1).
            setHeld({ date: slot.date, held: e.held })
            setJustTaken(true)
          } else setFailed((e as { code?: unknown }).code === 'permission-denied' ? 'changed' : 'offline')
          setBusy(false)
        }
      }
      body = (
        <>
          <section aria-labelledby="when" className={CARD}>
            <h2 id="when" tabIndex={-1} className={EYEBROW}>
              {t('confirm.whenHeading')}
            </h2>
            <p className="font-semibold">{when}</p>
            <p className="text-small text-muted">{formatMinutes(totals.minutes, lang)}</p>
          </section>
          <section aria-labelledby="services" className={CARD}>
            <h2 id="services" className={EYEBROW}>
              {t('confirm.servicesHeading')}
            </h2>
            <ItemList items={totals.items} />
            <p className="flex justify-between gap-3 border-t border-line pt-3 font-semibold">
              <span>{t('confirm.total')}</span>
              <span>{fmt.money(totals.price)}</span>
            </p>
          </section>
          <section aria-labelledby="you" className={CARD}>
            <h2 id="you" className={EYEBROW}>
              {t('confirm.detailsHeading')}
            </h2>
            <p>
              {mine.name} · {formatPhone(mine.phone)}
            </p>
            {note && <p className="text-muted">{t('confirm.note', { note })}</p>}
            <Link to="/book/details" className="text-primary underline">
              {t('confirm.changeDetails')}
            </Link>
          </section>
          <p className="rounded-control bg-info-soft p-3 text-info">
            <WithBold text={t('confirm.requestNotice')} />
          </p>
          <ul className="list-disc pl-5 text-small text-muted">
            {rulesForCustomers(data.settings.rules, lang).map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          {failed && (
            <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
              {failed === 'changed' ? t('confirm.changed') : t('confirm.sendFailed')}
            </p>
          )}
          <Button block loading={busy} onClick={() => void request()}>
            {t('confirm.submit')}
          </Button>
        </>
      )
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Link
          to="/book/details"
          aria-label={t('confirm.backLabel')}
          className="min-h-tap min-w-tap inline-flex items-center justify-center rounded-round border border-line bg-surface"
        >
          <span aria-hidden="true">‹</span>
        </Link>
        <h1 className="font-heading text-heading">{t('confirm.title')}</h1>
      </div>
      {body}
    </div>
  )
}
