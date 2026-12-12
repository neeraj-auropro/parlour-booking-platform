// BKG-013: rescheduling a confirmed booking. Rules only — runs inside the emulators: npm run test:rules
import { deleteField, serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Db, type Harness } from './harness'

let h: Harness
const ahead = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const D = ahead(3)
const D2 = ahead(4)
const soon = new Date(Date.now() + 2 * 3_600_000) // inside the 3-hour cut-off
const ist = (d: Date) => ({
  date: d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
  start: d.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }),
})
const ONLY = (who: 'owner' | 'customer') =>
  ({
    signedOut: 'denied',
    guest: 'denied',
    otherGuest: 'denied',
    customer: who === 'customer' ? 'allowed' : 'denied',
    otherCustomer: 'denied',
    owner: who === 'owner' ? 'allowed' : 'denied',
  }) as const
const booking = (extra: Record<string, unknown> = {}) => ({
  customerId: UID.customer,
  date: D,
  start: '16:00',
  minutes: 60,
  items: [],
  totalPrice: 900,
  status: 'confirmed',
  note: '',
  expiryHours: 4,
  createdAt: new Date(Date.now() - 86_400_000),
  ...extra,
})

/** What her app sends: the reschedule request and the new time's hold, in one write. */
async function ask(db: Db, id: string, date = D2, start = '17:30', holdStart = start) {
  const batch = db.batch()
  batch.update(db.doc(`bookings/${id}`), { reschedule: { date, start, requestedAt: serverTimestamp() } })
  batch.set(
    db.doc(`slots/${date}`),
    { holds: { [`${id}_new`]: { start: holdStart, minutes: 60 } }, lastHold: `${id}_new` },
    { merge: true },
  )
  await batch.commit()
}

/** What the owner's app sends to approve: the booking moves; its hold moves with it. */
async function approve(db: Db, id: string) {
  const batch = db.batch()
  batch.update(db.doc(`bookings/${id}`), {
    date: D2,
    start: '17:30',
    reschedule: deleteField(),
    rescheduledAt: serverTimestamp(),
  })
  batch.update(db.doc(`slots/${D}`), { [`holds.${id}`]: deleteField() })
  batch.update(db.doc(`slots/${D2}`), {
    [`holds.${id}_new`]: deleteField(),
    [`holds.${id}`]: { start: '17:30', minutes: 60 },
    lastHold: id,
  })
  await batch.commit()
}

/** What the owner's app sends to decline: the request and its new hold go; the booking is untouched. */
async function decline(db: Db, id: string) {
  const batch = db.batch()
  batch.update(db.doc(`bookings/${id}`), { reschedule: deleteField() })
  batch.update(db.doc(`slots/${D2}`), { [`holds.${id}_new`]: deleteField() })
  await batch.commit()
}

beforeAll(async () => {
  h = await rulesHarness('bkg013-reschedule')
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({ rules: { cancelCutoffHours: 3 } })
    await db.doc('bookings/conf').set(booking())
    await db.doc('bookings/req').set(booking({ status: 'requested' }))
    await db.doc('bookings/near').set(booking(ist(soon)))
    const pending = { date: D2, start: '17:30', requestedAt: new Date() }
    await db.doc('bookings/asked').set(booking({ reschedule: pending }))
    await db.doc(`slots/${D}`).set({
      holds: { conf: { start: '16:00', minutes: 60 }, asked: { start: '16:00', minutes: 60 } },
    })
    await db
      .doc(`slots/${D2}`)
      .set({ holds: { asked_new: { start: '17:30', minutes: 60 } }, lastHold: 'asked_new' })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('reschedule a booking rules', () => {
  it('AC-1: picking a new free time sends a reschedule request and keeps the original slot held', async () => {
    await h.expect((db) => ask(db, 'conf'), ONLY('customer'))
    // Only her confirmed booking, outside the cut-off, once; the new hold exactly the new time; server time.
    await h.denied('customer', (db) => ask(db, 'req'))
    await h.denied('customer', (db) => ask(db, 'near'))
    await h.denied('customer', (db) => ask(db, 'asked'))
    await h.denied('customer', (db) => ask(db, 'conf', D2, '17:30', '18:00'))
    await h.denied('customer', (db) =>
      db.doc('bookings/conf').update({ reschedule: { date: D2, start: '17:30', requestedAt: new Date() } }),
    )
    await h.denied('customer', (db) => ask(db, 'conf', D2, '25:00'))
    // Never without the new time's hold, and never replacing a request still waiting.
    await h.denied('customer', (db) =>
      db
        .doc('bookings/conf')
        .update({ reschedule: { date: D2, start: '17:30', requestedAt: serverTimestamp() } }),
    )
    await h.denied('customer', (db) =>
      db
        .doc('bookings/asked')
        .update({ reschedule: { date: D2, start: '18:30', requestedAt: serverTimestamp() } }),
    )
    // A new hold alone, or her original hold touched, is refused.
    await h.denied('customer', (db) =>
      db
        .doc(`slots/${D2}`)
        .set({ holds: { conf_new: { start: '17:30', minutes: 60 } }, lastHold: 'conf_new' }, { merge: true }),
    )
    // The owner approves: the booking moves with its hold.
    await h.expect((db) => approve(db, 'asked'), ONLY('owner'))
  })

  it('V-1: if the owner declines the reschedule, the original confirmed booking remains as it was', async () => {
    await h.expect((db) => decline(db, 'asked'), ONLY('owner'))
    // Approving moves the booking to exactly the asked time.
    await h.denied('owner', (db) =>
      db.doc('bookings/asked').update({
        reschedule: deleteField(),
        date: D2,
        start: '18:00',
        rescheduledAt: serverTimestamp(),
      }),
    )
    // Declining can't change anything else about the booking.
    await h.denied('owner', (db) =>
      db.doc('bookings/asked').update({ reschedule: deleteField(), start: '10:00' }),
    )
    await h.denied('owner', (db) =>
      db.doc('bookings/asked').update({ reschedule: deleteField(), status: 'cancelled' }),
    )
  })
})
