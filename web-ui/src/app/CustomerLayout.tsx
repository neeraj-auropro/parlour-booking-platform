import { Outlet } from 'react-router'
import { TabBar } from './TabBar'

const TABS = [
  { to: '/', label: 'Home', end: true },
  { to: '/menu', label: 'Services' },
  { to: '/bookings', label: 'Bookings' },
  { to: '/me', label: 'Me' },
]

/** Customer screens: content in <main>, tab bar at the bottom (prototype customer screens). */
export function CustomerLayout() {
  return (
    <div className="mx-auto min-h-screen max-w-content bg-bg text-ink">
      <main className="flex flex-col gap-4 px-4 pt-4 pb-above-tabbar">
        <Outlet />
      </main>
      <TabBar label="Main" tabs={TABS} />
    </div>
  )
}
