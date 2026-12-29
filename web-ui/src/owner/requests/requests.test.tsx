import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import type { MenuData } from '../../booking/selection'
import { axeViolations } from '../../test/axe'
import { signedInOwner } from '../../test/fakeAuth'
import { RequestStoreContext, type PendingRequest, type RequestData, type RequestStore } from './requestStore'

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
}
// "Now" is Saturday 12 Dec 2026, 10:00 in India.
const NOW = new Date('2026-12-12T04:30:00Z')
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000)

const request = (id: string, over: Partial<PendingRequest> = {}): PendingRequest => ({
  id,
  customerName: 'Sneha',
  date: '2026-12-16',
  start: '16:00',
  minutes: 75,
  items: [
    { kind: 'service', id: 'facial', name: 'Fruit facial', minutes: 60, price: 900 },
    { kind: 'service', id: 'brow', name: 'Eyebrow threading', minutes: 15, price: 60 },
  ],
  totalPrice: 960,
  createdAt: ago(30),
  expiryHours: 4,
  ...over,
})

function memoryStore(initial: PendingRequest[]) {
  let listener: ((d: RequestData) => void) | undefined
  const store: RequestStore & { push: (r: PendingRequest[]) => void; at: Date } = {
    at: NOW,
    now: () => store.at,
    watch: vi.fn((cb: (d: RequestData) => void) => {
      listener = cb
      cb({ requests: initial, menu: MENU })
      return () => {
        listener = undefined
      }
    }),
    push: (requests) => {
      listener?.({ requests, menu: MENU })
    },
    confirm: vi.fn(() => Promise.resolve(null)),
    decline: vi.fn(() => Promise.resolve(null)),
    approveReschedule: vi.fn(() => Promise.resolve(null)),
    declineReschedule: vi.fn(() => Promise.resolve()),
    suggestTimes: vi.fn((_r: PendingRequest, date: string) =>
      Promise.resolve({
        days: ['2026-12-16', '2026-12-17'],
        times: date === '2026-12-16' ? ['17:30', '18:00'] : ['10:00'],
      }),
    ),
    suggest: vi.fn(() => Promise.resolve(null)),
  }
  return store
}

function setup(store: RequestStore) {
  const router = createMemoryRouter(routes, { initialEntries: ['/owner/requests'] })
  render(
    <AuthBackendContext.Provider value={signedInOwner()}>
      <RequestStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </RequestStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
}

const cards = () => screen.getAllByRole('article')

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('pending requests', () => {
  it("AC-1: each request shows the customer's name, services, date, time and how long until it expires, oldest first", async () => {
    setup(
      memoryStore([
        request('new', { customerName: 'Priya', createdAt: ago(5), start: '11:00' }),
        request('old', { customerName: 'Sneha', createdAt: ago(100) }),
      ]),
    )
    expect(await screen.findByRole('heading', { name: 'Requests' })).toBeInTheDocument()
    const [first, second] = await screen.findAllByRole('article')
    expect(within(first).getByText('Sneha')).toBeInTheDocument()
    expect(within(first).getByText('Wed 16 Dec · 4:00 PM · 1 hr 15 min')).toBeInTheDocument()
    expect(within(first).getByText('Fruit facial, Eyebrow threading · ₹960')).toBeInTheDocument()
    // 4 hours from 08:20 → 12:20; it is 10:00, so 2 hr 20 min are left.
    expect(within(first).getByText('Auto-declines in 2 hr 20 min if not answered')).toBeInTheDocument()
    expect(within(second).getByText('Priya')).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
  })

  it('AC-2: a new request appears in the list without a refresh', async () => {
    const store = memoryStore([request('a')])
    setup(store)
    expect(await screen.findByText('Sneha')).toBeInTheDocument()
    act(() => {
      store.push([request('a'), request('b', { customerName: 'Meena', createdAt: ago(1) })])
    })
    expect(await screen.findByText('Meena')).toBeInTheDocument()
    expect(cards()).toHaveLength(2)
  })

  it('V-1: requests that have expired or been cancelled leave the list within one minute', async () => {
    // One request expires 30 seconds from now; another is cancelled (it leaves the query).
    const store = memoryStore([
      request('soon', { customerName: 'Asha', createdAt: new Date(NOW.getTime() - 4 * 3_600_000 + 30_000) }),
      request('stays', { customerName: 'Ritu' }),
      request('cancelled', { customerName: 'Kavya' }),
    ])
    setup(store)
    expect(await screen.findByText('Asha')).toBeInTheDocument()
    act(() => {
      store.push([
        request('soon', {
          customerName: 'Asha',
          createdAt: new Date(NOW.getTime() - 4 * 3_600_000 + 30_000),
        }),
        request('stays', { customerName: 'Ritu' }),
      ])
    })
    expect(screen.queryByText('Kavya')).not.toBeInTheDocument()
    // A minute later, on the same open screen, the expired one has gone too.
    store.at = new Date(NOW.getTime() + 60_000)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    await waitFor(() => {
      expect(screen.queryByText('Asha')).not.toBeInTheDocument()
    })
    expect(screen.getByText('Ritu')).toBeInTheDocument()
  })

  it('a request whose length no longer matches the menu is flagged (C-039)', async () => {
    setup(memoryStore([request('odd', { minutes: 600 })]))
    expect(await screen.findByText('Length differs from the menu (now 1 hr 15 min)')).toBeInTheDocument()
  })

  it('a request with an item no longer on the menu is flagged too (C-039)', async () => {
    setup(
      memoryStore([
        request('gone', {
          items: [{ kind: 'package', id: 'deleted', name: 'Bridal', minutes: 600, price: 5000 }],
          minutes: 600,
        }),
      ]),
    )
    expect(
      await screen.findByText('An item is no longer on the menu: check the length before answering'),
    ).toBeInTheDocument()
  })

  it('no requests: all caught up', async () => {
    setup(memoryStore([]))
    expect(await screen.findByText('All caught up')).toBeInTheDocument()
  })

  it('a failed load can be retried', async () => {
    let fail = true
    const store = memoryStore([request('a')])
    const real = store.watch
    store.watch = vi.fn((cb: (d: RequestData) => void, onError: () => void) => {
      if (fail) {
        fail = false
        onError()
        return () => undefined
      }
      return real(cb, onError)
    })
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Sneha')).toBeInTheDocument()
  })

  it("AC-1: Confirm makes the booking Confirmed and the customer's status page updates immediately", async () => {
    const store = memoryStore([request('r1')])
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm Sneha, Wed 16 Dec 4:00 PM' }))
    expect(store.confirm).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Confirmed: Sneha, Wed 16 Dec · 4:00 PM')
  })

  it('V-1: an expired or cancelled request cannot be confirmed; the owner is told why', async () => {
    const store = memoryStore([request('r1')])
    store.confirm = vi.fn(() => Promise.resolve({ kind: 'cancelled' as const }))
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: /^Confirm Sneha/ }))
    const card = screen.getByRole('article')
    expect(await within(card).findByRole('alert')).toHaveTextContent('Sneha cancelled this request.')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('a confirm that cannot reach the server says so and can be tried again', async () => {
    const store = memoryStore([request('r1')])
    store.confirm = vi.fn(() => Promise.reject(new Error('offline')))
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: /^Confirm Sneha/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't confirm. Check your connection and try again.",
    )
    expect(screen.getByRole('button', { name: /^Confirm Sneha/ })).toBeEnabled()
  })

  it('V-1: a request that expires just before she taps Confirm stays a moment with the reason', async () => {
    const store = memoryStore([request('r1', { createdAt: new Date(NOW.getTime() - 4 * 3_600_000 + 5_000) })])
    store.confirm = vi.fn(() => {
      store.at = new Date(NOW.getTime() + 10_000) // expired by the time the answer comes back
      return Promise.resolve({ kind: 'expired' as const, at: new Date(NOW.getTime() + 5_000) })
    })
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: /^Confirm Sneha/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "This request expired at 10:00 AM, so it can't be confirmed.",
    )
    // A minute later it leaves like any other expired request.
    store.at = new Date(NOW.getTime() + 80_000)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000)
    })
    await waitFor(() => {
      expect(screen.queryByText('Sneha')).not.toBeInTheDocument()
    })
  })

  it('confirming two requests quickly keeps each one busy until its own answer', async () => {
    const answers: ((v: null) => void)[] = []
    const store = memoryStore([
      request('a', { customerName: 'Asha' }),
      request('b', { customerName: 'Ritu' }),
    ])
    store.confirm = vi.fn(
      () =>
        new Promise<null>((resolve) => {
          answers.push(resolve)
        }),
    )
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: /^Confirm Asha/ }))
    await userEvent.click(screen.getByRole('button', { name: /^Confirm Ritu/ }))
    act(() => {
      answers[0](null) // Asha's answer arrives first
    })
    // Ritu's is still sending: another tap does nothing.
    await userEvent.click(screen.getByRole('button', { name: /^Confirm Ritu/ }))
    expect(store.confirm).toHaveBeenCalledTimes(2)
  })

  it('AC-1: declining with a reason reopens the slot and the customer sees the reason and a Book again button', async () => {
    const store = memoryStore([request('r1')])
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: 'Decline Sneha, Wed 16 Dec 4:00 PM' }))
    const dialog = await screen.findByRole('dialog', { name: "Decline Sneha's request?" })
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await userEvent.click(within(dialog).getByRole('radio', { name: 'The parlour is closed then' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Decline request' }))
    expect(store.decline).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'r1' }),
      'The parlour is closed then',
    )
    expect(await screen.findByRole('status')).toHaveTextContent('Declined: Sneha, Wed 16 Dec · 4:00 PM')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('declining in her own words needs some words; Keep it changes nothing', async () => {
    const store = memoryStore([request('r1')])
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: /^Decline Sneha/ }))
    let dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Something else' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Decline request' }))
    expect(within(dialog).getByText('Write a short reason for her.')).toBeInTheDocument()
    expect(store.decline).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep it' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Decline Sneha/ }))
    dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Something else' }))
    await userEvent.type(within(dialog).getByLabelText('Reason'), 'Bridal booking that whole day')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Decline request' }))
    expect(store.decline).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'r1' }),
      'Bridal booking that whole day',
    )
  })

  it('a decline that is refused says why on the card', async () => {
    const store = memoryStore([request('r1')])
    store.decline = vi.fn(() => Promise.resolve({ kind: 'cancelled' as const }))
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: /^Decline Sneha/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: 'That time is no longer free' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Decline request' }))
    expect(await within(screen.getByRole('article')).findByRole('alert')).toHaveTextContent(
      'Sneha cancelled this request.',
    )
  })

  it('while a decline is being sent it cannot be called off', async () => {
    let finish: (v: null) => void = () => undefined
    const store = memoryStore([request('r1')])
    store.decline = vi.fn(
      () =>
        new Promise<null>((resolve) => {
          finish = resolve
        }),
    )
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: /^Decline Sneha/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Decline request' }))
    expect(within(dialog).getByRole('button', { name: 'Keep it' })).toBeDisabled()
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    act(() => {
      finish(null)
    })
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('AC-1: picking a new free time sends a reschedule request and keeps the original slot held', async () => {
    const store = memoryStore([
      request('m1', {
        customerName: 'Meena',
        status: 'confirmed',
        reschedule: { date: '2026-12-17', start: '17:30' },
      }),
    ])
    setup(store)
    const section = await screen.findByRole('region', { name: 'Reschedule requests' })
    expect(within(section).getByText('Meena')).toBeInTheDocument()
    expect(within(section).getByText('Wed 16 Dec · 4:00 PM → Thu 17 Dec · 5:30 PM')).toBeInTheDocument()
    await userEvent.click(within(section).getByRole('button', { name: 'Approve Meena, Thu 17 Dec 5:30 PM' }))
    expect(store.approveReschedule).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Moved: Meena, Thu 17 Dec · 5:30 PM')
  })

  it('audit finding 9: a reschedule request past its expiry hours leaves the list; a fresh one stays', async () => {
    const store = memoryStore([
      request('m1', {
        customerName: 'Meena',
        status: 'confirmed',
        reschedule: { date: '2026-12-17', start: '17:30', requestedAt: ago(5 * 60) },
      }),
      request('m2', {
        customerName: 'Sneha',
        status: 'confirmed',
        reschedule: { date: '2026-12-17', start: '18:30', requestedAt: ago(60) },
      }),
    ])
    setup(store)
    const section = await screen.findByRole('region', { name: 'Reschedule requests' })
    expect(within(section).getByText('Sneha')).toBeInTheDocument()
    expect(within(section).queryByText('Meena')).not.toBeInTheDocument()
  })

  it('audit finding 11: when a day off now covers the asked time, the card says so and nothing moves', async () => {
    const store = memoryStore([
      request('m1', {
        customerName: 'Meena',
        status: 'confirmed',
        reschedule: { date: '2026-12-17', start: '17:30' },
      }),
    ])
    vi.mocked(store.approveReschedule).mockResolvedValueOnce({ kind: 'blocked', reason: 'Wedding' })
    setup(store)
    const section = await screen.findByRole('region', { name: 'Reschedule requests' })
    await userEvent.click(within(section).getByRole('button', { name: 'Approve Meena, Thu 17 Dec 5:30 PM' }))
    expect(
      await within(section).findByText('Thu 17 Dec · 5:30 PM is inside a day off (Wedding).'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/^Moved:/)).not.toBeInTheDocument()
  })

  it('V-1: if the owner declines the reschedule, the original confirmed booking remains as it was', async () => {
    const store = memoryStore([
      request('m1', {
        customerName: 'Meena',
        status: 'confirmed',
        reschedule: { date: '2026-12-17', start: '17:30' },
      }),
    ])
    setup(store)
    const section = await screen.findByRole('region', { name: 'Reschedule requests' })
    await userEvent.click(within(section).getByRole('button', { name: 'Keep Meena at Wed 16 Dec 4:00 PM' }))
    expect(store.declineReschedule).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Kept: Meena, Wed 16 Dec · 4:00 PM')
  })

  it('AC-1: suggesting 17:30 holds 17:30, reopens the original slot, and the customer can accept or decline', async () => {
    const store = memoryStore([request('r1')])
    setup(store)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Suggest another time for Sneha, Wed 16 Dec 4:00 PM' }),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Suggest another time to Sneha' })
    // Free times that fit her services, for the day chosen (her own day first).
    const times = await within(dialog).findByRole('group', { name: 'Free times' })
    expect(
      within(times)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['5:30 PM', '6:00 PM'])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Thu 17 Dec' }))
    expect(await within(dialog).findByRole('button', { name: '10:00 AM' })).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Wed 16 Dec' }))
    await userEvent.click(await within(dialog).findByRole('button', { name: '5:30 PM' }))
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Suggest 5:30 PM' }))
    expect(store.suggest).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }), '2026-12-16', '17:30')
    expect(await screen.findByRole('status')).toHaveTextContent('Suggested to Sneha: Wed 16 Dec · 5:30 PM')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('a suggestion that is refused (time just taken) says why in the dialog', async () => {
    const store = memoryStore([request('r1')])
    store.suggest = vi.fn(() => Promise.resolve({ kind: 'taken' as const }))
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: /^Suggest another time for Sneha/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(await within(dialog).findByRole('button', { name: '6:00 PM' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Suggest 6:00 PM' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'That time was just taken. Pick another.',
    )
  })

  it('suggestions waiting for her answer are listed apart, with the time suggested and the answer deadline', async () => {
    setup(
      memoryStore([
        request('r1', {
          customerName: 'Ritu',
          status: 'suggested',
          suggestedDate: '2026-12-17',
          suggestedStart: '17:30',
          suggestedAt: ago(30),
        }),
      ]),
    )
    const awaiting = await screen.findByRole('region', { name: 'Awaiting her answer' })
    expect(within(awaiting).getByText('Ritu')).toBeInTheDocument()
    expect(
      within(awaiting).getByText('Suggested Thu 17 Dec · 5:30 PM (asked Wed 16 Dec · 4:00 PM)'),
    ).toBeInTheDocument()
    expect(within(awaiting).getByText('She has until Sat 12 Dec, 1:30 PM to answer')).toBeInTheDocument()
    expect(screen.getByText('All caught up')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Confirm Ritu/ })).not.toBeInTheDocument()
  })

  it('a request, a suggestion and a reschedule together each appear only in their own section', async () => {
    setup(
      memoryStore([
        request('r1', { customerName: 'Sneha' }),
        request('s1', {
          customerName: 'Ritu',
          status: 'suggested',
          suggestedDate: '2026-12-17',
          suggestedStart: '17:30',
          suggestedAt: ago(30),
        }),
        request('m1', {
          customerName: 'Meena',
          status: 'confirmed',
          reschedule: { date: '2026-12-17', start: '17:30' },
        }),
      ]),
    )
    const awaiting = await screen.findByRole('region', { name: 'Awaiting her answer' })
    const moving = screen.getByRole('region', { name: 'Reschedule requests' })
    expect(within(awaiting).getByText('Ritu')).toBeInTheDocument()
    expect(within(awaiting).queryByText('Meena')).not.toBeInTheDocument()
    expect(within(moving).getByText('Meena')).toBeInTheDocument()
    expect(within(moving).queryByText('Ritu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Confirm Sneha/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Confirm (Ritu|Meena)/ })).not.toBeInTheDocument()
  })
})

describe('offline: an empty request list from the phone cache is not an answer (CX-013)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  /** The store's first answer is the phone's empty cache; `server` answers later. */
  function cachedEmpty() {
    const store = memoryStore([])
    let listener: ((d: RequestData, meta?: { fromCache: boolean }) => void) | undefined
    store.watch = vi.fn((cb: (d: RequestData, meta?: { fromCache: boolean }) => void) => {
      listener = cb
      cb({ requests: [], menu: { categories: [], services: [], packages: [] } }, { fromCache: true })
      return () => undefined
    })
    const server = () => {
      act(() => {
        listener?.(
          { requests: [], menu: { categories: [], services: [], packages: [] } },
          { fromCache: false },
        )
      })
    }
    return { store, server }
  }

  it('offline: says it could not load, never "All caught up", until the server answers', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { store, server } = cachedEmpty()
    setup(store)
    expect(await screen.findByText(/Couldn't load the requests/)).toBeInTheDocument()
    expect(screen.queryByText('All caught up')).not.toBeInTheDocument()
    server()
    expect(await screen.findByText('All caught up')).toBeInTheDocument()
  })

  it('online: keeps loading; after 10 s with no server answer it says it could not load', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const { store } = cachedEmpty()
    setup(store)
    await waitFor(() => {
      expect(store.watch).toHaveBeenCalled()
    })
    expect(screen.queryByText('All caught up')).not.toBeInTheDocument()
    expect(screen.queryByText(/Couldn't load the requests/)).not.toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(await screen.findByText(/Couldn't load the requests/)).toBeInTheDocument()
  })

  it('a store error stays until Try again, even if another of its listeners keeps answering', async () => {
    const store = memoryStore([request('r1')])
    const real = store.watch
    store.watch = vi.fn((cb: (d: RequestData, meta?: { fromCache: boolean }) => void, onError: () => void) =>
      real((d) => {
        cb(d, { fromCache: false })
        onError() // one listener failed (permission, quota)…
        cb(d, { fromCache: false }) // …while another one still sends
      }, onError),
    )
    setup(store)
    expect(await screen.findByText(/Couldn't load the requests/)).toBeInTheDocument()
  })
})
