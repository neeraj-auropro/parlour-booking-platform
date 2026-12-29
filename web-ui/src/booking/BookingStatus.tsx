import { useContext, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button, Dialog, ErrorState, Skeleton } from '../ui'
import { BASE_CONTROL } from '../ui/Button'
import { calendarFile, messageLink } from './calendar'
import { CHIP_TONE, statusChip, statusSteps, type StepState } from './statusSteps'
import { timeLabel } from './availability'
import { shortDate } from './blocks'
import { DEFAULT_RULES } from './defaults'
import { BookingStoreContext, type ParlourContact, type SavedBooking } from './bookingStore'
import { firebaseBookingStore } from './firebaseBookingStore'
import { answerBy } from './answerBy'
import { serverGate } from '../firebase/serverAnswer'
import { ItemList } from './ItemList'
import { RescheduleDialog } from './RescheduleDialog'
import { formatMinutes } from './packages'
import { rupees } from './selection'
import { PushOffer } from '../push/PushOffer'
import { PAGE_TITLE_ID } from '../push/pushChoice'

/**
 * Her booking's status page (CX-009): live status chip, heading and timeline, the details, and the actions allowed
 * now. Built up by BKG-003 (waiting), BKG-007/008/009/010/011 (owner's answers), BKG-012 (cancel), BKG-013 (move).
 */
export default function BookingStatus() {
  const { id = '' } = useParams()
  const injected = useContext(BookingStoreContext)
  const store = useMemo(() => injected ?? firebaseBookingStore(), [injected])
  const [booking, setBooking] = useState<{ id: string; b: SavedBooking | null } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // The parlour's settings (cut-off, WhatsApp number): null until known. An empty answer from the phone's cache is not
  // an answer, so no action is offered on default values (CX-013): she sees loading, or "couldn't load" with Try again.
  const [parlour, setParlour] = useState<ParlourContact | null>(null)
  const [parlourUnreachable, setParlourUnreachable] = useState(false)
  const [parlourAttempt, setParlourAttempt] = useState(0)
  const [asking, setAsking] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [cancelFailed, setCancelFailed] = useState(false)
  // The server refused: the cut-off (or her time) has passed by its clock — she calls instead.
  const [tooLate, setTooLate] = useState(false)
  const [, setTick] = useState(0)

  // Re-check every minute, so the page moves into the cut-off on its own while it is open.
  useEffect(() => {
    const t = setInterval(() => {
      setTick((n) => n + 1)
    }, 60_000)
    return () => {
      clearInterval(t)
    }
  }, [])

  useEffect(() => {
    const gate = serverGate(() => {
      setParlourUnreachable(true)
    })
    const stop = store.watchParlour(
      (p, meta) => {
        if (!gate.shows(p === null, meta)) return
        // No settings document on the server: the parlour has not set any, so the defaults are the rules (SET-011).
        setParlour(p ?? { cancelCutoffHours: DEFAULT_RULES.cancelCutoffHours, phone: '', name: '' })
      },
      () => {
        setParlourUnreachable(true)
      },
    )
    return () => {
      gate.stop()
      stop()
    }
  }, [store, parlourAttempt])

  const [moving, setMoving] = useState(false)
  const [sendingMove, setSendingMove] = useState(false)
  const [moveError, setMoveError] = useState('')
  const loadTimes = useMemo(() => (date: string) => store.rescheduleTimes(id, date), [store, id])
  async function askMove(date: string, start: string) {
    setSendingMove(true)
    setMoveError('')
    try {
      await store.reschedule(id, date, start)
      setMoving(false)
    } catch {
      setMoveError("Couldn't ask for that time. It may have just been taken — pick another, or try again.")
    } finally {
      setSendingMove(false)
    }
  }
  const [accepting, setAccepting] = useState(false)
  const [acceptFailed, setAcceptFailed] = useState(false)
  async function accept() {
    setAccepting(true)
    setAcceptFailed(false)
    try {
      await store.accept(id)
    } catch {
      setAcceptFailed(true)
    } finally {
      setAccepting(false)
    }
  }

  async function cancel() {
    setCancelling(true)
    setCancelFailed(false)
    try {
      await store.cancel(id)
      setAsking(false)
    } catch (e) {
      if ((e as { code?: unknown }).code === 'permission-denied') setTooLate(true)
      else setCancelFailed(true)
      setAsking(false)
    } finally {
      setCancelling(false)
    }
  }

  useEffect(() => {
    // "Not found" from the phone's empty cache is not an answer (CX-013): wait for the server, or say it couldn't load.
    const gate = serverGate(() => {
      setFailed(true)
    })
    const stop = store.watch(
      id,
      (b, meta) => {
        if (!gate.shows(b === null, meta)) return
        setFailed(false)
        setBooking({ id, b })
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
  const chip = statusChip(b.status)
  const parlourName = parlour?.name || 'the parlour'
  const now = store.now()
  const message =
    ['requested', 'suggested', 'confirmed'].includes(b.status) && parlour
      ? messageLink(parlour.phone, b)
      : null
  const calendar =
    b.status === 'confirmed' && now < new Date(`${b.date}T${b.start}:00+05:30`)
      ? `data:text/calendar;charset=utf-8,${encodeURIComponent(calendarFile(id, b, parlourName, now))}`
      : null
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-2 rounded-card border border-line bg-surface p-4 text-center">
        <p
          role="status"
          aria-label="Booking status"
          className={`inline-flex items-center rounded-round px-3 py-1 text-small font-semibold ${CHIP_TONE[chip.tone]}`}
        >
          <span className="sr-only">Status: </span>
          {chip.label}
        </p>
        <h1 id={PAGE_TITLE_ID} tabIndex={-1} className="font-heading text-heading">
          {b.status === 'requested'
            ? 'Waiting for the parlour to confirm'
            : b.status === 'confirmed'
              ? "You're booked!"
              : b.status === 'declined'
                ? 'Request declined'
                : b.status === 'cancelled'
                  ? 'Booking cancelled'
                  : b.status === 'done'
                    ? 'Thanks for visiting!'
                    : b.status === 'no-show'
                      ? 'Missed appointment'
                      : b.status === 'expired'
                        ? 'Request expired'
                        : b.status === 'suggested'
                          ? 'The parlour suggests another time'
                          : 'Your booking'}
        </h1>
        <p className="text-muted">
          {`${shortDate(b.date)} · ${timeLabel(b.start)}${parlour?.name ? ` · ${parlour.name}` : ''}`}
        </p>
      </div>
      {b.status === 'requested' && (
        <p className="text-muted">
          {b.createdAt
            ? `The parlour will answer by ${answerBy(b.createdAt, b.expiryHours)}.`
            : 'Sending your request…'}{' '}
          You don&apos;t need to do anything now.
        </p>
      )}
      {/* NTF-003: the moment to offer notifications — she has just asked and is waiting for the answer. */}
      {b.status === 'requested' && <PushOffer />}
      {b.status === 'done' && (
        <div className="flex flex-col gap-3">
          <p className="text-muted">We hope you loved it. A short review helps the parlour a lot.</p>
          <Link
            to={`/booking/${id}/review`}
            className="inline-flex min-h-tap items-center justify-center rounded-round bg-primary px-5 font-semibold text-primary-ink"
          >
            Leave a review
          </Link>
        </div>
      )}
      {b.status === 'suggested' && b.suggestedDate && b.suggestedStart && (
        <div className="flex flex-col gap-3">
          <p className="font-semibold">
            {`${shortDate(b.suggestedDate)} at ${timeLabel(b.suggestedStart)} instead of ${shortDate(b.date)} at ${timeLabel(b.start)}.`}
          </p>
          {suggestionOpen(b, store.now()) ? (
            <>
              {b.suggestedAt && (
                <p className="text-muted">Please answer by {answerBy(b.suggestedAt, b.expiryHours)}.</p>
              )}
              {acceptFailed && (
                <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
                  Couldn&apos;t accept. It may have expired, or check your connection and try again.
                </p>
              )}
              <Button loading={accepting} block onClick={() => void accept()}>
                {`Accept ${timeLabel(b.suggestedStart)}`}
              </Button>
              <Button
                variant="secondary"
                block
                disabled={accepting}
                onClick={() => {
                  setAsking(true)
                }}
              >
                No, thanks
              </Button>
            </>
          ) : (
            <>
              <p className="text-muted">The time to answer has passed. Please book again.</p>
              <Link
                to={`/booking/${id}/again`}
                className="inline-flex min-h-tap items-center justify-center rounded-round bg-primary px-5 font-semibold text-primary-ink"
              >
                Book again
              </Link>
            </>
          )}
        </div>
      )}
      {b.status === 'expired' && (
        <div className="flex flex-col gap-3">
          <p className="text-muted">
            The parlour couldn&apos;t answer in time, so the time was released. Please choose another time.
          </p>
          <Link
            to={`/booking/${id}/again`}
            className="inline-flex min-h-tap items-center justify-center rounded-round bg-primary px-5 font-semibold text-primary-ink"
          >
            Book again
          </Link>
        </div>
      )}
      {b.status === 'no-show' && (
        <div className="flex flex-col gap-3">
          <p className="text-muted">
            The parlour marked this appointment as missed. You're welcome to book again.
          </p>
          <Link
            to={`/booking/${id}/again`}
            className="inline-flex min-h-tap items-center justify-center rounded-round bg-primary px-5 font-semibold text-primary-ink"
          >
            Book again
          </Link>
        </div>
      )}
      {b.status === 'cancelled' && (
        <div className="flex flex-col gap-3">
          <p className="text-muted">The time is free again for others.</p>
          <Link
            to={`/booking/${id}/again`}
            className="inline-flex min-h-tap items-center justify-center rounded-round bg-primary px-5 font-semibold text-primary-ink"
          >
            Book again
          </Link>
        </div>
      )}
      {b.status === 'declined' && (
        <div className="flex flex-col gap-3">
          <p className="rounded-control bg-danger-soft p-3 text-danger">
            {b.declineReason ? `Reason: ${b.declineReason}` : 'The parlour could not take this booking.'}
          </p>
          <Link
            to={`/booking/${id}/again`}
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
      <ol aria-label="Progress" className="ml-2 flex flex-col gap-3 border-l-2 border-line pl-4">
        {statusSteps(b.status, parlourName).map((step) => (
          <li
            key={step.label}
            aria-current={step.state === 'now' ? 'step' : undefined}
            className={`relative before:absolute before:top-2 before:-left-5 before:size-3 before:rounded-full ${STEP_DOT[step.state]} ${
              step.state === 'todo' ? 'text-muted' : 'font-semibold'
            }`}
          >
            {step.label}
            {step.state !== 'now' && (
              <span className="sr-only">{step.state === 'done' ? ' (done)' : ' (to come)'}</span>
            )}
          </li>
        ))}
      </ol>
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
      {(calendar ?? message) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {calendar && (
            <a href={calendar} download="parlour-booking.ics" className={`${BASE_CONTROL} ${LINK_SECONDARY}`}>
              Add to calendar
            </a>
          )}
          {message && (
            <a
              href={message}
              target="_blank"
              rel="noreferrer"
              aria-label="Message the parlour on WhatsApp"
              className={`${BASE_CONTROL} ${LINK_SECONDARY} ${calendar ? '' : 'sm:col-span-2'}`}
            >
              Message
            </a>
          )}
        </div>
      )}
      {!parlour &&
        ['requested', 'suggested', 'confirmed'].includes(b.status) &&
        (parlourUnreachable ? (
          <ErrorState
            message="Couldn't load the parlour's details, so some actions must wait. Check your connection."
            onRetry={() => {
              setParlourUnreachable(false)
              setParlourAttempt((n) => n + 1)
            }}
          />
        ) : (
          <Skeleton label="Loading the parlour's details" />
        ))}
      {parlour && (
        <CancelArea
          booking={b}
          now={now}
          tooLate={tooLate}
          parlour={parlour}
          onCancel={() => {
            setAsking(true)
          }}
          onMove={() => {
            setMoveError('')
            setMoving(true)
          }}
        />
      )}
      {b.status === 'confirmed' && b.reschedule && (
        <p className="rounded-control bg-info-soft p-3 text-info">
          {`You asked to move it to ${shortDate(b.reschedule.date)} at ${timeLabel(b.reschedule.start)}. Waiting for the parlour.`}
        </p>
      )}
      {moving && (
        <RescheduleDialog
          date={b.date}
          load={loadTimes}
          busy={sendingMove}
          error={moveError}
          onAsk={(date, start) => void askMove(date, start)}
          onClose={() => {
            if (!sendingMove) setMoving(false)
          }}
        />
      )}
      {cancelFailed && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          Couldn&apos;t cancel. Check your connection and try again.
        </p>
      )}
      {asking && (
        <Dialog
          open
          title="Cancel your booking?"
          onClose={() => {
            if (!cancelling) setAsking(false)
          }}
        >
          <div className="flex flex-col gap-4">
            <p>
              {shortDate(b.date)} at {timeLabel(b.start)}. The time will be offered to others.
            </p>
            <Button variant="danger" block loading={cancelling} onClick={() => void cancel()}>
              Yes, cancel
            </Button>
            <Button
              variant="secondary"
              block
              disabled={cancelling}
              onClick={() => {
                setAsking(false)
              }}
            >
              Keep booking
            </Button>
          </div>
        </Dialog>
      )}
      <Link to="/bookings" className="text-primary underline">
        My bookings
      </Link>
    </div>
  )
}

const STEP_DOT: Record<StepState, string> = {
  done: 'before:bg-success',
  now: 'before:bg-primary before:ring-4 before:ring-primary-soft',
  todo: 'before:bg-line',
}
const LINK_SECONDARY = 'border-line bg-surface text-ink'

/**
 * BKG-012: Cancel booking while it may be cancelled — a request not yet answered any time before it starts
 * (C-042), a confirmed booking until the cut-off; inside the cut-off, the parlour's number to call instead (AC-2).
 */
function CancelArea({
  booking,
  now,
  tooLate,
  parlour,
  onCancel,
  onMove,
}: {
  booking: SavedBooking
  now: Date
  tooLate: boolean
  parlour: ParlourContact
  onCancel: () => void
  onMove: () => void
}) {
  if (booking.status !== 'requested' && booking.status !== 'confirmed') return null // (A suggestion is answered with Accept / No, thanks — BKG-009.)
  const start = new Date(`${booking.date}T${booking.start}:00+05:30`)
  if (now >= start && !tooLate) return null
  const cutoff = start.getTime() - parlour.cancelCutoffHours * 3_600_000
  if (!tooLate && (booking.status === 'requested' || now.getTime() <= cutoff))
    return (
      <div className="flex flex-col gap-2">
        {/* BKG-013: a confirmed booking can be moved (once at a time) while it can still be cancelled. */}
        {booking.status === 'confirmed' && !booking.reschedule && (
          <Button variant="secondary" block onClick={onMove}>
            Change time
          </Button>
        )}
        <Button variant="secondary" block onClick={onCancel}>
          Cancel booking
        </Button>
      </div>
    )
  const hours = `${String(parlour.cancelCutoffHours)} hour${parlour.cancelCutoffHours === 1 ? '' : 's'}`
  return (
    <div className="flex flex-col gap-2 rounded-control bg-info-soft p-3 text-info">
      <p>
        {`It's less than ${hours} before your appointment, so it can't be cancelled here. Please call the parlour${
          parlour.phone ? ':' : '.'
        }`}
      </p>
      {parlour.phone ? (
        <a
          href={`tel:${parlour.phone.replace(/[^+\d]/g, '')}`}
          aria-label={`Call ${parlour.phone}`}
          className="font-semibold underline"
        >
          {parlour.phone}
        </a>
      ) : null}
    </div>
  )
}

/** A suggestion can be answered until her time to answer ends or the suggested time starts (BKG-009). */
function suggestionOpen(b: SavedBooking, now: Date): boolean {
  const answer = (b.suggestedAt ?? now).getTime() + b.expiryHours * 3_600_000
  const start = Date.parse(`${b.suggestedDate ?? ''}T${b.suggestedStart ?? ''}:00+05:30`)
  return now.getTime() < Math.min(answer, Number.isFinite(start) ? start : answer)
}
