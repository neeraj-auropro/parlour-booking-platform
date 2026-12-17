// BKG-009: the owner suggests another time; the customer accepts or declines. Rules only — runs inside the
// emulators: npm run test:rules
import { deleteField, serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Db, type Harness } from './harness'

let h: Harness
const ahead = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const D = ahead(3)
const D2 = ahead(4)
const HOUR = 3_600_000
const ONLY = (who: 'owner' | 'customer') =>
  ({
    signedOut: 'denied',
    guest: 'denied',
    otherGuest: 'denied',
    customer: who === 'customer' ? 'allowed' : 'denied',
    otherCustomer: 'denied',
    owner: who === 'owner' ? 'allowed' : 'denied',
  }) as const

const booking = (status: string, extra: Record<string, unknown> = {}) => ({
  customerId: UID.customer,
  date: D,
  start: '16:00',
  minutes: 60,
  items: [],
  totalPrice: 900,
  status,
  note: '',
  expiryHours: 4,
  createdAt: new Date(Date.now() - HOUR),
  ...extra,
})
const suggestion = (date: string, start = '17:30') => ({
  status: 'suggested',
  suggestedDate: date,
  suggestedStart: start,
  suggestedAt: serverTimestamp(),
})

/** What the owner's app sends: the request suggested and its hold moved, in one write. */
async function suggest(db: Db, id: string, date: string, start = '17:30', holdStart = start) {
  const batch = db.batch()
  batch.update(db.doc(`bookings/${id}`), suggestion(date, start))
  if (date !== D) {
    batch.update(db.doc(`slots/${D}`), { [`holds.${id}`]: deleteField() })
    batch.set(
      db.doc(`slots/${date}`),
      { holds: { [id]: { start: holdStart, minutes: 60 } }, lastHold: id },
      { merge: true },
    )
  } else
    batch.update(db.doc(`slots/${D}`), { [`holds.${id}`]: { start: holdStart, minutes: 60 }, lastHold: id })
  await batch.commit()
}
const accept = (date: string, start = '17:30') => ({
  status: 'confirmed',
  date,
  start,
  acceptedAt: serverTimestamp(),
})

beforeAll(async () => {
  h = await rulesHarness('bkg009-suggest')
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({ rules: { cancelCutoffHours: 3 } })
    await db.doc('bookings/req').set(booking('requested'))
    await db.doc('bookings/conf').set(booking('confirmed'))
    await db.doc('bookings/old').set(booking('requested', { createdAt: new Date(Date.now() - 5 * HOUR) }))
    const past = new Date(Date.now() - HOUR)
    await db.doc('bookings/started').set(
      booking('suggested', {
        suggestedDate: past.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
        suggestedStart: past.toLocaleTimeString('en-GB', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }),
        suggestedAt: new Date(Date.now() - 2 * HOUR),
      }),
    )
    await db.doc('bookings/sug').set(
      booking('suggested', {
        suggestedDate: D2,
        suggestedStart: '17:30',
        suggestedAt: new Date(Date.now() - HOUR),
      }),
    )
    await db.doc('bookings/late').set(
      booking('suggested', {
        suggestedDate: D2,
        suggestedStart: '18:30',
        suggestedAt: new Date(Date.now() - 5 * HOUR),
      }),
    )
    await db
      .doc(`slots/${D}`)
      .set({ holds: { req: { start: '16:00', minutes: 60 }, conf: { start: '12:00', minutes: 60 } } })
    await db.doc(`slots/${D2}`).set({
      holds: { sug: { start: '17:30', minutes: 60 }, late: { start: '18:30', minutes: 60 } },
      lastHold: 'late',
    })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('suggest a different time rules', () => {
  it('AC-1: suggesting 17:30 holds 17:30, reopens the original slot, and the customer can accept or decline', async () => {
    // The owner suggests 17:30 the same day, or another day — the hold moves with it.
    await h.expect((db) => suggest(db, 'req', D), ONLY('owner'))
    await h.expect((db) => suggest(db, 'req', D2), ONLY('owner'))
    // The hold must be exactly the suggested time; only a waiting request; only these fields; server time.
    await h.denied('owner', (db) => suggest(db, 'req', D, '17:30', '18:00'))
    await h.denied('owner', (db) => suggest(db, 'conf', D))
    await h.denied('owner', (db) => db.doc('bookings/req').update({ ...suggestion(D), totalPrice: 1 }))
    await h.denied('owner', (db) =>
      db.doc('bookings/req').update({ ...suggestion(D), suggestedAt: new Date() }),
    )
    await h.denied('owner', (db) => db.doc('bookings/req').update(suggestion(D, '25:00')))
    // Not a request that has already expired.
    await h.denied('owner', (db) => db.doc('bookings/old').update(suggestion(D)))
    // The owner's hold path can't rewrite a hold whose booking isn't being suggested there, or touch two holds.
    await h.denied('owner', (db) =>
      db.doc(`slots/${D}`).update({ 'holds.conf': { start: '17:30', minutes: 60 }, lastHold: 'conf' }),
    )
    await h.denied('owner', async (db) => {
      const batch = db.batch()
      batch.update(db.doc('bookings/req'), suggestion(D))
      batch.update(db.doc(`slots/${D}`), {
        'holds.req': { start: '17:30', minutes: 60 },
        'holds.conf': { start: '19:00', minutes: 60 },
        lastHold: 'req',
      })
      await batch.commit()
    })
    await h.denied('owner', async (db) => {
      const batch = db.batch()
      batch.update(db.doc('bookings/req'), suggestion(D2))
      batch.update(db.doc(`slots/${D}`), { 'holds.req': { start: '17:30', minutes: 60 }, lastHold: 'req' })
      await batch.commit()
    })
    // She accepts: Confirmed at the suggested day and time (its hold is already there).
    await h.expect((db) => db.doc('bookings/sug').update(accept(D2)), ONLY('customer'))
    await h.denied('customer', (db) => db.doc('bookings/sug').update(accept(D2, '16:00')))
    await h.denied('customer', (db) => db.doc('bookings/sug').update(accept(D)))
    await h.denied('customer', (db) => db.doc('bookings/sug').update({ ...accept(D2), totalPrice: 1 }))
    await h.denied('customer', (db) => db.doc('bookings/req').update(accept(D, '16:00')))
    // Or she declines ("No, thanks"): cancelled, and the suggested time freed.
    await h.allowed('customer', async (db) => {
      const batch = db.batch()
      batch.update(db.doc('bookings/sug'), { status: 'cancelled', cancelledAt: serverTimestamp() })
      batch.update(db.doc(`slots/${D2}`), { 'holds.sug': deleteField(), released: 'sug' })
      await batch.commit()
    })
  })

  it('V-1: if the customer neither accepts nor declines before expiry, the suggested slot is released', async () => {
    // Releasing the slot is the expiry job's (worker/test/expire.test.ts, tests/rules/auto-expire.test.ts); here:
    // once the time to answer is over, or the suggested time has started, she can no longer take it.
    await h.denied('customer', (db) => db.doc('bookings/late').update(accept(D2, '18:30')))
    await h.denied('customer', async (db) => {
      const b = (await db.doc('bookings/started').get()).data() as {
        suggestedDate: string
        suggestedStart: string
      }
      await db.doc('bookings/started').update(accept(b.suggestedDate, b.suggestedStart))
    })
  })
})
