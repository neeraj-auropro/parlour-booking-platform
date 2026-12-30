import type { RouteObject } from 'react-router'
import { HomePage } from '../home/HomePage'
import { Skeleton } from '../ui'
import { CustomerLayout } from './CustomerLayout'
import { ErrorScreen } from './ErrorScreen'
import { NotFound } from './NotFound'

const ownerPage =
  (
    name:
      | 'OwnerToday'
      | 'OwnerRequests'
      | 'OwnerCalendar'
      | 'OwnerSettings'
      | 'OwnerCategories'
      | 'OwnerServices'
      | 'OwnerHours'
      | 'OwnerBlocks'
      | 'OwnerPackages'
      | 'OwnerOffers'
      | 'OwnerRules'
      | 'OwnerEarnings'
      | 'OwnerBooking'
      | 'OwnerNotifications'
      | 'OwnerCustomers'
      | 'OwnerCustomer'
      | 'OwnerReviews',
  ) =>
  async () => {
    const pages = await import('../owner/pages')
    return { Component: pages[name] }
  }

/** The whole app's routes. Owner routes load on demand (separate chunk, FND-005 V-1). */
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <CustomerLayout />,
    errorElement: <ErrorScreen />,
    // shown while a lazy page's chunk downloads on a direct visit (a shared /menu link, a reload): the customer
    // frame with a loading state, not a blank screen
    hydrateFallbackElement: (
      <CustomerLayout>
        <Skeleton label="Loading" />
      </CustomerLayout>
    ),
    children: [
      // Home (CX-001) is in the entry chunk so it draws at once; it reads its data without Firebase.
      { index: true, element: <HomePage /> },
      // Menu (BKG-001): its own lazy chunk, so Firebase never loads on the home page.
      { path: 'menu', lazy: async () => ({ Component: (await import('../booking/MenuPage')).default }) },
      // CX-005: the photo gallery, its own lazy chunk (photos are files in the repo, D-002).
      {
        path: 'gallery',
        lazy: async () => ({ Component: (await import('../gallery/GalleryPage')).default }),
      },
      // My bookings (CX-010): its own lazy chunk, like the booking flow.
      {
        path: 'bookings',
        lazy: async () => ({ Component: (await import('../booking/MyBookings')).default }),
      },
      // Me tab: sign in with Google (ACC-004); its own lazy chunk, like the booking flow.
      { path: 'me', lazy: async () => ({ Component: (await import('../account/MePage')).default }) },
      // Booking flow: its own lazy chunk, so Firebase never loads on the home page (ACC-003)
      {
        path: 'book/slots',
        lazy: async () => ({ Component: (await import('../booking/SlotsPage')).default }),
      },
      {
        path: 'book/details',
        lazy: async () => ({ Component: (await import('../booking/BookDetails')).default }),
      },
      {
        path: 'book/confirm',
        lazy: async () => ({ Component: (await import('../booking/ConfirmPage')).default }),
      },
      {
        path: 'booking/:id',
        lazy: async () => ({ Component: (await import('../booking/BookingStatus')).default }),
      },
      // CX-011: Book again — preselects a past booking's services and opens Pick a time.
      {
        path: 'booking/:id/again',
        lazy: async () => ({ Component: (await import('../booking/RebookPage')).default }),
      },
      // NTF-001: her notifications, opened from the bell.
      {
        path: 'notifications',
        lazy: async () => ({ Component: (await import('../notifications/NotificationsPage')).default }),
      },
      // CX-012: the review form, opened from the status page of a visit marked Done (C-043, C-065).
      {
        path: 'booking/:id/review',
        lazy: async () => ({ Component: (await import('../booking/LeaveReview')).default }),
      },
      { path: '*', element: <NotFound /> },
    ],
  },
  {
    path: '/owner',
    errorElement: <ErrorScreen />,
    // shown while the owner chunk downloads on a direct visit (no blank screen)
    hydrateFallbackElement: <Skeleton label="Loading" />,
    // OwnerGate checks the owner role before the owner layout or any owner page renders (ACC-001)
    lazy: async () => ({ Component: (await import('../owner/OwnerGate')).OwnerGate }),
    children: [
      { index: true, lazy: ownerPage('OwnerToday') },
      { path: 'requests', lazy: ownerPage('OwnerRequests') },
      { path: 'booking/:id', lazy: ownerPage('OwnerBooking') },
      { path: 'notifications', lazy: ownerPage('OwnerNotifications') },
      // CX-007: she shows or hides customers' reviews (C-070).
      { path: 'reviews', lazy: ownerPage('OwnerReviews') },
      { path: 'calendar', lazy: ownerPage('OwnerCalendar') },
      { path: 'customers', lazy: ownerPage('OwnerCustomers') },
      // ADM-004: one customer's record (C-090).
      { path: 'customers/:uid', lazy: ownerPage('OwnerCustomer') },
      { path: 'settings', lazy: ownerPage('OwnerSettings') },
      { path: 'settings/categories', lazy: ownerPage('OwnerCategories') },
      { path: 'settings/services', lazy: ownerPage('OwnerServices') },
      { path: 'settings/packages', lazy: ownerPage('OwnerPackages') },
      { path: 'settings/offers', lazy: ownerPage('OwnerOffers') },
      { path: 'settings/rules', lazy: ownerPage('OwnerRules') },
      { path: 'earnings', lazy: ownerPage('OwnerEarnings') },
      { path: 'settings/hours', lazy: ownerPage('OwnerHours') },
      { path: 'settings/days-off', lazy: ownerPage('OwnerBlocks') },
      { path: '*', element: <NotFound /> },
    ],
  },
]
