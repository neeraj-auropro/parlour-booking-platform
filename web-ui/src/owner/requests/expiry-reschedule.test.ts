// Audit 2026-12-29, group B: a request's expiry is capped at its visit start (finding 2), a reschedule request
// expires and frees its `<id>_new` hold (9), confirming counts pending reschedule holds (10), and approving a
// reschedule re-checks closures added since (11). The stores run against an in-memory Firestore that records commits.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { confirmProblem } from './confirm'
import { expiresAt, rescheduleEnds, type PendingRequest } from './requestStore'

type Data = Record<string, unknown>
interface Write {
  op: 'set' | 'update'
  path: string
  data: unknown[]
}
const docs = new Map<string, Data>()
const commits: Write[][] = []
/** The next transaction is refused by the rules (as the server would, by its clock). */
let denyNext = false

const snap = (path: string) => {
  const data = docs.get(path)
  return {
    id: path.split('/').pop(),
    exists: () => data !== undefined,
    get: (f: string) => data?.[f],
    data: () => data,
  }
}

vi.mock('../../firebase', () => ({ getFirebase: () => ({ db: {} }) }))
vi.mock('../../notifications/pushClient', () => ({ requestPush: () => undefined }))
vi.mock('firebase/firestore', () => ({
  Timestamp: function Timestamp() {
    return {}
  },
  FieldPath: function FieldPath(...segments: string[]) {
    return { segments }
  },
  doc: (_db: unknown, ...segments: string[]) => ({ path: segments.join('/'), id: segments.at(-1) }),
  collection: (_db: unknown, ...segments: string[]) => ({ path: segments.join('/') }),
  query: (c: unknown) => c,
  where: () => ({}),
  getDoc: (ref: { path: string }) => Promise.resolve(snap(ref.path)),
  getDocs: (c: { path: string }) =>
    Promise.resolve({
      docs: [...docs.keys()]
        .filter((p) => p.startsWith(`${c.path}/`) && p.split('/').length === c.path.split('/').length + 1)
        .map(snap),
    }),
  serverTimestamp: () => 'server-time',
  deleteField: () => 'delete',
  runTransaction: async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) => {
    if (denyNext) {
      denyNext = false
      throw Object.assign(new Error('denied'), { code: 'permission-denied' })
    }
    const writes: Write[] = []
    const tx = {
      get: (ref: { path: string }) => Promise.resolve(snap(ref.path)),
      set: (ref: { path: string }, ...data: unknown[]) => writes.push({ op: 'set', path: ref.path, data }),
      update: (ref: { path: string }, ...data: unknown[]) =>
        writes.push({ op: 'update', path: ref.path, data }),
    }
    const result = await fn(tx)
    commits.push(writes)
    return result
  },
}))

const { firebaseRequestStore } = await import('./firebaseRequestStore')
const { expireRequests } = await import('../../shared/expireRequests')

const HOUR = 3_600_000
const ZONE = 'Asia/Kolkata'
/** Parlour date and HH:MM of a moment. */
const at = (ms: number) => ({
  date: new Date(ms).toLocaleDateString('en-CA', { timeZone: ZONE }),
  start: new Date(ms).toLocaleTimeString('en-GB', {
    timeZone: ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }),
})
const day = (n: number) => at(Date.now() + n * 86_400_000).date
const D = day(3)
const D2 = day(4)

const request = (extra: Partial<PendingRequest> = {}): PendingRequest => ({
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
const booking = (extra: Data = {}): Data => ({
  customerId: 'cust-1',
  date: D,
  start: '16:00',
  minutes: 60,
  items: [],
  totalPrice: 900,
  status: 'requested',
  expiryHours: 4,
  createdAt: new Date(),
  ...extra,
})
const changedBooking = (id: string) => commits.flat().filter((w) => w.path === `bookings/${id}`)

beforeEach(() => {
  docs.clear()
  commits.length = 0
  denyNext = false
  const hours = { open: '09:00', close: '21:00' }
  docs.set('settings/parlour', {
    hours: { mon: hours, tue: hours, wed: hours, thu: hours, fri: hours, sat: hours, sun: hours },
    capacity: 1,
  })
})

describe('finding 2: a request expires at its visit start at the latest', () => {
  const visit = request({
    date: '2026-12-16',
    start: '12:00',
    createdAt: new Date('2026-12-16T10:00:00+05:30'),
    expiryHours: 4,
  })

  it('finding 2: expiresAt is the visit start when that comes before createdAt + expiryHours', () => {
    expect(expiresAt(visit, new Date()).toISOString()).toBe(
      new Date('2026-12-16T12:00:00+05:30').toISOString(),
    )
    // Otherwise it stays createdAt + expiryHours.
    const early = request({
      date: '2026-12-17',
      start: '12:00',
      createdAt: new Date('2026-12-16T10:00:00+05:30'),
    })
    expect(expiresAt(early, new Date()).toISOString()).toBe(
      new Date('2026-12-16T14:00:00+05:30').toISOString(),
    )
  })

  it('finding 2: a request whose time has started cannot be confirmed, though its expiry hours have not passed', () => {
    const p = confirmProblem(visit, {
      now: new Date('2026-12-16T12:30:00+05:30'),
      status: 'requested',
      blocks: [],
      sameDay: [],
      capacity: 1,
    })
    expect(p).toEqual({ kind: 'expired', at: new Date('2026-12-16T12:00:00+05:30') })
  })

  it('finding 2: suggesting another time for a request whose time has started is refused as expired', async () => {
    const past = at(Date.now() - HOUR / 2)
    const r = request({ ...past, createdAt: new Date(Date.now() - HOUR) })
    docs.set('bookings/b1', booking({ ...past, createdAt: new Date(Date.now() - HOUR) }))
    expect(await firebaseRequestStore().suggest(r, D2, '12:00')).toMatchObject({ kind: 'expired' })
    expect(changedBooking('b1')).toEqual([])
  })
})

describe('finding 10: confirming counts the holds of pending reschedules into that day', () => {
  it('finding 10: a reschedule hold at an overlapping time fills the only seat, so the request is not confirmed', async () => {
    docs.set('bookings/b1', booking())
    // m1 is confirmed on another day at 10:00 and has asked to move to D 16:30; its hold m1_new is on D.
    docs.set(
      'bookings/m1',
      booking({
        customerId: 'cust-2',
        date: D2,
        start: '10:00',
        status: 'confirmed',
        reschedule: { date: D, start: '16:30' },
      }),
    )
    docs.set('customers/cust-2', { name: 'Sneha' })
    docs.set(`slots/${D}`, {
      holds: { b1: { start: '16:00', minutes: 60 }, m1_new: { start: '16:30', minutes: 60 } },
    })
    const p = await firebaseRequestStore().confirm(request())
    expect(p).toMatchObject({ kind: 'overlap', other: { id: 'm1', customerName: 'Sneha', start: '16:30' } })
    expect(changedBooking('b1')).toEqual([])
  })

  it("finding 10: the request's own hold and reschedule holds at other times never count", async () => {
    docs.set('bookings/b1', booking())
    docs.set(
      'bookings/m1',
      booking({
        customerId: 'cust-2',
        date: D2,
        start: '10:00',
        status: 'confirmed',
        reschedule: { date: D, start: '18:00' },
      }),
    )
    docs.set(`slots/${D}`, {
      holds: { b1: { start: '16:00', minutes: 60 }, m1_new: { start: '18:00', minutes: 60 } },
    })
    expect(await firebaseRequestStore().confirm(request())).toBeNull()
  })
})

describe('finding 11: approving a reschedule re-checks closures added since it was asked', () => {
  const moving = () =>
    booking({ status: 'confirmed', reschedule: { date: D2, start: '12:00', requestedAt: new Date() } })

  it('finding 11: a day off added on the asked day refuses the move and changes nothing', async () => {
    docs.set('bookings/b1', moving())
    docs.set('blocks/x', { from: D2, to: D2, start: null, end: null, reason: 'Wedding' })
    expect(await firebaseRequestStore().approveReschedule(request({ status: 'confirmed' }))).toEqual({
      kind: 'blocked',
      reason: 'Wedding',
    })
    expect(commits.flat()).toEqual([])
  })

  it('finding 11: closed hours over the asked time refuse it too; closed hours elsewhere do not', async () => {
    docs.set('bookings/b1', moving())
    docs.set('blocks/x', { from: D2, to: D2, start: '12:30', end: '14:00', reason: 'Doctor' })
    expect(await firebaseRequestStore().approveReschedule(request({ status: 'confirmed' }))).toEqual({
      kind: 'blocked',
      reason: 'Doctor',
    })
    docs.set('blocks/x', { from: D2, to: D2, start: '14:00', end: '15:00', reason: 'Doctor' })
    expect(await firebaseRequestStore().approveReschedule(request({ status: 'confirmed' }))).toBeNull()
    expect(changedBooking('b1')).toHaveLength(1)
  })
})

describe('finding 9: a reschedule request ends at requestedAt + expiryHours or the visit start (owner app)', () => {
  const move = (requestedAt: Date | null) =>
    request({
      date: '2026-12-16',
      start: '16:00',
      status: 'confirmed',
      expiryHours: 4,
      reschedule: { date: '2026-12-18', start: '12:00', requestedAt },
    })

  it('finding 9: rescheduleEnds is requestedAt + expiryHours, capped at the visit start', () => {
    const ends = (r: PendingRequest) => rescheduleEnds(r).toISOString()
    expect(ends(move(new Date('2026-12-16T10:00:00+05:30')))).toBe(
      new Date('2026-12-16T14:00:00+05:30').toISOString(),
    )
    expect(ends(move(new Date('2026-12-16T13:00:00+05:30')))).toBe(
      new Date('2026-12-16T16:00:00+05:30').toISOString(),
    )
    // Not stamped yet: only the visit start limits it.
    expect(ends(move(null))).toBe(new Date('2026-12-16T16:00:00+05:30').toISOString())
  })

  it('finding 9: an approve the rules refuse (expired by the server clock) is reported as expired, not as a lost connection', async () => {
    docs.set(
      'bookings/b1',
      booking({ status: 'confirmed', reschedule: { date: D2, start: '12:00', requestedAt: new Date() } }),
    )
    denyNext = true
    expect(await firebaseRequestStore().approveReschedule(request({ status: 'confirmed' }))).toMatchObject({
      kind: 'expired',
    })
  })
})

describe('Worker expiry job (findings 2 and 9)', () => {
  const ROOT = 'projects/p/databases/(default)/documents'
  const restDoc = (id: string, fields: Data) => ({
    name: `${ROOT}/bookings/${id}`,
    updateTime: '2026-12-29T00:00:00Z',
    fields: Object.fromEntries(
      Object.entries(fields).map(([k, v]) => [
        k,
        v instanceof Date
          ? { timestampValue: v.toISOString() }
          : typeof v === 'number'
            ? { integerValue: String(v) }
            : v && typeof v === 'object'
              ? {
                  mapValue: {
                    fields: Object.fromEntries(
                      Object.entries(v).map(([kk, vv]) => [
                        kk,
                        vv instanceof Date
                          ? { timestampValue: vv.toISOString() }
                          : { stringValue: String(vv) },
                      ]),
                    ),
                  },
                }
              : { stringValue: String(v) },
      ]),
    ),
  })
  /** A fake REST Firestore: `waiting` answers the status query, `moving` the reschedule query. */
  function fake(waiting: ReturnType<typeof restDoc>[], moving: ReturnType<typeof restDoc>[]) {
    const written: unknown[][] = []
    return {
      written,
      fs: {
        root: ROOT,
        get: () => Promise.resolve(null),
        runQuery: (q: unknown) =>
          Promise.resolve(JSON.stringify(q).includes('reschedule') ? moving : waiting),
        commit: (writes: unknown[]) => {
          written.push(writes)
          return Promise.resolve(true)
        },
      },
    }
  }

  it('finding 2: a waiting request whose time has started expires, though its expiry hours have not passed', async () => {
    const past = at(Date.now() - HOUR / 2)
    const { fs } = fake(
      [
        restDoc('late', {
          status: 'requested',
          ...past,
          customerId: 'c1',
          createdAt: new Date(Date.now() - HOUR),
          expiryHours: 4,
        }),
      ],
      [],
    )
    expect((await expireRequests(fs, new Date())).expired).toEqual(['late'])
  })

  it('finding 9: a reschedule request past its expiry hours is cleared and its _new hold freed; the booking stays confirmed', async () => {
    const asked = { date: D2, start: '12:00', requestedAt: new Date(Date.now() - 5 * HOUR) }
    const fresh = { date: D2, start: '13:00', requestedAt: new Date(Date.now() - HOUR) }
    const { fs, written } = fake(
      [],
      [
        restDoc('m1', {
          status: 'confirmed',
          date: D,
          start: '16:00',
          customerId: 'c1',
          expiryHours: 4,
          reschedule: asked,
        }),
        restDoc('m2', {
          status: 'confirmed',
          date: D,
          start: '17:00',
          customerId: 'c1',
          expiryHours: 4,
          reschedule: fresh,
        }),
      ],
    )
    // Not an expired *request*: the Worker pushes nothing for it (its booking still stands).
    expect(await expireRequests(fs, new Date())).toMatchObject({ expired: [], movesExpired: ['m1'] })
    expect(written).toHaveLength(1)
    expect(written[0]).toEqual([
      {
        update: { name: `${ROOT}/bookings/m1`, fields: {} },
        updateMask: { fieldPaths: ['reschedule'] },
        currentDocument: { updateTime: '2026-12-29T00:00:00Z' },
      },
      // Her bell says the asked time wasn't approved (the same item as the owner keeping the booking), about the asked time.
      {
        update: {
          name: `${ROOT}/notifications/c1/items/m1_reschedule-declined`,
          fields: {
            bookingId: { stringValue: 'm1' },
            kind: { stringValue: 'reschedule-declined' },
            date: { stringValue: D2 },
            start: { stringValue: '12:00' },
            read: { booleanValue: false },
          },
        },
        updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }],
      },
      { update: { name: `${ROOT}/slots/${D2}`, fields: {} }, updateMask: { fieldPaths: ['holds.`m1_new`'] } },
    ])
  })

  it('finding 9: a reschedule request expires when the original visit starts, whichever is first', async () => {
    const now = at(Date.now() - HOUR / 2)
    const { fs } = fake(
      [],
      [
        restDoc('m3', {
          status: 'confirmed',
          ...now,
          customerId: 'c1',
          expiryHours: 4,
          reschedule: { date: D2, start: '12:00', requestedAt: new Date(Date.now() - HOUR) },
        }),
        // A booking no longer confirmed is left alone.
        restDoc('m4', {
          status: 'cancelled',
          ...now,
          customerId: 'c1',
          expiryHours: 4,
          reschedule: { date: D2, start: '12:00', requestedAt: new Date(Date.now() - 5 * HOUR) },
        }),
      ],
    )
    expect(await expireRequests(fs, new Date())).toMatchObject({ expired: [], movesExpired: ['m3'] })
  })
})

describe('Worker expiry job: one failing query never loses the run', () => {
  it('finding 9: if the reschedule query fails, the requests already expired are still reported (so they are pushed)', async () => {
    const ROOT = 'projects/p/databases/(default)/documents'
    const fs = {
      root: ROOT,
      get: () => Promise.resolve(null),
      runQuery: (q: unknown) =>
        JSON.stringify(q).includes('reschedule')
          ? Promise.reject(new Error('runQuery failed: 429'))
          : Promise.resolve([
              {
                name: `${ROOT}/bookings/old`,
                updateTime: 't',
                fields: {
                  status: { stringValue: 'requested' },
                  date: { stringValue: '2026-12-16' },
                  start: { stringValue: '16:00' },
                  createdAt: { timestampValue: '2026-12-16T00:00:00Z' },
                  expiryHours: { integerValue: '4' },
                },
              },
            ]),
      commit: () => Promise.resolve(true),
    }
    expect(await expireRequests(fs, new Date())).toEqual({
      expired: ['old'],
      movesExpired: [],
      failed: [{ id: 'reschedules', error: 'runQuery failed: 429' }],
    })
  })
})
