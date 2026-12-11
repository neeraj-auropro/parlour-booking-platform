// BKG-008: declining a request and freeing its time. Rules only — runs inside the emulators: npm run test:rules
import { deleteField, serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Harness } from './harness'

let h: Harness
const request = (status = 'requested') => ({
  customerId: UID.customer,
  date: '2026-12-16',
  start: '16:00',
  minutes: 60,
  items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
  totalPrice: 900,
  status,
  note: '',
  expiryHours: 4,
  createdAt: new Date(Date.now() - 3_600_000),
})
const decline = (reason: unknown = 'The parlour is closed then') => ({
  status: 'declined',
  declinedAt: serverTimestamp(),
  declineReason: reason,
})

beforeAll(async () => {
  h = await rulesHarness('bkg008-decline')
  await h.seed(async (db) => {
    await db.doc('bookings/r1').set(request())
    await db.doc('bookings/c1').set(request('confirmed'))
    await db.doc('slots/2026-12-16').set({
      holds: { r1: { start: '16:00', minutes: 60 }, other: { start: '11:00', minutes: 30 } },
      lastHold: 'other',
    })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('decline a booking rules', () => {
  it('AC-1: declining with a reason reopens the slot and the customer sees the reason and a Book again button', async () => {
    // Declining a waiting request with a reason, and freeing its time, together — the owner only.
    await h.expect(
      async (db) => {
        const batch = db.batch()
        batch.update(db.doc('bookings/r1'), decline())
        batch.update(db.doc('slots/2026-12-16'), { 'holds.r1': deleteField() })
        await batch.commit()
      },
      {
        signedOut: 'denied',
        guest: 'denied',
        otherGuest: 'denied',
        customer: 'denied',
        otherCustomer: 'denied',
        owner: 'allowed',
      },
    )
    // She reads her declined booking (and its reason) on her status page.
    await h.allowed('customer', (db) => db.doc('bookings/r1').get())
    // A reason is required, short, and only these fields change, with the server's time.
    await h.denied('owner', (db) => db.doc('bookings/r1').update(decline('')))
    await h.denied('owner', (db) => db.doc('bookings/r1').update(decline('x'.repeat(201))))
    await h.denied('owner', (db) => db.doc('bookings/r1').update(decline(42)))
    await h.denied('owner', (db) => db.doc('bookings/r1').update({ ...decline(), totalPrice: 1 }))
    await h.denied('owner', (db) => db.doc('bookings/r1').update({ ...decline(), declinedAt: new Date() }))
    // Only a waiting request can be declined.
    await h.denied('owner', (db) => db.doc('bookings/c1').update(decline()))
    // On the day's availability the owner can only free time: never add or change a hold.
    await h.denied('owner', (db) =>
      db.doc('slots/2026-12-16').update({ 'holds.extra': { start: '12:00', minutes: 30 } }),
    )
    await h.denied('owner', (db) => db.doc('slots/2026-12-16').update({ 'holds.other.minutes': 600 }))
    await h.denied('owner', (db) => db.doc('slots/2026-12-16').update({ note: 'x' }))
    // Customers still cannot free anyone's time.
    await h.denied('customer', (db) => db.doc('slots/2026-12-16').update({ 'holds.other': deleteField() }))
  })
})
