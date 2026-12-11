import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { AuthBackendContext } from '../auth/backend'
import { axeViolations } from '../test/axe'
import { fakeAuth } from '../test/fakeAuth'
import type { ParlourSettings } from './availability'
import { BookingStoreContext, type BookingStore, type NewBooking, type SavedBooking } from './bookingStore'
import { CustomerStoreContext, type CustomerStore } from './customerStore'
import { writeSelection } from './selection'
import { SlotStoreContext, writeSlot, type SlotData, type SlotStore } from './slotStore'

const SETTINGS: ParlourSettings = {
  hours: {
    mon: { open: '10:00', close: '20:00' },
    tue: null,
    wed: { open: '10:00', close: '20:00' },
    thu: { open: '10:00', close: '20:00' },
    fri: { open: '10:00', close: '20:00' },
    sat: { open: '10:00', close: '20:00' },
    sun: { open: '10:00', close: '14:00' },
  },
  breaks: [],
  rules: {
    windowDays: 7,
    minNoticeHours: 2,
    slotStepMinutes: 30,
    requestExpiryHours: 4,
    cancelCutoffHours: 3,
  },
  capacity: 1,
}
const DATA: SlotData = {
  settings: SETTINGS,
  blocks: [],
  menu: {
    categories: [{ id: 'face', name: 'Facial', order: 1 }],
    services: [
      {
        id: 'facial',
        categoryId: 'face',
        name: 'Fruit facial',
        minutes: 60,
        price: 800,
        order: 1,
        visible: true,
      },
      {
        id: 'brow',
        categoryId: 'face',
        name: 'Eyebrow threading',
        minutes: 15,
        price: 60,
        order: 2,
        visible: true,
      },
    ],
    packages: [],
  },
}
// Monday 14 Dec 2026, 10:00 in India; the chosen time is Wednesday 16 Dec, 11:00.
const NOW = new Date('2026-12-14T04:30:00Z')

function slotStore(held: Record<string, number> = {}): SlotStore {
  return {
    now: () => NOW,
    watch: (cb) => {
      cb(DATA)
      return () => undefined
    },
    watchHeld: (_date, cb) => {
      cb(held)
      return () => undefined
    },
  }
}

function bookingStore(overrides: Partial<BookingStore> = {}) {
  const saved = new Map<string, SavedBooking>()
  let n = 0
  const store: BookingStore = {
    newId: vi.fn(() => `b${String(++n)}`),
    request: vi.fn(async (id: string, b: NewBooking) => {
      await Promise.resolve()
      if (saved.has(id)) throw new Error('permission-denied')
      saved.set(id, { ...b, status: 'requested', createdAt: NOW })
    }),
    watch: vi.fn((id: string, cb: (b: SavedBooking | null) => void) => {
      cb(saved.get(id) ?? null)
      return () => undefined
    }),
    ...overrides,
  }
  return store
}

const customers: CustomerStore = {
  saveDetails: () => Promise.resolve(),
  loadDetails: () => Promise.resolve({ name: 'Sneha', phone: '9876543210', guest: true }),
}

function setup({ bookings = bookingStore(), slots = slotStore(), note = 'sensitive skin' } = {}) {
  const auth = fakeAuth()
  auth.emit({ uid: 'guest-1', email: null, isAnonymous: true })
  const router = createMemoryRouter(routes, {
    initialEntries: [{ pathname: '/book/confirm', state: { note } }],
  })
  render(
    <AuthBackendContext.Provider value={auth}>
      <CustomerStoreContext.Provider value={customers}>
        <SlotStoreContext.Provider value={slots}>
          <BookingStoreContext.Provider value={bookings}>
            <RouterProvider router={router} />
          </BookingStoreContext.Provider>
        </SlotStoreContext.Provider>
      </CustomerStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return { router, bookings }
}

beforeEach(() => {
  sessionStorage.clear()
  writeSelection({ services: ['facial', 'brow'], packages: [] })
  writeSlot({ date: '2026-12-16', time: '11:00' })
})

describe('review & request', () => {
  it('AC-1: a request creates a booking with status Requested and shows that it is waiting for confirmation', async () => {
    const { router, bookings } = setup()
    expect(await screen.findByRole('heading', { name: 'Review & request' })).toBeInTheDocument()
    expect(await screen.findByText('Wed 16 Dec · 11:00 AM')).toBeInTheDocument()
    expect(screen.getByText('Fruit facial')).toBeInTheDocument()
    expect(screen.getByText('Total (pay at the parlour)')).toBeInTheDocument()
    expect(screen.getByText('₹860')).toBeInTheDocument()
    expect(screen.getByText('1 hr 15 min')).toBeInTheDocument()
    expect(await screen.findByText(/Sneha/)).toBeInTheDocument()
    expect(screen.getByText(/The parlour answers within 4 hours/)).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])

    await userEvent.click(screen.getByRole('button', { name: 'Request booking' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/booking/b1')
    })
    expect(bookings.request).toHaveBeenCalledWith('b1', {
      customerId: 'guest-1',
      date: '2026-12-16',
      start: '11:00',
      minutes: 75,
      items: [
        { kind: 'service', id: 'facial', name: 'Fruit facial', minutes: 60, price: 800 },
        { kind: 'service', id: 'brow', name: 'Eyebrow threading', minutes: 15, price: 60 },
      ],
      totalPrice: 860,
      note: 'sensitive skin',
      expiryHours: 4,
    })
    expect(
      await screen.findByRole('heading', { name: 'Waiting for the parlour to confirm' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/answer by Mon 14 Dec, 2:00 PM/)).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
  })

  it('V-1: tapping the button twice creates one booking, not two', async () => {
    // The reply is slow: the second tap lands while the first is still sending.
    let reply: () => void = () => undefined
    const bookings = bookingStore()
    const real = bookings.request
    bookings.request = vi.fn(async (id: string, b: NewBooking) => {
      await new Promise<void>((resolve) => {
        reply = resolve
      })
      await real(id, b)
    })
    const { router } = setup({ bookings })
    const button = await screen.findByRole('button', { name: 'Request booking' })
    await userEvent.dblClick(button)
    expect(bookings.request).toHaveBeenCalledTimes(1)
    reply()
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/booking/b1')
    })
    expect(bookings.request).toHaveBeenCalledTimes(1)
    // Done: the next booking gets a fresh id, and the chosen time and services are cleared.
    expect(sessionStorage.getItem('parlour.request')).toBeNull()
    expect(sessionStorage.getItem('parlour.slot')).toBeNull()
  })

  it('V-1: a retry after a failed send reuses the same booking id', async () => {
    let fail = true
    const store = bookingStore()
    const real = store.request
    store.request = vi.fn(async (id: string, b: NewBooking) => {
      if (fail) {
        fail = false
        throw new Error('unavailable')
      }
      await real(id, b)
    })
    const { router } = setup({ bookings: store })
    await userEvent.click(await screen.findByRole('button', { name: 'Request booking' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Couldn.t send your request/)
    await userEvent.click(screen.getByRole('button', { name: 'Request booking' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/booking/b1')
    })
    expect(store.request).toHaveBeenNthCalledWith(1, 'b1', expect.anything())
    expect(store.request).toHaveBeenNthCalledWith(2, 'b1', expect.anything())
  })

  it('V-2: the price and services are stored on the booking at request time', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Request booking' }))
    // The status page shows the stored copy, not the live menu.
    expect(await screen.findByText('Eyebrow threading')).toBeInTheDocument()
    expect(screen.getByText('₹860 · 1 hr 15 min')).toBeInTheDocument()
  })

  it('a time that was taken meanwhile cannot be requested', async () => {
    const { bookings } = setup({ slots: slotStore({ '11:00': 1 }) })
    expect(await screen.findByText(/no longer available/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Pick another time' })).toHaveAttribute('href', '/book/slots')
    expect(screen.queryByRole('button', { name: 'Request booking' })).not.toBeInTheDocument()
    expect(bookings.request).not.toHaveBeenCalled()
  })

  it('missing steps send her back to the right one', async () => {
    writeSelection({ services: [], packages: [] })
    setup()
    expect(await screen.findByRole('link', { name: 'Choose services' })).toHaveAttribute('href', '/menu')
    expect(screen.getByText(/Nothing picked yet/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Request booking' })).not.toBeInTheDocument()
  })
  it('no time chosen sends her to pick one', async () => {
    writeSlot(null)
    setup()
    expect(await screen.findByRole('link', { name: 'Pick a time' })).toHaveAttribute('href', '/book/slots')
  })

  it('no saved details sends her to Your details', async () => {
    customers.loadDetails = () => Promise.resolve(null)
    try {
      setup()
      expect(await screen.findByRole('link', { name: 'Add your details' })).toHaveAttribute(
        'href',
        '/book/details',
      )
    } finally {
      customers.loadDetails = () => Promise.resolve({ name: 'Sneha', phone: '9876543210', guest: true })
    }
  })
})
