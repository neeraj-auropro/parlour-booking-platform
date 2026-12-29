// The Firebase customer record store's wiring, with Firestore mocked (as audit 2026-12-29 finding 4 for the list):
// it reads from the server, so offline the record fails into the error state instead of the phone cache's empty
// answer ("Customer not found", "No visits yet", an empty note).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const cacheReads: string[] = []
let server: (path: string) => Promise<unknown> = () => Promise.reject(new Error('offline'))

vi.mock('../../firebase', () => ({ getFirebase: () => ({ db: {} }) }))
vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, path: string) => ({ path }),
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join('/') }),
  where: (field: string, _op: string, value: string) => ({ field, value }),
  query: (c: { path: string }, w: { field: string; value: string }) => ({
    path: `${c.path}?${w.field}=${w.value}`,
  }),
  serverTimestamp: () => 'SERVER_TIME',
  // readBooking checks `instanceof Timestamp`; these bookings have no timestamps.
  Timestamp: function Timestamp() {
    return undefined
  },
  setDoc: () => Promise.resolve(),
  // The phone cache: offline, nothing there.
  getDoc: (ref: { path: string }) => {
    cacheReads.push(ref.path)
    return Promise.resolve(snap(undefined))
  },
  getDocs: (ref: { path: string }) => {
    cacheReads.push(ref.path)
    return Promise.resolve({ docs: [] })
  },
  getDocFromServer: (ref: { path: string }) => server(ref.path),
  getDocsFromServer: (ref: { path: string }) => server(ref.path),
}))

const { firebaseCustomerRecordStore } = await import('./firebaseCustomerRecordStore')

function snap(data: Record<string, unknown> | undefined, id = 'x') {
  return {
    id,
    exists: () => data !== undefined,
    get: (f: string) => data?.[f],
    data: () => data,
  }
}

beforeEach(() => {
  cacheReads.length = 0
})

describe('firebaseCustomerRecordStore', () => {
  it('AC-1: offline, load rejects (the error state) rather than answering from the empty cache', async () => {
    server = () => Promise.reject(new Error('offline'))
    await expect(firebaseCustomerRecordStore().load('c1')).rejects.toThrow('offline')
    expect(cacheReads).toEqual([])
  })

  it('AC-1: online, her record, her bookings and the note come from the server', async () => {
    server = (path) =>
      Promise.resolve(
        path === 'customers/c1'
          ? snap({ name: 'Priya', phone: '9876543210' })
          : path === 'customerNotes/c1'
            ? snap({ text: 'Sensitive skin' })
            : {
                docs: [
                  snap(
                    { customerId: 'c1', status: 'done', date: '2026-11-15', start: '10:00', items: [] },
                    'b1',
                  ),
                ],
              },
      )
    const record = await firebaseCustomerRecordStore().load('c1')
    expect(record?.customer).toEqual({ id: 'c1', name: 'Priya', phone: '9876543210' })
    expect(record?.note).toBe('Sensitive skin')
    expect(record?.bookings).toMatchObject([{ id: 'b1', date: '2026-11-15', status: 'done' }])
    expect(cacheReads).toEqual([])
  })

  it('AC-1: a customer the server does not have is "not found"', async () => {
    server = (path) => Promise.resolve(path.includes('?') ? { docs: [] } : snap(undefined))
    await expect(firebaseCustomerRecordStore().load('nobody')).resolves.toBeNull()
  })
})
