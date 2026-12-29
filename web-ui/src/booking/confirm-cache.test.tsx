// Review & request when the phone has nothing kept (CX-013, audit 29 Dec): an empty answer from the cache, the
// parlour's settings, blocks and menu or the day's holds, is not an answer. Requesting on it could send the wrong
// request-expiry hours or a time that is already held, so the screen waits for the server or says it couldn't load.
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { AuthBackendContext } from '../auth/backend'
import type { AnswerMeta } from '../firebase/serverAnswer'
import { fakeAuth } from '../test/fakeAuth'
import type { Held, ParlourSettings } from './availability'
import { BookingStoreContext, type BookingStore } from './bookingStore'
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

/** Slot data and holds arrive through `pushData` / `pushHeld`; calling either before the screen subscribes throws. */
function slotStore() {
  let data: (d: SlotData, meta?: AnswerMeta) => void = () => {
    throw new Error('pushData() before the screen called watch()')
  }
  let held: (h: Held, meta?: AnswerMeta) => void = () => {
    throw new Error('pushHeld() before the screen called watchHeld()')
  }
  return {
    now: () => NOW,
    watch: vi.fn((cb: (d: SlotData, meta?: AnswerMeta) => void) => {
      data = cb
      return () => undefined
    }),
    watchHeld: vi.fn((_date: string, cb: (h: Held, meta?: AnswerMeta) => void) => {
      held = cb
      return () => undefined
    }),
    pushData: (d: SlotData, meta?: AnswerMeta) => {
      act(() => {
        data(d, meta)
      })
    },
    pushHeld: (h: Held, meta?: AnswerMeta) => {
      act(() => {
        held(h, meta)
      })
    },
  } satisfies SlotStore & { pushData: unknown; pushHeld: unknown }
}

const bookings = {
  now: () => NOW,
  newId: () => 'b1',
  request: vi.fn(),
  find: vi.fn(),
  watch: vi.fn(() => () => undefined),
  watchParlour: vi.fn(() => () => undefined),
  cancel: vi.fn(),
  rescheduleTimes: vi.fn(),
  reschedule: vi.fn(),
  accept: vi.fn(),
} satisfies BookingStore
const customers: CustomerStore = {
  saveDetails: () => Promise.resolve(),
  loadDetails: () => Promise.resolve({ name: 'Sneha', phone: '9876543210', guest: true }),
}

async function setup(slots: ReturnType<typeof slotStore>) {
  const auth = fakeAuth()
  auth.emit({ uid: 'guest-1', email: null, isAnonymous: true })
  const router = createMemoryRouter(routes, { initialEntries: ['/book/confirm'] })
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
  expect(await screen.findByRole('heading', { name: 'Review & request' })).toBeInTheDocument()
  await waitFor(() => {
    expect(slots.watch).toHaveBeenCalled()
    expect(slots.watchHeld).toHaveBeenCalled()
  })
}

const requestButton = () => screen.queryByRole('button', { name: 'Request booking' })
const COULD_NOT = /Couldn't load your booking/
// What a missing settings document reads as: closed every day, with the default rules.
const EMPTY: SlotData = {
  ...DATA,
  settings: {
    ...SETTINGS,
    hours: Object.fromEntries(Object.keys(SETTINGS.hours).map((d) => [d, null])) as ParlourSettings['hours'],
  },
  menu: { categories: [], services: [], packages: [] },
}

beforeEach(() => {
  sessionStorage.clear()
  writeSelection({ services: ['facial', 'brow'], packages: [] })
  writeSlot({ date: '2026-12-16', time: '11:00' })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('review & request with nothing kept on the phone', () => {
  it("offline, empty settings and menu from the cache: says it couldn't load and offers no request", async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const slots = slotStore()
    await setup(slots)
    slots.pushHeld({}, { fromCache: false })
    slots.pushData(EMPTY, { fromCache: true })
    expect(await screen.findByRole('alert')).toHaveTextContent(COULD_NOT)
    expect(requestButton()).not.toBeInTheDocument()
    expect(screen.queryByText(/no longer available/)).not.toBeInTheDocument()
  })

  it("offline, no holds kept for the day: says it couldn't load rather than offer a time that may be held", async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const slots = slotStore()
    await setup(slots)
    slots.pushData(DATA, { fromCache: false })
    slots.pushHeld({}, { fromCache: true })
    expect(await screen.findByRole('alert')).toHaveTextContent(COULD_NOT)
    expect(requestButton()).not.toBeInTheDocument()
  })

  it("'online' with no answer from the server: keeps checking, then after 10 s says it couldn't load", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const slots = slotStore()
    await setup(slots)
    slots.pushData(DATA, { fromCache: false })
    slots.pushHeld({}, { fromCache: true })
    expect(await screen.findByRole('status', { name: 'Checking your time' })).toBeInTheDocument()
    expect(requestButton()).not.toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(screen.getByRole('alert')).toHaveTextContent(COULD_NOT)
    expect(requestButton()).not.toBeInTheDocument()
  })

  it("after it says it couldn't load, the server's later answer replaces that by itself (settings and holds)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const slots = slotStore()
    await setup(slots)
    slots.pushData(EMPTY, { fromCache: true })
    slots.pushHeld({}, { fromCache: true })
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(screen.getByRole('alert')).toHaveTextContent(COULD_NOT)
    slots.pushData(DATA, { fromCache: false })
    slots.pushHeld({}, { fromCache: false })
    expect(screen.queryByText(COULD_NOT)).not.toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Request booking' })).toBeEnabled()
  })

  it("Try again listens afresh: loading again (not the old error), then the server's answers let her request", async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const slots = slotStore()
    await setup(slots)
    slots.pushData(EMPTY, { fromCache: true })
    expect(await screen.findByRole('alert')).toHaveTextContent(COULD_NOT)
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => {
      expect(slots.watch).toHaveBeenCalledTimes(2)
      expect(slots.watchHeld).toHaveBeenCalledTimes(2)
    })
    expect(screen.queryByText(COULD_NOT)).not.toBeInTheDocument()
    slots.pushData(DATA, { fromCache: false })
    slots.pushHeld({}, { fromCache: false })
    expect(await screen.findByRole('button', { name: 'Request booking' })).toBeEnabled()
  })

  it("the server's answers, even with no holds and no blocks, let her request", async () => {
    const slots = slotStore()
    await setup(slots)
    slots.pushData(DATA, { fromCache: false })
    slots.pushHeld({}, { fromCache: false })
    expect(await screen.findByRole('button', { name: 'Request booking' })).toBeEnabled()
  })
})
