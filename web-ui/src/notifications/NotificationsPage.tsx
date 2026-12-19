import { EmptyState, Skeleton } from '../ui'
import { NotificationsList } from './NotificationsList'
import { useSessionUid } from './useSessionUid'

/** NTF-001: the customer's notifications (`/notifications`), opened from her bell. */
export default function NotificationsPage() {
  const uid = useSessionUid()
  return (
    <>
      <h1 className="font-heading text-display">Notifications</h1>
      {uid === undefined ? (
        <Skeleton label="Loading" />
      ) : uid === null ? (
        <EmptyState title="No notifications yet" text="Updates about your bookings will show here." />
      ) : (
        <NotificationsList bell={uid} audience="customer" />
      )}
    </>
  )
}
