// The Firebase owner booking store's wiring, with Firestore mocked (audit 2026-12-29, finding 4): it listens with
// metadata changes and passes on whether the booking (or her name) came from the phone's cache (CX-013), so a
// booking missing from the cache is never "Booking not found".
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnswerMeta } from '../../firebase/serverAnswer'
import type { OwnerBookingData } from './ownerBookingStore'

type Listener = { next: (snap: unknown) => void; options: unknown }
const listeners = new Map<string, Listener>()

vi.mock('../../firebase', () => ({ getFirebase: () => ({ db: {} }) }))
vi.mock('../../notifications/writeNotice', () => ({ writeNotice: () => undefined }))
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` }),
  increment: () => ({}),
  runTransaction: () => Promise.resolve(),
  serverTimestamp: () => 'server-time',
  onSnapshot: (ref: { path: string }, ...args: unknown[]) => {
    const options = typeof args[0] === 'function' ? undefined : args[0]
    const [next] = (options === undefined ? args : args.slice(1)) as [(s: unknown) => void]
    listeners.set(ref.path, { next, options })
    return () => undefined
  },
}))

const { firebaseOwnerBookingStore } = await import('./firebaseOwnerBookingStore')

const snap = (data: Record<string, unknown> | null, fromCache: boolean) => ({
  exists: () => data !== null,
  get: (f: string) => data?.[f],
  metadata: { fromCache },
})

beforeEach(() => {
  listeners.clear()
})

describe('firebaseOwnerBookingStore', () => {
  it('a booking missing from the phone cache is passed on as from the cache; the server can then say so', () => {
    const cb = vi.fn()
    firebaseOwnerBookingStore().watch('b1', cb, vi.fn())
    expect(listeners.get('bookings/b1')?.options).toEqual({ includeMetadataChanges: true })
    listeners.get('bookings/b1')?.next(snap(null, true))
    listeners.get('bookings/b1')?.next(snap(null, false))
    expect(cb.mock.calls).toEqual([
      [null, { fromCache: true }],
      [null, { fromCache: false }],
    ])
  })

  it('a found booking is from the cache while the booking or her name is', () => {
    const cb = vi.fn<(d: OwnerBookingData | null, meta?: AnswerMeta) => void>()
    firebaseOwnerBookingStore().watch('b1', cb, vi.fn())
    listeners
      .get('bookings/b1')
      ?.next(snap({ customerId: 'c1', status: 'confirmed', date: '2026-12-16' }, false))
    expect(listeners.get('customers/c1')?.options).toEqual({ includeMetadataChanges: true })
    listeners.get('customers/c1')?.next(snap({ name: 'Sneha', phone: '9876543210' }, true))
    listeners.get('customers/c1')?.next(snap({ name: 'Sneha', phone: '9876543210' }, false))
    expect(cb.mock.calls.map(([d, meta]) => [d?.customer.name, meta])).toEqual([
      ['Sneha', { fromCache: true }],
      ['Sneha', { fromCache: false }],
    ])
  })
})
