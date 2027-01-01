import { Link } from 'react-router'
import { useI18n } from '../i18n/useI18n'
import { useBell } from './useBell'

/**
 * NTF-001: the bell at the top of every screen — a link to the notifications page with the unread count as a badge
 * ("9+" above nine; the accessible name says the exact number). Live, so a new item shows without refreshing.
 */
export function Bell({ bell, to }: { bell: string; to: string }) {
  const { t } = useI18n()
  const state = useBell(bell)
  const unread = state.status === 'ready' ? state.data.unread : 0
  return (
    <Link
      to={to}
      aria-busy={state.status === 'loading'}
      aria-label={
        unread > 0
          ? t('common.notifications.unreadLabel', { count: unread })
          : t('common.notifications.openLabel')
      }
      className="relative inline-flex min-h-tap min-w-tap items-center justify-center rounded-round text-ink"
    >
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 21h4" />
      </svg>
      {unread > 0 && (
        <span
          aria-hidden="true"
          className="absolute top-2 right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-round bg-primary px-1 text-caption leading-none font-semibold text-primary-ink"
        >
          {unread > 9 ? '9+' : unread}
        </span>
      )}
    </Link>
  )
}
