import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import type { MenuData } from '../../booking/selection'
import { axeViolations } from '../../test/axe'
import { signedInOwner } from '../../test/fakeAuth'
import {
  RequestStoreContext,
  type PendingRequest,
  type RequestData,
  type RequestStore,
} from '../requests/requestStore'
import { TOAST_MS } from '../requests/OwnerRequests'
import { onToday, TodayStoreContext, todayTotals, type TodayAppointment, type TodayStore } from './todayStore'

const MENU: MenuData = {
  categories: [{ id: 'face', name: 'Facial', order: 1 }],
  services: [
    {
      id: 'facial',
      categoryId: 'face',
      name: 'Fruit facial',
      minutes: 60,
      price: 900,
      order: 1,
      visible: true,
    },
  ],
  packages: [],
}
// "Now" is Sunday 27 Dec 2026, 10:00 in India.
const NOW = new Date('2026-12-27T04:30:00Z')

const request = (id: string, over: Partial<PendingRequest> = {}): PendingRequest => ({
  id,
  customerName: 'Sneha',
  date: '2026-12-27',
  start: '15:30',
  minutes: 60,
  items: [{ kind: 'service', id: 'facial', name: 'Fruit facial', minutes: 60, price: 900 }],
  totalPrice: 900,
  createdAt: new Date(NOW.getTime() - 12 * 60_000),
  expiryHours: 4,
  ...over,
})

const appointment = (id: string, over: Partial<TodayAppointment> = {}): TodayAppointment => ({
  id,
  customerName: 'Priya',
  start: '11:00',
  minutes: 60,
  items: [{ kind: 'service', id: 'facial', name: 'Fruit facial', minutes: 60, price: 900 }],
  totalPrice: 900,
  status: 'confirmed',
  ...over,
})

function requestStore(initial: PendingRequest[]): RequestStore {
  return {
    now: () => NOW,
    watch: (cb: (d: RequestData) => void) => {
      cb({ requests: initial, menu: MENU })
      return () => undefined
    },
    confirm: vi.fn(() => Promise.resolve(null)),
    decline: vi.fn(() => Promise.resolve(null)),
    approveReschedule: vi.fn(() => Promise.resolve(null)),
    declineReschedule: vi.fn(() => Promise.resolve()),
    suggestTimes: vi.fn(() => Promise.resolve({ days: [], times: [] })),
    suggest: vi.fn(() => Promise.resolve(null)),
  }
}

function todayStore(list: TodayAppointment[] | 'loading' | 'error') {
  let listener: ((d: TodayAppointment[]) => void) | undefined
  const store: TodayStore & { push: (d: TodayAppointment[]) => void } = {
    now: () => NOW,
    watch: vi.fn((_date: string, cb: (d: TodayAppointment[]) => void, onError: () => void) => {
      listener = cb
      if (list === 'error') onError()
      else if (list !== 'loading') cb(list)
      return () => {
        listener = undefined
      }
    }),
    push: (d) => {
      act(() => {
        listener?.(d)
      })
    },
  }
  return store
}

function setup(today: TodayStore, requests: RequestStore = requestStore([])) {
  const router = createMemoryRouter(routes, { initialEntries: ['/owner'] })
  render(
    <AuthBackendContext.Provider value={signedInOwner()}>
      <RequestStoreContext.Provider value={requests}>
        <TodayStoreContext.Provider value={today}>
          <RouterProvider router={router} />
        </TodayStoreContext.Provider>
      </RequestStoreContext.Provider>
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

describe("today's appointments", () => {
  it("AC-1: pending requests at the top with Confirm and Decline, then today's confirmed appointments in time order", async () => {
    const today = todayStore([
      appointment('late', { customerName: 'Lakshmi', start: '17:00', totalPrice: 600 }),
      appointment('early', { customerName: 'Priya', start: '11:00', totalPrice: 1500 }),
      appointment('mid', { customerName: 'Anu', start: '13:00', totalPrice: 400, status: 'done' }),
    ])
    setup(today, requestStore([request('r1', { customerName: 'Sneha' })]))
    expect(await screen.findByRole('heading', { level: 1, name: 'Today · Sun 27 Dec' })).toBeInTheDocument()

    const waiting = await screen.findByRole('region', { name: 'Waiting for your answer' })
    const card = await within(waiting).findByRole('article')
    expect(within(card).getByText('Sneha')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: /^Confirm/ })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: /^Decline/ })).toBeInTheDocument()

    const list = screen.getByRole('list', { name: "Today's appointments" })
    const rows = within(list).getAllByRole('link')
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/^11:00 AM.*Priya/),
      expect.stringMatching(/^1:00 PM.*Anu.*Done/),
      expect.stringMatching(/^5:00 PM.*Lakshmi/),
    ])
    expect(rows[0]).toHaveAttribute('href', '/owner/booking/early')
    // Requests come first in the page, the appointments after them.
    expect(waiting.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    expect(screen.getByText('Booked today').nextSibling).toHaveTextContent('3')
    expect(screen.getByText('Expected').nextSibling).toHaveTextContent('₹2,500')
    expect(await axeViolations(document.body, { page: true })).toEqual([])
  })

  it('AC-1: confirming a request from Today uses the same confirm as the Requests screen', async () => {
    const requests = requestStore([request('r1')])
    setup(todayStore([]), requests)
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) })
    await user.click(await screen.findByRole('button', { name: /^Confirm/ }))
    expect(requests.confirm).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Confirmed: Sneha, Sun 27 Dec · 3:30 PM')
    // On Today the note fades, so the section can leave once nothing waits.
    act(() => {
      vi.advanceTimersByTime(TOAST_MS)
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('AC-1: the requests section is left out while requests load and when none wait', async () => {
    const loading: RequestStore = { ...requestStore([]), watch: () => () => undefined }
    setup(todayStore([appointment('a')]), loading)
    expect(await screen.findByText('Priya')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Waiting for your answer' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Loading requests')).not.toBeInTheDocument()
  })

  it('AC-1: with no requests waiting, Today shows no requests heading', async () => {
    setup(todayStore([appointment('a')]), requestStore([]))
    expect(await screen.findByText('Priya')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Waiting for your answer' })).not.toBeInTheDocument()
    expect(screen.queryByText('All caught up')).not.toBeInTheDocument()
  })

  it('AC-1: a reschedule request waiting for her answer points to the Requests screen', async () => {
    const moving = request('m1', {
      status: 'confirmed',
      date: '2026-12-29',
      start: '11:00',
      reschedule: { date: '2026-12-30', start: '12:00' },
    })
    setup(todayStore([]), requestStore([moving]))
    const waiting = await screen.findByRole('region', { name: 'Waiting for your answer' })
    expect(
      within(waiting).getByRole('link', { name: '1 reschedule request waiting: tap to answer' }),
    ).toHaveAttribute('href', '/owner/requests')
  })

  it('AC-1: the list follows live changes (a confirmed request joins it in time order)', async () => {
    const today = todayStore([appointment('a', { start: '16:00', customerName: 'Priya' })])
    setup(today)
    expect(await screen.findByText('Priya')).toBeInTheDocument()
    today.push([
      appointment('a', { start: '16:00', customerName: 'Priya' }),
      appointment('b', { start: '10:30', customerName: 'Meena' }),
    ])
    const rows = within(await screen.findByRole('list', { name: "Today's appointments" })).getAllByRole(
      'link',
    )
    expect(rows[0]).toHaveTextContent('Meena')
  })

  it("watches the parlour's date, not the phone's UTC date", async () => {
    vi.setSystemTime(new Date('2026-12-26T19:00:00Z')) // 00:30 on 27 Dec in India
    const today = todayStore([])
    setup({ ...today, now: () => new Date('2026-12-26T19:00:00Z') })
    expect(await screen.findByRole('heading', { level: 1, name: 'Today · Sun 27 Dec' })).toBeInTheDocument()
    await waitFor(() => {
      expect(today.watch).toHaveBeenCalledWith('2026-12-27', expect.any(Function), expect.any(Function))
    })
  })

  it('turns over at midnight in India: the new day is watched and the old watch stops', async () => {
    vi.setSystemTime(new Date('2026-12-27T18:29:30Z')) // 23:59:30 on 27 Dec in India
    const stopped: string[] = []
    const watch = vi.fn((date: string, cb: (d: TodayAppointment[]) => void, onError: () => void) => {
      // The old day's watch failed; the new day must start clean.
      if (date === '2026-12-27') onError()
      else cb([appointment('a', { customerName: 'Meena' })])
      return () => {
        stopped.push(date)
      }
    })
    setup({ now: () => new Date(), watch })
    expect(await screen.findByText("Couldn't load today. Check your connection.")).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'Today · Mon 28 Dec' })).toBeInTheDocument()
    expect(watch).toHaveBeenLastCalledWith('2026-12-28', expect.any(Function), expect.any(Function))
    expect(stopped).toContain('2026-12-27')
    expect(await screen.findByText('Meena')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't load today. Check your connection.")).not.toBeInTheDocument()
  })

  it('only confirmed, done and no-show bookings belong on the list', () => {
    expect(['confirmed', 'done', 'no-show'].every(onToday)).toBe(true)
    for (const s of ['requested', 'suggested', 'declined', 'expired', 'cancelled', undefined, ''])
      expect(onToday(s)).toBe(false)
  })

  it('no-shows stay in the list but do not count toward Expected', () => {
    expect(
      todayTotals([
        appointment('a', { totalPrice: 900 }),
        appointment('b', { totalPrice: 500, status: 'done' }),
        appointment('c', { totalPrice: 700, status: 'no-show' }),
      ]),
    ).toEqual({ booked: 3, expected: 1400 })
  })

  it('links to Reviews at the foot of the day, as the prototype does (C-070)', async () => {
    setup(todayStore([]))
    expect(await screen.findByRole('link', { name: 'Reviews' })).toHaveAttribute('href', '/owner/reviews')
  })

  it('states: loading', async () => {
    setup(todayStore('loading'))
    expect(await screen.findByLabelText('Loading today')).toBeInTheDocument()
  })

  it('states: empty day', async () => {
    setup(todayStore([]))
    expect(await screen.findByText('No bookings today')).toBeInTheDocument()
    expect(screen.getByText('Enjoy a quiet day. New requests will appear here.')).toBeInTheDocument()
    // Prototype: the two stat cards stay, at zero.
    expect(screen.getByText('Booked today').nextSibling).toHaveTextContent('0')
    expect(screen.getByText('Expected').nextSibling).toHaveTextContent('₹0')
  })

  it('states: an error after the list loaded keeps the last list', async () => {
    let fail: () => void = () => undefined
    const store: TodayStore = {
      now: () => NOW,
      watch: (_date, cb, onError) => {
        cb([appointment('a')])
        fail = onError
        return () => undefined
      },
    }
    setup(store)
    expect(await screen.findByText('Priya')).toBeInTheDocument()
    act(() => {
      fail()
    })
    expect(await screen.findByText("Couldn't refresh. Showing the last saved list.")).toBeInTheDocument()
    expect(screen.getByText('Priya')).toBeInTheDocument()
  })

  it('states: error with Try again', async () => {
    let calls = 0
    const store: TodayStore = {
      now: () => NOW,
      watch: (_date, cb, onError) => {
        if (calls++ === 0) onError()
        else cb([appointment('a')])
        return () => undefined
      },
    }
    setup(store)
    expect(await screen.findByText("Couldn't load today. Check your connection.")).toBeInTheDocument()
    await userEvent
      .setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) })
      .click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Priya')).toBeInTheDocument()
  })
})

describe('offline: an empty day from the phone cache is not an answer (CX-013)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  /** The store's first answer is the phone's empty cache; `server` answers later with `rows`. */
  function cachedEmpty() {
    let listener: ((d: TodayAppointment[], meta?: { fromCache: boolean }) => void) | undefined
    const store: TodayStore = {
      now: () => NOW,
      watch: vi.fn((_date: string, cb: (d: TodayAppointment[], meta?: { fromCache: boolean }) => void) => {
        listener = cb
        cb([], { fromCache: true })
        return () => undefined
      }),
    }
    const server = (rows: TodayAppointment[]) => {
      act(() => {
        listener?.(rows, { fromCache: false })
      })
    }
    const cached = () => {
      act(() => {
        listener?.([], { fromCache: true })
      })
    }
    return { store, server, cached }
  }

  it('offline: says it could not load, never "No bookings today", until the server answers', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { store, server } = cachedEmpty()
    setup(store)
    expect(await screen.findByText("Couldn't load today. Check your connection.")).toBeInTheDocument()
    expect(screen.queryByText('No bookings today')).not.toBeInTheDocument()
    expect(screen.queryByText('Booked today')).not.toBeInTheDocument()
    server([appointment('a')])
    expect(await screen.findByText('Priya')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't load today. Check your connection.")).not.toBeInTheDocument()
  })

  it('online: keeps loading; after 10 s with no server answer it says it could not load', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const { store } = cachedEmpty()
    setup(store)
    await waitFor(() => {
      expect(store.watch).toHaveBeenCalled()
    })
    expect(screen.getByLabelText('Loading today')).toBeInTheDocument()
    expect(screen.queryByText('No bookings today')).not.toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(await screen.findByText("Couldn't load today. Check your connection.")).toBeInTheDocument()
  })

  it('a quiet day the server confirmed stays a real empty day when the signal drops', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { store, server, cached } = cachedEmpty()
    setup(store)
    await waitFor(() => {
      expect(store.watch).toHaveBeenCalled()
    })
    server([])
    expect(await screen.findByText('No bookings today')).toBeInTheDocument()
    cached() // offline now: the same empty day again, from the cache
    expect(screen.getByText('No bookings today')).toBeInTheDocument()
    expect(screen.queryByText("Couldn't load today. Check your connection.")).not.toBeInTheDocument()
  })
})
