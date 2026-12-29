// The Firebase calendar store's wiring, with Firestore mocked (ADM-002): one range query on `date` for the week;
// confirmed, requested, done and no-show bookings only; rows wait for every name; name listeners stop when their
// customer leaves the week; whether the answer came from the phone's cache is passed on (CX-013).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CalendarBooking } from './week'

type Listener = { next: (snap: unknown) => void; error: () => void; stopped: boolean; options: unknown }
const listeners = new Map<string, Listener>()
const WEEK = 'bookings?date>=2026-12-28&date<=2027-01-03'

vi.mock('../../firebase', () => ({ getFirebase: () => ({ db: {} }) }))
vi.mock('firebase/firestore', () => ({
  collection: () => ({ path: 'bookings' }),
  where: (field: string, op: string, value: string) => `${field}${op}${value}`,
  query: (c: { path: string }, ...w: string[]) => ({ path: `${c.path}?${w.join('&')}` }),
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

const { firebaseCalendarStore } = await import('./firebaseCalendarStore')

const booking = (id: string, customerId: string, status: string, date: string, start: string) => {
  const data: Record<string, unknown> = {
    customerId,
    status,
    date,
    start,
    minutes: 60,
    items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
    totalPrice: 900,
  }
  return { id, get: (f: string) => data[f] }
}
const week = (fromCache: boolean, ...docs: ReturnType<typeof booking>[]) => {
  listeners.get(WEEK)?.next({ docs, metadata: { fromCache } })
}
const customer = (uid: string, name: string, fromCache = false) => {
  listeners.get(`customers/${uid}`)?.next({ get: () => name, metadata: { fromCache } })
}
const none = () => undefined
const watch = (cb: (rows: CalendarBooking[], meta?: unknown) => void) =>
  firebaseCalendarStore().watch('2026-12-28', '2027-01-03', cb, none)

beforeEach(() => {
  listeners.clear()
})

describe('firebaseCalendarStore', () => {
  it("lists the week's confirmed, requested, done and no-show bookings with their dates, once every name is known", () => {
    const seen: CalendarBooking[][] = []
    watch((rows) => seen.push(rows))
    expect(listeners.has(WEEK)).toBe(true) // one range query on date
    week(
      false,
      booking('a', 'c1', 'confirmed', '2026-12-28', '11:00'),
      booking('b', 'c2', 'requested', '2026-12-30', '10:00'),
      booking('c', 'c1', 'done', '2026-12-28', '09:00'),
      booking('d', 'c3', 'no-show', '2027-01-03', '12:00'),
      booking('e', 'c4', 'declined', '2026-12-29', '13:00'),
      booking('f', 'c4', 'cancelled', '2026-12-29', '14:00'),
      booking('g', 'c4', 'suggested', '2026-12-29', '15:00'),
      booking('h', 'c4', 'expired', '2026-12-29', '16:00'),
    )
    expect(seen).toEqual([]) // names not known yet
    expect(listeners.has('customers/c4')).toBe(false) // nobody shown needs c4's name
    customer('c1', 'Priya')
    customer('c2', 'Sneha')
    expect(seen).toEqual([])
    customer('c3', 'Lakshmi')
    expect(seen.at(-1)?.map((r) => [r.id, r.date, r.customerName, r.status])).toEqual([
      ['a', '2026-12-28', 'Priya', 'confirmed'],
      ['b', '2026-12-30', 'Sneha', 'requested'],
      ['c', '2026-12-28', 'Priya', 'done'],
      ['d', '2027-01-03', 'Lakshmi', 'no-show'],
    ])
  })

  it('stops listening to a name once its customer leaves the week, and to everything on stop', () => {
    const stop = firebaseCalendarStore().watch('2026-12-28', '2027-01-03', none, none)
    week(
      false,
      booking('a', 'c1', 'confirmed', '2026-12-28', '11:00'),
      booking('b', 'c2', 'confirmed', '2026-12-29', '12:00'),
    )
    const c1 = listeners.get('customers/c1')
    const c2 = listeners.get('customers/c2')
    week(false, booking('b', 'c2', 'confirmed', '2026-12-29', '12:00')) // a was cancelled
    expect(c1?.stopped).toBe(true)
    expect(c2?.stopped).toBe(false)
    stop()
    expect(c2?.stopped).toBe(true)
    expect(listeners.get(WEEK)?.stopped).toBe(true)
  })

  it('passes on whether any part of the answer came from the phone cache (CX-013)', () => {
    const metas: unknown[] = []
    watch((_rows, meta) => metas.push(meta))
    expect(listeners.get(WEEK)?.options).toEqual({ includeMetadataChanges: true })
    week(true)
    expect(metas.at(-1)).toEqual({ fromCache: true })
    week(false, booking('a', 'c1', 'confirmed', '2026-12-28', '11:00'))
    customer('c1', 'Priya', true)
    expect(metas.at(-1)).toEqual({ fromCache: true }) // the name is still from the cache
    customer('c1', 'Priya', false)
    expect(metas.at(-1)).toEqual({ fromCache: false })
    customer('c1', 'Priya', true) // the signal drops: the name comes from the cache again
    expect(metas.at(-1)).toEqual({ fromCache: true })
    week(false) // c1 left the week: its cached part no longer counts
    expect(metas.at(-1)).toEqual({ fromCache: false })
  })
})
