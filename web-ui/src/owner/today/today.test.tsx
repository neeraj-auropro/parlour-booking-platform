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
import { TodayStoreContext, todayTotals, type TodayAppointment, type TodayStore } from './todayStore'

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
    approveReschedule: vi.fn(() => Promise.resolve()),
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
    const card = within(waiting).getByRole('article')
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

  it('no-shows stay in the list but do not count toward Expected', () => {
    expect(
      todayTotals([
        appointment('a', { totalPrice: 900 }),
        appointment('b', { totalPrice: 500, status: 'done' }),
        appointment('c', { totalPrice: 700, status: 'no-show' }),
      ]),
    ).toEqual({ booked: 3, expected: 1400 })
  })

  it('states: loading, empty and error with Try again', async () => {
    setup(todayStore('loading'))
    expect(await screen.findByLabelText('Loading today')).toBeInTheDocument()
  })

  it('states: empty day', async () => {
    setup(todayStore([]))
    expect(await screen.findByText('No bookings today')).toBeInTheDocument()
    expect(screen.getByText('Enjoy a quiet day. New requests will appear here.')).toBeInTheDocument()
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
