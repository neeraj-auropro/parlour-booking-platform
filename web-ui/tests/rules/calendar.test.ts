// ADM-002: the owner's week calendar listens to a week of bookings (date from Monday to Sunday). Rules only — runs inside
// the emulators: npm run test:rules
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, UID, type Db, type Harness } from './harness'

let h: Harness
const FROM = '2026-12-28'
const TO = '2027-01-03'

/** The screen's live query: resolves with the ids of the first snapshot, rejects if the listener is refused. */
function listen(db: Db): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const stop = db
      .collection('bookings')
      .where('date', '>=', FROM)
      .where('date', '<=', TO)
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
  h = await rulesHarness('adm002-calendar')
  await h.seed(async (db) => {
    await db
      .doc('bookings/a')
      .set({ customerId: UID.customer, status: 'confirmed', date: '2026-12-28', start: '11:00' })
    await db
      .doc('bookings/b')
      .set({ customerId: UID.guest, status: 'requested', date: '2027-01-03', start: '15:30' })
    await db
      .doc('bookings/c')
      .set({ customerId: UID.customer, status: 'confirmed', date: '2027-01-04', start: '10:00' })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('week calendar (ADM-002)', () => {
  it("AC-1: only the owner can watch a week of bookings (everyone's); customers and guests cannot", async () => {
    await h.expect((db) => listen(db), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
    await h.allowed('owner', async (db) => {
      expect(await listen(db)).toEqual(['a', 'b'])
    })
  })
})
