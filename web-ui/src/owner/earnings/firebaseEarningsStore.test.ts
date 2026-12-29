// The Firebase earnings store's wiring, with Firestore mocked (audit 2026-12-29, finding 4): it listens with
// metadata changes and passes on whether the answer came from the phone's cache (CX-013).
import { describe, expect, it, vi } from 'vitest'

let listener: { options: unknown; next: (snap: unknown) => void } | undefined

vi.mock('../../firebase', () => ({ getFirebase: () => ({ db: {} }) }))
vi.mock('firebase/firestore', () => ({
  collection: () => ({}),
  where: () => ({}),
  query: () => ({}),
  onSnapshot: (_q: unknown, ...args: unknown[]) => {
    const options = typeof args[0] === 'function' ? undefined : args[0]
    const [next] = (options === undefined ? args : args.slice(1)) as [(s: unknown) => void]
    listener = { options, next }
    return () => undefined
  },
}))

const { firebaseEarningsStore } = await import('./firebaseEarningsStore')

const booking = (data: Record<string, unknown>) => ({ get: (f: string) => data[f] })

describe('firebaseEarningsStore', () => {
  it('listens with metadata changes and says whether each answer came from the phone cache', () => {
    const cb = vi.fn()
    firebaseEarningsStore().watch('2026-12-01', '2026-12-23', cb, vi.fn())
    expect(listener?.options).toEqual({ includeMetadataChanges: true })
    listener?.next({ docs: [], metadata: { fromCache: true } })
    listener?.next({
      docs: [
        booking({
          date: '2026-12-23',
          status: 'done',
          totalPrice: 900,
          items: [{ name: 'Facial', price: 900 }],
        }),
      ],
      metadata: { fromCache: false },
    })
    expect(cb.mock.calls).toEqual([
      [[], { fromCache: true }],
      [
        [{ date: '2026-12-23', status: 'done', totalPrice: 900, items: [{ name: 'Facial', price: 900 }] }],
        { fromCache: false },
      ],
    ])
  })
})
