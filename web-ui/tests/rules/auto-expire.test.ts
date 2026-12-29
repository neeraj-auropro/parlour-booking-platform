// BKG-011: the Worker's expiry job (src/shared/expireRequests.ts) run against the Firestore emulator as its admin.
// Runs inside the emulators: npm run test:rules
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { expireRequests, firestoreRest } from '../../src/shared/expireRequests'
import { FIRESTORE_HOST, rulesHarness, UID, type Harness } from './harness'

const NAME = 'bkg011-expire'
const HOUR = 3_600_000
// Visits a few days ahead: a request also expires when its own time starts (audit 2026-12-29, finding 2).
const ahead = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const DAY = ahead(3)
const DAY2 = ahead(4)
let h: Harness
const fs = () =>
  firestoreRest({
    base: `http://${FIRESTORE_HOST}/v1/projects/demo-${NAME}/databases/(default)/documents`,
    token: () => Promise.resolve('owner'),
  })
const booking = (createdAt: Date, status = 'requested') => ({
  customerId: UID.customer,
  date: DAY,
  start: '16:00',
  minutes: 60,
  items: [],
  totalPrice: 900,
  status,
  note: '',
  expiryHours: 4,
  createdAt,
})

beforeAll(async () => {
  h = await rulesHarness(NAME)
  await h.seed(async (db) => {
    await db.doc('bookings/old').set(booking(new Date(Date.now() - 5 * HOUR)))
    await db.doc('bookings/fresh').set(booking(new Date(Date.now() - HOUR)))
    await db.doc('bookings/answered').set(booking(new Date(Date.now() - 5 * HOUR), 'confirmed'))
    await db.doc(`slots/${DAY}`).set({
      holds: {
        old: { start: '16:00', minutes: 60 },
        fresh: { start: '11:00', minutes: 60 },
        answered: { start: '13:00', minutes: 60 },
      },
      lastHold: 'answered',
    })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('expire unanswered requests on the emulator', () => {
  it('AC-1: a request older than the expiry setting becomes Expired, the slot reopens, and the customer is invited to book again', async () => {
    expect((await expireRequests(fs(), new Date())).expired).toEqual(['old'])
    const db = h.db('owner')
    const old = await db.doc('bookings/old').get()
    expect(old.get('status')).toBe('expired')
    expect(old.get('expiredAt')).toBeTruthy()
    expect((await db.doc('bookings/fresh').get()).get('status')).toBe('requested')
    expect((await db.doc('bookings/answered').get()).get('status')).toBe('confirmed')
    // Only the expired request's hold is gone; the rest of the day is untouched.
    const day = await db.doc(`slots/${DAY}`).get()
    expect(Object.keys(day.get('holds') as object).sort()).toEqual(['answered', 'fresh'])
    expect(day.get('lastHold')).toBe('answered')
    // Running again changes nothing.
    expect((await expireRequests(fs(), new Date())).expired).toEqual([])
  })

  it("V-1: expiry is judged on server time, never the customer's phone clock", async () => {
    // "fresh" was made an hour ago with 4 hours to answer: with the server's clock 3 h 59 min on, still waiting;
    // at 4 h on, expired.
    const created = Date.now() - HOUR
    expect((await expireRequests(fs(), new Date(created + 4 * HOUR - 60_000))).expired).toEqual([])
    expect((await expireRequests(fs(), new Date(created + 4 * HOUR + 1_000))).expired).toEqual(['fresh'])
  })

  it('a request the owner answers between the read and the write is left as she answered it', async () => {
    await h.seed((db) =>
      db.doc('bookings/race').set({ ...booking(new Date(Date.now() - 5 * HOUR)), date: DAY }),
    )
    const real = fs()
    const racing = {
      ...real,
      // Right after the job reads the waiting requests, the owner confirms this one.
      runQuery: async (q: unknown) => {
        const docs = await real.runQuery(q)
        await h.seed((db) => db.doc('bookings/race').update({ status: 'confirmed' }))
        return docs
      },
    }
    const result = await expireRequests(racing, new Date())
    expect(result.expired).not.toContain('race')
    expect(result.failed).toEqual([])
    expect((await h.db('owner').doc('bookings/race').get()).get('status')).toBe('confirmed')
  })

  it('V-1: if the customer neither accepts nor declines before expiry, the suggested slot is released', async () => {
    await h.seed(async (db) => {
      await db.doc('bookings/sugg').set({
        ...booking(new Date(Date.now() - 9 * HOUR), 'suggested'),
        suggestedDate: DAY2,
        suggestedStart: '17:30',
        suggestedAt: new Date(Date.now() - 5 * HOUR),
      })
      await db.doc(`slots/${DAY2}`).set({ holds: { sugg: { start: '17:30', minutes: 60 } } })
    })
    expect((await expireRequests(fs(), new Date())).expired).toContain('sugg')
    const db = h.db('owner')
    expect((await db.doc('bookings/sugg').get()).get('status')).toBe('expired')
    expect((await db.doc(`slots/${DAY2}`).get()).get('holds')).toEqual({})
  })

  it("V-1 (NTF-001): expiry puts exactly one item in the customer's bell, and running again adds none", async () => {
    await h.seed((db) =>
      db.doc('bookings/ntf').set({ ...booking(new Date(Date.now() - 5 * HOUR)), date: DAY }),
    )
    const mine = async () =>
      (await h.db('customer').collection(`notifications/${UID.customer}/items`).get()).docs
        .filter((d) => d.get('bookingId') === 'ntf')
        .map((d) => ({ id: d.id, ...d.data() }))
    expect(await mine()).toEqual([])
    expect((await expireRequests(fs(), new Date())).expired).toContain('ntf')
    const items = await mine()
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      id: 'ntf_expired',
      bookingId: 'ntf',
      kind: 'expired',
      date: DAY,
      start: '16:00',
      read: false,
    })
    // Stamped with the server's time, the same moment as the booking's expiredAt.
    const expiredAt = (await h.db('owner').doc('bookings/ntf').get()).get('expiredAt') as {
      toMillis(): number
    }
    expect((items[0] as unknown as { at: { toMillis(): number } }).at.toMillis()).toBe(expiredAt.toMillis())
    await expireRequests(fs(), new Date())
    expect(await mine()).toHaveLength(1)
  })
})
