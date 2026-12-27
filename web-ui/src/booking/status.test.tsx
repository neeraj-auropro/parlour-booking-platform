import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { axeViolations } from '../test/axe'
import { BookingStoreContext, type BookingStore, type SavedBooking } from './bookingStore'

const BOOKING: SavedBooking = {
  customerId: 'guest-1',
  date: '2026-12-16',
  start: '16:00',
  minutes: 60,
  items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
  totalPrice: 900,
  note: '',
  expiryHours: 4,
  status: 'requested',
  createdAt: new Date('2026-12-12T04:00:00Z'),
}
// Saturday 12 Dec 2026, 10:00 in India: Wed 16 Dec 16:00 is days away.
const NOW = new Date('2026-12-12T04:30:00Z')

/** A store holding one booking, live; `push` changes it as the server would. */
function statusStore(booking: SavedBooking, now = NOW) {
  let listener: ((b: SavedBooking | null) => void) | undefined
  const store: BookingStore & { push: (b: SavedBooking | null) => void } = {
    now: () => now,
    newId: () => 'x',
    request: vi.fn(),
    find: vi.fn(),
    watch: (_id, cb) => {
      listener = cb
      cb(booking)
      return () => undefined
    },
    watchParlour: (cb) => {
      cb({ cancelCutoffHours: 3, phone: '+91 90000 00000', name: 'Parlour' })
      return () => undefined
    },
    rescheduleTimes: vi.fn((_id: string, date: string) =>
      Promise.resolve({
        days: ['2026-12-16', '2026-12-17'],
        times: date === '2026-12-17' ? ['17:30'] : ['11:00'],
      }),
    ),
    reschedule: vi.fn(() => {
      listener?.({ ...booking, reschedule: { date: '2026-12-17', start: '17:30' } })
      return Promise.resolve()
    }),
    accept: vi.fn(() => {
      listener?.({ ...booking, status: 'confirmed', date: '2026-12-17', start: '17:30' })
      return Promise.resolve()
    }),
    cancel: vi.fn(() => {
      listener?.({ ...booking, status: 'cancelled' })
      return Promise.resolve()
    }),
    push: (b) => {
      listener?.(b)
    },
  }
  return store
}

function setup(store: BookingStore) {
  const router = createMemoryRouter(routes, { initialEntries: ['/booking/b1'] })
  render(
    <BookingStoreContext.Provider value={store}>
      <RouterProvider router={router} />
    </BookingStoreContext.Provider>,
  )
}

describe('booking status page', () => {
  it("AC-1: Confirm makes the booking Confirmed and the customer's status page updates immediately", async () => {
    const store = statusStore(BOOKING)
    setup(store)
    expect(
      await screen.findByRole('heading', { name: 'Waiting for the parlour to confirm' }),
    ).toBeInTheDocument()
    act(() => {
      store.push({ ...BOOKING, status: 'confirmed' })
    })
    expect(await screen.findByRole('heading', { name: "You're booked!" })).toBeInTheDocument()
    expect(screen.getByText(/See you on Wed 16 Dec at 4:00 PM/)).toBeInTheDocument()
  })

  it('AC-1: declining with a reason reopens the slot and the customer sees the reason and a Book again button', async () => {
    setup(statusStore({ ...BOOKING, status: 'declined', declineReason: 'The parlour is closed then' }))
    expect(await screen.findByRole('heading', { name: 'Request declined' })).toBeInTheDocument()
    expect(screen.getByText('Reason: The parlour is closed then')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Book again' })).toHaveAttribute('href', '/booking/b1/again')
  })

  it('a decline without a stored reason still explains itself', async () => {
    setup(statusStore({ ...BOOKING, status: 'declined', declineReason: '' }))
    expect(await screen.findByText('The parlour could not take this booking.')).toBeInTheDocument()
  })
})

describe('cancel a booking (BKG-012)', () => {
  it('AC-1: cancelling a booking more than the cutoff away makes it Cancelled and reopens the slot', async () => {
    const store = statusStore({ ...BOOKING, status: 'confirmed' })
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }))
    const dialog = await screen.findByRole('dialog', { name: 'Cancel your booking?' })
    expect(within(dialog).getByText(/Wed 16 Dec at 4:00 PM/)).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, cancel' }))
    expect(store.cancel).toHaveBeenCalledWith('b1')
    expect(await screen.findByRole('heading', { name: 'Booking cancelled' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Book again' })).toHaveAttribute('href', '/booking/b1/again')
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument()
  })

  it('Keep booking changes nothing; a failed cancel says so', async () => {
    const store = statusStore({ ...BOOKING, status: 'confirmed' })
    store.cancel = vi.fn(() => Promise.reject(new Error('offline')))
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }))
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Keep booking' }),
    )
    expect(store.cancel).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel booking' }))
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Yes, cancel' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't cancel. Check your connection and try again.",
    )
  })

  it("AC-2: inside the cutoff she is shown the parlour's phone number to call instead", async () => {
    // 14:00 on the day: two hours before her 16:00 confirmed booking, inside the 3-hour cut-off.
    setup(statusStore({ ...BOOKING, status: 'confirmed' }, new Date('2026-12-16T08:30:00Z')))
    expect(
      await screen.findByText(
        "It's less than 3 hours before your appointment, so it can't be cancelled here. Please call the parlour:",
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Call +91 90000 00000' })).toHaveAttribute(
      'href',
      'tel:+919000000000',
    )
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument()
  })

  it('a request not yet answered can be withdrawn even inside the cut-off (C-042)', async () => {
    setup(statusStore(BOOKING, new Date('2026-12-16T08:30:00Z')))
    expect(await screen.findByRole('button', { name: 'Cancel booking' })).toBeInTheDocument()
  })

  it('a cancel the server refuses as too late shows the number to call, not a connection problem', async () => {
    const store = statusStore({ ...BOOKING, status: 'confirmed' })
    store.cancel = vi.fn(() =>
      Promise.reject(Object.assign(new Error('late'), { code: 'permission-denied' })),
    )
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }))
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Yes, cancel' }),
    )
    expect(await screen.findByRole('link', { name: 'Call +91 90000 00000' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('without a number she is still told to call, and the sentence ends cleanly', async () => {
    const store = statusStore({ ...BOOKING, status: 'confirmed' }, new Date('2026-12-16T08:30:00Z'))
    store.watchParlour = (cb) => {
      cb({ cancelCutoffHours: 3, phone: '', name: 'Parlour' })
      return () => undefined
    }
    setup(store)
    expect(
      await screen.findByText(/so it can't be cancelled here\. Please call the parlour\.$/),
    ).toBeInTheDocument()
  })
})

describe('after the visit (BKG-010)', () => {
  it('AC-1: marking a past confirmed booking Done counts it toward earnings and invites the customer to review', async () => {
    setup(statusStore({ ...BOOKING, status: 'done' }, new Date('2026-12-16T12:00:00Z')))
    expect(await screen.findByRole('heading', { name: 'Thanks for visiting!' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Leave a review' })).toHaveAttribute('href', '/booking/b1/review')
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument()
  })

  it('a no-show is shown plainly, with Book again', async () => {
    setup(statusStore({ ...BOOKING, status: 'no-show' }, new Date('2026-12-16T12:00:00Z')))
    expect(await screen.findByRole('heading', { name: 'Missed appointment' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Book again' })).toHaveAttribute('href', '/booking/b1/again')
  })
})

describe('expired request (BKG-011)', () => {
  it('AC-1: a request older than the expiry setting becomes Expired, the slot reopens, and the customer is invited to book again', async () => {
    const store = statusStore(BOOKING)
    setup(store)
    expect(
      await screen.findByRole('heading', { name: 'Waiting for the parlour to confirm' }),
    ).toBeInTheDocument()
    act(() => {
      store.push({ ...BOOKING, status: 'expired' })
    })
    expect(await screen.findByRole('heading', { name: 'Request expired' })).toBeInTheDocument()
    expect(
      screen.getByText(/The parlour couldn't answer in time, so the time was released/),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Book again' })).toHaveAttribute('href', '/booking/b1/again')
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument()
  })
})

describe('reschedule (BKG-013)', () => {
  it('AC-1: picking a new free time sends a reschedule request and keeps the original slot held', async () => {
    const store = statusStore({ ...BOOKING, status: 'confirmed' })
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: 'Change time' }))
    const dialog = await screen.findByRole('dialog', { name: 'Choose a new time' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Thu 17 Dec' }))
    await userEvent.click(await within(dialog).findByRole('button', { name: '5:30 PM' }))
    expect(await axeViolations(document.body, { page: true })).toEqual([])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Ask for 5:30 PM' }))
    expect(store.reschedule).toHaveBeenCalledWith('b1', '2026-12-17', '17:30')
    // Her booking stays as it is while the parlour decides.
    expect(
      await screen.findByText('You asked to move it to Thu 17 Dec at 5:30 PM. Waiting for the parlour.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: "You're booked!" })).toBeInTheDocument()
    expect(screen.getByText(/See you on Wed 16 Dec at 4:00 PM/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Change time' })).not.toBeInTheDocument()
  })

  it('inside the cut-off there is no Change time (she calls instead)', async () => {
    setup(statusStore({ ...BOOKING, status: 'confirmed' }, new Date('2026-12-16T08:30:00Z')))
    expect(await screen.findByText(/Please call the parlour/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Change time' })).not.toBeInTheDocument()
  })
})

describe('a suggested time (BKG-009)', () => {
  const SUGGESTED: SavedBooking = {
    ...BOOKING,
    status: 'suggested',
    suggestedDate: '2026-12-17',
    suggestedStart: '17:30',
    suggestedAt: new Date('2026-12-12T04:00:00Z'),
  }

  it('AC-1: suggesting 17:30 holds 17:30, reopens the original slot, and the customer can accept or decline', async () => {
    const store = statusStore(SUGGESTED)
    setup(store)
    expect(
      await screen.findByRole('heading', { name: 'The parlour suggests another time' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Thu 17 Dec at 5:30 PM instead of Wed 16 Dec at 4:00 PM.')).toBeInTheDocument()
    expect(screen.getByText(/Please answer by Sat 12 Dec, 1:30 PM/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Accept 5:30 PM' }))
    expect(store.accept).toHaveBeenCalledWith('b1')
    expect(await screen.findByRole('heading', { name: "You're booked!" })).toBeInTheDocument()
    expect(screen.getByText(/See you on Thu 17 Dec at 5:30 PM/)).toBeInTheDocument()
  })

  it('No, thanks cancels the request (and frees the suggested time)', async () => {
    const store = statusStore(SUGGESTED)
    setup(store)
    await userEvent.click(await screen.findByRole('button', { name: 'No, thanks' }))
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Yes, cancel' }),
    )
    expect(store.cancel).toHaveBeenCalledWith('b1')
    expect(await screen.findByRole('heading', { name: 'Booking cancelled' })).toBeInTheDocument()
  })

  it('once her time to answer is over, she is told so instead of being offered Accept', async () => {
    // Suggested at 09:30, 4 hours to answer: at 14:00 it is over.
    setup(statusStore(SUGGESTED, new Date('2026-12-12T08:30:00Z')))
    expect(await screen.findByText('The time to answer has passed. Please book again.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Accept/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Book again' })).toHaveAttribute('href', '/booking/b1/again')
  })
})

describe('booking status page (CX-009)', () => {
  const current = () =>
    within(screen.getByRole('list', { name: 'Progress' }))
      .getAllByRole('listitem')
      .filter((li) => li.getAttribute('aria-current') === 'step')
      .map((li) => li.textContent)
  const chip = () => screen.getByRole('status', { name: 'Booking status' }).textContent

  it('AC-1: the page updates live with a clear status, the details and the actions allowed now', async () => {
    const store = statusStore(BOOKING)
    setup(store)
    // Requested: waiting for the parlour; she may withdraw it or message the parlour.
    expect(
      await screen.findByRole('heading', { name: 'Waiting for the parlour to confirm' }),
    ).toBeInTheDocument()
    expect(chip()).toBe('Status: Requested')
    expect(screen.getByText('Wed 16 Dec · 4:00 PM · Parlour')).toBeInTheDocument()
    expect(current()).toEqual(['Waiting for Parlour'])
    expect(screen.getByRole('button', { name: 'Cancel booking' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Message the parlour on WhatsApp' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^https:\/\/wa\.me\/919000000000\?text=/),
    )
    expect(screen.queryByRole('link', { name: 'Add to calendar' })).not.toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])

    // The parlour suggests another time: she can accept or say no.
    act(() => {
      store.push({
        ...BOOKING,
        status: 'suggested',
        suggestedDate: '2026-12-17',
        suggestedStart: '17:30',
        suggestedAt: new Date('2026-12-12T04:20:00Z'),
      })
    })
    expect(
      await screen.findByRole('heading', { name: 'The parlour suggests another time' }),
    ).toBeInTheDocument()
    expect(chip()).toBe('Status: Suggested')
    expect(current()).toEqual(['Parlour suggested another time'])
    expect(screen.getByRole('button', { name: 'Accept 5:30 PM' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Message the parlour on WhatsApp' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument()

    // Confirmed: add it to her calendar, change or cancel it.
    act(() => {
      store.push({ ...BOOKING, status: 'confirmed', date: '2026-12-17', start: '17:30' })
    })
    expect(await screen.findByRole('heading', { name: "You're booked!" })).toBeInTheDocument()
    expect(chip()).toBe('Status: Confirmed')
    expect(screen.getByText('Thu 17 Dec · 5:30 PM · Parlour')).toBeInTheDocument()
    expect(current()).toEqual(['Confirmed'])
    const calendar = screen.getByRole('link', { name: 'Add to calendar' })
    expect(calendar).toHaveAttribute('download', 'parlour-booking.ics')
    expect(decodeURIComponent(calendar.getAttribute('href') ?? '')).toMatch(
      /^data:text\/calendar;charset=utf-8,BEGIN:VCALENDAR[\s\S]*DTSTART:20261217T120000Z/,
    )
    expect(screen.getByRole('button', { name: 'Change time' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel booking' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Message the parlour on WhatsApp' })).toBeInTheDocument()
    expect(await axeViolations(document.body, { page: true })).toEqual([])

    // Done: only the review invitation is left.
    act(() => {
      store.push({ ...BOOKING, status: 'done', date: '2026-12-17', start: '17:30' })
    })
    expect(await screen.findByRole('heading', { name: 'Thanks for visiting!' })).toBeInTheDocument()
    expect(chip()).toBe('Status: Done')
    expect(current()).toEqual(['Visited'])
    expect(screen.getByRole('link', { name: 'Leave a review' })).toBeInTheDocument()
    for (const name of ['Add to calendar', 'Message the parlour on WhatsApp'])
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument()
    // The details stay on the page throughout.
    expect(
      within(screen.getByRole('region', { name: 'Your booking' })).getByText('Fruit facial'),
    ).toBeInTheDocument()
  })

  it.each([
    ['declined', 'Declined', 'Declined by Parlour'],
    ['expired', 'Expired', 'Not answered in time'],
    ['cancelled', 'Cancelled', 'Cancelled'],
    ['no-show', 'No-show', 'Missed'],
  ])('AC-1: a %s booking shows how it ended and only Book again', async (status, label, step) => {
    setup(statusStore({ ...BOOKING, status }))
    expect(await screen.findByRole('link', { name: 'Book again' })).toHaveAttribute(
      'href',
      '/booking/b1/again',
    )
    expect(chip()).toBe(`Status: ${label}`)
    expect(current()).toEqual([step])
    for (const name of ['Add to calendar', 'Message the parlour on WhatsApp'])
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument()
  })

  it('AC-1: a confirmed booking that has started offers no calendar; no number means no Message', async () => {
    const store = statusStore({ ...BOOKING, status: 'confirmed' }, new Date('2026-12-16T11:00:00Z'))
    store.watchParlour = (cb) => {
      cb({ cancelCutoffHours: 3, phone: '', name: 'Parlour' })
      return () => undefined
    }
    setup(store)
    expect(await screen.findByRole('heading', { name: "You're booked!" })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Add to calendar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Message the parlour on WhatsApp' })).not.toBeInTheDocument()
  })

  it('AC-1: a service name with an emoji does not break her confirmed booking page', async () => {
    const ring = {
      kind: 'service' as const,
      id: 's9',
      name: `${'x'.repeat(42)}\u{1F48D} Bridal`,
      minutes: 60,
      price: 900,
    }
    setup(statusStore({ ...BOOKING, status: 'confirmed', items: [ring] }))
    expect(await screen.findByRole('heading', { name: "You're booked!" })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add to calendar' })).toBeInTheDocument()
  })

  it('AC-1: while a move she asked for is pending, the page and calendar keep her confirmed time', async () => {
    setup(
      statusStore({ ...BOOKING, status: 'confirmed', reschedule: { date: '2026-12-17', start: '17:30' } }),
    )
    expect(await screen.findByRole('heading', { name: "You're booked!" })).toBeInTheDocument()
    expect(chip()).toBe('Status: Confirmed')
    expect(current()).toEqual(['Confirmed'])
    expect(screen.getByText('Wed 16 Dec · 4:00 PM · Parlour')).toBeInTheDocument()
    expect(
      decodeURIComponent(screen.getByRole('link', { name: 'Add to calendar' }).getAttribute('href') ?? ''),
    ).toContain('DTSTART:20261216T103000Z')
    expect(
      screen.getByText('You asked to move it to Thu 17 Dec at 5:30 PM. Waiting for the parlour.'),
    ).toBeInTheDocument()
  })

  it('AC-1: without a parlour name the steps still read as sentences and the date line has no gap', async () => {
    const store = statusStore({
      ...BOOKING,
      status: 'suggested',
      suggestedDate: '2026-12-17',
      suggestedStart: '17:30',
      suggestedAt: new Date('2026-12-12T04:20:00Z'),
    })
    store.watchParlour = (cb) => {
      cb({ cancelCutoffHours: 3, phone: '+91 90000 00000', name: '' })
      return () => undefined
    }
    setup(store)
    expect(
      await screen.findByRole('heading', { name: 'The parlour suggests another time' }),
    ).toBeInTheDocument()
    expect(current()).toEqual(['The parlour suggested another time'])
    // The top card's line and the details card both read just the date and time (no trailing name or gap).
    expect(screen.getAllByText('Wed 16 Dec · 4:00 PM')).toHaveLength(2)
    expect(screen.queryByText(/· the parlour/)).not.toBeInTheDocument()
  })
})
