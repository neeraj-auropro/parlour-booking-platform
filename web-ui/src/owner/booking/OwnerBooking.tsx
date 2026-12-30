import { useContext, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { timeLabel } from '../../booking/availability'
import { shortDate } from '../../booking/blocks'
import { ItemList } from '../../booking/ItemList'
import { formatMinutes } from '../../booking/packages'
import { formatPhone } from '../../booking/phone'
import { whatsappLink, whatsappNumber } from '../../booking/whatsapp'
import { ownerMessage } from '../../notifications/ownerMessage'
import { rupees } from '../../booking/selection'
import { statusChip } from '../../booking/statusSteps'
import { serverGate } from '../../firebase/serverAnswer'
import { Button, ErrorState, Skeleton } from '../../ui'
import { firebaseOwnerBookingStore } from './firebaseOwnerBookingStore'
import { OwnerBookingStoreContext, type OwnerBookingData } from './ownerBookingStore'

/**
 * Prototype `#owner-booking` (BKG-010): one booking — who, when, what, Message on WhatsApp with a ready message for
 * its status (NTF-007) — and, once its start time has passed, Mark done (counts toward earnings) or No-show
 * (recorded against the customer). Today (ADM-001) opens it (C-043).
 */
export function OwnerBooking() {
  const { id = '' } = useParams()
  const injected = useContext(OwnerBookingStoreContext)
  const store = useMemo(() => injected ?? firebaseOwnerBookingStore(), [injected])
  const [data, setData] = useState<{ id: string; d: OwnerBookingData | null } | null>(null)
  const [failed, setFailed] = useState(false)
  // The booking the phone could not reach the server for, with nothing kept on it; a later answer clears it (audit 4).
  const [offlineId, setOfflineId] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [saveFailed, setSaveFailed] = useState(false)
  // Refused by the server: not past the start by its clock yet, or the booking changed meanwhile.
  const [refusedNow, setRefusedNow] = useState(false)
  const [, setTick] = useState(0)
  const [parlourName, setParlourName] = useState('')

  // A booking missing from the phone's cache is not an answer: never "Booking not found" before the server says so;
  // offline (or "online" with no internet, after a while) the error state instead (CX-013, audit 4).
  useEffect(() => {
    const gate = serverGate(() => {
      setOfflineId(id)
    })
    const stop = store.watch(
      id,
      (d, meta) => {
        if (!gate.shows(!d, meta)) return
        setOfflineId(null)
        setData({ id, d })
      },
      () => {
        setFailed(true)
      },
    )
    return () => {
      gate.stop()
      stop()
    }
  }, [store, id, attempt])
  useEffect(() => store.watchParlourName(setParlourName), [store])
  // Re-check every minute, so the buttons appear once the start time passes on an open screen.
  useEffect(() => {
    const t = setInterval(() => {
      setTick((n) => n + 1)
    }, 60_000)
    return () => {
      clearInterval(t)
    }
  }, [])

  async function mark(done: boolean, customerId: string) {
    setBusy(true)
    setSaveFailed(false)
    try {
      if (done) await store.markDone(id)
      else await store.markNoShow(id, customerId)
      setMessage(done ? 'Marked done.' : 'Marked as a no-show.')
    } catch (e) {
      setSaveFailed(true)
      setRefusedNow((e as { code?: unknown }).code === 'permission-denied')
    } finally {
      setBusy(false)
    }
  }

  const back = (
    <Link to="/owner" className="text-primary underline">
      Back to Today
    </Link>
  )
  if (failed || offlineId === id)
    return (
      <div data-area="owner-area" className="flex flex-col gap-4">
        <ErrorState
          message="Couldn't load this booking. Check your connection."
          onRetry={() => {
            setFailed(false)
            setOfflineId(null)
            setAttempt((n) => n + 1)
          }}
        />
      </div>
    )
  if (data?.id !== id) return <Skeleton label="Loading the booking" />
  if (!data.d)
    return (
      <div data-area="owner-area" className="flex flex-col gap-4">
        <h1 className="font-heading text-display">Booking not found</h1>
        {back}
      </div>
    )
  const { booking: b, customer } = data.d
  const start = new Date(`${b.date}T${b.start}:00+05:30`)
  const started = store.now() >= start
  const whatsapp = whatsappLink(
    customer.phone,
    ownerMessage(b, customer.name, parlourName, `${window.location.origin}/booking/${b.id}`),
  )
  const number = whatsappNumber(customer.phone) ?? ''

  return (
    <div data-area="owner-area" className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-heading text-display">{customer.name}</h1>
        <span className="rounded-round bg-surface-2 px-3 py-1 text-small font-semibold">
          {statusChip(b.status).label}
        </span>
      </div>
      {message && (
        <p role="status" className="rounded-control bg-success-soft p-3 text-success">
          {message}
        </p>
      )}
      <section
        aria-label="Booking"
        className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
      >
        <p className="font-semibold">
          {shortDate(b.date)} · {timeLabel(b.start)} · {formatMinutes(b.minutes)}
        </p>
        <ItemList items={b.items} />
        <p className="flex justify-between gap-3 border-t border-line pt-3 font-semibold">
          <span>Total</span>
          <span>{rupees(b.totalPrice)}</span>
        </p>
        {b.note && <p className="text-muted">Note: {b.note}</p>}
        {whatsapp && (
          <a
            href={whatsapp}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-tap flex-col items-center justify-center rounded-round border border-line px-5 py-2 text-center font-semibold"
          >
            <span>Message on WhatsApp</span>{' '}
            <span className="text-small font-normal text-muted">
              {number.startsWith('91') && number.length === 12 ? formatPhone(number.slice(2)) : `+${number}`}
            </span>
          </a>
        )}
      </section>
      {saveFailed && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {refusedNow
            ? "This booking can't be marked yet, or it has just changed. Try again in a minute."
            : "Couldn't save. Check your connection and try again."}
        </p>
      )}
      {b.status === 'confirmed' && b.reschedule && (
        <p className="rounded-control bg-info-soft p-3 text-info">
          She asked to move this booking. Answer that in Requests first.
        </p>
      )}
      {b.status === 'confirmed' &&
        !b.reschedule &&
        (started ? (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="success" loading={busy} onClick={() => void mark(true, b.customerId)}>
              Mark done
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void mark(false, b.customerId)}>
              No-show
            </Button>
          </div>
        ) : (
          <p className="text-muted">You can mark it from {timeLabel(b.start)}.</p>
        ))}
      {/* Prototype #owner-booking: her visits, no-shows and the owner's note (ADM-004). */}
      <Link
        to={`/owner/customers/${b.customerId}`}
        state={{ from: `/owner/booking/${b.id}` }}
        className="inline-flex min-h-tap items-center justify-center rounded-round px-5 font-semibold text-primary"
      >
        Customer history
      </Link>
      {back}
    </div>
  )
}
