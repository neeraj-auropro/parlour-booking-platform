import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { shortDate } from '../../booking/blocks'
import { Button, EmptyState, ErrorState, Skeleton } from '../../ui'
import { firebaseReviewAdminStore } from './firebaseReviewAdminStore'
import { ReviewAdminStoreContext, type OwnerReview } from './reviewAdminStore'

type Group = 'waiting' | 'shown' | 'hidden'
const GROUPS: { key: Group; title: string }[] = [
  { key: 'waiting', title: 'Waiting' },
  { key: 'shown', title: 'On your page' },
  { key: 'hidden', title: 'Hidden' },
]
const groupOf = (r: OwnerReview): Group => (r.approved ? 'shown' : r.decided ? 'hidden' : 'waiting')

/**
 * Prototype `#owner-reviews` (CX-007): she shows a customer's review on the parlour's page or keeps it hidden.
 * A hidden review stays here (her records); only approved ones can be read by customers (C-070).
 */
export function OwnerReviews() {
  const injected = useContext(ReviewAdminStoreContext)
  const store = useMemo(() => {
    try {
      return injected ?? firebaseReviewAdminStore()
    } catch {
      return null
    }
  }, [injected])
  const [reviews, setReviews] = useState<OwnerReview[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // Saves run per review: one waiting for the network never blocks deciding another.
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const statusRef = useRef<HTMLParagraphElement>(null)
  const [message, setMessage] = useState('')
  const [saveFailed, setSaveFailed] = useState(false)

  useEffect(() => {
    if (!store) {
      queueMicrotask(() => {
        setFailed(true)
      })
      return
    }
    return store.watch(setReviews, () => {
      setFailed(true)
    })
  }, [store, attempt])

  async function decide(id: string, shown: boolean) {
    if (!store || busy.has(id)) return
    setBusy((b) => new Set(b).add(id))
    setMessage('')
    setSaveFailed(false)
    try {
      await store.setShown(id, shown)
      setMessage(shown ? 'Shown on your page.' : 'Hidden.')
      // The card moves to another group (its button is gone), so focus goes to the message.
      statusRef.current?.focus()
    } catch {
      setSaveFailed(true)
    } finally {
      setBusy((b) => {
        const next = new Set(b)
        next.delete(id)
        return next
      })
    }
  }

  let body
  if (failed)
    body = (
      <ErrorState
        message="Couldn't load reviews."
        onRetry={() => {
          setFailed(false)
          setReviews(null)
          setAttempt((n) => n + 1)
        }}
      />
    )
  else if (!reviews) body = <Skeleton label="Loading reviews" />
  else if (reviews.length === 0)
    body = (
      <EmptyState
        title="No reviews yet"
        text="Reviews customers send after a visit appear here for you to approve."
      />
    )
  else
    body = GROUPS.map(({ key, title }) => {
      const list = reviews.filter((r) => groupOf(r) === key)
      if (list.length === 0) return null
      return (
        <section key={key} aria-labelledby={`reviews-${key}`} className="flex flex-col gap-3">
          <h2 id={`reviews-${key}`} className="font-heading text-title">
            {`${title} (${String(list.length)})`}
          </h2>
          <ul className="flex flex-col gap-3">
            {list.map((r) => (
              <ReviewCard
                key={r.id}
                review={r}
                busy={busy.has(r.id)}
                onShow={() => void decide(r.id, true)}
                onHide={() => void decide(r.id, false)}
              />
            ))}
          </ul>
        </section>
      )
    })

  return (
    <div data-area="owner-area" className="flex flex-col gap-4">
      <h1 className="font-heading text-display">Reviews</h1>
      <p className="text-muted">Choose which reviews customers see on your page. Hidden ones stay here.</p>
      <p
        ref={statusRef}
        tabIndex={-1}
        role="status"
        className={message ? 'rounded-control bg-success-soft p-3 text-success' : 'sr-only'}
      >
        {message}
      </p>
      {saveFailed && (
        <p role="alert" className="rounded-control bg-danger-soft p-3 text-danger">
          Couldn&apos;t save. Check your connection and try again.
        </p>
      )}
      {body}
    </div>
  )
}

function ReviewCard({
  review: r,
  busy,
  onShow,
  onHide,
}: {
  review: OwnerReview
  busy: boolean
  onShow: () => void
  onHide: () => void
}) {
  const group = groupOf(r)
  return (
    <li className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
      <span
        role="img"
        aria-label={`${String(r.rating)} out of 5 stars`}
        className="text-heading text-primary"
      >
        {'★'.repeat(r.rating) + '☆'.repeat(5 - r.rating)}
      </span>
      {r.comment ? <p>{r.comment}</p> : <p className="text-muted">No comment, stars only.</p>}
      <p className="text-small text-muted">{`— ${r.customerName} · ${shortDate(r.sentDate)}`}</p>
      {group === 'waiting' ? (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="success" disabled={busy} onClick={onShow}>
            Show on site
          </Button>
          <Button variant="secondary" disabled={busy} onClick={onHide}>
            Keep hidden
          </Button>
        </div>
      ) : group === 'shown' ? (
        <Button variant="secondary" disabled={busy} onClick={onHide}>
          Hide
        </Button>
      ) : (
        <Button variant="success" disabled={busy} onClick={onShow}>
          Show on site
        </Button>
      )}
    </li>
  )
}
