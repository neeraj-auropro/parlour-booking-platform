import { Outlet } from 'react-router'
import { TabBar } from '../app/TabBar'

const TABS = [
  { to: '/owner', label: 'Today', end: true },
  { to: '/owner/requests', label: 'Requests' },
  { to: '/owner/calendar', label: 'Calendar' },
  { to: '/owner/settings', label: 'Settings' },
]

/** Owner screens (lazy chunk — customers never download it, FND-005 V-1). */
export function OwnerLayout() {
  return (
    <div data-area="owner-area" className="mx-auto min-h-screen max-w-content bg-bg text-ink">
      <main className="flex flex-col gap-4 px-4 pt-4 pb-above-tabbar">
        <Outlet />
      </main>
      <TabBar label="Owner" tabs={TABS} />
    </div>
  )
}
