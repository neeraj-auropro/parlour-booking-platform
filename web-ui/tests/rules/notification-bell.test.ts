// NTF-001: the notification bell — notifications/{bell}/items/{bookingId}_{kind}. Rules only — runs inside the
// emulators: npm run test:rules
import { deleteField, serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { rulesHarness, UID, type Db, type Harness } from './harness'

let h: Harness
const ahead = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay()
const DAY = [3, 4].map(ahead).find((d) => weekday(d) !== 2) ?? ahead(3)
const DAY2 = ahead(5)

const FACIAL = { kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }
const BROW = { kind: 'service', id: 's1', name: 'Eyebrow threading', minutes: 15, price: 60 }
const LIP = { kind: 'service', id: 's2', name: 'Upper lip', minutes: 15, price: 40 }
const WAX = { kind: 'service', id: 's3', name: 'Full arms', minutes: 30, price: 350 }

const ONLY = (...who: ('guest' | 'customer' | 'otherCustomer' | 'owner')[]) =>
  ({
    signedOut: 'denied',
    guest: who.includes('guest') ? 'allowed' : 'denied',
    otherGuest: 'denied',
    customer: who.includes('customer') ? 'allowed' : 'denied',
    otherCustomer: who.includes('otherCustomer') ? 'allowed' : 'denied',
    owner: who.includes('owner') ? 'allowed' : 'denied',
  }) as const
const NOBODY = ONLY()

/**
 * A time clearly before any write in these tests. Seeded change times must never equal a later write's
 * `request.time` (the rules compare them exactly), which `new Date()` can on a fast local emulator.
 */
const PAST = new Date(Date.now() - 3_600_000)

/** A booking as stored (not a new request). */
const booking = (extra: Record<string, unknown> = {}) => ({
  customerId: UID.customer,
  date: DAY,
  start: '16:00',
  minutes: 60,
  items: [FACIAL],
  totalPrice: 900,
  status: 'requested',
  note: '',
  expiryHours: 4,
  createdAt: new Date(Date.now() - 3_600_000),
  ...extra,
})

/** A bell item as the app writes it. */
const item = (bookingId: string, kind: string, extra: Record<string, unknown> = {}) => ({
  bookingId,
  kind,
  date: DAY,
  start: '16:00',
  at: serverTimestamp(),
  read: false,
  ...extra,
})
const itemPath = (bell: string, id: string) => `notifications/${bell}/items/${id}`

/** The owner confirms b1, with (or without) the bell item written in the same batch. */
function confirmWith(
  db: Db,
  bell: string | null,
  id = 'b1_confirmed',
  data: Record<string, unknown> = item('b1', 'confirmed'),
) {
  const batch = db.batch()
  batch.update(db.doc('bookings/b1'), { status: 'confirmed', confirmedAt: serverTimestamp() })
  if (bell) batch.set(db.doc(itemPath(bell, id)), data)
  return batch.commit()
}

beforeAll(async () => {
  h = await rulesHarness('ntf001-bell')
})
beforeEach(async () => {
  await h.reset()
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({
      hours: Object.fromEntries(
        ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [
          d,
          d === 'tue' ? null : { open: '10:00', close: '20:00' },
        ]),
      ),
      breaks: [],
      rules: {
        windowDays: 14,
        minNoticeHours: 2,
        slotStepMinutes: 15,
        requestExpiryHours: 4,
        cancelCutoffHours: 3,
      },
    })
    await db.doc('categories/facial').set({ name: 'Facial', order: 1 })
    await db.doc('categories/threading').set({ name: 'Threading', order: 2 })
    await db.doc('categories/waxing').set({ name: 'Waxing', order: 3 })
    await db
      .doc('services/s5')
      .set({ categoryId: 'facial', name: 'Fruit facial', minutes: 60, price: 900, order: 1, visible: true })
    await db.doc('services/s1').set({
      categoryId: 'threading',
      name: 'Eyebrow threading',
      minutes: 15,
      price: 60,
      order: 1,
      visible: true,
    })
    await db
      .doc('services/s2')
      .set({ categoryId: 'threading', name: 'Upper lip', minutes: 15, price: 40, order: 2, visible: true })
    await db
      .doc('services/s3')
      .set({ categoryId: 'waxing', name: 'Full arms', minutes: 30, price: 350, order: 1, visible: true })
    await db.doc('bookings/b1').set(booking())
    await db.doc(`slots/${DAY}`).set({ holds: { b1: { start: '16:00', minutes: 60 } }, lastHold: 'b1' })
    await db.doc(itemPath(UID.customer, 'old_confirmed')).set({ ...item('old', 'confirmed'), at: PAST })
    await db.doc(itemPath('owner', 'old_requested')).set({ ...item('old', 'requested'), at: PAST })
  })
})
afterAll(async () => {
  await h.cleanup()
})

describe('NTF-001 bell rules', () => {
  it("AC-1: each bell is read only by its person — a customer's by her, the owner's by the owner", async () => {
    await h.expect((db) => db.doc(itemPath(UID.customer, 'old_confirmed')).get(), ONLY('customer'))
    await h.expect((db) => db.collection(`notifications/${UID.customer}/items`).get(), ONLY('customer'))
    await h.expect((db) => db.doc(itemPath('owner', 'old_requested')).get(), ONLY('owner'))
    await h.expect((db) => db.collection('notifications/owner/items').get(), ONLY('owner'))
  })

  it("AC-1: a new request (4 items, the most a request holds) and the owner's bell item go in one write", async () => {
    const items = [FACIAL, BROW, LIP, WAX]
    const minutes = items.reduce((n, i) => n + i.minutes, 0)
    await h.allowed('customer', async (db) => {
      const batch = db.batch()
      batch.set(db.doc('bookings/n1'), {
        customerId: UID.customer,
        date: DAY,
        start: '11:00',
        minutes,
        items,
        totalPrice: items.reduce((n, i) => n + i.price, 0),
        status: 'requested',
        note: '',
        expiryHours: 4,
        createdAt: serverTimestamp(),
      })
      batch.set(
        db.doc(`slots/${DAY}`),
        { holds: { n1: { start: '11:00', minutes } }, lastHold: 'n1' },
        { merge: true },
      )
      batch.set(db.doc(itemPath('owner', 'n1_requested')), item('n1', 'requested', { start: '11:00' }))
      await batch.commit()
    })
  })

  it("AC-1: the owner's decision and the customer's bell item go in one write", async () => {
    await h.expect((db) => confirmWith(db, UID.customer), ONLY('owner'))
  })

  it("AC-1: the customer's cancel and the owner's bell item go in one write", async () => {
    await h.expect((db) => {
      const batch = db.batch()
      batch.update(db.doc('bookings/b1'), { status: 'cancelled', cancelledAt: serverTimestamp() })
      batch.set(db.doc(itemPath('owner', 'b1_cancelled')), item('b1', 'cancelled'))
      return batch.commit()
    }, ONLY('customer'))
  })

  it('AC-1: a suggestion tells the customer the suggested time; a declined reschedule tells her the asked time', async () => {
    await h.expect((db) => {
      const batch = db.batch()
      batch.update(db.doc('bookings/b1'), {
        status: 'suggested',
        suggestedDate: DAY2,
        suggestedStart: '17:30',
        suggestedAt: serverTimestamp(),
      })
      batch.set(
        db.doc(itemPath(UID.customer, 'b1_suggested')),
        item('b1', 'suggested', { date: DAY2, start: '17:30' }),
      )
      return batch.commit()
    }, ONLY('owner'))
    await h.seed((db) =>
      db.doc('bookings/r1').set(
        booking({
          status: 'confirmed',
          confirmedAt: PAST,
          reschedule: { date: DAY2, start: '12:00', requestedAt: PAST },
        }),
      ),
    )
    await h.expect((db) => {
      const batch = db.batch()
      batch.update(db.doc('bookings/r1'), { reschedule: deleteField() })
      batch.set(
        db.doc(itemPath(UID.customer, 'r1_reschedule-declined')),
        item('r1', 'reschedule-declined', { date: DAY2, start: '12:00' }),
      )
      return batch.commit()
    }, ONLY('owner'))
  })

  it('V-1: no bell item without its booking change in the same write', async () => {
    // The booking was confirmed before: a second "confirmed" item can't be added later.
    await h.seed((db) => db.doc('bookings/c1').set(booking({ status: 'confirmed', confirmedAt: PAST })))
    await h.expect(
      (db) => db.doc(itemPath(UID.customer, 'c1_confirmed')).set(item('c1', 'confirmed')),
      NOBODY,
    )
    // A "new request" item for a booking that already existed.
    await h.expect((db) => db.doc(itemPath('owner', 'b1_requested')).set(item('b1', 'requested')), NOBODY)
    // A "reschedule declined" item with no reschedule declined.
    await h.expect(
      (db) => db.doc(itemPath(UID.customer, 'b1_reschedule-declined')).set(item('b1', 'reschedule-declined')),
      NOBODY,
    )
    // Expiry is the Worker's: no app can write it.
    await h.expect((db) => db.doc(itemPath(UID.customer, 'b1_expired')).set(item('b1', 'expired')), NOBODY)
  })

  it('V-1: exactly one item per change — only to the affected person, only under its own id', async () => {
    // Wrong bell: the owner's own, another customer's.
    await h.denied('owner', (db) => confirmWith(db, 'owner'))
    await h.denied('owner', (db) => confirmWith(db, UID.otherCustomer))
    // Another id for the same change (a duplicate), or the id of another kind.
    await h.denied('owner', (db) => confirmWith(db, UID.customer, 'b1_confirmed2'))
    await h.denied('owner', (db) => confirmWith(db, UID.customer, 'b1_declined'))
    // A kind that is not this change.
    await h.denied('owner', (db) => confirmWith(db, UID.customer, 'b1_declined', item('b1', 'declined')))
    // Two items for one change in one write.
    await h.denied('owner', (db) => {
      const batch = db.batch()
      batch.update(db.doc('bookings/b1'), { status: 'confirmed', confirmedAt: serverTimestamp() })
      batch.set(db.doc(itemPath(UID.customer, 'b1_confirmed')), item('b1', 'confirmed'))
      batch.set(db.doc(itemPath('owner', 'b1_confirmed')), item('b1', 'confirmed'))
      return batch.commit()
    })
  })

  it('V-1: the item holds only what it should — server time, unread, the right time, no personal data', async () => {
    const bad = [
      // The phone's clock, clearly behind or ahead of the server. (`new Date()` itself could equal `request.time` on a
      // fast local emulator, making the case flaky.)
      { at: new Date(Date.now() - 60_000) },
      { at: new Date(Date.now() + 60_000) },
      { read: true },
      { date: DAY2 },
      { start: '17:00' },
      { name: 'Priya' },
      { bookingId: 'b2' },
    ]
    for (const extra of bad)
      await h.denied('owner', (db) =>
        confirmWith(db, UID.customer, 'b1_confirmed', item('b1', 'confirmed', extra)),
      )
    const missing: Record<string, unknown> = item('b1', 'confirmed')
    delete missing.read
    await h.denied('owner', (db) => confirmWith(db, UID.customer, 'b1_confirmed', missing))
  })

  it('V-1: nobody deletes or edits a bell item', async () => {
    await h.expect((db) => db.doc(itemPath(UID.customer, 'old_confirmed')).delete(), NOBODY)
    await h.expect((db) => db.doc(itemPath('owner', 'old_requested')).delete(), NOBODY)
    await h.expect(
      (db) => db.doc(itemPath(UID.customer, 'old_confirmed')).update({ kind: 'declined' }),
      NOBODY,
    )
  })
})
