// ACC-003 V-1: a guest can later see only her own bookings, never another guest's, even if she guesses
// the ID. (Bookings are created in BKG-003; these read rules come first.) npm run test:rules
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Harness } from './harness'

let h: Harness

beforeAll(async () => {
  h = await rulesHarness('acc003-bookings')
  await h.seed(async (db) => {
    await db.doc('bookings/b-guest').set({ customerId: UID.guest, phone: '9876543210', status: 'Requested' })
    await db
      .doc('bookings/b-other')
      .set({ customerId: UID.otherGuest, phone: '9123456780', status: 'Requested' })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('bookings read rules', () => {
  it('V-1: a guest can read only her own bookings, never another guest’s, even with a guessed ID', async () => {
    await h.expect((db) => db.doc('bookings/b-guest').get(), {
      signedOut: 'denied',
      guest: 'allowed',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
    await h.expect((db) => db.doc('bookings/b-other').get(), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'allowed',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
  })

  it('V-1: no one writes bookings yet (BKG-003 opens creation)', async () => {
    await h.expect((db) => db.doc('bookings/new').set({ customerId: UID.guest }), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'denied',
    })
  })
})
