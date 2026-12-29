// Go-live review P4: every screen reads the booking-rule defaults from src/booking/defaults.ts, never a copy.
// The defaults are swapped here for other values; each reader must follow them.
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../app/routes'
import { readRules } from '../owner/rules/firebaseRulesStore'
import { DEFAULT_RULES as OWNER_DEFAULTS } from '../owner/rules/rulesStore'
import { BookingStoreContext, type BookingStore, type SavedBooking } from './bookingStore'
import { DEFAULT_CAPACITY, DEFAULT_RULES } from './defaults'
import { readCapacity, readSettings, readSlotStep } from './readSettings'

vi.mock('./defaults', () => ({
  DEFAULT_RULES: {
    windowDays: 9,
    minNoticeHours: 5,
    slotStepMinutes: 30,
    requestExpiryHours: 7,
    cancelCutoffHours: 30,
  },
  DEFAULT_CAPACITY: 3,
  SLOT_STEPS: [5, 10, 15, 20, 30, 60],
}))

describe('one set of booking-rule defaults (go-live P4)', () => {
  it('customers read missing rules and capacity as the shared defaults', () => {
    const s = readSettings(() => undefined)
    expect(s.rules).toEqual(DEFAULT_RULES)
    expect(s.capacity).toBe(DEFAULT_CAPACITY)
  })

  it("the owner's rules screen reads missing or broken rules as the same defaults", () => {
    expect(OWNER_DEFAULTS).toBe(DEFAULT_RULES)
    expect(readRules(undefined)).toEqual(DEFAULT_RULES)
    expect(
      readRules({ windowDays: 0, minNoticeHours: 'x', slotStepMinutes: 7, requestExpiryHours: 99 }),
    ).toEqual(DEFAULT_RULES)
  })

  it('the shared readers (owner rules, requests, services) use the shared step and capacity', () => {
    expect(readSlotStep(7)).toBe(DEFAULT_RULES.slotStepMinutes)
    expect(readSlotStep(20)).toBe(20)
    expect(readCapacity(0)).toBe(DEFAULT_CAPACITY)
    expect(readCapacity(4)).toBe(4)
  })

  it('with no settings on the server, the booking page uses the shared cancel cut-off', async () => {
    const booking: SavedBooking = {
      customerId: 'guest-1',
      date: '2026-12-16',
      start: '16:00',
      minutes: 60,
      items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
      totalPrice: 900,
      note: '',
      expiryHours: 4,
      status: 'confirmed',
      createdAt: new Date('2026-12-12T04:00:00Z'),
    }
    const store: BookingStore = {
      // 24 hours before her visit: inside a 30-hour cut-off, outside a 3-hour one.
      now: () => new Date('2026-12-15T10:30:00Z'),
      newId: () => 'x',
      request: vi.fn(),
      find: vi.fn(),
      watch: (_id, cb) => {
        cb(booking)
        return () => undefined
      },
      watchParlour: (cb) => {
        cb(null, { fromCache: false })
        return () => undefined
      },
      rescheduleTimes: vi.fn(),
      reschedule: vi.fn(),
      accept: vi.fn(),
      cancel: vi.fn(),
    }
    render(
      <BookingStoreContext.Provider value={store}>
        <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/booking/b1'] })} />
      </BookingStoreContext.Provider>,
    )
    expect(await screen.findByText(/It's less than 30 hours before your appointment/)).toBeInTheDocument()
  })
})
