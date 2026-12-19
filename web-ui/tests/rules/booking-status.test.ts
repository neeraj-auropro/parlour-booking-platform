// CX-009: her status page listens to her booking and reads the parlour's name and number.
// Rules only — runs inside the emulators: npm run test:rules
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Db, type Harness } from './harness'

let h: Harness

/** Resolves on the first snapshot, rejects if the listener is refused — what the page does (`onSnapshot`). */
function listen(db: Db, path: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const stop = db.doc(path).onSnapshot(
      (snap) => {
        stop()
        resolve(snap)
      },
      (e: Error) => {
        reject(e)
      },
    )
  })
}

beforeAll(async () => {
  h = await rulesHarness('cx009-booking-status')
  await h.seed(async (db) => {
    await db.doc('bookings/c1').set({ customerId: UID.customer, status: 'requested', date: '2026-12-20' })
    await db.doc('bookings/g1').set({ customerId: UID.guest, status: 'confirmed', date: '2026-12-20' })
    await db.doc('settings/parlour').set({ name: 'Parlour', whatsapp: '+91 90000 00000', rules: {} })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('booking status page (CX-009)', () => {
  it("AC-1: only she and the owner can watch her booking live; everyone can read the parlour's name and number", async () => {
    await h.expect((db) => listen(db, 'bookings/c1'), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'allowed',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
    await h.expect((db) => listen(db, 'bookings/g1'), {
      signedOut: 'denied',
      guest: 'allowed',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
    await h.expect((db) => listen(db, 'settings/parlour'), {
      signedOut: 'allowed',
      guest: 'allowed',
      otherGuest: 'allowed',
      customer: 'allowed',
      otherCustomer: 'allowed',
      owner: 'allowed',
    })
  })
})
