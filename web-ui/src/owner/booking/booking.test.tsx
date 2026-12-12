import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { AuthBackendContext } from '../../auth/backend'
import { axeViolations } from '../../test/axe'
import { signedInOwner } from '../../test/fakeAuth'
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

function memoryStore(now: Date, data: OwnerBookingData | null = DATA) {
  const store: OwnerBookingStore = {
    now: () => now,
    watch: vi.fn((_id: string, cb: (d: OwnerBookingData | null) => void) => {
      cb(data)
      return () => undefined
    }),
    markDone: vi.fn(() => Promise.resolve()),
    markNoShow: vi.fn(() => Promise.resolve()),
  }
  return store
}

function setup(store: OwnerBookingStore) {
  const router = createMemoryRouter(routes, { initialEntries: ['/owner/booking/b1'] })
  render(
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
    expect(screen.getByRole('link', { name: 'WhatsApp Sneha' })).toHaveAttribute(
      'href',
      'https://wa.me/919876543210',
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
