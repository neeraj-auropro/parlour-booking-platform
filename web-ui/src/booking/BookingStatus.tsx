import { useContext, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button, Dialog, ErrorState, Skeleton } from '../ui'
import { BASE_CONTROL } from '../ui/Button'
import { calendarFile, messageLink } from './calendar'
import { CHIP_TONE, statusChip, statusSteps, type StepState } from './statusSteps'
import { DEFAULT_RULES } from './defaults'
import { BookingStoreContext, type ParlourContact, type SavedBooking } from './bookingStore'
import { firebaseBookingStore } from './firebaseBookingStore'
import { answerBy } from './answerBy'
import { serverGate } from '../firebase/serverAnswer'
import { ItemList } from './ItemList'
import { RescheduleDialog } from './RescheduleDialog'
import { formatMinutes } from './packages'
import { PushOffer } from '../push/PushOffer'
import { PAGE_TITLE_ID } from '../push/pushChoice'
import type { MessageKey } from '../i18n/catalogue'
import { useI18n } from '../i18n/useI18n'

/** The heading per status (an unknown status: "Your booking"). */
const TITLE: Record<string, MessageKey> = {
  requested: 'status.title.requested',
  confirmed: 'status.title.confirmed',
  declined: 'status.title.declined',
  cancelled: 'status.title.cancelled',
  done: 'status.title.done',
  'no-show': 'status.title.noShow',
  expired: 'status.title.expired',
  suggested: 'status.title.suggested',
}

/**
 * Her booking's status page (CX-009): live status chip, heading and timeline, the details, and the actions allowed
 * now. Built up by BKG-003 (waiting), BKG-007/008/009/010/011 (owner's answers), BKG-012 (cancel), BKG-013 (move).
 */
export default function BookingStatus() {
  const { id = '' } = useParams()
  const { t, fmt, lang } = useI18n()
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
  const [moveFailed, setMoveFailed] = useState(false)
  const loadTimes = useMemo(() => (date: string) => store.rescheduleTimes(id, date), [store, id])
  async function askMove(date: string, start: string) {
    setSendingMove(true)
    setMoveFailed(false)
    try {
      await store.reschedule(id, date, start)
      setMoving(false)
    } catch {
      setMoveFailed(true)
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
        message={t('status.loadFailed')}
        onRetry={() => {
          setFailed(false)
          setAttempt((n) => n + 1)
        }}
      />
    )
  if (booking?.id !== id) return <Skeleton label={t('status.loadingLabel')} />
  const b = booking.b
  if (!b)
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-heading text-heading">{t('status.notFound')}</h1>
        <Link to="/bookings" className="text-primary underline">
          {t('common.myBookings')}
        </Link>
      </div>
    )
  const chip = statusChip(b.status, lang)
  // the calendar file's own words stay English until LNG-004
  const parlourName = parlour?.name || 'the parlour'
  const date = fmt.date(b.date)
  const time = fmt.time(b.start)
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
          aria-label={t('status.chipLabel')}
          className={`inline-flex items-center rounded-round px-3 py-1 text-small font-semibold ${CHIP_TONE[chip.tone]}`}
        >
          <span className="sr-only">{`${t('status.chipPrefix')} `}</span>
          {chip.label}
        </p>
        <h1 id={PAGE_TITLE_ID} tabIndex={-1} className="font-heading text-heading">
          {t(TITLE[b.status] ?? 'status.title.other')}
        </h1>
        <p className="text-muted">
          {parlour?.name
            ? t('status.whenAt', { date, time, parlour: parlour.name })
            : t('status.when', { date, time })}
        </p>
      </div>
      {b.status === 'requested' && (
        <p className="text-muted">
          {b.createdAt
            ? t('status.requested.answerBy', { when: answerBy(b.createdAt, b.expiryHours, lang) })
            : t('status.requested.sending')}{' '}
          {t('status.requested.noAction')}
        </p>
      )}
      {/* NTF-003: the moment to offer notifications — she has just asked and is waiting for the answer. */}
      {b.status === 'requested' && <PushOffer />}
      {b.status === 'done' && (
        <div className="flex flex-col gap-3">
          <p className="text-muted">{t('status.done.text')}</p>
          <Link
            to={`/booking/${id}/review`}
            className="inline-flex min-h-tap items-center justify-center rounded-round bg-primary px-5 font-semibold text-primary-ink"
          >
            {t('status.done.review')}
          </Link>
        </div>
      )}
      {b.status === 'suggested' && b.suggestedDate && b.suggestedStart && (
        <div className="flex flex-col gap-3">
          <p className="font-semibold">
            {t('status.suggested.instead', {
              newDate: fmt.date(b.suggestedDate),
              newTime: fmt.time(b.suggestedStart),
              date,
              time,
            })}
          </p>
          {suggestionOpen(b, store.now()) ? (
            <>
              {b.suggestedAt && (
                <p className="text-muted">
                  {t('status.suggested.answerBy', { when: answerBy(b.suggestedAt, b.expiryHours, lang) })}
                </p>
              )}
              {acceptFailed && (
                <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
                  {t('status.acceptFailed')}
                </p>
              )}
              <Button loading={accepting} block onClick={() => void accept()}>
                {t('status.accept', { time: fmt.time(b.suggestedStart) })}
              </Button>
              <Button
                variant="secondary"
                block
                disabled={accepting}
                onClick={() => {
                  setAsking(true)
                }}
              >
                {t('status.suggested.decline')}
              </Button>
            </>
          ) : (
            <>
              <p className="text-muted">{t('status.suggested.passed')}</p>
              <Link
                to={`/booking/${id}/again`}
                className="inline-flex min-h-tap items-center justify-center rounded-round bg-primary px-5 font-semibold text-primary-ink"
              >
                {t('common.bookAgain')}
              </Link>
            </>
          )}
        </div>
      )}
      {b.status === 'expired' && (
        <div className="flex flex-col gap-3">
          <p className="text-muted">{t('status.expired.text')}</p>
          <Link
            to={`/booking/${id}/again`}
            className="inline-flex min-h-tap items-center justify-center rounded-round bg-primary px-5 font-semibold text-primary-ink"
          >
            {t('common.bookAgain')}
          </Link>
        </div>
      )}
      {b.status === 'no-show' && (
        <div className="flex flex-col gap-3">
          <p className="text-muted">{t('status.noShow.text')}</p>
          <Link
            to={`/booking/${id}/again`}
            className="inline-flex min-h-tap items-center justify-center rounded-round bg-primary px-5 font-semibold text-primary-ink"
          >
            {t('common.bookAgain')}
          </Link>
        </div>
      )}
      {b.status === 'cancelled' && (
        <div className="flex flex-col gap-3">
          <p className="text-muted">{t('status.cancelled.text')}</p>
          <Link
            to={`/booking/${id}/again`}
            className="inline-flex min-h-tap items-center justify-center rounded-round bg-primary px-5 font-semibold text-primary-ink"
          >
            {t('common.bookAgain')}
          </Link>
        </div>
      )}
      {b.status === 'declined' && (
        <div className="flex flex-col gap-3">
          <p className="rounded-control bg-danger-soft p-3 text-danger">
            {b.declineReason
              ? t('status.declined.reason', { reason: b.declineReason })
              : t('status.declined.noReason')}
          </p>
          <Link
            to={`/booking/${id}/again`}
            className="inline-flex min-h-tap items-center justify-center rounded-round bg-primary px-5 font-semibold text-primary-ink"
          >
            {t('common.bookAgain')}
          </Link>
        </div>
      )}
      {b.status === 'confirmed' && <p className="text-muted">{t('status.confirmed.text', { date, time })}</p>}
      <ol
        aria-label={t('status.progressLabel')}
        className="ml-2 flex flex-col gap-3 border-l-2 border-line pl-4"
      >
        {statusSteps(b.status, parlour?.name ?? '', lang).map((step) => (
          <li
            key={step.label}
            aria-current={step.state === 'now' ? 'step' : undefined}
            className={`relative before:absolute before:top-2 before:-left-5 before:size-3 before:rounded-full ${STEP_DOT[step.state]} ${
              step.state === 'todo' ? 'text-muted' : 'font-semibold'
            }`}
          >
            {step.label}
            {step.state !== 'now' && (
              <span className="sr-only">
                {` ${step.state === 'done' ? t('status.step.doneSr') : t('status.step.todoSr')}`}
              </span>
            )}
          </li>
        ))}
      </ol>
      <section
        aria-label={t('status.detailsLabel')}
        className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4"
      >
        <p className="font-semibold">{t('status.when', { date, time })}</p>
        <ItemList items={b.items} />
        <p className="font-semibold">
          {t('status.priceDuration', {
            price: fmt.money(b.totalPrice),
            duration: formatMinutes(b.minutes, lang),
          })}
        </p>
        {b.note && <p className="text-muted">{t('status.note', { note: b.note })}</p>}
      </section>
      {(calendar ?? message) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {calendar && (
            <a href={calendar} download="parlour-booking.ics" className={`${BASE_CONTROL} ${LINK_SECONDARY}`}>
              {t('status.addToCalendar')}
            </a>
          )}
          {message && (
            <a
              href={message}
              target="_blank"
              rel="noreferrer"
              aria-label={t('status.messageLabel')}
              className={`${BASE_CONTROL} ${LINK_SECONDARY} ${calendar ? '' : 'sm:col-span-2'}`}
            >
              {t('status.message')}
            </a>
          )}
        </div>
      )}
      {!parlour &&
        ['requested', 'suggested', 'confirmed'].includes(b.status) &&
        (parlourUnreachable ? (
          <ErrorState
            message={t('status.parlourLoadFailed')}
            onRetry={() => {
              setParlourUnreachable(false)
              setParlourAttempt((n) => n + 1)
            }}
          />
        ) : (
          <Skeleton label={t('status.parlourLoadingLabel')} />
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
            setMoveFailed(false)
            setMoving(true)
          }}
        />
      )}
      {b.status === 'confirmed' && b.reschedule && (
        <p className="rounded-control bg-info-soft p-3 text-info">
          {t('status.reschedule.waiting', {
            date: fmt.date(b.reschedule.date),
            time: fmt.time(b.reschedule.start),
          })}
        </p>
      )}
      {moving && (
        <RescheduleDialog
          date={b.date}
          load={loadTimes}
          busy={sendingMove}
          error={moveFailed ? t('status.move.failed') : ''}
          onAsk={(date, start) => void askMove(date, start)}
          onClose={() => {
            if (!sendingMove) setMoving(false)
          }}
        />
      )}
      {cancelFailed && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {t('status.cancel.failed')}
        </p>
      )}
      {asking && (
        <Dialog
          open
          title={t('status.cancel.title')}
          onClose={() => {
            if (!cancelling) setAsking(false)
          }}
        >
          <div className="flex flex-col gap-4">
            <p>{t('status.cancel.text', { date, time })}</p>
            <Button variant="danger" block loading={cancelling} onClick={() => void cancel()}>
              {t('status.cancel.confirm')}
            </Button>
            <Button
              variant="secondary"
              block
              disabled={cancelling}
              onClick={() => {
                setAsking(false)
              }}
            >
              {t('status.cancel.keep')}
            </Button>
          </div>
        </Dialog>
      )}
      <Link to="/bookings" className="text-primary underline">
        {t('common.myBookings')}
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
  const { t } = useI18n()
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
            {t('status.changeTime')}
          </Button>
        )}
        <Button variant="secondary" block onClick={onCancel}>
          {t('status.cancel.button')}
        </Button>
      </div>
    )
  return (
    <div className="flex flex-col gap-2 rounded-control bg-info-soft p-3 text-info">
      <p>
        {t(parlour.phone ? 'status.cutoff.callNumber' : 'status.cutoff.call', {
          count: parlour.cancelCutoffHours,
        })}
      </p>
      {parlour.phone ? (
        <a
          href={`tel:${parlour.phone.replace(/[^+\d]/g, '')}`}
          aria-label={t('status.callLabel', { phone: parlour.phone })}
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
