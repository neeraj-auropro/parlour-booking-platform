// NTF-003: she is offered notifications once, at a sensible moment (right after a request), with a clear reason;
// iPhone Safari is shown how to add the app first; declining never blocks anything.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { BookingStoreContext, type BookingStore, type SavedBooking } from '../booking/bookingStore'
import { axeViolations } from '../test/axe'
import { PushBackendContext, supportFor, type PushBackend, type PushSupport } from './pushBackend'
import { pushOffer, PUSH_KEY } from './pushChoice'
import { PushOffer } from './PushOffer'

function fakePush(support: PushSupport, permission: NotificationPermission = 'default', answer = 'granted') {
  let current = permission
  const backend: PushBackend & { request: ReturnType<typeof vi.fn> } = {
    support: () => support,
    permission: () => current,
    request: vi.fn(() => {
      current = answer as NotificationPermission
      return Promise.resolve(current)
    }),
  }
  return backend
}

function showOffer(backend: PushBackend) {
  return render(
    <PushBackendContext.Provider value={backend}>
      <PushOffer />
    </PushBackendContext.Provider>,
  )
}

beforeEach(() => {
  localStorage.clear()
})

describe('what to show (pure)', () => {
  it('AC-1: offered only while nothing is decided — not after her choice or the browser’s', () => {
    expect(pushOffer({ support: 'supported', permission: 'default', choice: null })).toBe('offer')
    expect(pushOffer({ support: 'supported', permission: 'default', choice: 'no' })).toBe('none')
    expect(pushOffer({ support: 'supported', permission: 'default', choice: 'yes' })).toBe('none')
    expect(pushOffer({ support: 'supported', permission: 'granted', choice: null })).toBe('none')
    expect(pushOffer({ support: 'supported', permission: 'denied', choice: null })).toBe('none')
    expect(pushOffer({ support: 'unsupported', permission: 'default', choice: null })).toBe('none')
  })

  it('AC-2: iPhone Safari not on the home screen gets the add-to-home-screen steps instead', () => {
    expect(pushOffer({ support: 'ios-browser', permission: 'default', choice: null })).toBe('ios-install')
    expect(pushOffer({ support: 'ios-browser', permission: 'default', choice: 'no' })).toBe('none')
  })
})

describe('which phone (pure)', () => {
  const env = (userAgent: string, extra: Partial<Parameters<typeof supportFor>[0]> = {}) =>
    supportFor({ userAgent, maxTouchPoints: 0, standalone: false, hasNotification: true, ...extra })
  const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Safari/604.1'
  const IPAD =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15'
  const ANDROID =
    'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'
  it('AC-2: iPhone and iPad Safari count as "add to home screen first" until opened from the home screen', () => {
    expect(env(IPHONE)).toBe('ios-browser')
    expect(env(IPAD, { maxTouchPoints: 5 })).toBe('ios-browser')
    expect(env(IPHONE, { standalone: true })).toBe('supported')
    // A Mac (no touch) is an ordinary desktop browser.
    expect(env(IPAD)).toBe('supported')
  })
  it('AC-1: Android Chrome is offered; a browser without notifications is not', () => {
    expect(env(ANDROID)).toBe('supported')
    expect(env(ANDROID, { hasNotification: false })).toBe('unsupported')
  })
})

describe('the offer', () => {
  it('AC-1: offered with a clear reason; Turn on asks the browser once, says the result, and is remembered', async () => {
    const backend = fakePush('supported')
    const { unmount } = showOffer(backend)
    const card = screen.getByRole('region', { name: "Get notified when it's confirmed" })
    expect(card).toHaveTextContent(
      "We'll tell you on this phone when the parlour confirms, declines or suggests another time — even when the app is closed.",
    )
    expect(await axeViolations(card)).toEqual([])
    await userEvent.setup().click(within(card).getByRole('button', { name: 'Turn on' }))
    expect(backend.request).toHaveBeenCalledOnce()
    expect(screen.getByRole('status')).toHaveTextContent('Notifications are on.')
    expect(localStorage.getItem(PUSH_KEY)).toBe('yes')
    // Next time the page opens she is not asked again.
    unmount()
    showOffer(fakePush('supported'))
    expect(screen.queryByRole('region', { name: "Get notified when it's confirmed" })).toBeNull()
  })

  it('AC-1: if the browser blocks it, she is told updates still show in the bell, and not asked again', async () => {
    const backend = fakePush('supported', 'default', 'denied')
    const { unmount } = showOffer(backend)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Turn on' }))
    expect(screen.getByRole('status')).toHaveTextContent(
      'Notifications are off on this phone. Updates still show in the bell.',
    )
    expect(localStorage.getItem(PUSH_KEY)).toBe('no')
    unmount()
    showOffer(fakePush('supported'))
    expect(screen.queryByRole('button', { name: 'Turn on' })).toBeNull()
  })

  it('AC-2: on iPhone Safari she sees how to add the app to the home screen first; Got it is remembered', async () => {
    const backend = fakePush('ios-browser')
    const { unmount } = showOffer(backend)
    const card = screen.getByRole('region', { name: 'Get notified on iPhone' })
    const steps = within(card).getAllByRole('listitem')
    expect(steps.map((s) => s.textContent)).toEqual([
      'Tap Share at the bottom of Safari.',
      'Choose Add to Home Screen.',
      'Open the app from your home screen, then turn on notifications.',
    ])
    expect(within(card).queryByRole('button', { name: 'Turn on' })).toBeNull()
    expect(await axeViolations(card)).toEqual([])
    await userEvent.setup().click(within(card).getByRole('button', { name: 'Got it' }))
    expect(screen.queryByRole('region', { name: 'Get notified on iPhone' })).toBeNull()
    expect(backend.request).not.toHaveBeenCalled()
    unmount()
    showOffer(fakePush('ios-browser'))
    expect(screen.queryByRole('region', { name: 'Get notified on iPhone' })).toBeNull()
  })

  it('AC-2: once installed (opened from the home screen) the iPhone gets the normal offer', () => {
    showOffer(fakePush('supported'))
    expect(screen.getByRole('region', { name: "Get notified when it's confirmed" })).toBeInTheDocument()
  })
})

const BOOKING: SavedBooking = {
  customerId: 'guest-1',
  date: '2026-12-16',
  start: '16:00',
  minutes: 60,
  items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
  totalPrice: 900,
  note: '',
  expiryHours: 4,
  status: 'requested',
  createdAt: new Date('2026-12-12T04:00:00Z'),
}
function statusPage(booking: SavedBooking, backend: PushBackend) {
  const store = {
    now: () => new Date('2026-12-12T04:30:00Z'),
    newId: () => 'x',
    request: vi.fn(),
    find: vi.fn(),
    watch: (_id: string, cb: (b: SavedBooking | null) => void) => {
      cb(booking)
      return () => undefined
    },
    watchParlour: (cb: (p: { cancelCutoffHours: number; phone: string; name: string }) => void) => {
      cb({ cancelCutoffHours: 3, phone: '+91 90000 00000', name: 'Parlour' })
      return () => undefined
    },
    rescheduleTimes: vi.fn(),
    reschedule: vi.fn(),
    accept: vi.fn(),
    cancel: vi.fn(),
  } as unknown as BookingStore
  render(
    <PushBackendContext.Provider value={backend}>
      <BookingStoreContext.Provider value={store}>
        <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/booking/b1'] })} />
      </BookingStoreContext.Provider>
    </PushBackendContext.Provider>,
  )
}

describe('on the booking status page', () => {
  it('AC-1: offered when the status page opens right after she requested', async () => {
    statusPage(BOOKING, fakePush('supported'))
    expect(await screen.findByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
    expect(screen.getByRole('region', { name: "Get notified when it's confirmed" })).toBeInTheDocument()
  })

  it('AC-1: not offered on a booking that is no longer waiting (not a sensible moment)', async () => {
    statusPage({ ...BOOKING, status: 'declined', declineReason: 'Closed' }, fakePush('supported'))
    expect(await screen.findByRole('heading', { name: 'Request declined' })).toBeVisible()
    expect(screen.queryByRole('region', { name: "Get notified when it's confirmed" })).toBeNull()
  })

  it('V-1: declining never blocks the booking or hides the bell — the page stays as it was', async () => {
    statusPage(BOOKING, fakePush('supported'))
    expect(await screen.findByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('region', { name: "Get notified when it's confirmed" })).toBeNull()
    expect(localStorage.getItem(PUSH_KEY)).toBe('no')
    expect(screen.getByRole('heading', { name: 'Waiting for the parlour to confirm' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Cancel booking' })).toBeEnabled()
    // The layout's bell row (NTF-001) is still there.
    expect(screen.getByRole('banner')).toBeInTheDocument()
  })
})
