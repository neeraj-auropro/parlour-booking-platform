// The Firebase customer store's wiring, with Firestore mocked (audit 2026-12-29, finding 4): it reads from the
// server, so offline the list fails into the error state instead of showing the phone cache's empty answer.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const cacheReads: string[] = []
let server: (path: string) => Promise<unknown> = () => Promise.reject(new Error('offline'))

vi.mock('../../firebase', () => ({ getFirebase: () => ({ db: {} }) }))
vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, path: string) => ({ path }),
  where: (field: string, _op: string, value: string) => ({ field, value }),
  query: (c: { path: string }, w: { field: string; value: string }) => ({
    path: `${c.path}?${w.field}=${w.value}`,
  }),
  // The phone cache: offline, an empty answer.
  getDocs: (ref: { path: string }) => {
    cacheReads.push(ref.path)
    return Promise.resolve({ docs: [] })
  },
  getDocsFromServer: (ref: { path: string }) => server(ref.path),
}))

const { firebaseCustomerStore } = await import('./firebaseCustomerStore')

const row = (id: string, data: Record<string, unknown>) => ({ id, get: (f: string) => data[f] })

beforeEach(() => {
  cacheReads.length = 0
})

describe('firebaseCustomerStore', () => {
  it('offline, load rejects (the error state) rather than answering an empty list from the cache', async () => {
    server = () => Promise.reject(new Error('offline'))
    await expect(firebaseCustomerStore().load()).rejects.toThrow('offline')
    expect(cacheReads).toEqual([])
  })

  it('online, customers and Done bookings come from the server', async () => {
    server = (path) =>
      Promise.resolve({
        docs:
          path === 'customers'
            ? [row('c1', { name: 'Priya', phone: '9876543210' })]
            : [row('b1', { customerId: 'c1', date: '2026-12-20' })],
      })
    await expect(firebaseCustomerStore().load()).resolves.toEqual({
      customers: [{ id: 'c1', name: 'Priya', phone: '9876543210' }],
      visits: [{ customerId: 'c1', date: '2026-12-20' }],
    })
    expect(cacheReads).toEqual([])
  })
})
