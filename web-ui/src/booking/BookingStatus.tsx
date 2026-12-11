import { useContext, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ErrorState, Skeleton } from '../ui'
import { timeLabel } from './availability'
import { shortDate } from './blocks'
import { BookingStoreContext, type SavedBooking } from './bookingStore'
import { firebaseBookingStore } from './firebaseBookingStore'
import { answerBy } from './answerBy'
import { ItemList } from './ItemList'
import { formatMinutes } from './packages'
import { rupees } from './selection'

/** BKG-003: the waiting state of her booking (the full status page with every state comes later). */
export default function BookingStatus() {
  const { id = '' } = useParams()
  const injected = useContext(BookingStoreContext)
  const store = useMemo(() => injected ?? firebaseBookingStore(), [injected])
  const [booking, setBooking] = useState<{ id: string; b: SavedBooking | null } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(
    () =>
      store.watch(
        id,
        (b) => {
          setBooking({ id, b })
        },
        () => {
          setFailed(true)
        },
      ),
    [store, id, attempt],
  )

  if (failed)
    return (
      <ErrorState
        message="Couldn't load this booking. Check your connection."
        onRetry={() => {
          setFailed(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (booking?.id !== id) return <Skeleton label="Loading your booking" />
  const b = booking.b
  if (!b)
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-heading text-heading">Booking not found</h1>
        <Link to="/bookings" className="text-primary underline">
          My bookings
        </Link>
      </div>
    )
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-heading text-heading">
        {b.status === 'requested'
          ? 'Waiting for the parlour to confirm'
          : b.status === 'confirmed'
            ? "You're booked!"
            : b.status === 'declined'
              ? 'Request declined'
              : 'Your booking'}
      </h1>
      {b.status === 'requested' && (
        <p className="text-muted">
          {b.createdAt
            ? `The parlour will answer by ${answerBy(b.createdAt, b.expiryHours)}.`
            : 'Sending your request…'}{' '}
          You don&apos;t need to do anything now.
        </p>
      )}
      {b.status === 'declined' && (
        <div className="flex flex-col gap-3">
          <p className="rounded-control bg-danger-soft p-3 text-danger">
            {b.declineReason ? `Reason: ${b.declineReason}` : 'The parlour could not take this booking.'}
          </p>
          <Link
            to="/menu"
            className="inline-flex min-h-tap items-center justify-center rounded-round bg-primary px-5 font-semibold text-primary-ink"
          >
            Book again
          </Link>
        </div>
      )}
      {b.status === 'confirmed' && (
        <p className="text-muted">
          See you on {shortDate(b.date)} at {timeLabel(b.start)}. Pay at the parlour after your visit.
        </p>
      )}
      <section
        aria-label="Your booking"
        className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
      >
        <p className="font-semibold">
          {shortDate(b.date)} · {timeLabel(b.start)}
        </p>
        <ItemList items={b.items} />
        <p className="font-semibold">
          {rupees(b.totalPrice)} · {formatMinutes(b.minutes)}
        </p>
        {b.note && <p className="text-muted">Note: {b.note}</p>}
      </section>
      <Link to="/bookings" className="text-primary underline">
        My bookings
      </Link>
    </div>
  )
}
