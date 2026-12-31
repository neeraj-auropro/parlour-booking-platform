import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { shortDate } from '../../booking/blocks'
import { serverGate } from '../../firebase/serverAnswer'
import { Button, EmptyState, ErrorState, Skeleton } from '../../ui'
import { firebaseReviewAdminStore } from './firebaseReviewAdminStore'
import { firstNameOf } from '../../home/reviews'
import { ReviewAdminStoreContext, UNKNOWN_CUSTOMER, type OwnerReview } from './reviewAdminStore'

/** The first name a review is published with (C-085); none when her name is unknown. */
const publicName = (r: OwnerReview) =>
  r.customerName === UNKNOWN_CUSTOMER ? '' : firstNameOf(r.customerName)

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
  // The phone could not reach the server, with nothing kept on it; a later answer clears it (CX-013, audit 4).
  const [offline, setOffline] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // Saves run per review: one waiting for the network never blocks deciding another.
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const statusRef = useRef<HTMLParagraphElement>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const [message, setMessage] = useState('')
  const [saveFailed, setSaveFailed] = useState(false)

  useEffect(() => {
    if (!store) {
      queueMicrotask(() => {
        setFailed(true)
      })
      return
    }
    // No reviews from the phone's cache is not an answer: never "No reviews yet" before the server says so; offline
    // (or "online" with no internet, after a while) the error state instead (CX-013, audit 4).
    const gate = serverGate(() => {
      setOffline(true)
    })
    const stop = store.watch(
      (list, meta) => {
        if (!gate.shows(!list.length, meta)) return
        setOffline(false)
        setReviews(list)
      },
      () => {
        setFailed(true)
      },
    )
    return () => {
      gate.stop()
      stop()
    }
  }, [store, attempt])

  /** `next` is the neighbouring review in the same group: where her focus goes once this card moves away. */
  async function decide(id: string, shown: boolean, next: string | undefined, firstName = '') {
    if (!store || busy.has(id)) return
    setBusy((b) => new Set(b).add(id))
    setMessage('Saving…')
    setSaveFailed(false)
    // Firestore's cache moves the card to its new group at once (its button disappears), even before the
    // server confirms, so focus moves now: to the next review in the group, or to the message if none.
    const target = next ? pageRef.current?.querySelector<HTMLElement>(`[data-review="${next}"] button`) : null
    ;(target ?? statusRef.current)?.focus()
    try {
      await (shown ? store.setShown(id, true, firstName) : store.setShown(id, false))
      setMessage(shown ? 'Shown on your page.' : 'Hidden.')
    } catch {
      setMessage('')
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
  if (failed || offline)
    body = (
      <ErrorState
        message="Couldn't load reviews."
        onRetry={() => {
          setFailed(false)
          setOffline(false)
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
          <ul className="flex flex-col gap-3 wide:grid wide:grid-cols-2 wide:items-start">
            {list.map((r, i) => {
              const next = (list.at(i + 1) ?? (i > 0 ? list.at(i - 1) : undefined))?.id
              return (
                <ReviewCard
                  key={r.id}
                  review={r}
                  busy={busy.has(r.id)}
                  onShow={() => void decide(r.id, true, next, publicName(r))}
                  onHide={() => void decide(r.id, false, next)}
                />
              )
            })}
          </ul>
        </section>
      )
    })

  return (
    <div ref={pageRef} data-area="owner-area" className="flex flex-col gap-4">
      <h1 className="font-heading text-display">Reviews</h1>
      <p className="text-muted">Choose which reviews customers see on your page. Hidden ones stay here.</p>
      <p
        ref={statusRef}
        tabIndex={-1}
        role="status"
        className={
          message === 'Saving…'
            ? 'rounded-control bg-surface-2 p-3 text-muted'
            : message
              ? 'rounded-control bg-success-soft p-3 text-success'
              : 'sr-only'
        }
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
  // Every card has the same button names, so each button is described by its own review's words and name.
  const about = `review-${r.id}-text review-${r.id}-by`
  return (
    <li data-review={r.id} className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
      <span
        role="img"
        aria-label={`${String(r.rating)} out of 5 stars`}
        className="text-heading text-primary"
      >
        {'★'.repeat(r.rating) + '☆'.repeat(5 - r.rating)}
      </span>
      {r.comment ? (
        <p id={`review-${r.id}-text`}>{r.comment}</p>
      ) : (
        <p id={`review-${r.id}-text`} className="text-muted">
          No comment, stars only.
        </p>
      )}
      <p
        id={`review-${r.id}-by`}
        className="text-small text-muted"
      >{`— ${r.customerName} · ${shortDate(r.sentDate)}`}</p>
      {group !== 'shown' && publicName(r) && (
        <p className="text-small text-muted">{`Shows on your page as “${publicName(r)}”.`}</p>
      )}
      {group === 'waiting' ? (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="success" aria-describedby={about} disabled={busy} onClick={onShow}>
            Show on site
          </Button>
          <Button variant="secondary" aria-describedby={about} disabled={busy} onClick={onHide}>
            Keep hidden
          </Button>
        </div>
      ) : group === 'shown' ? (
        <Button variant="secondary" aria-describedby={about} disabled={busy} onClick={onHide}>
          Hide
        </Button>
      ) : (
        <Button variant="success" aria-describedby={about} disabled={busy} onClick={onShow}>
          Show on site
        </Button>
      )}
    </li>
  )
}
