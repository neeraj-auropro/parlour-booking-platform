import { useContext, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { EmptyState, ErrorState, Skeleton } from '../ui'
import { agoLabel, noticeTitle, noticeWhen } from './notices'
import { BellStoreContext } from './bellStore'
import { firebaseBellStore } from './firebaseBellStore'
import { useBell } from './useBell'

/**
 * NTF-001: a bell's items, newest first — what happened, the booking's day and time, how long ago, and "New" while
 * unread. Each opens the booking (the owner's booking screen, or her own booking page). Live (AC-1).
 */
export function NotificationsList({ bell, audience }: { bell: string; audience: 'owner' | 'customer' }) {
  const state = useBell(bell)
  const injected = useContext(BellStoreContext)
  // NTF-002: tapping an unread item marks it read; the booking opens at once either way (the link navigates), and a
  // failed write leaves it unread to try again — it never blocks her from her booking.
  const markRead = (id: string) => {
    try {
      void (injected ?? firebaseBellStore()).markRead(bell, id).catch(() => undefined)
    } catch {
      // Firebase could not start: nothing to mark.
    }
  }
  // "5 min ago" stays true while the page is open.
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => {
      setNow(new Date())
    }, 60_000)
    return () => {
      clearInterval(t)
    }
  }, [])

  if (state.status === 'loading') return <Skeleton label="Loading" />
  if (state.status === 'error')
    return (
      <ErrorState
        title="Couldn't load notifications."
        message="Check your connection and try again."
        onRetry={state.retry}
      />
    )
  const { items } = state.data
  if (!items.length)
    return (
      <EmptyState
        title="No notifications yet"
        text={
          audience === 'owner'
            ? 'New requests, cancellations and changes will show here.'
            : 'Updates about your bookings will show here.'
        }
      />
    )
  return (
    <ul className="flex flex-col gap-2">
      {items.map((n) => (
        <li key={n.id}>
          <Link
            to={audience === 'owner' ? `/owner/booking/${n.bookingId}` : `/booking/${n.bookingId}`}
            onClick={
              n.read
                ? undefined
                : () => {
                    markRead(n.id)
                  }
            }
            className={`flex min-h-tap items-start gap-3 rounded-card border px-4 py-3 ${
              n.read ? 'border-line bg-surface' : 'border-primary bg-primary-soft'
            }`}
          >
            <span className="flex flex-1 flex-col">
              <span className="font-semibold">{noticeTitle(n.kind)}</span>
              <span className="text-small text-muted">{noticeWhen(n)}</span>
            </span>
            <span className="flex flex-col items-end gap-1 text-small text-muted">
              <span>{agoLabel(n.at, now)}</span>
              {!n.read && (
                <span className="rounded-round bg-primary px-2 text-caption font-semibold text-primary-ink">
                  New
                </span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
