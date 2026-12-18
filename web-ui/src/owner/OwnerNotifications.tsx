import { NotificationsList } from '../notifications/NotificationsList'
import { OWNER_BELL } from '../notifications/notices'

/** NTF-001: the owner's notifications (`/owner/notifications`), opened from her bell. */
export function OwnerNotifications() {
  return (
    <div data-area="owner-area" className="flex flex-col gap-4">
      <h1 className="font-heading text-display">Notifications</h1>
      <NotificationsList bell={OWNER_BELL} audience="owner" />
    </div>
  )
}
