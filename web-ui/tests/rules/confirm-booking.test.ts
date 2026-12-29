// BKG-007: confirming a request. Rules only — runs inside the emulators: npm run test:rules
import { serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Harness } from './harness'

let h: Harness
const HOUR = 3_600_000
// A visit three days ahead: a request also expires when its own time starts (audit 2026-12-29, finding 2).
const DAY = new Date(Date.now() + 3 * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const request = (createdAt: Date, status = 'requested') => ({
  customerId: UID.customer,
  date: DAY,
  start: '16:00',
  minutes: 60,
  items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
  totalPrice: 900,
  status,
  note: '',
  expiryHours: 4,
  createdAt,
})
const confirm = { status: 'confirmed', confirmedAt: serverTimestamp() }

beforeAll(async () => {
  h = await rulesHarness('bkg007-confirm')
  await h.seed(async (db) => {
    await db.doc('bookings/fresh').set(request(new Date(Date.now() - HOUR)))
    await db.doc('bookings/expired').set(request(new Date(Date.now() - 5 * HOUR)))
    await db.doc('bookings/cancelled').set(request(new Date(Date.now() - HOUR), 'cancelled'))
    await db.doc('bookings/declined').set(request(new Date(Date.now() - HOUR), 'declined'))
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('confirm a booking rules', () => {
  it("AC-1: Confirm makes the booking Confirmed and the customer's status page updates immediately", async () => {
    await h.expect((db) => db.doc('bookings/fresh').update(confirm), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
    // Only the status and the server's time change; nothing else about the booking can be rewritten here.
    await h.denied('owner', (db) => db.doc('bookings/fresh').update({ ...confirm, totalPrice: 1 }))
    await h.denied('owner', (db) =>
      db.doc('bookings/fresh').update({ status: 'confirmed', confirmedAt: new Date() }),
    )
    await h.denied('owner', (db) =>
      db.doc('bookings/fresh').update({ status: 'done', confirmedAt: serverTimestamp() }),
    )
    // The customer still reads her own booking, so her status page sees the change.
    await h.allowed('customer', (db) => db.doc('bookings/fresh').get())
  })

  it('V-1: an expired or cancelled request cannot be confirmed; the owner is told why', async () => {
    await h.denied('owner', (db) => db.doc('bookings/expired').update(confirm))
    await h.denied('owner', (db) => db.doc('bookings/cancelled').update(confirm))
    await h.denied('owner', (db) => db.doc('bookings/declined').update(confirm))
  })
})
