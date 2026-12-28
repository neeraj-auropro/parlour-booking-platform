import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import type { Block } from '../../booking/blocks'
import type { WeekHours } from '../../booking/slots'
import { axeViolations } from '../../test/axe'
import { signedInOwner } from '../../test/fakeAuth'
import { BlockStoreContext, type BlockStore } from '../blocks/blockStore'
import { HoursStoreContext, type HoursStore } from '../hours/hoursStore'
import { CalendarStoreContext, type CalendarStore } from './calendarStore'
import type { CalendarBooking } from './week'
import type { AnswerMeta } from '../../firebase/serverAnswer'

// Monday 28 Dec 2026, 10:00 in India.
const NOW = new Date('2026-12-28T04:30:00Z')
const OPEN = { open: '10:00', close: '20:00' }
const HOURS: WeekHours = { mon: OPEN, tue: null, wed: OPEN, thu: OPEN, fri: OPEN, sat: OPEN, sun: OPEN }

const booking = (
  id: string,
  date: string,
  start: string,
  name: string,
  status = 'confirmed',
): CalendarBooking => ({
  id,
  date,
  start,
  minutes: 60,
  status,
  customerName: name,
  items: [{ kind: 'service', id: 's1', name: 'Fruit facial', minutes: 60, price: 900 }],
  totalPrice: 900,
})

function stores(bookings: CalendarBooking[], blocks: Block[]) {
  const calendar: CalendarStore = {
    now: () => NOW,
    watch: vi.fn((_from: string, _to: string, cb: (b: CalendarBooking[]) => void) => {
      cb(bookings)
      return () => undefined
    }),
  }
  const blockStore: BlockStore = {
    today: () => '2026-12-28',
    watch: (cb) => {
      cb(blocks)
      return () => undefined
    },
    bookingsInside: () => Promise.resolve([]),
    add: () => Promise.resolve(),
    remove: () => Promise.resolve(),
  }
  const hours: HoursStore = {
    watch: (cb) => {
      cb(HOURS)
      return () => undefined
    },
    saveWeek: () => Promise.resolve(),
    watchBreaks: (cb) => {
      cb([])
      return () => undefined
    },
    saveBreaks: () => Promise.resolve(),
  }
  return { calendar, blockStore, hours }
}

function setup(s: ReturnType<typeof stores>) {
  const router = createMemoryRouter(routes, { initialEntries: ['/owner/calendar'] })
  render(
    <AuthBackendContext.Provider value={signedInOwner()}>
      <CalendarStoreContext.Provider value={s.calendar}>
        <BlockStoreContext.Provider value={s.blockStore}>
          <HoursStoreContext.Provider value={s.hours}>
            <RouterProvider router={router} />
          </HoursStoreContext.Provider>
        </BlockStoreContext.Provider>
      </CalendarStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return router
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('week calendar (ADM-002)', () => {
  it('AC-1: each day shows its bookings and blocked times, and tapping one opens it', async () => {
    const s = stores(
      [
        booking('b-late', '2026-12-28', '17:00', 'Lakshmi'),
        booking('b-early', '2026-12-28', '11:00', 'Priya', 'requested'),
        booking('b-gone', '2026-12-28', '12:00', 'Ritu', 'declined'),
        booking('b-wed', '2026-12-30', '16:30', 'Sneha'),
      ],
      [
        {
          id: 'k1',
          from: '2026-12-30',
          to: '2026-12-30',
          start: '14:00',
          end: '16:00',
          reason: 'Personal work',
        },
        {
          id: 'k2',
          from: '2027-01-01',
          to: '2027-01-01',
          start: null,
          end: null,
          reason: 'New Year holiday',
        },
      ],
    )
    const router = setup(s)
    const monday = await screen.findByRole('region', { name: /^Mon 28 Dec/ })
    expect(screen.getAllByRole('region')).toHaveLength(7)
    expect(s.calendar.watch).toHaveBeenCalledWith(
      '2026-12-28',
      '2027-01-03',
      expect.any(Function),
      expect.any(Function),
    )
    // Bookings in time order with their chip; a declined one is left out.
    const rows = within(monday).getAllByRole('link')
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/11:00 AM.*Priya.*Requested/),
      expect.stringMatching(/5:00 PM.*Lakshmi.*Confirmed/),
    ])
    expect(within(monday).queryByText('Ritu')).not.toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: /^Tue 29 Dec/ })).getByText('Weekly off'),
    ).toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: /^Fri 1 Jan/ })).getByText('New Year holiday'),
    ).toBeInTheDocument()
    const wednesday = screen.getByRole('region', { name: /^Wed 30 Dec/ })
    expect(
      within(wednesday).getByRole('link', { name: /Blocked 2:00 PM – 4:00 PM.*Personal work/ }),
    ).toHaveAttribute('href', '/owner/blocks')
    expect(
      within(screen.getByRole('region', { name: /^Thu 31 Dec/ })).getByText('No bookings'),
    ).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    // Tapping a booking opens it.
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(rows[1])
    expect(router.state.location.pathname).toBe('/owner/booking/b-late')
  })

  it('moves a week at a time and back to this week', async () => {
    const s = stores([], [])
    setup(s)
    await screen.findByRole('region', { name: /^Mon 28 Dec/ })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await user.click(screen.getByRole('button', { name: 'Next week' }))
    expect(await screen.findByRole('region', { name: /^Mon 4 Jan/ })).toBeInTheDocument()
    expect(s.calendar.watch).toHaveBeenLastCalledWith(
      '2027-01-04',
      '2027-01-10',
      expect.any(Function),
      expect.any(Function),
    )
    await user.click(screen.getByRole('button', { name: 'This week' }))
    expect(await screen.findByRole('region', { name: /^Mon 28 Dec/ })).toBeInTheDocument()
  })
})

describe('offline: an empty week from the phone cache is not an answer (CX-013)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })
  /** Each week's first answer is the phone's empty cache; `server` answers the latest week later with `rows`. */
  function cachedEmpty() {
    const s = stores([], [])
    let listener: ((b: CalendarBooking[], meta?: AnswerMeta) => void) | undefined
    s.calendar.watch = vi.fn(
      (_from: string, _to: string, cb: (b: CalendarBooking[], meta?: AnswerMeta) => void) => {
        listener = cb
        cb([], { fromCache: true })
        return () => undefined
      },
    )
    const answer = (rows: CalendarBooking[], fromCache: boolean) => {
      act(() => {
        listener?.(rows, { fromCache })
      })
    }
    return {
      s,
      server: (rows: CalendarBooking[]) => {
        answer(rows, false)
      },
      cached: () => {
        answer([], true)
      },
    }
  }
  const ERROR = "Couldn't load the week. Check your connection."

  it('offline: says it could not load, never "No bookings", until the server answers', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { s, server } = cachedEmpty()
    setup(s)
    expect(await screen.findByText(ERROR)).toBeInTheDocument()
    expect(screen.queryByText('No bookings')).not.toBeInTheDocument()
    server([booking('b1', '2026-12-28', '11:00', 'Priya')])
    expect(await screen.findByText('Priya')).toBeInTheDocument()
    expect(screen.queryByText(ERROR)).not.toBeInTheDocument()
  })

  it('online: keeps loading; after 10 s with no server answer it says it could not load', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const { s } = cachedEmpty()
    setup(s)
    await waitFor(() => {
      expect(s.calendar.watch).toHaveBeenCalled()
    })
    expect(screen.getByLabelText('Loading the week')).toBeInTheDocument()
    expect(screen.queryByText('No bookings')).not.toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(await screen.findByText(ERROR)).toBeInTheDocument()
  })

  it('an empty week the server confirmed stays empty when the signal drops', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { s, server, cached } = cachedEmpty()
    setup(s)
    await screen.findByText(ERROR)
    server([])
    expect(await screen.findAllByText('No bookings')).toHaveLength(6) // Tuesday is the weekly off
    cached()
    expect(screen.getAllByText('No bookings')).toHaveLength(6)
    expect(screen.queryByText(ERROR)).not.toBeInTheDocument()
  })

  it("a week that failed doesn't make the next week fail before it loads", async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { s, server } = cachedEmpty()
    setup(s)
    await screen.findByText(ERROR)
    server([])
    await screen.findAllByText('No bookings')
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true) // back online; next week not answered yet
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(screen.getByRole('button', { name: 'Next week' }))
    expect(await screen.findByLabelText('Loading the week')).toBeInTheDocument()
    expect(screen.queryByText(ERROR)).not.toBeInTheDocument()
  })
})

it("says it couldn't load when the blocked times fail, rather than loading for ever", async () => {
  const s = stores([], [])
  s.blockStore.watch = (_cb, onError) => {
    onError()
    return () => undefined
  }
  setup(s)
  expect(await screen.findByText("Couldn't load the week. Check your connection.")).toBeInTheDocument()
})

it("says it couldn't load when the opening hours fail, rather than hiding weekly offs", async () => {
  const s = stores([], [])
  s.hours.watch = (_cb, onError) => {
    onError()
    return () => undefined
  }
  setup(s)
  expect(await screen.findByText("Couldn't load the week. Check your connection.")).toBeInTheDocument()
})

it('waits for the opening hours, so "Weekly off" never pops in after the week shows', async () => {
  const s = stores([], [])
  const listeners: ((h: WeekHours) => void)[] = []
  s.hours.watch = (cb) => {
    listeners.push(cb)
    return () => undefined
  }
  setup(s)
  await waitFor(() => {
    expect(listeners.length).toBeGreaterThan(0)
  })
  expect(screen.getByLabelText('Loading the week')).toBeInTheDocument()
  expect(screen.queryByRole('region')).not.toBeInTheDocument()
  act(() => {
    listeners.forEach((cb) => {
      cb(HOURS)
    })
  })
  expect(await screen.findByText('Weekly off')).toBeInTheDocument()
})

it('offline with no blocked times cached, says it could not load rather than hiding closures (CX-013)', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const s = stores([booking('b1', '2026-12-28', '11:00', 'Priya')], [])
  s.blockStore.watch = (cb) => {
    cb([], { fromCache: true })
    return () => undefined
  }
  setup(s)
  expect(await screen.findByText("Couldn't load the week. Check your connection.")).toBeInTheDocument()
  vi.restoreAllMocks()
})

it('names both months when the week crosses into the next one', async () => {
  setup(stores([], []))
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Calendar · December – January' }),
  ).toBeInTheDocument()
})
