// The Firebase request store's wiring, with Firestore mocked: names load before the list shows, and name
// listeners stop when their customer leaves the list (BKG-006 review).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RequestData } from './requestStore'

type Listener = { next: (snap: unknown) => void; error: () => void; stopped: boolean }
const listeners = new Map<string, Listener>()

vi.mock('../../firebase', () => ({ getFirebase: () => ({ db: {} }) }))
vi.mock('../../booking/firebaseMenuStore', () => ({
  firebaseMenuStore: () => ({
    watch: (cb: (m: unknown) => void) => {
      cb({ categories: [], services: [], packages: [] })
      return () => undefined
    },
  }),
}))
vi.mock('firebase/firestore', () => {
  class Timestamp {
    constructor(private readonly ms: number) {}
    toDate() {
      return new Date(this.ms)
    }
  }
  return {
    Timestamp,
    collection: () => ({ path: 'bookings' }),
    where: (field: string) => ({ field }),
    query: (c: { path: string }, w: { field: string }) => ({ path: `${c.path}?${w.field}` }),
    getDoc: () => Promise.resolve({ get: () => undefined }),
    getDocs: () => Promise.resolve({ docs: [] }),
    serverTimestamp: () => 'server-time',
    deleteField: () => 'delete',
    FieldPath: function FieldPath() {
      return {}
    },
    runTransaction: () => Promise.reject(Object.assign(new Error('denied'), { code: 'permission-denied' })),
    doc: (_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` }),
    // Listen options (with metadata changes, CX-013) may come before the callbacks; snapshots are from the server.
    onSnapshot: (ref: { path: string }, ...args: unknown[]) => {
      const [next, error] = (typeof args[0] === 'function' ? args : args.slice(1)) as [
        (s: unknown) => void,
        () => void,
      ]
      const l: Listener = {
        next: (snap) => {
          next({ metadata: { fromCache: false }, ...(snap as object) })
        },
        error,
        stopped: false,
      }
      listeners.set(ref.path, l)
      return () => {
        l.stopped = true
      }
    },
  }
})

const { firebaseRequestStore } = await import('./firebaseRequestStore')
const { Timestamp } = (await import('firebase/firestore')) as unknown as {
  Timestamp: new (ms: number) => unknown
}

const booking = (id: string, customerId: string) => ({
  id,
  data: () => ({
    customerId,
    date: '2026-12-16',
    start: '16:00',
    minutes: 60,
    items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
    totalPrice: 900,
    expiryHours: 4,
    createdAt: new Timestamp(Date.parse('2026-12-12T04:00:00Z')),
  }),
})
const requests = (...docs: ReturnType<typeof booking>[]) => {
  // No reschedule requests (BKG-013), then the waiting requests.
  listeners.get('bookings?reschedule.date')?.next({ docs: [] })
  listeners.get('bookings?status')?.next({ docs })
}
const customer = (uid: string, name: string) =>
  listeners.get(`customers/${uid}`)?.next({ get: (f: string) => (f === 'name' ? name : undefined) })

beforeEach(() => {
  listeners.clear()
})

describe('firebase request store', () => {
  it('shows the list only once every customer name has loaded, and maps the booking', () => {
    const seen: RequestData[] = []
    firebaseRequestStore().watch((d) => seen.push(d), vi.fn())
    requests(booking('r1', 'u1'), booking('r2', 'u2'))
    expect(seen).toHaveLength(0)
    customer('u1', 'Sneha')
    expect(seen).toHaveLength(0)
    customer('u2', 'Priya')
    expect(seen.at(-1)?.requests.map((r) => r.customerName)).toEqual(['Sneha', 'Priya'])
    expect(seen.at(-1)?.requests[0]).toMatchObject({
      id: 'r1',
      start: '16:00',
      minutes: 60,
      totalPrice: 900,
      createdAt: new Date('2026-12-12T04:00:00Z'),
    })
  })

  it('a name that cannot be read shows as "Customer" instead of holding the list back', () => {
    const seen: RequestData[] = []
    firebaseRequestStore().watch((d) => seen.push(d), vi.fn())
    requests(booking('r1', 'u1'))
    listeners.get('customers/u1')?.error()
    expect(seen.at(-1)?.requests[0].customerName).toBe('Customer')
  })

  it("stops watching a customer's name once none of her requests are on the list", () => {
    firebaseRequestStore().watch(vi.fn(), vi.fn())
    requests(booking('r1', 'u1'), booking('r2', 'u2'))
    const u1 = listeners.get('customers/u1')
    requests(booking('r2', 'u2'))
    expect(u1?.stopped).toBe(true)
    expect(listeners.get('customers/u2')?.stopped).toBe(false)
  })

  it('V-1: a confirm the server refuses (expired by its clock) is reported as expired, not as a connection problem', async () => {
    const problem = await firebaseRequestStore().confirm({
      id: 'r1',
      customerName: 'Sneha',
      date: '2026-12-16',
      start: '16:00',
      minutes: 60,
      items: [],
      totalPrice: 900,
      createdAt: new Date(Date.now() - 4 * 3_600_000 + 1_000),
      expiryHours: 4,
    })
    expect(problem?.kind).toBe('expired')
  })
})
