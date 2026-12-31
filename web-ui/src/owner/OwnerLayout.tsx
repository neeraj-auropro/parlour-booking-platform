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
    // ADM-006: from 768 px a two-column grid: the side navigation (the TabBar, kept last in the DOM so phone
    // tab order is unchanged) on the left, the bell and content beside it up to the owner maximum width.
    <div
      data-area="owner-area"
      data-shell="owner"
      className="mx-auto min-h-screen max-w-content bg-bg text-ink wide:mx-0 wide:grid wide:max-w-none wide:grid-cols-[var(--nav-w)_minmax(0,1fr)] wide:grid-rows-[var(--owner-rows)]"
    >
      {/* NTF-001: the owner's bell, top right on every owner screen. */}
      <header className="flex min-h-tap justify-end px-2 pt-2 wide:col-start-2 wide:w-full wide:max-w-owner wide:px-6">
        <Bell bell={OWNER_BELL} to="/owner/notifications" />
      </header>
      <main className="flex min-w-0 flex-col gap-4 px-4 pb-above-tabbar wide:col-start-2 wide:w-full wide:max-w-owner wide:px-6">
        {/* CX-013 V-1: offline, the owner's screens say booking changes need internet too. */}
        <OfflineNotice />
        <Outlet />
      </main>
      <TabBar label="Owner" tabs={TABS} side />
    </div>
  )
}
