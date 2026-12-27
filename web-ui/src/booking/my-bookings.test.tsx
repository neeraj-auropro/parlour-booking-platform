import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { AuthBackendContext, type AuthBackend } from '../auth/backend'
import { BellStoreContext, type BellStore } from '../notifications/bellStore'
import type { AnswerMeta } from '../firebase/serverAnswer'
import { axeViolations } from '../test/axe'
import { fakeAuth } from '../test/fakeAuth'
import type { SavedBooking } from './bookingStore'
import { HistoryStoreContext, type HistoryRow, type HistoryStore } from './historyStore'

const base: SavedBooking = {
  customerId: 'guest-1',
  date: '2026-12-16',
  start: '16:00',
  minutes: 60,
  items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
  totalPrice: 900,
  note: '',
  expiryHours: 4,
  status: 'confirmed',
  createdAt: null,
}
const row = (id: string, date: string, start: string, status: string, name = 'Fruit facial'): HistoryRow => ({
  id,
  booking: {
    ...base,
    date,
    start,
    status,
    items: [{ kind: 'service', id: 's', name, minutes: 60, price: 900 }],
  },
})
// Saturday 12 Dec 2026, 10:00 in India.
const NOW = new Date('2026-12-12T04:30:00Z')

/** Her bookings, live; `push` replaces them as the server would. */
function historyStore() {
  let listener: { cb: (rows: HistoryRow[], meta?: AnswerMeta) => void; onError: () => void } | undefined
  const clock = { now: NOW }
  const store: HistoryStore & {
    push: (rows: HistoryRow[], meta?: AnswerMeta) => void
    fail: () => void
    watched: () => string[]
    clock: { now: Date }
  } = {
    clock,
    now: () => clock.now,
    watch: vi.fn((_uid: string, cb: (rows: HistoryRow[], meta?: AnswerMeta) => void, onError: () => void) => {
      listener = { cb, onError }
      return () => {
        listener = undefined
      }
    }),
    push: (rows, meta) => {
      if (!listener) throw new Error('the page is not watching yet')
      listener.cb(rows, meta)
    },
    fail: () => {
      listener?.onError()
    },
    watched: () => (store.watch as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0])),
  }
  return store
}

/** The bell in the header (NTF-001) stays quiet: it never answers. */
const quietBell: BellStore = { watch: () => () => undefined, markRead: () => Promise.resolve() }

function setup(store: HistoryStore, uid: string | null = 'guest-1') {
  // The header bell and this page both watch the session; fakeAuth keeps one listener, so fan it out here.
  const as = (id: string | null) => (id ? { uid: id, email: null, isAnonymous: true } : null)
  let user = as(uid)
  const listeners = new Set<(u: ReturnType<typeof as>) => void>()
  const auth: AuthBackend = {
    ...fakeAuth(),
    watch: (cb) => {
      listeners.add(cb)
      cb(user)
      return () => {
        listeners.delete(cb)
      }
    },
  }
  /** Signs in as someone else on this phone, or signs out (null). */
  const switchTo = (id: string | null) => {
    user = as(id)
    act(() => {
      for (const cb of listeners) cb(user)
    })
  }
  const router = createMemoryRouter(routes, { initialEntries: ['/bookings'] })
  render(
    <AuthBackendContext.Provider value={auth}>
      <BellStoreContext.Provider value={quietBell}>
        <HistoryStoreContext.Provider value={store}>
          <RouterProvider router={router} />
        </HistoryStoreContext.Provider>
      </BellStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
  return { router, switchTo }
}

/** Waits until the page has subscribed (`n` times), so a pushed change is not lost. */
const watching = (store: HistoryStore, n = 1) =>
  waitFor(() => {
    expect(store.watch).toHaveBeenCalledTimes(n)
  })

// The booking rows (CX-011 adds a Book again link beside each past one).
const rowsIn = (section: string) =>
  within(screen.getByRole('region', { name: section }))
    .getAllByRole('link')
    .filter((a) => !a.textContent.startsWith('Book again'))
    .map((a) => a.textContent)

describe('My bookings (CX-010)', () => {
  it('AC-1: upcoming bookings are listed first, then past ones', async () => {
    const store = historyStore()
    setup(store)
    expect(await screen.findByRole('heading', { name: 'My bookings', level: 1 })).toBeInTheDocument()
    await watching(store)
    act(() => {
      store.push([
        row('old', '2026-11-02', '12:00', 'done', 'Eyebrow threading'),
        row('later', '2026-12-20', '11:00', 'confirmed', 'Hair spa'),
        row('soon', '2026-12-16', '16:00', 'requested'),
        row('gone', '2026-12-10', '09:00', 'declined', 'Waxing'),
      ])
    })
    expect(await screen.findByRole('region', { name: 'Upcoming' })).toBeInTheDocument()
    expect(store.watched()).toEqual(['guest-1'])
    const sections = screen
      .getAllByRole('region')
      .map((r) => within(r).getByRole('heading', { level: 2 }).textContent)
    expect(sections).toEqual(['Upcoming', 'Past'])
    expect(rowsIn('Upcoming')).toEqual([
      'Wed 16 Dec · 4:00 PMFruit facialRequested',
      'Sun 20 Dec · 11:00 AMHair spaConfirmed',
    ])
    expect(rowsIn('Past')).toEqual([
      'Thu 10 Dec · 9:00 AMWaxingDeclined',
      'Mon 2 Nov · 12:00 PMEyebrow threadingDone',
    ])
    expect(within(screen.getByRole('region', { name: 'Upcoming' })).getAllByRole('link')[0]).toHaveAttribute(
      'href',
      '/booking/soon',
    )
    expect(await axeViolations(document.body, { page: true })).toEqual([])

    // The parlour cancels nothing, but she cancels the soonest one: it moves to Past, live.
    act(() => {
      store.push([
        row('old', '2026-11-02', '12:00', 'done', 'Eyebrow threading'),
        row('later', '2026-12-20', '11:00', 'confirmed', 'Hair spa'),
        row('soon', '2026-12-16', '16:00', 'cancelled'),
        row('gone', '2026-12-10', '09:00', 'declined', 'Waxing'),
      ])
    })
    expect(rowsIn('Upcoming')).toEqual(['Sun 20 Dec · 11:00 AMHair spaConfirmed'])
    expect(rowsIn('Past')[0]).toBe('Wed 16 Dec · 4:00 PMFruit facialCancelled')
  })

  it('AC-1: only past bookings means no Upcoming section', async () => {
    const store = historyStore()
    setup(store)
    await watching(store)
    act(() => {
      store.push([row('old', '2026-11-02', '12:00', 'done')])
    })
    expect(await screen.findByRole('region', { name: 'Past' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Upcoming' })).not.toBeInTheDocument()
  })

  it('AC-1: loading, then an empty list invites her to book', async () => {
    const store = historyStore()
    setup(store)
    expect(await screen.findByLabelText('Loading your bookings')).toBeInTheDocument()
    await watching(store)
    act(() => {
      store.push([])
    })
    expect(await screen.findByRole('heading', { name: 'No bookings yet' })).toBeInTheDocument()
    expect(screen.getByText('Your upcoming and past visits appear here.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Book a visit' })).toHaveAttribute('href', '/menu')
  })

  describe('offline: an empty list from the phone cache is not an answer (CX-013)', () => {
    afterEach(() => {
      vi.restoreAllMocks()
      vi.useRealTimers()
    })

    it('offline: says the bookings could not load, never "No bookings yet", then shows the server answer', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      const store = historyStore()
      setup(store)
      await watching(store)
      act(() => {
        store.push([], { fromCache: true })
      })
      expect(await screen.findByText(/Couldn't load your bookings/)).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'No bookings yet' })).not.toBeInTheDocument()
      act(() => {
        store.push([row('soon', '2026-12-16', '16:00', 'requested')], { fromCache: false })
      })
      expect(await screen.findByRole('region', { name: 'Upcoming' })).toBeInTheDocument()
    })

    it('online: keeps loading until the server answers; after 10 s without one it says it could not load', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
      const store = historyStore()
      setup(store)
      await watching(store)
      act(() => {
        store.push([], { fromCache: true })
      })
      expect(screen.getByLabelText('Loading your bookings')).toBeInTheDocument()
      act(() => {
        vi.advanceTimersByTime(10_000)
      })
      expect(await screen.findByText(/Couldn't load your bookings/)).toBeInTheDocument()
      act(() => {
        store.push([], { fromCache: false })
      })
      expect(await screen.findByRole('heading', { name: 'No bookings yet' })).toBeInTheDocument()
    })

    it('bookings kept in the cache are shown offline', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      const store = historyStore()
      setup(store)
      await watching(store)
      act(() => {
        store.push([row('soon', '2026-12-16', '16:00', 'requested')], { fromCache: true })
      })
      expect(await screen.findByRole('region', { name: 'Upcoming' })).toBeInTheDocument()
    })
  })

  it('AC-1: with no session on this phone she sees the empty list, and nothing is read', async () => {
    const store = historyStore()
    setup(store, null)
    expect(await screen.findByRole('heading', { name: 'No bookings yet' })).toBeInTheDocument()
    expect(store.watch).not.toHaveBeenCalled()
  })

  it('AC-1: a failed load says so and can be retried', async () => {
    const store = historyStore()
    setup(store)
    await screen.findByLabelText('Loading your bookings')
    await watching(store)
    act(() => {
      store.fail()
    })
    await userEvent.click(await screen.findByRole('button', { name: /try again/i }))
    await watching(store, 2)
    act(() => {
      store.push([row('soon', '2026-12-16', '16:00', 'requested')])
    })
    expect(await screen.findByRole('region', { name: 'Upcoming' })).toBeInTheDocument()
  })
  it('AC-1: when someone else signs in on this phone, the first list never shows for her', async () => {
    const store = historyStore()
    const { switchTo } = setup(store)
    await watching(store)
    act(() => {
      store.push([row('mine', '2026-12-16', '16:00', 'requested', 'Fruit facial')])
    })
    expect(await screen.findByRole('region', { name: 'Upcoming' })).toBeInTheDocument()
    switchTo('google-2')
    // Until her own bookings arrive, the first list is gone (never shown under her session).
    expect(screen.queryByText('Fruit facial')).not.toBeInTheDocument()
    await watching(store, 2)
    expect(store.watched()).toEqual(['guest-1', 'google-2'])
    act(() => {
      store.push([row('hers', '2026-12-18', '11:00', 'confirmed', 'Hair spa')])
    })
    expect(await screen.findByText('Hair spa')).toBeInTheDocument()
    expect(screen.queryByText('Fruit facial')).not.toBeInTheDocument()
    // Signing out leaves nobody's bookings on the page.
    switchTo(null)
    expect(await screen.findByRole('heading', { name: 'No bookings yet' })).toBeInTheDocument()
  })

  it("AC-1: an error from the first session's list does not stick after she signs in as someone else", async () => {
    const store = historyStore()
    const { switchTo } = setup(store)
    await watching(store)
    act(() => {
      store.fail()
    })
    expect(await screen.findByRole('button', { name: /try again/i })).toBeInTheDocument()
    switchTo('google-2')
    await watching(store, 2)
    act(() => {
      store.push([row('hers', '2026-12-18', '11:00', 'confirmed', 'Hair spa')])
    })
    expect(await screen.findByText('Hair spa')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument()
  })

  it('AC-1: a booking whose time starts while the page is open moves to Past within a minute', async () => {
    // The page re-checks once a minute; run that check by hand rather than wait for it.
    const timers = vi.spyOn(globalThis, 'setInterval')
    try {
      const store = historyStore()
      setup(store)
      await watching(store)
      act(() => {
        // Sat 12 Dec, 10:30 in India — half an hour after NOW.
        store.push([row('soon', '2026-12-12', '10:30', 'confirmed')])
      })
      expect(await screen.findByRole('region', { name: 'Upcoming' })).toBeInTheDocument()
      const everyMinute = timers.mock.calls.find((c) => c[1] === 60_000)?.[0]
      expect(everyMinute).toBeTypeOf('function')
      store.clock.now = new Date('2026-12-12T05:01:00Z') // 10:31 in India
      act(() => {
        ;(everyMinute as () => void)()
      })
      expect(await screen.findByRole('region', { name: 'Past' })).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Upcoming' })).not.toBeInTheDocument()
    } finally {
      timers.mockRestore()
    }
  })
  it('AC-1: if the bookings cannot be read at all (no Firebase), she sees the error state, not a broken page', async () => {
    const store = historyStore()
    store.watch = vi.fn(() => {
      throw new Error('auth/invalid-api-key')
    })
    setup(store)
    expect(await screen.findByText("Couldn't load your bookings. Check your connection.")).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
  })
})
