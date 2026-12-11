import { useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { AuthBackendContext, type AuthUser } from '../auth/backend'
import { firebaseBackend } from '../auth/firebaseBackend'
import { Button, ErrorState, Skeleton } from '../ui'
import { daySlots, timeLabel, type Held } from './availability'
import { shortDate } from './blocks'
import { attemptId, BookingStoreContext, clearAttempt } from './bookingStore'
import { CustomerStoreContext } from './customerStore'
import { firebaseBookingStore } from './firebaseBookingStore'
import { firebaseCustomerStore } from './firebaseCustomerStore'
import { firebaseSlotStore } from './firebaseSlotStore'
import { ItemList } from './ItemList'
import { formatPhone } from './phone'
import { rulesForCustomers } from './requestRules'
import { formatMinutes } from './packages'
import { readSelection, rupees, selectionTotals, writeSelection } from './selection'
import { readSlot, SlotStoreContext, writeSlot, type SlotData } from './slotStore'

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

type Details = { uid: string; name: string; phone: string } | { uid: string; missing: true }

/**
 * Prototype `#book-confirm` (BKG-003): the chosen services, day and time, her details and the parlour's rules,
 * then "Request booking". The request is one create with an id kept for this attempt, so tapping twice or
 * retrying after a lost reply never makes two bookings (V-1).
 */
export default function ConfirmPage() {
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
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [slot] = useState(readSlot)

  useEffect(() => auth.watch(setUser), [auth])
  const uid = user?.uid ?? null
  useEffect(() => {
    if (!uid) return
    let live = true
    void customers
      .loadDetails(uid)
      .catch(() => null)
      .then((d) => {
        if (live)
          setDetails(d?.name && d.phone ? { uid, name: d.name, phone: d.phone } : { uid, missing: true })
      })
    return () => {
      live = false
    }
  }, [customers, uid])
  useEffect(
    () =>
      slots.watch(setData, () => {
        setLoadFailed(true)
      }),
    [slots, attempt],
  )
  const slotDate = slot?.date ?? null
  useEffect(() => {
    if (!slotDate) return
    return slots.watchHeld(
      slotDate,
      (h) => {
        setHeld({ date: slotDate, held: h })
      },
      () => {
        setLoadFailed(true)
      },
    )
  }, [slots, slotDate, attempt])

  const totals = data ? selectionTotals(readSelection(), data.menu) : null
  const mine = details?.uid === uid ? details : null

  let body: ReactNode
  if (loadFailed)
    body = (
      <ErrorState
        message="Couldn't load your booking. Check your connection."
        onRetry={() => {
          setLoadFailed(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  else if (!data || !totals || user === undefined || (uid && !mine))
    body = <Skeleton label="Loading your booking" />
  else if (!totals.items.length)
    body = (
      <Back to="/menu" why="Nothing picked yet. Choose at least one service first.">
        Choose services
      </Back>
    )
  else if (!slot)
    body = (
      <Back to="/book/slots" why="Pick a time for your visit first.">
        Pick a time
      </Back>
    )
  else if (!uid || !mine || 'missing' in mine)
    body = (
      <Back to="/book/details" why="Add your name and number first, so the parlour can reach you.">
        Add your details
      </Back>
    )
  else if (held?.date !== slot.date) body = <Skeleton label="Checking your time" />
  else {
    const day = daySlots({
      date: slot.date,
      now: slots.now(),
      settings: data.settings,
      blocks: data.blocks,
      held: held.held,
      minutes: totals.minutes,
    })
    const free = day.times.some((t) => t.time === slot.time && !t.full)
    const when = `${shortDate(slot.date)} · ${timeLabel(slot.time)}`
    if (!free)
      body = (
        <>
          <p role="status" className="rounded-control bg-danger-soft p-3 text-danger">
            {when} is no longer available. Please pick another time.
          </p>
          <Link to="/book/slots" className={LINK}>
            Pick another time
          </Link>
        </>
      )
    else {
      const request = async () => {
        setBusy(true)
        setFailed(false)
        const id = attemptId(bookings.newId)
        try {
          await bookings.request(id, {
            customerId: uid,
            date: slot.date,
            start: slot.time,
            minutes: totals.minutes,
            items: totals.items,
            totalPrice: totals.price,
            note,
            expiryHours: data.settings.rules.requestExpiryHours,
          })
          clearAttempt()
          writeSlot(null)
          writeSelection({ services: [], packages: [] })
          void navigate(`/booking/${id}`, { replace: true })
        } catch {
          setFailed(true)
          setBusy(false)
        }
      }
      body = (
        <>
          <section aria-labelledby="when" className={CARD}>
            <h2 id="when" className={EYEBROW}>
              When
            </h2>
            <p className="font-semibold">{when}</p>
            <p className="text-small text-muted">{formatMinutes(totals.minutes)}</p>
          </section>
          <section aria-labelledby="services" className={CARD}>
            <h2 id="services" className={EYEBROW}>
              Services
            </h2>
            <ItemList items={totals.items} />
            <p className="flex justify-between gap-3 border-t border-line pt-3 font-semibold">
              <span>Total (pay at the parlour)</span>
              <span>{rupees(totals.price)}</span>
            </p>
          </section>
          <section aria-labelledby="you" className={CARD}>
            <h2 id="you" className={EYEBROW}>
              Your details
            </h2>
            <p>
              {mine.name} · {formatPhone(mine.phone)}
            </p>
            {note && <p className="text-muted">Note: {note}</p>}
            <Link to="/book/details" className="text-primary underline">
              Change details
            </Link>
          </section>
          <p className="rounded-control bg-info-soft p-3 text-info">
            This is a <b>request</b>. Nothing is booked until the parlour confirms.
          </p>
          <ul className="list-disc pl-5 text-small text-muted">
            {rulesForCustomers(data.settings.rules).map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          {failed && (
            <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
              Couldn&apos;t send your request. Check your connection and try again.
            </p>
          )}
          <Button block loading={busy} onClick={() => void request()}>
            Request booking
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
          aria-label="Back to your details"
          className="min-h-tap min-w-tap inline-flex items-center justify-center rounded-round border border-line bg-surface"
        >
          <span aria-hidden="true">‹</span>
        </Link>
        <h1 className="font-heading text-heading">Review &amp; request</h1>
      </div>
      {body}
    </div>
  )
}
