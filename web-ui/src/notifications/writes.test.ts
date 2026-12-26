// NTF-001 V-1: every booking change the app (or the Worker's expiry job) makes writes exactly one bell item, to the
// one person it concerns, in the same transaction or batch as the change. Each write path is run against an
// in-memory Firestore that records every commit.
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Data = Record<string, unknown>
interface Write {
  op: 'set' | 'update'
  path: string
  data: unknown
}
/** The documents, and every commit (transaction or batch) as the list of its writes. */
const docs = new Map<string, Data>()
const commits: Write[][] = []

const snap = (path: string) => {
  const data = docs.get(path)
  return {
    id: path.split('/').pop(),
    exists: () => data !== undefined,
    get: (f: string) => data?.[f],
    data: () => data,
  }
}
function recorder() {
  const writes: Write[] = []
  return {
    writes,
    get: (ref: { path: string }) => Promise.resolve(snap(ref.path)),
    set: (ref: { path: string }, data: unknown) => {
      writes.push({ op: 'set', path: ref.path, data })
    },
    update: (ref: { path: string }, ...rest: unknown[]) => {
      writes.push({ op: 'update', path: ref.path, data: rest[0] })
    },
  }
}

vi.mock('../firebase', () => ({ getFirebase: () => ({ db: {} }) }))
// NTF-004: the app asks the Worker for the push of each change (recorded, not sent).
const asked: { bookingId: string; kind: string }[] = []
vi.mock('./pushClient', () => ({
  requestPush: (bookingId: string, kind: string) => {
    asked.push({ bookingId, kind })
  },
}))
vi.mock('firebase/firestore', () => ({
  Timestamp: function Timestamp() {
    return {}
  },
  FieldPath: function FieldPath() {
    return {}
  },
  doc: (_db: unknown, ...segments: string[]) => ({ path: segments.join('/'), id: segments.at(-1) }),
  collection: (_db: unknown, ...segments: string[]) => ({ path: segments.join('/') }),
  query: (c: unknown) => c,
  where: () => ({}),
  getDoc: (ref: { path: string }) => Promise.resolve(snap(ref.path)),
  getDocFromServer: (ref: { path: string }) => Promise.resolve(snap(ref.path)),
  getDocs: (c: { path: string }) =>
    Promise.resolve({
      docs: [...docs.keys()]
        .filter((p) => p.startsWith(`${c.path}/`) && p.split('/').length === c.path.split('/').length + 1)
        .map(snap),
    }),
  serverTimestamp: () => 'server-time',
  deleteField: () => 'delete',
  increment: (n: number) => ({ increment: n }),
  runTransaction: async (_db: unknown, fn: (tx: ReturnType<typeof recorder>) => Promise<unknown>) => {
    const tx = recorder()
    const result = await fn(tx)
    commits.push(tx.writes)
    return result
  },
  writeBatch: () => {
    const b = recorder()
    return {
      ...b,
      commit: () => {
        commits.push(b.writes)
        return Promise.resolve()
      },
    }
  },
  updateDoc: (ref: { path: string }, data: unknown) => {
    commits.push([{ op: 'update', path: ref.path, data }])
    return Promise.resolve()
  },
}))

const { firebaseRequestStore } = await import('../owner/requests/firebaseRequestStore')
const { firebaseBookingStore } = await import('../booking/firebaseBookingStore')
const { firebaseOwnerBookingStore } = await import('../owner/booking/firebaseOwnerBookingStore')
const { expireRequests } = await import('../shared/expireRequests')

const day = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const D = day(3)
const D2 = day(4)
const CUSTOMER = 'cust-1'
const booking = (extra: Data = {}): Data => ({
  customerId: CUSTOMER,
  date: D,
  start: '16:00',
  minutes: 60,
  items: [],
  totalPrice: 900,
  status: 'requested',
  note: '',
  expiryHours: 4,
  createdAt: new Date(),
  ...extra,
})
const request = (extra: Data = {}) => ({
  id: 'b1',
  customerName: 'Priya',
  date: D,
  start: '16:00',
  minutes: 60,
  items: [],
  totalPrice: 900,
  createdAt: new Date(),
  expiryHours: 4,
  ...extra,
})

/** The one commit that changed bookings/b1, and the bell items written anywhere. */
function only() {
  const changed = commits.filter((c) => c.some((w) => w.path === 'bookings/b1'))
  expect(changed).toHaveLength(1)
  const items = commits.flat().filter((w) => w.path.startsWith('notifications/'))
  // Written in the very commit that changed the booking.
  expect(changed[0].filter((w) => w.path.startsWith('notifications/'))).toEqual(items)
  return items
}
const told = (bell: string, kind: string, date = D, start = '16:00') => [
  {
    op: 'set',
    path: `notifications/${bell}/items/b1_${kind}`,
    data: { bookingId: 'b1', kind, date, start, at: 'server-time', read: false },
  },
]

beforeEach(() => {
  docs.clear()
  commits.length = 0
  asked.length = 0
  const hours = { open: '09:00', close: '21:00' }
  docs.set('settings/parlour', {
    hours: { mon: hours, tue: hours, wed: hours, thu: hours, fri: hours, sat: hours, sun: hours },
    breaks: [],
    rules: { windowDays: 14, minNoticeHours: 0, slotStepMinutes: 15 },
  })
  docs.set('bookings/b1', booking())
  docs.set(`slots/${D}`, { holds: { b1: { start: '16:00', minutes: 60 } } })
})

describe("V-1: every booking change tells exactly one person, once, in the change's own write", () => {
  it('V-1: a new request tells the owner', async () => {
    docs.delete('bookings/b1')
    docs.set(`slots/${D}`, {})
    await firebaseBookingStore().request(
      'b1',
      {
        customerId: CUSTOMER,
        date: D,
        start: '16:00',
        minutes: 60,
        items: [],
        totalPrice: 900,
        note: '',
        expiryHours: 4,
      },
      () => true,
    )
    expect(only()).toEqual(told('owner', 'requested'))
  })

  it('V-1: confirming tells the customer', async () => {
    expect(await firebaseRequestStore().confirm(request())).toBeNull()
    expect(only()).toEqual(told(CUSTOMER, 'confirmed'))
  })

  it('V-1: declining tells the customer', async () => {
    expect(await firebaseRequestStore().decline(request(), 'That time is no longer free')).toBeNull()
    expect(only()).toEqual(told(CUSTOMER, 'declined'))
  })

  it('V-1: suggesting another time tells the customer that time', async () => {
    expect(await firebaseRequestStore().suggest(request(), D2, '17:30')).toBeNull()
    expect(only()).toEqual(told(CUSTOMER, 'suggested', D2, '17:30'))
  })

  it('V-1: accepting a suggested time tells the owner', async () => {
    docs.set('bookings/b1', booking({ status: 'suggested', suggestedDate: D2, suggestedStart: '17:30' }))
    await firebaseBookingStore().accept('b1')
    expect(only()).toEqual(told('owner', 'accepted', D2, '17:30'))
  })

  it('V-1: cancelling tells the owner', async () => {
    await firebaseBookingStore().cancel('b1')
    expect(only()).toEqual(told('owner', 'cancelled'))
  })

  it('V-1: asking to move a booking tells the owner the asked time', async () => {
    docs.set('bookings/b1', booking({ status: 'confirmed' }))
    await firebaseBookingStore().reschedule('b1', D2, '12:00')
    expect(only()).toEqual(told('owner', 'reschedule-asked', D2, '12:00'))
  })

  it('V-1: approving or declining a move tells the customer', async () => {
    const moving = booking({ status: 'confirmed', reschedule: { date: D2, start: '12:00' } })
    docs.set('bookings/b1', moving)
    await firebaseRequestStore().approveReschedule(request({ status: 'confirmed' }))
    expect(only()).toEqual(told(CUSTOMER, 'reschedule-approved', D2, '12:00'))
    commits.length = 0
    await firebaseRequestStore().declineReschedule(request({ status: 'confirmed' }))
    expect(only()).toEqual(told(CUSTOMER, 'reschedule-declined', D2, '12:00'))
  })

  it('V-1: marking Done or No-show tells the customer', async () => {
    docs.set('bookings/b1', booking({ status: 'confirmed' }))
    await firebaseOwnerBookingStore().markDone('b1')
    expect(only()).toEqual(told(CUSTOMER, 'done'))
    commits.length = 0
    await firebaseOwnerBookingStore().markNoShow('b1', CUSTOMER)
    expect(only()).toEqual(told(CUSTOMER, 'no-show'))
  })

  it("V-1: an unanswered suggestion's expiry is about the suggested time", async () => {
    const committed: unknown[][] = []
    await expireRequests(
      {
        root: 'r',
        get: () => Promise.resolve(null),
        runQuery: () =>
          Promise.resolve([
            {
              name: 'r/bookings/b1',
              updateTime: 't',
              fields: {
                status: { stringValue: 'suggested' },
                customerId: { stringValue: CUSTOMER },
                date: { stringValue: D },
                start: { stringValue: '16:00' },
                suggestedDate: { stringValue: D2 },
                suggestedStart: { stringValue: '17:30' },
                expiryHours: { integerValue: '4' },
                suggestedAt: { timestampValue: new Date(Date.now() - 5 * 3_600_000).toISOString() },
              },
            },
          ]),
        commit: (writes) => {
          committed.push(writes)
          return Promise.resolve(true)
        },
      },
      new Date(),
    )
    const item = committed[0].find((w) => JSON.stringify(w).includes('/notifications/')) as {
      update: { fields: Data }
    }
    expect(item.update.fields.date).toEqual({ stringValue: D2 })
    expect(item.update.fields.start).toEqual({ stringValue: '17:30' })
  })

  it("V-1: the Worker's expiry tells the customer, in the same commit", async () => {
    const committed: unknown[][] = []
    const name = 'projects/p/databases/(default)/documents/bookings/b1'
    await expireRequests(
      {
        root: 'projects/p/databases/(default)/documents',
        get: () => Promise.resolve(null),
        runQuery: () =>
          Promise.resolve([
            {
              name,
              updateTime: 't',
              fields: {
                status: { stringValue: 'requested' },
                customerId: { stringValue: CUSTOMER },
                date: { stringValue: D },
                start: { stringValue: '16:00' },
                expiryHours: { integerValue: '4' },
                createdAt: { timestampValue: new Date(Date.now() - 5 * 3_600_000).toISOString() },
              },
            },
          ]),
        commit: (writes) => {
          committed.push(writes)
          return Promise.resolve(true)
        },
      },
      new Date(),
    )
    expect(committed).toHaveLength(1)
    const items = committed[0].filter((w) => JSON.stringify(w).includes('/notifications/')) as {
      update: { name: string; fields: Data }
      updateTransforms?: unknown
    }[]
    expect(items).toHaveLength(1)
    expect(items[0].update.name).toBe(
      `projects/p/databases/(default)/documents/notifications/${CUSTOMER}/items/b1_expired`,
    )
    expect(items[0].update.fields).toEqual({
      bookingId: { stringValue: 'b1' },
      kind: { stringValue: 'expired' },
      date: { stringValue: D },
      start: { stringValue: '16:00' },
      read: { booleanValue: false },
    })
    expect(items[0].updateTransforms).toEqual([{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }])
  })
})

describe('NTF-004: the app asks the Worker for each pushing change, once, after it is saved', () => {
  it('AC-1: request, confirm, decline, suggest and cancel each ask once; other changes and refusals never do', async () => {
    docs.delete('bookings/b1')
    docs.set(`slots/${D}`, {})
    await firebaseBookingStore().request(
      'b1',
      {
        customerId: CUSTOMER,
        date: D,
        start: '16:00',
        minutes: 60,
        items: [],
        totalPrice: 900,
        note: '',
        expiryHours: 4,
      },
      () => true,
    )
    expect(asked).toEqual([{ bookingId: 'b1', kind: 'requested' }])
    const each = async (kind: string, run: () => Promise<unknown>, booking = booking0()) => {
      docs.set('bookings/b1', booking)
      asked.length = 0
      await run()
      expect(asked, kind).toEqual([{ bookingId: 'b1', kind }])
    }
    await each('confirmed', () => firebaseRequestStore().confirm(request()))
    await each('declined', () => firebaseRequestStore().decline(request(), 'Closed'))
    await each('suggested', () => firebaseRequestStore().suggest(request(), D2, '17:30'))
    await each('cancelled', () => firebaseBookingStore().cancel('b1'))
    // Done, no-show and reschedules are bell-only (not in NTF-004's list).
    docs.set('bookings/b1', booking({ status: 'confirmed' }))
    asked.length = 0
    await firebaseOwnerBookingStore().markDone('b1')
    expect(asked).toEqual([])
    // A refused decision (already answered) asks nothing.
    docs.set('bookings/b1', booking({ status: 'confirmed' }))
    expect(await firebaseRequestStore().decline(request(), 'Closed')).not.toBeNull()
    expect(asked).toEqual([])
  })
})

function booking0() {
  return booking()
}
