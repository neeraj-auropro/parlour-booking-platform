import { lazy, Suspense, type ReactNode } from 'react'
import { Outlet } from 'react-router'
import { OfflineNotice } from '../install/InstallBanner'
import { TabBar } from './TabBar'

// NTF-001: its own chunk, so the customer screens paint before Firebase loads.
const CustomerBell = lazy(() => import('../notifications/CustomerBell'))

const TABS = [
  { to: '/', label: 'Home', end: true },
  { to: '/menu', label: 'Services' },
  { to: '/bookings', label: 'Bookings' },
  { to: '/me', label: 'Me' },
]

/**
 * Customer screens: content in <main>, tab bar at the bottom (prototype customer screens). `children` replaces the
 * page while a lazy page first loads (the routes' hydrate fallback), so the frame stays put.
 */
export function CustomerLayout({ children }: { children?: ReactNode }) {
  return (
    <div className="mx-auto min-h-screen max-w-content bg-bg text-ink">
      {/* NTF-001: the bell, top right; the row keeps its height so nothing shifts when it appears. */}
      <header className="flex min-h-tap justify-end px-2 pt-2">
        <Suspense fallback={null}>
          <CustomerBell />
        </Suspense>
      </header>
      <main className="flex flex-col gap-4 px-4 pb-above-tabbar">
        {/* CX-013 V-1: offline, the app still opens (service worker) and says booking needs internet. */}
        <OfflineNotice />
        {children ?? <Outlet />}
      </main>
      <TabBar label="Main" tabs={TABS} />
    </div>
  )
}
