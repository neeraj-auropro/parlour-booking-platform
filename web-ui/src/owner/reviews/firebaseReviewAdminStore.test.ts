// The Firebase review store's wiring, with Firestore mocked (CX-007 review): which group a review lands in,
// a slow older snapshot never overwrites a newer one, bad data still shows, and a broken one reports an error.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { OwnerReview } from './reviewAdminStore'

let snapshot: { next: (s: unknown) => void; error: () => void } | null = null
let options: unknown
const names = new Map<string, () => Promise<unknown>>()
const updates: { path: string; data: unknown }[] = []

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
    collection: () => ({ path: 'reviews' }),
    orderBy: () => ({}),
    query: (c: unknown) => c,
    serverTimestamp: () => 'server-time',
    doc: (_db: unknown, col: string, id: string) => {
      if (!id) throw new Error('Invalid document reference')
      return { path: `${col}/${id}` }
    },
    getDoc: (ref: { path: string }) => {
      const answer = names.get(ref.path)
      return answer ? answer() : Promise.resolve({ get: () => undefined })
    },
    updateDoc: (ref: { path: string }, data: unknown) => {
      updates.push({ path: ref.path, data })
      return Promise.resolve()
    },
    onSnapshot: (_q: unknown, ...args: unknown[]) => {
      options = typeof args[0] === 'function' ? undefined : args[0]
      const [next, error] = (options === undefined ? args : args.slice(1)) as [
        (s: unknown) => void,
        () => void,
      ]
      // A snapshot without metadata is the server's (most tests); audit 4's test says where it came from.
      snapshot = {
        next: (s) => {
          next({ metadata: { fromCache: false }, ...(s as object) })
        },
        error,
      }
      return () => undefined
    },
  }
})

const { firebaseReviewAdminStore } = await import('./firebaseReviewAdminStore')
const { Timestamp } = (await import('firebase/firestore')) as unknown as {
  Timestamp: new (ms: number) => unknown
}

/** A review document as onSnapshot gives it; `decidedAt` 'pending' reads null unless estimated. */
function review(id: string, data: Record<string, unknown>) {
  return {
    id,
    get: (field: string, opts?: { serverTimestamps?: string }) => {
      const v = data[field]
      if (v === 'pending') return opts?.serverTimestamps === 'estimate' ? new Date() : null
      return v
    },
  }
}
const named = (name: unknown) => () => Promise.resolve({ get: () => name })
const flush = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => {
  snapshot = null
  names.clear()
  updates.length = 0
})

describe('firebaseReviewAdminStore', () => {
  it('groups by approved and decidedAt; her own pending tap already counts as decided', async () => {
    names.set('customers/c1', named('Meena'))
    const got: OwnerReview[][] = []
    firebaseReviewAdminStore().watch((l) => got.push(l), vi.fn())
    const at = new Timestamp(Date.parse('2026-12-20T20:00:00Z')) // 21 Dec in India
    snapshot?.next({
      docs: [
        review('w1', { customerId: 'c1', rating: 5, comment: 'Lovely', approved: false, createdAt: at }),
        review('p1', { customerId: 'c1', rating: 3, approved: false, decidedAt: 'pending', createdAt: at }),
        review('s1', { customerId: 'c1', rating: 9, approved: true, decidedAt: at, createdAt: at }),
      ],
    })
    await flush()
    expect(got.at(-1)).toEqual([
      expect.objectContaining({
        id: 'w1',
        decided: false,
        approved: false,
        customerName: 'Meena',
        sentDate: '2026-12-21',
      }),
      expect.objectContaining({ id: 'p1', decided: true, approved: false, comment: '' }),
      expect.objectContaining({ id: 's1', decided: true, approved: true, rating: 5 }),
    ])
  })

  it('an older snapshot still fetching a name never overwrites a newer one', async () => {
    let release: (v: unknown) => void = () => undefined
    names.set('customers/slow', () => new Promise((r) => (release = r)))
    names.set('customers/c1', named('Meena'))
    const got: OwnerReview[][] = []
    firebaseReviewAdminStore().watch((l) => got.push(l), vi.fn())
    snapshot?.next({ docs: [review('old', { customerId: 'slow', rating: 4, approved: false })] })
    snapshot?.next({ docs: [review('new', { customerId: 'c1', rating: 4, approved: true })] })
    await flush()
    release({ get: () => 'Asha' })
    await flush()
    expect(got.map((l) => l.map((r) => r.id))).toEqual([['new']])
  })

  it('a missing or unreadable name shows "Customer", and is asked for again next time', async () => {
    let calls = 0
    names.set('customers/c1', () => (++calls === 1 ? Promise.reject(new Error('offline')) : named('Meena')()))
    const got: OwnerReview[][] = []
    firebaseReviewAdminStore().watch((l) => got.push(l), vi.fn())
    snapshot?.next({ docs: [review('w1', { customerId: 'c1', rating: 5, approved: false })] })
    await flush()
    expect(got.at(-1)?.[0]?.customerName).toBe('Customer')
    snapshot?.next({ docs: [review('w1', { customerId: 'c1', rating: 5, approved: false })] })
    await flush()
    expect(got.at(-1)?.[0]?.customerName).toBe('Meena')
  })

  it('a review it cannot read reports an error instead of loading for ever', async () => {
    const onError = vi.fn()
    const cb = vi.fn()
    firebaseReviewAdminStore().watch(cb, onError)
    snapshot?.next({ docs: [review('bad', { rating: 5, approved: false })] }) // no customerId
    await flush()
    expect(onError).toHaveBeenCalled()
    expect(cb).not.toHaveBeenCalled()
  })

  it('listens with metadata changes and says whether each answer came from the phone cache (audit 4)', async () => {
    const got: unknown[][] = []
    firebaseReviewAdminStore().watch((...a) => {
      got.push(a)
    }, vi.fn())
    expect(options).toEqual({ includeMetadataChanges: true })
    snapshot?.next({ docs: [], metadata: { fromCache: true } })
    await flush()
    snapshot?.next({ docs: [], metadata: { fromCache: false } })
    await flush()
    expect(got).toEqual([
      [[], { fromCache: true }],
      [[], { fromCache: false }],
    ])
  })

  it('setShown writes the approval and server time only', async () => {
    await firebaseReviewAdminStore().setShown('w1', true)
    expect(updates).toEqual([{ path: 'reviews/w1', data: { approved: true, decidedAt: 'server-time' } }])
  })

  it('AC-1 (CX-008): showing with a first name writes it with the approval; hiding never adds one', async () => {
    await firebaseReviewAdminStore().setShown('w1', true, 'Meena')
    await firebaseReviewAdminStore().setShown('s1', false, 'Asha')
    expect(updates).toEqual([
      { path: 'reviews/w1', data: { approved: true, decidedAt: 'server-time', firstName: 'Meena' } },
      { path: 'reviews/s1', data: { approved: false, decidedAt: 'server-time' } },
    ])
  })
})
