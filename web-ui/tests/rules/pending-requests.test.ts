// BKG-006: the owner's live list of requests. Rules only — runs inside the emulators: npm run test:rules
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, UID, type Harness } from './harness'

let h: Harness

beforeAll(async () => {
  h = await rulesHarness('bkg006-requests')
  await h.seed(async (db) => {
    await db.doc('customers/c1').set({ name: 'Sneha', phone: '9876543210', guest: true })
    await db.doc('bookings/r1').set({ customerId: UID.customer, status: 'requested', date: '2026-12-16' })
    await db
      .doc('bookings/r2')
      .set({ customerId: UID.otherCustomer, status: 'requested', date: '2026-12-16' })
    await db.doc('bookings/c1').set({ customerId: UID.customer, status: 'confirmed', date: '2026-12-16' })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('pending requests rules', () => {
  it("AC-1: each request shows the customer's name, services, date, time and how long until it expires, oldest first", async () => {
    // The owner's query for every waiting request, and the customer names it needs.
    await h.allowed('owner', async (db) => {
      const snap = await db.collection('bookings').where('status', '==', 'requested').get()
      expect(snap.docs.map((d) => d.id).sort()).toEqual(['r1', 'r2'])
    })
    await h.allowed('owner', (db) => db.doc('customers/c1').get())
    // No customer (or visitor) can run it: everyone else's requests stay private (ACC-007).
    for (const who of ['signedOut', 'guest', 'customer', 'otherCustomer'] as const)
      await h.denied(who, (db) => db.collection('bookings').where('status', '==', 'requested').get())
    await h.denied('customer', (db) => db.doc('customers/c1').get())
  })
})
