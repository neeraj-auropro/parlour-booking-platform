// ACC-007: a customer (Google or guest) reads only her own bookings; availability is public and holds
// busy counts only. Rules only — runs inside the emulators: npm run test:rules
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as sample from '../../scripts/sample-data.mjs'
import { rulesHarness, UID, type Harness, type Identity, type Outcome } from './harness'

let h: Harness
const all = (o: Outcome) =>
  Object.fromEntries(
    ['signedOut', 'guest', 'otherGuest', 'customer', 'otherCustomer', 'owner'].map((k) => [k, o]),
  ) as Record<Identity, Outcome>

beforeAll(async () => {
  h = await rulesHarness('acc007-own-bookings')
  await h.seed(async (db) => {
    await db.doc('bookings/c1').set({ customerId: UID.customer, phone: '9876543210', status: 'requested' })
    await db.doc('bookings/g1').set({ customerId: UID.guest, phone: '9123456780', status: 'requested' })
    await db
      .doc('bookings/o1')
      .set({ customerId: UID.otherCustomer, phone: '9988776655', status: 'confirmed' })
    await db.doc('slots/2026-12-20').set({ holds: { c1: { start: '10:00', minutes: 30 } } })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('own bookings only', () => {
  it('AC-1: a customer reading bookings gets only her own (customer, guest; owner gets all)', async () => {
    await h.allowed('customer', async (db) => {
      const snap = await db.collection('bookings').where('customerId', '==', UID.customer).get()
      expect(snap.docs.map((d) => d.id)).toEqual(['c1'])
    })
    await h.allowed('guest', async (db) => {
      const snap = await db.collection('bookings').where('customerId', '==', UID.guest).get()
      expect(snap.docs.map((d) => d.id)).toEqual(['g1'])
    })
    await h.allowed('owner', async (db) => {
      const snap = await db.collection('bookings').get()
      expect(snap.size).toBe(3)
    })
  })

  it('V-1: a bookings query without her customer filter is refused, not answered with an empty list', async () => {
    for (const who of ['customer', 'guest', 'otherCustomer'] as const) {
      await h.denied(who, (db) => db.collection('bookings').get())
      await h.denied(who, (db) => db.collection('bookings').where('status', '==', 'requested').get())
      await h.denied(who, (db) => db.collection('bookings').where('phone', '==', '9876543210').get())
    }
    await h.denied('otherCustomer', (db) =>
      db.collection('bookings').where('customerId', '==', UID.customer).get(),
    )
    await h.denied('otherGuest', (db) => db.collection('bookings').where('customerId', '==', UID.guest).get())
    await h.denied('signedOut', (db) =>
      db.collection('bookings').where('customerId', '==', UID.customer).get(),
    )
  })

  it('AC-2: anyone can read slot availability, which holds busy times only', async () => {
    await h.expect((db) => db.doc('slots/2026-12-20').get(), all('allowed'))
    await h.expect((db) => db.collection('slots').get(), all('allowed'))
    await h.allowed('signedOut', async (db) => {
      const snap = await db.doc('slots/2026-12-20').get()
      expect(snap.data()).toEqual({ holds: { c1: { start: '10:00', minutes: 30 } } })
    })
  })

  it('V-2: availability holds no personal fields, and no client can write to it', async () => {
    await h.expect(
      (db) => db.doc('slots/2026-12-21').set({ holds: { x: { start: '10:00', minutes: 30 } } }),
      all('denied'),
    )
    await h.expect(
      (db) =>
        db
          .doc('slots/2026-12-20')
          .set({ holds: { c1: { start: '10:00', minutes: 30 } }, name: 'Priya', phone: '9876543210' }),
      all('denied'),
    )
    for (const day of sample.slots) {
      expect(Object.keys(day).sort()).toEqual(['holds', 'id'])
      for (const hold of Object.values(day.holds))
        expect(Object.keys(hold).sort()).toEqual(['minutes', 'start'])
    }
  })
})
