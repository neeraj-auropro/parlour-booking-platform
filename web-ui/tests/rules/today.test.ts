// ADM-001: the owner's Today screen listens to the day's bookings (where date == today). Rules only — runs inside
// the emulators: npm run test:rules
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, UID, type Db, type Harness } from './harness'

let h: Harness
const DAY = '2026-12-27'

/** The screen's live query: resolves with the ids of the first snapshot, rejects if the listener is refused. */
function listen(db: Db): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const stop = db
      .collection('bookings')
      .where('date', '==', DAY)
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
  h = await rulesHarness('adm001-today')
  await h.seed(async (db) => {
    await db
      .doc('bookings/a')
      .set({ customerId: UID.customer, status: 'confirmed', date: DAY, start: '11:00' })
    await db.doc('bookings/b').set({ customerId: UID.guest, status: 'requested', date: DAY, start: '15:30' })
    await db
      .doc('bookings/c')
      .set({ customerId: UID.customer, status: 'confirmed', date: '2026-12-28', start: '10:00' })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe("today's appointments (ADM-001)", () => {
  it("AC-1: only the owner can watch the day's bookings (everyone's); customers and guests cannot", async () => {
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
