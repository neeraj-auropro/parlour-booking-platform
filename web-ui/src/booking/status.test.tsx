import { act, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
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

describe('booking status page', () => {
  it("AC-1: Confirm makes the booking Confirmed and the customer's status page updates immediately", async () => {
    let push: ((b: SavedBooking | null) => void) | undefined
    const store: BookingStore = {
      newId: () => 'x',
      request: vi.fn(),
      find: vi.fn(),
      watch: (_id, cb) => {
        push = cb
        cb(BOOKING)
        return () => undefined
      },
    }
    const router = createMemoryRouter(routes, { initialEntries: ['/booking/b1'] })
    render(
      <BookingStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </BookingStoreContext.Provider>,
    )
    expect(
      await screen.findByRole('heading', { name: 'Waiting for the parlour to confirm' }),
    ).toBeInTheDocument()
    act(() => {
      push?.({ ...BOOKING, status: 'confirmed' })
    })
    expect(await screen.findByRole('heading', { name: "You're booked!" })).toBeInTheDocument()
    expect(screen.getByText(/See you on Wed 16 Dec at 4:00 PM/)).toBeInTheDocument()
  })

  it('AC-1: declining with a reason reopens the slot and the customer sees the reason and a Book again button', async () => {
    const store: BookingStore = {
      newId: () => 'x',
      request: vi.fn(),
      find: vi.fn(),
      watch: (_id, cb) => {
        cb({ ...BOOKING, status: 'declined', declineReason: 'The parlour is closed then' })
        return () => undefined
      },
    }
    const router = createMemoryRouter(routes, { initialEntries: ['/booking/b1'] })
    render(
      <BookingStoreContext.Provider value={store}>
        <RouterProvider router={router} />
      </BookingStoreContext.Provider>,
    )
    expect(await screen.findByRole('heading', { name: 'Request declined' })).toBeInTheDocument()
    expect(screen.getByText('Reason: The parlour is closed then')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Book again' })).toHaveAttribute('href', '/menu')
  })

  it('a decline without a stored reason still explains itself', async () => {
    const store: BookingStore = {
      newId: () => 'x',
      request: vi.fn(),
      find: vi.fn(),
      watch: (_id, cb) => {
        cb({ ...BOOKING, status: 'declined', declineReason: '' })
        return () => undefined
      },
    }
    render(
      <BookingStoreContext.Provider value={store}>
        <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/booking/b1'] })} />
      </BookingStoreContext.Provider>,
    )
    expect(await screen.findByText('The parlour could not take this booking.')).toBeInTheDocument()
  })
})
