import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import type { AnswerMeta } from '../firebase/serverAnswer'
import {
  BookingStoreContext,
  type BookingStore,
  type ParlourContact,
  type SavedBooking,
} from './bookingStore'

// Saturday 12 Dec 2026, 10:00 in India; her confirmed booking is on Wed 16 Dec at 16:00, days before any cut-off.
const NOW = new Date('2026-12-12T04:30:00Z')
const BOOKING: SavedBooking = {
  customerId: 'guest-1',
  date: '2026-12-16',
  start: '16:00',
  minutes: 60,
  items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
  totalPrice: 900,
  note: '',
  expiryHours: 4,
  status: 'confirmed',
  createdAt: new Date('2026-12-12T04:00:00Z'),
}
const PARLOUR: ParlourContact = { cancelCutoffHours: 3, phone: '+91 90000 00000', name: 'Parlour' }

/**
 * The parlour's settings arrive through `push` (null: no settings document) or fail through `fail`. Calling either
 * before the screen has subscribed would be lost, so they throw instead.
 */
function store(booking: SavedBooking = BOOKING) {
  let push: (p: ParlourContact | null, meta?: AnswerMeta) => void = () => {
    throw new Error('push() before the screen called watchParlour()')
  }
  let fail: () => void = () => {
    throw new Error('fail() before the screen called watchParlour()')
  }
  const s = {
    now: () => NOW,
    newId: () => 'x',
    request: vi.fn(),
    find: vi.fn(),
    watch: (_id: string, cb: (b: SavedBooking | null) => void) => {
      cb(booking)
      return () => undefined
    },
    watchParlour: vi.fn((cb: (p: ParlourContact | null, meta?: AnswerMeta) => void, onError: () => void) => {
      push = cb
      fail = onError
      return () => undefined
    }),
    rescheduleTimes: vi.fn(),
    reschedule: vi.fn(),
    accept: vi.fn(),
    cancel: vi.fn(),
    push: (p: ParlourContact | null, meta?: AnswerMeta) => {
      act(() => {
        push(p, meta)
      })
    },
    fail: () => {
      act(() => {
        fail()
      })
    },
  } satisfies BookingStore & { push: unknown; fail: unknown }
  return s
}

async function setup(s: ReturnType<typeof store>) {
  const router = createMemoryRouter(routes, { initialEntries: ['/booking/b1'] })
  render(
    <BookingStoreContext.Provider value={s}>
      <RouterProvider router={router} />
    </BookingStoreContext.Provider>,
  )
  expect(await screen.findByRole('heading', { name: "You're booked!" })).toBeInTheDocument()
  // The heading can show before React has run the effect that subscribes, so wait for it before pushing.
  await waitFor(() => {
    expect(s.watchParlour).toHaveBeenCalled()
  })
}

const cancelButton = () => screen.queryByRole('button', { name: 'Cancel booking' })
const changeButton = () => screen.queryByRole('button', { name: 'Change time' })
const whatsapp = () => screen.queryByRole('link', { name: 'Message the parlour on WhatsApp' })
const COULD_NOT = /Couldn't load the parlour's details/

function expectNoActions() {
  expect(cancelButton()).not.toBeInTheDocument()
  expect(changeButton()).not.toBeInTheDocument()
  expect(whatsapp()).not.toBeInTheDocument()
  // The cut-off message with a guessed number of hours is not shown either.
  expect(screen.queryByText(/can't be cancelled here/)).not.toBeInTheDocument()
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("booking status page: the parlour's settings are not known yet", () => {
  it('while they load, cancel, change time and WhatsApp wait, and the booking itself shows', async () => {
    const s = store()
    await setup(s)
    expect(screen.getByRole('status', { name: "Loading the parlour's details" })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Your booking' })).toBeInTheDocument()
    expectNoActions()
    s.push(PARLOUR, { fromCache: false })
    expect(cancelButton()).toBeInTheDocument()
    expect(changeButton()).toBeInTheDocument()
    expect(whatsapp()).toHaveAttribute('href', expect.stringContaining('919000000000'))
    expect(screen.queryByRole('status', { name: "Loading the parlour's details" })).not.toBeInTheDocument()
  })

  it("offline with nothing kept on the phone: says it couldn't load, never acts on defaults", async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const s = store()
    await setup(s)
    s.push(null, { fromCache: true })
    expect(screen.getByRole('alert')).toHaveTextContent(COULD_NOT)
    expectNoActions()
    // Back online, the server's answer replaces the message by itself.
    s.push(PARLOUR, { fromCache: false })
    expect(screen.queryByText(COULD_NOT)).not.toBeInTheDocument()
    expect(cancelButton()).toBeInTheDocument()
    expect(whatsapp()).toBeInTheDocument()
  })

  it("'online' but no answer from the server: keeps loading, then after 10 s says it couldn't load", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const s = store()
    await setup(s)
    s.push(null, { fromCache: true })
    expect(screen.getByRole('status', { name: "Loading the parlour's details" })).toBeInTheDocument()
    expectNoActions()
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(screen.getByRole('alert')).toHaveTextContent(COULD_NOT)
    expectNoActions()
  })

  it("a failed read says it couldn't load, and Try again reads again", async () => {
    const s = store()
    await setup(s)
    s.fail()
    expect(screen.getByRole('alert')).toHaveTextContent(COULD_NOT)
    expectNoActions()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => {
      expect(s.watchParlour).toHaveBeenCalledTimes(2)
    })
    s.push(PARLOUR, { fromCache: false })
    expect(screen.queryByText(COULD_NOT)).not.toBeInTheDocument()
    expect(cancelButton()).toBeInTheDocument()
  })

  it('settings kept on the phone from an earlier visit are a real answer, even offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const s = store()
    await setup(s)
    s.push({ ...PARLOUR, cancelCutoffHours: 120 }, { fromCache: true })
    // A 120-hour cut-off from her kept settings: it is already inside it, so she is told to call.
    expect(screen.getByText(/less than 120 hours before your appointment/)).toBeInTheDocument()
    expect(cancelButton()).not.toBeInTheDocument()
  })

  it('the server saying there are no settings yet uses the default 3-hour cut-off', async () => {
    const s = store()
    await setup(s)
    s.push(null, { fromCache: false })
    expect(cancelButton()).toBeInTheDocument()
    expect(screen.queryByText(COULD_NOT)).not.toBeInTheDocument()
  })

  it('a booking that needs nothing from the settings shows no loading or error for them', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const s = store({ ...BOOKING, status: 'done' })
    const router = createMemoryRouter(routes, { initialEntries: ['/booking/b1'] })
    render(
      <BookingStoreContext.Provider value={s}>
        <RouterProvider router={router} />
      </BookingStoreContext.Provider>,
    )
    expect(await screen.findByRole('heading', { name: 'Thanks for visiting!' })).toBeInTheDocument()
    await waitFor(() => {
      expect(s.watchParlour).toHaveBeenCalled()
    })
    s.push(null, { fromCache: true })
    expect(screen.queryByText(COULD_NOT)).not.toBeInTheDocument()
    expect(screen.queryByRole('status', { name: "Loading the parlour's details" })).not.toBeInTheDocument()
  })
})

/** Her booking arrives through `pushBooking`; calling it before the screen has subscribed throws. */
function bookingLater() {
  const s = store()
  let send: (b: SavedBooking | null, meta?: AnswerMeta) => void = () => {
    throw new Error('pushBooking() before the screen called watch()')
  }
  const watch = vi.fn((_id: string, cb: (b: SavedBooking | null, meta?: AnswerMeta) => void) => {
    send = cb
    return () => undefined
  })
  return Object.assign(s, {
    watch,
    pushBooking: (b: SavedBooking | null, meta?: AnswerMeta) => {
      act(() => {
        send(b, meta)
      })
    },
  })
}

async function open(s: ReturnType<typeof bookingLater>) {
  const router = createMemoryRouter(routes, { initialEntries: ['/booking/b1'] })
  render(
    <BookingStoreContext.Provider value={s}>
      <RouterProvider router={router} />
    </BookingStoreContext.Provider>,
  )
  expect(await screen.findByRole('status', { name: 'Loading your booking' })).toBeInTheDocument()
  await waitFor(() => {
    expect(s.watch).toHaveBeenCalled()
  })
}

const COULD_NOT_BOOKING = /Couldn't load this booking/

describe('booking status page: her booking is not kept on this phone', () => {
  it('offline, an empty cache is not "Booking not found": it says it couldn\'t load, then the server\'s answer shows', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const s = bookingLater()
    await open(s)
    s.pushBooking(null, { fromCache: true })
    expect(screen.queryByRole('heading', { name: 'Booking not found' })).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(COULD_NOT_BOOKING)
    s.pushBooking(BOOKING, { fromCache: false })
    expect(screen.getByRole('heading', { name: "You're booked!" })).toBeInTheDocument()
  })

  it("'online' with no answer from the server: keeps loading, then after 10 s says it couldn't load", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const s = bookingLater()
    await open(s)
    s.pushBooking(null, { fromCache: true })
    expect(screen.getByRole('status', { name: 'Loading your booking' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Booking not found' })).not.toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(screen.getByRole('alert')).toHaveTextContent(COULD_NOT_BOOKING)
  })

  it('the server saying there is no such booking shows "Booking not found"', async () => {
    const s = bookingLater()
    await open(s)
    s.pushBooking(null, { fromCache: false })
    expect(screen.getByRole('heading', { name: 'Booking not found' })).toBeInTheDocument()
  })

  it('her booking kept on the phone shows offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const s = bookingLater()
    await open(s)
    s.pushBooking(BOOKING, { fromCache: true })
    expect(screen.getByRole('heading', { name: "You're booked!" })).toBeInTheDocument()
  })
})
