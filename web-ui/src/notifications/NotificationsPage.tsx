import { useI18n } from '../i18n/useI18n'
import { EmptyState, Skeleton } from '../ui'
import { NotificationsList } from './NotificationsList'
import { useSessionUid } from './useSessionUid'

/** NTF-001: the customer's notifications (`/notifications`), opened from her bell. */
export default function NotificationsPage() {
  const { t } = useI18n()
  const uid = useSessionUid()
  return (
    <>
      <h1 className="font-heading text-display">{t('notifications.title')}</h1>
      {uid === undefined ? (
        <Skeleton label={t('common.loading')} />
      ) : uid === null ? (
        <EmptyState title={t('common.notifications.empty')} text={t('notifications.emptyText')} />
      ) : (
        <NotificationsList bell={uid} audience="customer" />
      )}
    </>
  )
}
