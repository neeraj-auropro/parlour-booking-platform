// BKG-004: a request holds its time. Rules only — runs inside the emulators: npm run test:rules
import { deleteField, serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, UID, type Db, type Harness } from './harness'

let h: Harness
const ahead = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const DAY = ahead(3)
const OTHER_DAY = ahead(4)
const BROW = { kind: 'service', id: 's1', name: 'Eyebrow threading', minutes: 15, price: 60 }

function booking(uid: string, start = '16:00') {
  return {
    customerId: uid,
    date: DAY,
    start,
    minutes: 15,
    items: [BROW],
    totalPrice: 60,
    status: 'requested',
    note: '',
    expiryHours: 4,
    createdAt: serverTimestamp(),
  }
}
const hold = (start = '16:00', minutes = 15) => ({ start, minutes })

/** One write with any of: the booking, and slot fields merged into a day's document. */
function write(
  db: Db,
  parts: { id?: string; booking?: Record<string, unknown>; day?: string; slot?: Record<string, unknown> },
) {
  const batch = db.batch()
  if (parts.booking) batch.set(db.doc(`bookings/${parts.id ?? 'new'}`), parts.booking)
  if (parts.slot)
    batch.set(
      db.doc(`slots/${parts.day ?? DAY}`),
      { lastHold: parts.id ?? 'new', ...parts.slot },
      { merge: true },
    )
  return batch.commit()
}

beforeAll(async () => {
  h = await rulesHarness('bkg004-hold')
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({
      hours: Object.fromEntries(
        ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, { open: '10:00', close: '20:00' }]),
      ),
      breaks: [],
      rules: { windowDays: 14, minNoticeHours: 2, slotStepMinutes: 15, requestExpiryHours: 4 },
    })
    await db.doc('categories/threading').set({ name: 'Threading', order: 1 })
    await db.doc('services/s1').set({
      categoryId: 'threading',
      name: 'Eyebrow threading',
      minutes: 15,
      price: 60,
      order: 1,
      visible: true,
    })
    // Someone else's request already holds 11:00.
    await db.doc('bookings/theirs').set({ ...booking(UID.otherCustomer, '11:00'), createdAt: new Date() })
    await db.doc(`slots/${DAY}`).set({ holds: { theirs: hold('11:00') } })
    // Her own older request at 12:00 that has no hold (made before holds existed).
    await db.doc('bookings/old').set({ ...booking(UID.customer, '12:00'), createdAt: new Date() })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('hold the slot', () => {
  // The time picker greys a held time out (availability.test.ts, e2e/hold-slot.spec.ts). The rules' part of AC-1 is that
  // every request carries its hold and everyone can read it; refusing a second overlapping request is BKG-005.
  it('AC-1: a Requested booking at 16:00 is written with its hold, which everyone can read and no one can remove', async () => {
    // The request and its hold are written together; afterwards everyone, signed in or not, can see the hold.
    await h.allowed('customer', async (db) => {
      await write(db, { id: 'mine', booking: booking(UID.customer), slot: { holds: { mine: hold() } } })
      expect((await db.doc(`slots/${DAY}`).get()).get('holds')).toEqual({
        theirs: hold('11:00'),
        mine: hold(),
      })
    })
    await h.allowed('guest', (db) =>
      write(db, { id: 'g', booking: booking(UID.guest), slot: { holds: { g: hold() } } }),
    )
    for (const who of ['signedOut', 'guest', 'customer', 'otherCustomer', 'owner'] as const)
      await h.allowed(who, (db) => db.doc(`slots/${DAY}`).get())

    // Each refused case uses a new booking id: data is not reset between these checks, and an id that already
    // exists would be refused for that reason alone.
    let n = 0
    const fresh = () => `try${String(++n)}`
    // A booking never exists without its hold, nor a hold without its new booking.
    await h.denied('customer', (db) => write(db, { id: fresh(), booking: booking(UID.customer) }))
    const ghost = fresh()
    await h.denied('customer', (db) => write(db, { id: ghost, slot: { holds: { [ghost]: hold() } } }))
    // The hold must match the booking: same day, start and length, nothing else on it or the day.
    const wrong: [string, (id: string) => Record<string, unknown>][] = [
      [DAY, (id) => ({ holds: { [id]: hold('16:15') } })],
      [DAY, (id) => ({ holds: { [id]: hold('16:00', 5) } })],
      [OTHER_DAY, (id) => ({ holds: { [id]: hold() } })],
      [DAY, () => ({ holds: { other: hold() } })],
      [DAY, (id) => ({ holds: { [id]: { ...hold(), name: 'Priya' } } })],
      [DAY, (id) => ({ holds: { [id]: hold() }, phone: '9876543210' })],
      [DAY, (id) => ({ lastHold: 'theirs', holds: { [id]: hold() } })],
    ]
    for (const [day, slot] of wrong) {
      const id = fresh()
      await h.denied('customer', (db) =>
        write(db, { id, booking: booking(UID.customer), day, slot: slot(id) }),
      )
    }
    // Someone else's booking: her name on it is refused, and so is her hold for it.
    const theirsNew = fresh()
    await h.denied('customer', (db) =>
      write(db, {
        id: theirsNew,
        booking: booking(UID.otherCustomer),
        slot: { holds: { [theirsNew]: hold() } },
      }),
    )
    // A booking that already exists cannot be given a hold, even her own.
    await h.denied('customer', (db) => write(db, { id: 'old', slot: { holds: { old: hold('12:00') } } }))
    // Her new booking's hold may not be copied onto another day as well.
    const copied = fresh()
    await h.denied('customer', async (db) => {
      const batch = db.batch()
      batch.set(db.doc(`bookings/${copied}`), booking(UID.customer))
      batch.set(db.doc(`slots/${DAY}`), { lastHold: copied, holds: { [copied]: hold() } }, { merge: true })
      batch.set(
        db.doc(`slots/${OTHER_DAY}`),
        { lastHold: copied, holds: { [copied]: hold() } },
        { merge: true },
      )
      await batch.commit()
    })
    // Only her own new hold: never a second one, never someone else's changed or removed.
    const two = fresh()
    await h.denied('customer', (db) =>
      write(db, { id: two, booking: booking(UID.customer), slot: { holds: { [two]: hold(), x: hold() } } }),
    )
    const changes = fresh()
    await h.denied('customer', (db) =>
      write(db, {
        id: changes,
        booking: booking(UID.customer),
        slot: { holds: { [changes]: hold(), theirs: hold('12:00') } },
      }),
    )
    await h.denied('customer', (db) => db.doc(`slots/${DAY}`).update({ 'holds.theirs': null }))
    await h.denied('customer', (db) =>
      db.doc(`slots/${DAY}`).update({ 'holds.theirs': deleteField(), lastHold: 'theirs' }),
    )
    // Rewriting the whole day (no merge) with only her own new hold would drop theirs.
    const rewrite = fresh()
    await h.denied('customer', async (db) => {
      const batch = db.batch()
      batch.set(db.doc(`bookings/${rewrite}`), booking(UID.customer))
      batch.set(db.doc(`slots/${DAY}`), { lastHold: rewrite, holds: { [rewrite]: hold() } })
      await batch.commit()
    })
    await h.denied('customer', (db) => db.doc(`slots/${DAY}`).delete())
    // An existing booking cannot be given another hold.
    await h.denied('otherCustomer', (db) =>
      write(db, { id: 'theirs', slot: { holds: { theirs: hold('12:00') } } }),
    )
    await h.denied('signedOut', (db) =>
      write(db, { id: 'anon', booking: booking('nobody'), slot: { holds: { anon: hold() } } }),
    )
  })
})
