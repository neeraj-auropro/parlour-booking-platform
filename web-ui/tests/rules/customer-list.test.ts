// ADM-003: the owner's customer list reads every customer and every Done booking (C-086). Both lists are
// owner-only: no customer, guest or signed-out visitor can list other people's names, numbers or visits.
// Runs inside the emulators: npm run test:rules
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, type Harness, type Identity, type Outcome } from './harness'

const ONLY_OWNER: Record<Identity, Outcome> = {
  signedOut: 'denied',
  guest: 'denied',
  otherGuest: 'denied',
  customer: 'denied',
  otherCustomer: 'denied',
  owner: 'allowed',
}

let h: Harness

beforeAll(async () => {
  h = await rulesHarness('adm003-customer-list')
  await h.seed(async (db) => {
    await db
      .doc('customers/c1')
      .set({ name: 'Priya', phone: '9876543210', guest: false, updatedAt: new Date() })
    await db.doc('bookings/b1').set({ customerId: 'c1', status: 'done', date: '2026-11-15', start: '10:00' })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('customer list rules', () => {
  it('AC-1: only the owner can list the customers and the Done bookings behind visit counts', async () => {
    await h.expect((db) => db.collection('customers').get(), ONLY_OWNER)
    await h.expect((db) => db.collection('bookings').where('status', '==', 'done').get(), ONLY_OWNER)
  })
})
