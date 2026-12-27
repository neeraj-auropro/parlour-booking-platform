import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { AuthBackendContext, type AuthBackend } from '../auth/backend'
import { BellStoreContext, type BellStore } from '../notifications/bellStore'
import type { AnswerMeta } from '../firebase/serverAnswer'
import { axeViolations } from '../test/axe'
import { fakeAuth } from '../test/fakeAuth'
import type { ParlourSettings } from './availability'
import { BookingStoreContext, type BookingStore, type SavedBooking } from './bookingStore'
import { HistoryStoreContext, type HistoryStore } from './historyStore'
import { MenuStoreContext, type MenuStore } from './menuStore'
import { readSelection, writeSelection, type MenuData } from './selection'
import { readSlot, SlotStoreContext, writeSlot, type SlotStore } from './slotStore'

// Saturday 12 Dec 2026, 10:00 in India. Her visit was Sat 5 Dec.
const NOW = new Date('2026-12-12T04:30:00Z')
const PAST: SavedBooking = {
  customerId: 'guest-1',
  date: '2026-12-05',
  start: '16:00',
  minutes: 75,
  items: [
    { kind: 'service', id: 'facial', name: 'Fruit facial', minutes: 60, price: 900 },
    { kind: 'service', id: 'thread', name: 'Threading', minutes: 15, price: 60 },
  ],
  totalPrice: 960,
  note: '',
  expiryHours: 4,
  status: 'done',
  createdAt: null,
}
// Today's menu: both still offered, at new prices.
const MENU: MenuData = {
  categories: [
    { id: 'face', name: 'Facial', order: 1 },
    { id: 'brow', name: 'Threading', order: 2 },
  ],
  services: [
    {
      id: 'facial',
      categoryId: 'face',
      name: 'Fruit facial',
      minutes: 60,
      price: 950,
      order: 1,
      visible: true,
    },
    { id: 'thread', categoryId: 'brow', name: 'Threading', minutes: 15, price: 70, order: 2, visible: true },
  ],
  packages: [],
}
const SETTINGS: ParlourSettings = {
  hours: Object.fromEntries(
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, { open: '10:00', close: '20:00' }]),
  ) as ParlourSettings['hours'],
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

const quietBell: BellStore = { watch: () => () => undefined, markRead: () => Promise.resolve() }
const auth: AuthBackend = {
  ...fakeAuth(),
  watch: (cb) => {
    cb({ uid: 'guest-1', email: null, isAnonymous: true })
    return () => undefined
  },
}

function setup({
  menu = MENU,
  booking = PAST,
  path = '/bookings',
  find,
  menuAnswers = true,
  menuMeta,
}: {
  menu?: MenuData
  booking?: SavedBooking | null
  path?: string
  find?: BookingStore['find']
  /** false: the menu never answers (still loading). */
  menuAnswers?: boolean
  /** How the menu's first answer is marked (CX-013: `fromCache`). */
  menuMeta?: AnswerMeta
} = {}) {
  const history: HistoryStore = {
    now: () => NOW,
    watch: (_uid, cb) => {
      cb(booking ? [{ id: 'b1', booking }] : [])
      return () => undefined
    },
  }
  const bookings = {
    now: () => NOW,
    find: find ?? vi.fn(() => Promise.resolve(booking)),
  } as unknown as BookingStore
  const stopMenu = vi.fn()
  let menuListener: ((d: MenuData, meta?: AnswerMeta) => void) | undefined
  const menus: MenuStore = {
    watch: vi.fn((cb: (d: MenuData, meta?: AnswerMeta) => void) => {
      menuListener = cb
      if (menuAnswers) cb(menu, menuMeta)
      return stopMenu
    }),
  }
  /** The server's answer to the menu, after the first one. */
  const serverMenu = (d: MenuData) => {
    act(() => {
      menuListener?.(d, { fromCache: false })
    })
  }
  const slots: SlotStore = {
    now: () => NOW,
    watch: (cb) => {
      cb({ settings: SETTINGS, blocks: [], menu })
      return () => undefined
    },
    watchHeld: (_d, cb) => {
      cb({})
      return () => undefined
    },
  }
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthBackendContext.Provider value={auth}>
      <BellStoreContext.Provider value={quietBell}>
        <HistoryStoreContext.Provider value={history}>
          <BookingStoreContext.Provider value={bookings}>
            <MenuStoreContext.Provider value={menus}>
              <SlotStoreContext.Provider value={slots}>
                <RouterProvider router={router} />
              </SlotStoreContext.Provider>
            </MenuStoreContext.Provider>
          </BookingStoreContext.Provider>
        </HistoryStoreContext.Provider>
      </BellStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return { router, bookings, menus, stopMenu, serverMenu }
}

beforeEach(() => {
  sessionStorage.clear()
})

describe('book again (CX-011)', () => {
  it("AC-1: Book again on a past booking preselects the same services at today's prices and opens Pick a time", async () => {
    // Something else was picked earlier, with a time: both are replaced.
    writeSelection({ services: ['other'], packages: [] })
    writeSlot({ date: '2026-12-13', time: '11:00' })
    const { router } = setup()
    const past = await screen.findByRole('region', { name: 'Past' })
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await userEvent.click(within(past).getByRole('link', { name: /^Book again/ }))
    expect(await screen.findByRole('heading', { name: 'Pick a time' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/book/slots')
    expect(readSelection()).toEqual({ services: ['facial', 'thread'], packages: [] })
    expect(readSlot()).toBeNull()
    // Times that fit the same visit (75 minutes) are offered; nothing is left out.
    expect(screen.queryByText(/no longer offered/)).not.toBeInTheDocument()
  })

  it('AC-1: each past booking has its own Book again, named for screen readers', async () => {
    setup()
    const past = await screen.findByRole('region', { name: 'Past' })
    // The date tells two bookings of the same services apart (review fix).
    expect(
      within(past).getByRole('link', { name: 'Book again: Fruit facial, Threading (Sat 5 Dec)' }),
    ).toHaveAttribute('href', '/booking/b1/again')
  })

  it('V-1: hidden or deleted services are left out with a note, not silently dropped', async () => {
    const hidden: MenuData = {
      ...MENU,
      services: [{ ...MENU.services[0] }, { ...MENU.services[1], visible: false }],
    }
    const { router } = setup({ menu: hidden, path: '/booking/b1/again' })
    expect(await screen.findByRole('heading', { name: 'Pick a time' })).toBeInTheDocument()
    expect(readSelection()).toEqual({ services: ['facial'], packages: [] })
    expect(screen.getByText("Threading is no longer offered, so it isn't included.")).toBeVisible()
    // Shown once: the note is not kept in the page's history entry, so Back or a refresh won't repeat it.
    expect(router.state.location.state).toBeNull()
    expect(screen.getByText("Threading is no longer offered, so it isn't included.")).toBeVisible()
  })

  it('V-1: when none of them are offered any more, she is told and sent to the menu instead', async () => {
    const none: MenuData = { ...MENU, services: [] }
    const { router } = setup({ menu: none, path: '/booking/b1/again' })
    expect(await screen.findByRole('heading', { name: 'None of these are offered now' })).toBeInTheDocument()
    expect(
      screen.getByText("Fruit facial, Threading — the parlour doesn't offer these any more."),
    ).toBeVisible()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    expect(screen.getByRole('link', { name: 'See services' })).toHaveAttribute('href', '/menu')
    expect(router.state.location.pathname).toBe('/booking/b1/again')
    expect(readSelection()).toEqual({ services: [], packages: [] })
  })

  describe('offline: an empty menu from the phone cache is not an answer (CX-013)', () => {
    const EMPTY: MenuData = { categories: [], services: [], packages: [] }
    afterEach(() => {
      vi.restoreAllMocks()
      vi.useRealTimers()
    })

    it('offline: says it could not load (with Try again), never "None of these are offered now"', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      setup({ menu: EMPTY, menuMeta: { fromCache: true }, path: '/booking/b1/again' })
      expect(await screen.findByText(/Couldn't load your booking/)).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'None of these are offered now' })).not.toBeInTheDocument()
      expect(readSelection()).toEqual({ services: [], packages: [] })
    })

    it('online: waits for the server menu instead of deciding from the empty cache', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
      const { serverMenu, menus } = setup({
        menu: EMPTY,
        menuMeta: { fromCache: true },
        path: '/booking/b1/again',
      })
      await waitFor(() => {
        expect(menus.watch).toHaveBeenCalled()
      })
      expect(screen.getByLabelText('Getting your services ready')).toBeInTheDocument()
      serverMenu(MENU)
      expect(await screen.findByRole('heading', { name: 'Pick a time' })).toBeInTheDocument()
    })

    it('"online" with no internet: after 10 s it says it could not load', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
      const { menus } = setup({ menu: EMPTY, menuMeta: { fromCache: true }, path: '/booking/b1/again' })
      await waitFor(() => {
        expect(menus.watch).toHaveBeenCalled()
      })
      act(() => {
        vi.advanceTimersByTime(10_000)
      })
      expect(await screen.findByText(/Couldn't load your booking/)).toBeInTheDocument()
    })
  })

  it("a booking that isn't hers (or is gone) says so", async () => {
    setup({ booking: null, path: '/booking/x/again' })
    expect(await screen.findByRole('heading', { name: 'Booking not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'My bookings' })).toHaveAttribute('href', '/bookings')
  })

  it('a failed load says so and can be tried again', async () => {
    const find = vi
      .fn<BookingStore['find']>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(PAST)
    setup({ path: '/booking/b1/again', find })
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Pick a time' })).toBeInTheDocument()
    expect(find).toHaveBeenCalledTimes(2)
  })

  it('the menu listener is stopped after its answer, when loading fails, and when she leaves (review fix)', async () => {
    const done = setup({ path: '/booking/b1/again' })
    expect(await screen.findByRole('heading', { name: 'Pick a time' })).toBeInTheDocument()
    expect(done.stopMenu).toHaveBeenCalled()
    cleanup()

    const failed = setup({
      path: '/booking/b1/again',
      find: vi.fn(() => Promise.reject(new Error('offline'))),
      menuAnswers: false,
    })
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(failed.stopMenu).toHaveBeenCalled()
    cleanup()

    const left = setup({
      path: '/booking/b1/again',
      find: () => new Promise(() => undefined),
      menuAnswers: false,
    })
    expect(await screen.findByLabelText('Getting your services ready')).toBeInTheDocument()
    await waitFor(() => {
      expect(left.menus.watch).toHaveBeenCalled()
    })
    expect(left.stopMenu).not.toHaveBeenCalled()
    cleanup()
    expect(left.stopMenu).toHaveBeenCalled()
  })

  it('a booking with nothing on it says so plainly', async () => {
    setup({ booking: { ...PAST, items: [] }, path: '/booking/b1/again' })
    expect(await screen.findByRole('heading', { name: 'None of these are offered now' })).toBeInTheDocument()
    expect(screen.getByText("The parlour doesn't offer these any more.")).toBeVisible()
  })
})
