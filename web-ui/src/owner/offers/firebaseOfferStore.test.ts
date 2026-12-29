// The Firebase offer store's wiring, with Firestore mocked (audit 2026-12-29, finding 4): it listens with
// metadata changes and passes on whether the answer came from the phone's cache (CX-013).
import { describe, expect, it, vi } from 'vitest'

let listener: { options: unknown; next: (snap: unknown) => void } | undefined

vi.mock('../../firebase', () => ({ getFirebase: () => ({ db: {} }) }))
vi.mock('firebase/firestore', () => {
  class Timestamp {
    constructor(private readonly ms: number) {}
    toDate() {
      return new Date(this.ms)
    }
  }
  return {
    Timestamp,
    addDoc: () => Promise.resolve(),
    updateDoc: () => Promise.resolve(),
    serverTimestamp: () => 'server-time',
    doc: () => ({}),
    collection: () => ({}),
    orderBy: () => ({}),
    query: () => ({}),
    onSnapshot: (_q: unknown, ...args: unknown[]) => {
      const options = typeof args[0] === 'function' ? undefined : args[0]
      const [next] = (options === undefined ? args : args.slice(1)) as [(s: unknown) => void]
      listener = { options, next }
      return () => undefined
    },
  }
})

const { firebaseOfferStore } = await import('./firebaseOfferStore')
const { Timestamp } = (await import('firebase/firestore')) as unknown as {
  Timestamp: new (ms: number) => unknown
}

describe('firebaseOfferStore', () => {
  it('listens with metadata changes and says whether each answer came from the phone cache', () => {
    const cb = vi.fn()
    firebaseOfferStore().watch(cb, vi.fn())
    expect(listener?.options).toEqual({ includeMetadataChanges: true })
    const ends = Date.parse('2026-12-31T18:29:59Z')
    listener?.next({ docs: [], metadata: { fromCache: true } })
    listener?.next({
      docs: [{ id: 'o1', get: (f: string) => (f === 'title' ? 'Festive offer' : new Timestamp(ends)) }],
      metadata: { fromCache: false },
    })
    expect(cb.mock.calls).toEqual([
      [[], { fromCache: true }],
      [[{ id: 'o1', title: 'Festive offer', endsAt: new Date(ends) }], { fromCache: false }],
    ])
  })
})
