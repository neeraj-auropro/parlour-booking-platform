import { lazy, Suspense, type ReactNode } from 'react'
import { Outlet } from 'react-router'
import { LanguageButton } from '../i18n/LanguagePicker'
import { useI18n } from '../i18n/useI18n'
import { OfflineNotice } from '../install/InstallBanner'
import { TabBar } from './TabBar'

// NTF-001: its own chunk, so the customer screens paint before Firebase loads.
const CustomerBell = lazy(() => import('../notifications/CustomerBell'))
// LNG-001 AC-4: her language from her record, in its own chunk for the same reason.
const LanguageSync = lazy(() => import('../i18n/LanguageSync'))

/**
 * Customer screens: content in <main>, tab bar at the bottom (prototype customer screens). `children` replaces the
 * page while a lazy page first loads (the routes' hydrate fallback), so the frame stays put.
 */
export function CustomerLayout({ children }: { children?: ReactNode }) {
  const { t } = useI18n()
  const tabs = [
    { to: '/', label: t('nav.home'), end: true },
    { to: '/menu', label: t('nav.services') },
    { to: '/bookings', label: t('nav.bookings') },
    { to: '/me', label: t('nav.me') },
  ]
  return (
    <div className="mx-auto min-h-screen max-w-content bg-bg text-ink">
      {/* NTF-001: the bell, top right; the row keeps its height so nothing shifts when it appears.
          LNG-001: the language button to its left, signed in or not. */}
      <header className="flex min-h-tap items-center justify-end gap-2 px-2 pt-2">
        <LanguageButton />
        <Suspense fallback={null}>
          <CustomerBell />
        </Suspense>
        {/* its own boundary: the bell never waits for it */}
        <Suspense fallback={null}>
          <LanguageSync />
        </Suspense>
      </header>
      <main className="flex flex-col gap-4 px-4 pb-above-tabbar">
        {/* CX-013 V-1: offline, the app still opens (service worker) and says booking needs internet. */}
        <OfflineNotice />
        {children ?? <Outlet />}
      </main>
      <TabBar label={t('nav.mainLabel')} tabs={tabs} />
    </div>
  )
}
