import { Outlet } from 'react-router'
import { OfflineNotice } from '../install/InstallBanner'
import { TabBar } from '../app/TabBar'
import { Bell } from '../notifications/Bell'
import { OWNER_BELL } from '../notifications/notices'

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
      {/* NTF-001: the owner's bell, top right on every owner screen. */}
      <header className="flex min-h-tap justify-end px-2 pt-2">
        <Bell bell={OWNER_BELL} to="/owner/notifications" />
      </header>
      <main className="flex flex-col gap-4 px-4 pb-above-tabbar">
        {/* CX-013 V-1: offline, the owner's screens say booking changes need internet too. */}
        <OfflineNotice />
        <Outlet />
      </main>
      <TabBar label="Owner" tabs={TABS} />
    </div>
  )
}
