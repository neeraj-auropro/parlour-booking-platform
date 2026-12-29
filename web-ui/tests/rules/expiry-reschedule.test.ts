// Audit 2026-12-29, group B, on the emulator: a request can no longer be confirmed or given another time once its
// own time has started (finding 2), and a reschedule request expires — the owner can't approve it after its expiry
// hours, and the Worker's job withdraws it and frees its `<id>_new` hold (finding 9).
// Runs inside the emulators: npm run test:rules
import { deleteField, serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { expireRequests, firestoreRest } from '../../src/shared/expireRequests'
import { FIRESTORE_HOST, rulesHarness, UID, type Harness } from './harness'

const NAME = 'audit-b-expiry'
const HOUR = 3_600_000
const ZONE = 'Asia/Kolkata'
let h: Harness
const at = (ms: number) => ({
  date: new Date(ms).toLocaleDateString('en-CA', { timeZone: ZONE }),
  start: new Date(ms).toLocaleTimeString('en-GB', {
    timeZone: ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }),
})
const D = at(Date.now() + 3 * 86_400_000).date
const D2 = at(Date.now() + 4 * 86_400_000).date
const started = at(Date.now() - HOUR / 2)
const fs = () =>
  firestoreRest({
    base: `http://${FIRESTORE_HOST}/v1/projects/demo-${NAME}/databases/(default)/documents`,
    token: () => Promise.resolve('owner'),
  })
const booking = (extra: Record<string, unknown> = {}) => ({
  customerId: UID.customer,
  date: D,
  start: '16:00',
  minutes: 60,
  items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
  totalPrice: 900,
  status: 'requested',
  note: '',
  expiryHours: 4,
  createdAt: new Date(Date.now() - HOUR),
  ...extra,
})
const confirm = { status: 'confirmed', confirmedAt: serverTimestamp() }
const suggestion = {
  status: 'suggested',
  suggestedDate: D2,
  suggestedStart: '12:00',
  suggestedAt: serverTimestamp(),
}
const move = (start: string) => ({
  date: D2,
  start,
  reschedule: deleteField(),
  rescheduledAt: serverTimestamp(),
})

beforeAll(async () => {
  h = await rulesHarness(NAME)
  await h.seed(async (db) => {
    await db.doc('bookings/ahead').set(booking())
    await db.doc('bookings/aheadToo').set(booking())
    // Made an hour ago with 4 hours to answer, but its time started half an hour ago.
    await db.doc('bookings/started').set(booking(started))
    await db.doc('bookings/startedToo').set(booking(started))
    const confirmed = { status: 'confirmed', confirmedAt: new Date(Date.now() - HOUR) }
    await db.doc('bookings/oldMove').set(
      booking({
        ...confirmed,
        reschedule: { date: D2, start: '12:00', requestedAt: new Date(Date.now() - 5 * HOUR) },
      }),
    )
    await db.doc('bookings/newMove').set(
      booking({
        ...confirmed,
        reschedule: { date: D2, start: '13:00', requestedAt: new Date(Date.now() - HOUR) },
      }),
    )
    await db.doc(`slots/${D2}`).set({
      holds: { oldMove_new: { start: '12:00', minutes: 60 }, newMove_new: { start: '13:00', minutes: 60 } },
      lastHold: 'newMove_new',
    })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('finding 2: a request expires at its visit start at the latest (rules)', () => {
  it('finding 2: the owner cannot confirm a request whose time has started, though its expiry hours have not passed', async () => {
    await h.denied('owner', (db) => db.doc('bookings/started').update(confirm))
    // A request still ahead of its time is confirmed as before.
    await h.allowed('owner', (db) => db.doc('bookings/ahead').update(confirm))
  })

  it('finding 2: nor suggest another time for it', async () => {
    await h.denied('owner', (db) => db.doc('bookings/startedToo').update(suggestion))
    await h.allowed('owner', (db) => db.doc('bookings/aheadToo').update(suggestion))
  })
})

describe('finding 9: a reschedule request expires', () => {
  it('finding 9: the owner cannot approve a move after its expiry hours; a fresh one she can', async () => {
    await h.denied('owner', (db) => db.doc('bookings/oldMove').update(move('12:00')))
    await h.allowed('owner', (db) => db.doc('bookings/newMove').update(move('13:00')))
    await h.seed((db) =>
      db.doc('bookings/newMove').update({
        date: D,
        start: '16:00',
        reschedule: { date: D2, start: '13:00', requestedAt: new Date(Date.now() - HOUR) },
      }),
    )
  })

  it("finding 9: the Worker's job withdraws an expired move and frees its hold; the booking stays confirmed at its time", async () => {
    const result = await expireRequests(fs(), new Date())
    expect(result.movesExpired).toEqual(['oldMove'])
    expect(result.expired).not.toContain('oldMove')
    const db = h.db('owner')
    const b = await db.doc('bookings/oldMove').get()
    expect(b.get('status')).toBe('confirmed')
    expect(b.get('date')).toBe(D)
    expect(b.get('start')).toBe('16:00')
    expect(b.get('reschedule')).toBeUndefined()
    expect(Object.keys((await db.doc(`slots/${D2}`).get()).get('holds') as object)).toEqual(['newMove_new'])
    expect((await db.doc('bookings/newMove').get()).get('reschedule')).toBeTruthy()
    // Running again changes nothing.
    expect((await expireRequests(fs(), new Date())).movesExpired).toEqual([])
  })
})
