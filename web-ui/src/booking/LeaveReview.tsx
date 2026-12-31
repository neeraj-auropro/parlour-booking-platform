import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button, EmptyState, ErrorState, Skeleton } from '../ui'
import { FIELD_CONTROL } from '../ui/TextField'
import { useI18n } from '../i18n/useI18n'
import { firebaseReviewStore } from './firebaseReviewStore'
import {
  AlreadyReviewed,
  MAX_COMMENT,
  ReviewStoreContext,
  type ReviewVisit,
  type SentReview,
} from './reviewStore'

const BACK =
  'inline-flex min-h-tap items-center justify-center rounded-round border border-line bg-surface px-5 font-semibold text-ink'

/** CX-012: she rates a visit marked Done; it waits for the owner's approval (C-065). Opened from her status page. */
export default function LeaveReview() {
  const { id = '' } = useParams()
  const { t, fmt } = useI18n()
  const injected = useContext(ReviewStoreContext)
  // Firebase may fail to start (no configuration, blocked storage): the page then shows its error state.
  const store = useMemo(() => {
    try {
      return injected ?? firebaseReviewStore()
    } catch {
      return null
    }
  }, [injected])
  const [visit, setVisit] = useState<ReviewVisit | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [already, setAlready] = useState(false)

  useEffect(() => {
    let live = true
    const fail = () => {
      if (live) setFailed(true)
    }
    if (!store) queueMicrotask(fail)
    else
      store.load(id).then((v) => {
        if (live) setVisit(v)
      }, fail)
    return () => {
      live = false
    }
  }, [store, id, attempt])

  let body
  if (failed)
    body = (
      <ErrorState
        message={t('review.loadFailed')}
        onRetry={() => {
          setFailed(false)
          setVisit(null)
          setAttempt((n) => n + 1)
        }}
      />
    )
  else if (!visit) body = <Skeleton label={t('review.loadingLabel')} />
  else if (visit.review) body = <Sent review={visit.review} already={already} id={id} />
  else if (!visit.booking || visit.booking.status !== 'done' || !store)
    body = (
      <EmptyState
        title={t('review.notYet.title')}
        text={t('review.notYet.text')}
        action={
          <Link to={`/booking/${id}`} className={BACK}>
            {t('review.backToBooking')}
          </Link>
        }
      />
    )
  else {
    const b = visit.booking
    body = (
      <>
        <div className="flex flex-col gap-1 rounded-card border border-line bg-surface p-4">
          <span className="font-semibold">
            {t('status.when', { date: fmt.date(b.date), time: fmt.time(b.start) })}
          </span>
          <span className="text-small text-muted">{b.items.map((i) => i.name).join(', ')}</span>
        </div>
        <ReviewForm
          send={(rating, comment) => store.submit(id, b.customerId, rating, comment)}
          sent={(review) => {
            setVisit({ booking: b, review })
          }}
          reviewedMeanwhile={async () => {
            setAlready(true)
            try {
              setVisit(await store.load(id))
            } catch {
              setFailed(true)
            }
          }}
        />
      </>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-heading text-heading">{t('review.title')}</h1>
      {body}
    </div>
  )
}

function ReviewForm({
  send,
  sent,
  reviewedMeanwhile,
}: {
  send: (rating: number, comment: string) => Promise<void>
  sent: (r: SentReview) => void
  reviewedMeanwhile: () => Promise<void>
}) {
  const { t, fmt } = useI18n()
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [missing, setMissing] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendFailed, setSendFailed] = useState(false)
  // A second tap while the first is on its way sends nothing (V-1); state alone updates too late.
  const busy = useRef(false)

  async function submit() {
    if (busy.current) return
    if (!rating) {
      setMissing(true)
      return
    }
    busy.current = true
    setSending(true)
    setSendFailed(false)
    const text = comment.trim().slice(0, MAX_COMMENT)
    try {
      await send(rating, text)
      sent({ rating, comment: text, approved: false })
    } catch (e) {
      if (e instanceof AlreadyReviewed) {
        await reviewedMeanwhile()
        return
      }
      busy.current = false
      setSending(false)
      setSendFailed(true)
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <div className="flex flex-col gap-2">
        <span id="rating-label" className="text-small font-semibold">
          {t('review.ratingLabel')}
        </span>
        <div
          role="radiogroup"
          aria-labelledby="rating-label"
          aria-invalid={missing ? true : undefined}
          aria-describedby={missing ? 'rating-missing' : undefined}
          className="flex gap-1"
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <label
              key={n}
              className={`inline-flex min-h-tap min-w-tap cursor-pointer items-center justify-center rounded-control text-heading has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary ${n <= rating ? 'text-primary' : 'text-muted'}`}
            >
              <input
                type="radio"
                name="rating"
                value={n}
                checked={rating === n}
                aria-label={t('review.star', { count: n })}
                className="sr-only"
                onChange={() => {
                  setRating(n)
                  setMissing(false)
                }}
              />
              <span aria-hidden="true">{n <= rating ? '★' : '☆'}</span>
            </label>
          ))}
        </div>
        {missing && (
          <span id="rating-missing" role="alert" className="text-small text-danger">
            {t('review.ratingRequired')}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="review-comment" className="text-small font-semibold">
          {t('review.commentLabel')}
        </label>
        <textarea
          id="review-comment"
          rows={4}
          maxLength={MAX_COMMENT}
          aria-describedby="review-count"
          placeholder={t('review.commentPlaceholder')}
          className={`${FIELD_CONTROL} border-line py-2`}
          value={comment}
          onChange={(e) => {
            setComment(e.target.value)
          }}
        />
        <span id="review-count" className="text-small text-muted">
          {t('review.commentCount', { length: fmt.number(comment.length), max: fmt.number(MAX_COMMENT) })}
        </span>
      </div>
      {sendFailed && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          {t('review.sendFailed')}
        </p>
      )}
      <p className="text-small text-muted">{t('review.publicNote')}</p>
      <Button type="submit" block disabled={sending}>
        {sending ? t('review.sending') : t('review.send')}
      </Button>
    </form>
  )
}

function Sent({ review, already, id }: { review: SentReview; already: boolean; id: string }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
        <h2 className="font-heading text-heading">{t('review.thanks')}</h2>
        {already && <p className="font-semibold">{t('review.already')}</p>}
        <span
          role="img"
          aria-label={t('home.reviews.starsLabel', { count: review.rating })}
          className="text-heading text-primary"
        >
          {'★'.repeat(review.rating) + '☆'.repeat(5 - review.rating)}
        </span>
        {review.comment && <p>{review.comment}</p>}
        <p className="text-muted">{review.approved ? t('review.sent.approved') : t('review.sent.pending')}</p>
      </div>
      <Link to={`/booking/${id}`} className={BACK}>
        {t('review.backToBooking')}
      </Link>
    </div>
  )
}
