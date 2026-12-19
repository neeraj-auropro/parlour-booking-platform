import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { AuthBackendContext } from '../auth/backend'
import { axeViolations } from '../test/axe'
import { fakeAuth } from '../test/fakeAuth'
import type { Held, ParlourSettings } from './availability'
import { SlotTaken } from './requestBooking'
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

function slotStore(held: Held = {}) {
  let listener: ((d: SlotData) => void) | undefined
  const store: SlotStore & { at: Date; push: (d: SlotData) => void } = {
    at: NOW,
    now: () => store.at,
    watch: (cb) => {
      listener = cb
      cb(DATA)
      return () => undefined
    },
    watchHeld: (_date, cb) => {
      cb(held)
      return () => undefined
    },
    push: (d) => {
      listener?.(d)
    },
  }
  return store
}

function bookingStore(overrides: Partial<BookingStore> = {}, serverHeld: Held = {}) {
  const saved = new Map<string, SavedBooking>()
  let n = 0
  const store: BookingStore = {
    now: () => NOW,
    watchParlour: (cb) => {
      cb({ cancelCutoffHours: 3, phone: '+91 90000 00000', name: 'Parlour' })
      return () => undefined
    },
    cancel: vi.fn(() => Promise.resolve()),
    rescheduleTimes: vi.fn(() => Promise.resolve({ days: [], times: [] })),
    reschedule: vi.fn(() => Promise.resolve()),
    accept: vi.fn(() => Promise.resolve()),
    newId: vi.fn(() => `b${String(++n)}`),
    request: vi.fn(async (id: string, b: NewBooking, stillFree?: (held: Held) => boolean) => {
      await Promise.resolve()
      if (stillFree && !stillFree(serverHeld)) throw new SlotTaken(serverHeld)
      if (saved.has(id)) throw Object.assign(new Error('exists'), { code: 'permission-denied' })
      saved.set(id, { ...b, status: 'requested', createdAt: NOW })
    }),
    find: vi.fn((id: string) => Promise.resolve(saved.get(id) ?? null)),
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

function setup({
  bookings = bookingStore(),
  slots = slotStore(),
  note = 'sensitive skin',
}: { bookings?: BookingStore; slots?: SlotStore; note?: string } = {}) {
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
    expect(bookings.request).toHaveBeenCalledWith(
      'b1',
      {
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
      },
      expect.any(Function),
    )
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
      await real(id, b, () => true)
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
      await real(id, b, () => true)
    })
    const { router } = setup({ bookings: store })
    await userEvent.click(await screen.findByRole('button', { name: 'Request booking' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Couldn.t send your request/)
    await userEvent.click(screen.getByRole('button', { name: 'Request booking' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/booking/b1')
    })
    expect(store.request).toHaveBeenNthCalledWith(1, 'b1', expect.anything(), expect.any(Function))
    expect(store.request).toHaveBeenNthCalledWith(2, 'b1', expect.anything(), expect.any(Function))
  })

  it('V-2: the price and services are stored on the booking at request time', async () => {
    const slots = slotStore()
    const { bookings } = setup({ slots })
    await screen.findByRole('button', { name: 'Request booking' })
    // The owner changes the threading price while the page is open: the request uses the price shown at the tap.
    const priced = (p: number): SlotData => ({
      ...DATA,
      menu: {
        ...DATA.menu,
        services: DATA.menu.services.map((x) => (x.id === 'brow' ? { ...x, price: p } : x)),
      },
    })
    act(() => {
      slots.push(priced(100))
    })
    expect(await screen.findByText('₹900')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Request booking' }))
    expect(
      await screen.findByRole('heading', { name: 'Waiting for the parlour to confirm' }),
    ).toBeInTheDocument()
    expect(bookings.request).toHaveBeenCalledWith(
      'b1',
      expect.objectContaining({
        totalPrice: 900,
        items: expect.arrayContaining([expect.objectContaining({ id: 'brow', price: 100 })]) as unknown,
      }),
      expect.any(Function),
    )
    // Later price changes never touch the booking she sees.
    act(() => {
      slots.push(priced(500))
    })
    expect(screen.getByText('₹900 · 1 hr 15 min')).toBeInTheDocument()
  })

  it('V-1: a retry after a lost reply finds the booking that was made instead of failing', async () => {
    const store = bookingStore()
    const real = store.request
    store.request = vi.fn(async (id: string, b: NewBooking) => {
      await real(id, b, () => true) // saved on the server…
      throw Object.assign(new Error('lost'), { code: 'unavailable' }) // …but the reply never arrived
    })
    const { router } = setup({ bookings: store })
    await userEvent.click(await screen.findByRole('button', { name: 'Request booking' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/booking/b1')
    })
    expect(sessionStorage.getItem('parlour.request')).toBeNull()
  })

  it('a refused request says what to do, not to check the connection', async () => {
    const store = bookingStore({
      request: vi.fn(() => Promise.reject(Object.assign(new Error('no'), { code: 'permission-denied' }))),
    })
    setup({ bookings: store })
    await userEvent.click(await screen.findByRole('button', { name: 'Request booking' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Something has changed/)
  })

  it('the time is checked again at the tap: a time that has entered the notice period is not sent', async () => {
    const slots = slotStore()
    const { bookings } = setup({ slots })
    const button = await screen.findByRole('button', { name: 'Request booking' })
    slots.at = new Date('2026-12-16T05:00:00Z') // 10:30 on the day: 11:00 is now within the 2-hour notice
    await userEvent.click(button)
    expect(await screen.findByText(/no longer available/)).toBeInTheDocument()
    expect(bookings.request).not.toHaveBeenCalled()
  })

  it('C-037: more than 4 items cannot be requested', async () => {
    const extra = [1, 2, 3].map((n) => ({
      id: `x${String(n)}`,
      categoryId: 'face',
      name: `Extra ${String(n)}`,
      minutes: 15,
      price: 10,
      order: 10 + n,
      visible: true,
    }))
    const slots = slotStore()
    slots.watch = (cb) => {
      cb({ ...DATA, menu: { ...DATA.menu, services: [...DATA.menu.services, ...extra] } })
      return () => undefined
    }
    writeSelection({ services: ['facial', 'brow', 'x1', 'x2', 'x3'], packages: [] })
    setup({ slots })
    expect(await screen.findByText(/You can book up to 4 items at a time/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Change services' })).toHaveAttribute('href', '/menu')
    expect(screen.queryByRole('button', { name: 'Request booking' })).not.toBeInTheDocument()
  })

  it('her details failing to load shows an error, not "Add your details"', async () => {
    const saved = customers.loadDetails
    customers.loadDetails = () => Promise.reject(new Error('offline'))
    try {
      setup()
      expect(await screen.findByText(/Couldn.t load your booking/)).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Add your details' })).not.toBeInTheDocument()
    } finally {
      customers.loadDetails = saved
    }
  })

  it('AC-1: two customers requesting 16:00 at the same moment: exactly one succeeds, the other is told it was just taken and shown the nearest free times', async () => {
    // Her screen still shows 11:00 free, but another request took 11:00–11:30 first (the transaction saw it).
    const bookings = bookingStore({}, { other: { start: '11:00', minutes: 30 } })
    const { router } = setup({ bookings })
    await userEvent.click(await screen.findByRole('button', { name: 'Request booking' }))
    expect(await screen.findByText('11:00 AM on Wed 16 Dec was just taken.')).toBeInTheDocument()
    // Nearest free times for 1 hr 15 min (every 30 minutes; 10:00 and 10:30 would run into 11:00).
    const nearest = screen.getByRole('group', { name: 'Nearest free times' })
    expect(
      within(nearest)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['11:30 AM', '12:00 PM', '12:30 PM', '1:00 PM'])
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    // One tap picks 11:30 and she can request again.
    await userEvent.click(within(nearest).getByRole('button', { name: '11:30 AM' }))
    expect(await screen.findByText('Wed 16 Dec · 11:30 AM')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Request booking' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/booking/b1')
    })
    expect(bookings.request).toHaveBeenLastCalledWith(
      'b1',
      expect.objectContaining({ start: '11:30' }),
      expect.any(Function),
    )
  })

  it('V-2: the screen hands its own check to the request, so the decision is made on what the server holds', async () => {
    const bookings = bookingStore()
    setup({ bookings })
    await userEvent.click(await screen.findByRole('button', { name: 'Request booking' }))
    await waitFor(() => {
      expect(bookings.request).toHaveBeenCalled()
    })
    const stillFree = vi.mocked(bookings.request).mock.calls[0][2]
    expect(stillFree({})).toBe(true)
    expect(stillFree({ x: { start: '11:30', minutes: 15 } })).toBe(false) // inside her 11:00–12:15
    expect(stillFree({ x: { start: '12:15', minutes: 15 } })).toBe(true) // right after
  })

  it('a time that was taken meanwhile cannot be requested', async () => {
    const { bookings } = setup({ slots: slotStore({ other: { start: '11:00', minutes: 30 } }) })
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
