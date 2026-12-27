// The Firebase Today store's wiring, with Firestore mocked (ADM-001 review): only the day's confirmed, done and
// no-show bookings; rows wait for every name; name listeners stop when their customer leaves the day; whether the
// answer came from the phone's cache is passed on (CX-013).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TodayAppointment } from './todayStore'

type Listener = { next: (snap: unknown) => void; error: () => void; stopped: boolean; options: unknown }
const listeners = new Map<string, Listener>()

vi.mock('../../firebase', () => ({ getFirebase: () => ({ db: {} }) }))
vi.mock('firebase/firestore', () => ({
  collection: () => ({ path: 'bookings' }),
  where: (field: string, _op: string, value: string) => ({ field, value }),
  query: (c: { path: string }, w: { field: string; value: string }) => ({
    path: `${c.path}?${w.field}=${w.value}`,
  }),
  doc: (_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` }),
  onSnapshot: (ref: { path: string }, ...args: unknown[]) => {
    const options = typeof args[0] === 'function' ? undefined : args[0]
    const [next, error] = (options === undefined ? args : args.slice(1)) as [(s: unknown) => void, () => void]
    const l: Listener = { next, error, stopped: false, options }
    listeners.set(ref.path, l)
    return () => {
      l.stopped = true
    }
  },
}))

const { firebaseTodayStore } = await import('./firebaseTodayStore')

const booking = (id: string, customerId: string, status: string, start: string) => {
  const data: Record<string, unknown> = {
    customerId,
    status,
    start,
    minutes: 60,
    items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
    totalPrice: 900,
  }
  return { id, get: (f: string) => data[f] }
}
const day = (fromCache: boolean, ...docs: ReturnType<typeof booking>[]) => {
  listeners.get('bookings?date=2026-12-27')?.next({ docs, metadata: { fromCache } })
}
const customer = (uid: string, name: string, fromCache = false) => {
  listeners.get(`customers/${uid}`)?.next({ get: () => name, metadata: { fromCache } })
}
const none = () => undefined

beforeEach(() => {
  listeners.clear()
})

describe('firebaseTodayStore', () => {
  it("lists only the day's confirmed, done and no-show bookings, once every name is known", () => {
    const seen: TodayAppointment[][] = []
    firebaseTodayStore().watch('2026-12-27', (rows) => seen.push(rows), none)
    day(
      false,
      booking('a', 'c1', 'confirmed', '11:00'),
      booking('b', 'c2', 'done', '10:00'),
      booking('c', 'c3', 'no-show', '09:00'),
      booking('d', 'c4', 'requested', '12:00'),
      booking('e', 'c4', 'declined', '13:00'),
      booking('f', 'c4', 'cancelled', '14:00'),
    )
    expect(seen).toEqual([]) // names not known yet
    expect(listeners.has('customers/c4')).toBe(false) // nobody listed needs c4's name
    customer('c1', 'Priya')
    customer('c2', 'Sneha')
    expect(seen).toEqual([])
    customer('c3', 'Lakshmi')
    expect(seen.at(-1)?.map((r) => [r.id, r.customerName, r.status])).toEqual([
      ['a', 'Priya', 'confirmed'],
      ['b', 'Sneha', 'done'],
      ['c', 'Lakshmi', 'no-show'],
    ])
  })

  it('stops listening to a name once its customer leaves the day, and to everything on stop', () => {
    const stop = firebaseTodayStore().watch('2026-12-27', none, none)
    day(false, booking('a', 'c1', 'confirmed', '11:00'), booking('b', 'c2', 'confirmed', '12:00'))
    const c1 = listeners.get('customers/c1')
    const c2 = listeners.get('customers/c2')
    day(false, booking('b', 'c2', 'confirmed', '12:00')) // a was cancelled
    expect(c1?.stopped).toBe(true)
    expect(c2?.stopped).toBe(false)
    stop()
    expect(c2?.stopped).toBe(true)
    expect(listeners.get('bookings?date=2026-12-27')?.stopped).toBe(true)
  })

  it('passes on whether any part of the answer came from the phone cache (CX-013)', () => {
    const metas: unknown[] = []
    firebaseTodayStore().watch('2026-12-27', (_rows, meta) => metas.push(meta), none)
    expect(listeners.get('bookings?date=2026-12-27')?.options).toEqual({ includeMetadataChanges: true })
    day(true)
    expect(metas.at(-1)).toEqual({ fromCache: true })
    day(false, booking('a', 'c1', 'confirmed', '11:00'))
    customer('c1', 'Priya', true)
    expect(metas.at(-1)).toEqual({ fromCache: true }) // the name is still from the cache
    customer('c1', 'Priya', false)
    expect(metas.at(-1)).toEqual({ fromCache: false })
    day(false) // c1 left the day: its cached part no longer counts
    expect(metas.at(-1)).toEqual({ fromCache: false })
  })
})
