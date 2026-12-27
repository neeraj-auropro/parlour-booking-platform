// NTF-001 AC-1 on screen: the bell's unread count and its list follow the store live (no refresh), for the owner and
// for a customer with a session; loading, empty and error states.
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthBackendContext } from '../auth/backend'
import type { AnswerMeta } from '../firebase/serverAnswer'
import { axeViolations } from '../test/axe'
import { fakeAuth } from '../test/fakeAuth'
import { Bell } from './Bell'
import { BellStoreContext, type BellData, type BellItem, type BellStore } from './bellStore'
import CustomerBell from './CustomerBell'
import { NotificationsList } from './NotificationsList'

function fakeBells() {
  const watchers = new Map<string, { cb: (d: BellData, meta?: AnswerMeta) => void; onError: () => void }>()
  const store: BellStore & {
    emit: (bell: string, d: BellData, meta?: AnswerMeta) => void
    fail: (bell: string) => void
    watching: () => string[]
  } = {
    watch(bell, cb, onError) {
      watchers.set(bell, { cb, onError })
      return () => {
        watchers.delete(bell)
      }
    },
    emit: (bell, d, meta) => {
      act(() => {
        watchers.get(bell)?.cb(d, meta)
      })
    },
    fail: (bell) => {
      act(() => {
        watchers.get(bell)?.onError()
      })
    },
    watching: () => [...watchers.keys()],
    markRead: () => Promise.resolve(),
  }
  return store
}

const NOW = new Date()
const item = (id: string, kind: BellItem['kind'], minutesAgo: number, read = false): BellItem => ({
  id: `${id}_${kind}`,
  bookingId: id,
  kind,
  date: '2026-12-26',
  start: '16:30',
  at: new Date(NOW.getTime() - minutesAgo * 60_000),
  read,
})

function show(ui: React.ReactNode, store: BellStore, path = '/') {
  const router = createMemoryRouter(
    [
      { path: '/', element: ui },
      { path: '/notifications', element: <p>Customer notifications</p> },
      { path: '/owner/notifications', element: <p>Owner notifications</p> },
      { path: '/booking/:id', element: <p>Customer booking page</p> },
      { path: '/owner/booking/:id', element: <p>Owner booking page</p> },
    ],
    { initialEntries: [path] },
  )
  render(
    <BellStoreContext.Provider value={store}>
      <RouterProvider router={router} />
    </BellStoreContext.Provider>,
  )
  return router
}

describe('NTF-001 bell', () => {
  it('AC-1: a new notification appears in the bell with an unread count, without refreshing', async () => {
    const store = fakeBells()
    const router = show(<Bell bell="owner" to="/owner/notifications" />, store)
    store.emit('owner', { items: [], unread: 0 })
    const bell = screen.getByRole('link', { name: 'Notifications' })
    expect(bell).toHaveAttribute('aria-busy', 'false')
    expect(within(bell).queryByText(/\d/)).toBeNull()
    // A customer requests a booking: the same bell, still on screen, now shows it.
    store.emit('owner', { items: [item('b1', 'requested', 0)], unread: 1 })
    expect(screen.getByRole('link', { name: 'Notifications, 1 unread' })).toBe(bell)
    expect(within(bell).getByText('1')).toBeVisible()
    store.emit('owner', { items: [], unread: 12 })
    expect(within(bell).getByText('9+')).toBeVisible()
    expect(await axeViolations(document.body)).toEqual([])
    await userEvent.setup().click(bell)
    expect(router.state.location.pathname).toBe('/owner/notifications')
  })

  it("AC-1: a customer's bell shows once she has a session (guest or Google), on her own uid", () => {
    const store = fakeBells()
    const auth = fakeAuth()
    const router = createMemoryRouter([{ path: '/', element: <CustomerBell /> }])
    render(
      <AuthBackendContext.Provider value={auth}>
        <BellStoreContext.Provider value={store}>
          <RouterProvider router={router} />
        </BellStoreContext.Provider>
      </AuthBackendContext.Provider>,
    )
    act(() => {
      auth.emit(null)
    })
    expect(screen.queryByRole('link', { name: /Notifications/ })).toBeNull()
    expect(store.watching()).toEqual([])
    act(() => {
      auth.emit({ uid: 'guest-1', email: null, isAnonymous: true })
    })
    expect(store.watching()).toEqual(['guest-1'])
    store.emit('guest-1', { items: [item('b1', 'confirmed', 1)], unread: 1 })
    expect(screen.getByRole('link', { name: 'Notifications, 1 unread' })).toHaveAttribute(
      'href',
      '/notifications',
    )
  })

  it("AC-1: switching to another person's bell never shows the previous count", () => {
    const store = fakeBells()
    const router = createMemoryRouter([
      { path: '/', element: <Bell bell="a" to="/notifications" /> },
      { path: '/b', element: <Bell bell="b" to="/notifications" /> },
    ])
    render(
      <BellStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </BellStoreContext.Provider>,
    )
    store.emit('a', { items: [], unread: 3 })
    expect(screen.getByRole('link', { name: 'Notifications, 3 unread' })).toBeInTheDocument()
    act(() => {
      void router.navigate('/b')
    })
    const bell = screen.getByRole('link', { name: 'Notifications' })
    expect(bell).toHaveAttribute('aria-busy', 'true')
    store.emit('b', { items: [], unread: 1 })
    expect(bell).toHaveAccessibleName('Notifications, 1 unread')
  })

  it('AC-1: the list shows the newest first with what happened and when, and opens the booking', async () => {
    const store = fakeBells()
    const router = show(<NotificationsList bell="owner" audience="owner" />, store)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    store.emit('owner', {
      items: [item('b2', 'cancelled', 3), item('b1', 'requested', 90, true)],
      unread: 1,
    })
    const rows = screen.getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Booking cancelled')
    expect(rows[0]).toHaveTextContent('Sat 26 Dec · 4:30 PM')
    expect(rows[0]).toHaveTextContent('3 min ago')
    expect(within(rows[0]).getByText('New')).toBeInTheDocument()
    expect(rows[1]).toHaveTextContent('New booking request')
    expect(rows[1]).toHaveTextContent('1 h ago')
    expect(within(rows[1]).queryByText('New')).toBeNull()
    // Live: another arrives on top.
    store.emit('owner', {
      items: [
        item('b3', 'reschedule-asked', 0),
        item('b2', 'cancelled', 3),
        item('b1', 'requested', 90, true),
      ],
      unread: 2,
    })
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Asked to move a booking')
    expect(await axeViolations(document.body)).toEqual([])
    await userEvent.setup().click(screen.getByRole('link', { name: /Booking cancelled/ }))
    expect(router.state.location.pathname).toBe('/owner/booking/b2')
  })

  it("AC-1: a customer's items open her booking page", async () => {
    const store = fakeBells()
    const router = show(<NotificationsList bell="cust-1" audience="customer" />, store)
    store.emit('cust-1', { items: [item('b1', 'confirmed', 0)], unread: 1 })
    expect(screen.getByRole('listitem')).toHaveTextContent('Your booking is confirmed')
    expect(screen.getByRole('listitem')).toHaveTextContent('Just now')
    await userEvent.setup().click(screen.getByRole('link', { name: /Your booking is confirmed/ }))
    expect(router.state.location.pathname).toBe('/booking/b1')
  })

  it('AC-1: empty and error states; Try again listens again', async () => {
    const store = fakeBells()
    show(<NotificationsList bell="owner" audience="owner" />, store)
    store.emit('owner', { items: [], unread: 0 })
    expect(screen.getByText('No notifications yet')).toBeInTheDocument()
    store.fail('owner')
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load notifications.")
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    store.emit('owner', { items: [item('b1', 'requested', 0)], unread: 1 })
    expect(screen.getByRole('listitem')).toHaveTextContent('New booking request')
  })

  describe('offline: an empty bell from the phone cache is not an answer (CX-013)', () => {
    afterEach(() => {
      vi.restoreAllMocks()
      vi.useRealTimers()
    })

    it('offline: says notifications could not load, never "No notifications yet", until the server answers', () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      const store = fakeBells()
      show(<NotificationsList bell="owner" audience="owner" />, store)
      store.emit('owner', { items: [], unread: 0 }, { fromCache: true })
      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load notifications.")
      expect(screen.queryByText('No notifications yet')).not.toBeInTheDocument()
      store.emit('owner', { items: [], unread: 0 }, { fromCache: false })
      expect(screen.getByText('No notifications yet')).toBeInTheDocument()
    })

    it('online: keeps loading, and after 10 s without the server says it could not load', () => {
      vi.useFakeTimers()
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
      const store = fakeBells()
      show(<NotificationsList bell="owner" audience="owner" />, store)
      store.emit('owner', { items: [], unread: 0 }, { fromCache: true })
      expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
      act(() => {
        vi.advanceTimersByTime(10_000)
      })
      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load notifications.")
    })

    it('notifications kept in the cache are shown offline', () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      const store = fakeBells()
      show(<NotificationsList bell="owner" audience="owner" />, store)
      store.emit('owner', { items: [item('b1', 'requested', 0)], unread: 1 }, { fromCache: true })
      expect(screen.getByRole('listitem')).toHaveTextContent('New booking request')
    })
  })
})
