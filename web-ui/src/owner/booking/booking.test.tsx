import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import { axeViolations } from '../../test/axe'
import { signedInOwner } from '../../test/fakeAuth'
import type { AnswerMeta } from '../../firebase/serverAnswer'
import { OwnerBookingStoreContext, type OwnerBookingData, type OwnerBookingStore } from './ownerBookingStore'

const DATA: OwnerBookingData = {
  booking: {
    id: 'b1',
    customerId: 'c1',
    date: '2026-12-16',
    start: '16:00',
    minutes: 60,
    items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
    totalPrice: 900,
    status: 'confirmed',
    note: 'Sensitive skin',
  },
  customer: { name: 'Sneha', phone: '9876543210' },
}
const BEFORE = new Date('2026-12-16T10:00:00Z') // 15:30 in India, before her 16:00
const AFTER = new Date('2026-12-16T11:45:00Z') // 17:15

function memoryStore(now: Date, data: OwnerBookingData | null = DATA, parlourName = 'Parlour') {
  const store: OwnerBookingStore & { push: (d: OwnerBookingData) => void } = {
    now: () => now,
    push: () => undefined,
    watch: vi.fn((_id: string, cb: (d: OwnerBookingData | null) => void) => {
      store.push = cb
      cb(data)
      return () => undefined
    }),
    watchParlourName: (cb: (name: string) => void) => {
      cb(parlourName)
      return () => undefined
    },
    markDone: vi.fn(() => Promise.resolve()),
    markNoShow: vi.fn(() => Promise.resolve()),
  }
  return store
}

function setup(store: OwnerBookingStore) {
  renderPage(store)
}

function renderPage(store: OwnerBookingStore) {
  const router = createMemoryRouter(routes, { initialEntries: ['/owner/booking/b1'] })
  return render(
    <AuthBackendContext.Provider value={signedInOwner()}>
      <OwnerBookingStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </OwnerBookingStoreContext.Provider>
    </AuthBackendContext.Provider>,
  )
}

describe('mark done or no-show', () => {
  it('AC-1: marking a past confirmed booking Done counts it toward earnings and invites the customer to review', async () => {
    const store = memoryStore(AFTER)
    setup(store)
    expect(await screen.findByRole('heading', { name: 'Sneha', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Confirmed')).toBeInTheDocument()
    expect(screen.getByText('Wed 16 Dec · 4:00 PM · 1 hr')).toBeInTheDocument()
    expect(screen.getByText('Fruit facial')).toBeInTheDocument()
    expect(screen.getByText('Note: Sensitive skin')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Message on WhatsApp/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/^https:\/\/wa\.me\/919876543210\?text=/),
    )
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: 'Mark done' }))
    expect(store.markDone).toHaveBeenCalledWith('b1')
    expect(await screen.findByRole('status')).toHaveTextContent('Marked done.')
  })

  it('AC-2: marking a past confirmed booking No-show records it against the customer', async () => {
    const store = memoryStore(AFTER)
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: 'No-show' }))
    expect(store.markNoShow).toHaveBeenCalledWith('b1', 'c1')
    expect(await screen.findByRole('status')).toHaveTextContent('Marked as a no-show.')
  })

  it('V-1: a booking cannot be marked Done before its start time', async () => {
    const store = memoryStore(BEFORE)
    setup(store)
    expect(await screen.findByText('You can mark it from 4:00 PM.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark done' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'No-show' })).not.toBeInTheDocument()
  })

  it('a booking already marked shows its status and no buttons; a missing one says so', async () => {
    setup(memoryStore(AFTER, { ...DATA, booking: { ...DATA.booking, status: 'done' } }))
    expect(await screen.findByText('Done')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark done' })).not.toBeInTheDocument()
  })

  it('a booking that cannot be found says so', async () => {
    setup(memoryStore(AFTER, null))
    expect(await screen.findByRole('heading', { name: 'Booking not found' })).toBeInTheDocument()
  })

  it('a failed mark says so and can be tried again', async () => {
    const store = memoryStore(AFTER)
    store.markDone = vi.fn(() => Promise.reject(new Error('offline')))
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: 'Mark done' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't save. Check your connection and try again.",
    )
    expect(screen.getByRole('button', { name: 'Mark done' })).toBeEnabled()
  })

  it('a mark the server refuses (too early by its clock) says so, not a connection problem', async () => {
    const store = memoryStore(AFTER)
    store.markDone = vi.fn(() =>
      Promise.reject(Object.assign(new Error('no'), { code: 'permission-denied' })),
    )
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: 'Mark done' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("This booking can't be marked yet")
  })

  it('a booking she asked to move can be marked only after that is answered (BKG-013)', async () => {
    setup(
      memoryStore(AFTER, {
        ...DATA,
        booking: { ...DATA.booking, reschedule: { date: '2026-12-17', start: '17:30' } },
      }),
    )
    expect(
      await screen.findByText('She asked to move this booking. Answer that in Requests first.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark done' })).not.toBeInTheDocument()
  })
})

/** The link's number and its decoded message, checking nothing else rides along in the URL. */
function whatsapp() {
  const link = screen.getByRole('link', { name: 'Message on WhatsApp 98765 43210' })
  const url = new URL(link.getAttribute('href') ?? '')
  expect(url.origin + url.pathname).toBe('https://wa.me/919876543210')
  expect([...url.searchParams.keys()]).toEqual(['text'])
  expect(url.hash).toBe('')
  return { link, text: url.searchParams.get('text') }
}
const LINK = `${window.location.origin}/booking/b1`

describe('WhatsApp message buttons (NTF-007)', () => {
  it("AC-1: Message on WhatsApp opens WhatsApp to her number with a message for the booking's status", async () => {
    const store = memoryStore(BEFORE)
    setup(store)
    await screen.findByRole('heading', { name: 'Sneha', level: 1 })
    const { link, text } = whatsapp()
    expect(text).toBe(
      `Hello Sneha, this is Parlour. Your booking for Wed 16 Dec at 4:00 PM (Fruit facial) is confirmed. See you then!

Your booking: ${LINK}`,
    )
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noreferrer')
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    // The status changes while the screen is open: the message follows it.
    act(() => {
      store.push({
        ...DATA,
        booking: { ...DATA.booking, status: 'declined', declineReason: 'Fully booked that day' },
      })
    })
    expect(await screen.findByText('Declined')).toBeInTheDocument()
    expect(whatsapp().text).toBe(
      `Hello Sneha, this is Parlour. Sorry, we can't take your booking request for Wed 16 Dec at 4:00 PM (Fruit facial). Fully booked that day. You're welcome to choose another time.

Your booking: ${LINK}`,
    )
  })

  it('AC-1: a suggested time is in the message', async () => {
    setup(
      memoryStore(BEFORE, {
        ...DATA,
        booking: { ...DATA.booking, status: 'suggested', suggested: { date: '2026-12-17', start: '11:30' } },
      }),
    )
    await screen.findByRole('heading', { name: 'Sneha', level: 1 })
    expect(whatsapp().text).toBe(
      `Hello Sneha, this is Parlour. We can't do Wed 16 Dec at 4:00 PM. Could you come on Thu 17 Dec at 11:30 AM instead (Fruit facial)? Please accept it or choose another time.

Your booking: ${LINK}`,
    )
  })

  it('V-1: a name with symbols stays inside the WhatsApp message', async () => {
    setup(
      memoryStore(
        BEFORE,
        {
          booking: {
            ...DATA.booking,
            items: [{ kind: 'service', id: 's9', name: 'Facial + Wax & Thread', minutes: 60, price: 900 }],
          },
          customer: { name: 'Sneha & Co #1 ?x=y+50%', phone: '+91 98765-43210' },
        },
        'Glow & Go',
      ),
    )
    await screen.findByRole('heading', { name: 'Sneha & Co #1 ?x=y+50%', level: 1 })
    const link = screen.getByRole('link', { name: /^Message on WhatsApp/ })
    const url = new URL(link.getAttribute('href') ?? '')
    expect(url.origin + url.pathname).toBe('https://wa.me/919876543210')
    expect([...url.searchParams.keys()]).toEqual(['text'])
    expect(url.hash).toBe('')
    expect(url.searchParams.get('text')).toBe(
      `Hello Sneha & Co #1 ?x=y+50%, this is Glow & Go. Your booking for Wed 16 Dec at 4:00 PM (Facial + Wax & Thread) is confirmed. See you then!

Your booking: ${LINK}`,
    )
  })

  it('no usable phone number means no WhatsApp button', async () => {
    setup(memoryStore(BEFORE, { ...DATA, customer: { name: 'Sneha', phone: '' } }))
    await screen.findByRole('heading', { name: 'Sneha', level: 1 })
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).not.toBeInTheDocument()
  })
})

describe('status chip labels', () => {
  it('every status shows its word, as the customer sees it, never the raw value', async () => {
    const cases: [OwnerBookingData['booking'], string][] = [
      [
        { ...DATA.booking, status: 'suggested', suggested: { date: '2026-12-17', start: '11:30' } },
        'Suggested',
      ],
      [{ ...DATA.booking, status: 'expired' }, 'Expired'],
      [{ ...DATA.booking, status: 'no-show' }, 'No-show'],
    ]
    for (const [booking, label] of cases) {
      const { unmount } = renderPage(memoryStore(BEFORE, { ...DATA, booking }))
      await screen.findByRole('heading', { name: 'Sneha', level: 1 })
      expect(screen.getByText(label)).toBeInTheDocument()
      expect(screen.queryByText(booking.status)).not.toBeInTheDocument()
      unmount()
    }
  })
})

describe('offline: an empty answer from the phone cache is not an answer (audit 2026-12-29, finding 4)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
  /** The store's first answer: the booking is not in the phone's cache; `server` answers later. */
  function cachedMissing() {
    let listener: ((d: OwnerBookingData | null, meta?: AnswerMeta) => void) | undefined
    const store = memoryStore(AFTER)
    store.watch = vi.fn((_id: string, cb: (d: OwnerBookingData | null, meta?: AnswerMeta) => void) => {
      listener = cb
      cb(null, { fromCache: true })
      return () => undefined
    })
    const server = (d: OwnerBookingData | null) => {
      act(() => {
        listener?.(d, { fromCache: false })
      })
    }
    return { store, server }
  }

  it('offline: says it could not load, never "Booking not found", until the server answers', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { store, server } = cachedMissing()
    setup(store)
    expect(await screen.findByText("Couldn't load this booking. Check your connection.")).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Booking not found' })).not.toBeInTheDocument()
    server(DATA)
    expect(await screen.findByRole('heading', { name: 'Sneha', level: 1 })).toBeInTheDocument()
    expect(screen.queryByText("Couldn't load this booking. Check your connection.")).not.toBeInTheDocument()
  })

  it('online: keeps loading; after 10 s with no server answer it says it could not load', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const { store } = cachedMissing()
    setup(store)
    await waitFor(() => {
      expect(store.watch).toHaveBeenCalled()
    })
    expect(screen.getByLabelText('Loading the booking')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Booking not found' })).not.toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(10_000)
    })
    expect(await screen.findByText("Couldn't load this booking. Check your connection.")).toBeInTheDocument()
  })

  it('a booking the server says is missing still says "Booking not found"', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { store, server } = cachedMissing()
    setup(store)
    await waitFor(() => {
      expect(store.watch).toHaveBeenCalled()
    })
    server(null)
    expect(await screen.findByRole('heading', { name: 'Booking not found' })).toBeInTheDocument()
  })
})

describe('customer history link', () => {
  it("AC-1: the booking page links to the customer's history (ADM-004, prototype #owner-booking)", async () => {
    setup(memoryStore(BEFORE))
    expect(await screen.findByRole('link', { name: 'Customer history' })).toHaveAttribute(
      'href',
      '/owner/customers/c1',
    )
  })
})
