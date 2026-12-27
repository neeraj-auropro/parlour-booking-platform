// CX-010: My bookings listens to her own bookings (where customerId == her uid). Rules only — runs inside the
// emulators: npm run test:rules
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, UID, type Db, type Harness } from './harness'

let h: Harness

/** The page's live query: resolves with the ids of the first snapshot, rejects if the listener is refused. */
function listen(db: Db, uid: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const stop = db
      .collection('bookings')
      .where('customerId', '==', uid)
      .onSnapshot(
        (snap) => {
          stop()
          resolve(snap.docs.map((d) => d.id).sort())
        },
        (e: Error) => {
          reject(e)
        },
      )
  })
}

beforeAll(async () => {
  h = await rulesHarness('cx010-booking-history')
  await h.seed(async (db) => {
    await db.doc('bookings/c1').set({ customerId: UID.customer, status: 'confirmed', date: '2026-12-20' })
    await db.doc('bookings/c2').set({ customerId: UID.customer, status: 'done', date: '2026-11-02' })
    await db.doc('bookings/g1').set({ customerId: UID.guest, status: 'requested', date: '2026-12-21' })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('booking history (CX-010)', () => {
  it("AC-1: she can watch her own bookings list, and nobody else's", async () => {
    await h.expect((db) => listen(db, UID.customer), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'allowed',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
    await h.expect((db) => listen(db, UID.guest), {
      signedOut: 'denied',
      guest: 'allowed',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
    // What she gets is exactly her own, upcoming and past.
    await h.allowed('customer', async (db) => {
      expect(await listen(db, UID.customer)).toEqual(['c1', 'c2'])
    })
  })
})
