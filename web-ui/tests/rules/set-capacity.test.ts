// BKG-014: customers at the same time. Rules only — runs inside the emulators: npm run test:rules
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, UID, type Harness } from './harness'

let h: Harness
const ONLY_OWNER = {
  signedOut: 'denied',
  guest: 'denied',
  otherGuest: 'denied',
  customer: 'denied',
  otherCustomer: 'denied',
  owner: 'allowed',
} as const

beforeAll(async () => {
  h = await rulesHarness('bkg014-capacity')
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({ rules: { windowDays: 14 }, capacity: 1 })
    await db.doc('bookings/b1').set({ customerId: UID.customer, status: 'requested', date: '2026-12-16' })
    await db.doc('slots/2026-12-16').set({ holds: { b1: { start: '16:00', minutes: 60 } } })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('set capacity rules', () => {
  it('AC-2: with capacity 2, one booking at 16:00 leaves room for one more customer', async () => {
    await h.expect((db) => db.doc('settings/parlour').set({ capacity: 2 }, { merge: true }), ONLY_OWNER)
    // Everyone reads it (the time picker needs it).
    await h.allowed('signedOut', (db) => db.doc('settings/parlour').get())
    // A whole number from 1 to 20 only.
    for (const bad of [0, 21, 1.5, '2'])
      await h.denied('owner', (db) => db.doc('settings/parlour').set({ capacity: bad }, { merge: true }))
  })

  it('V-1: changing capacity writes only the capacity; bookings and holds stay as they were', async () => {
    await h.allowed('owner', (db) => db.doc('settings/parlour').set({ capacity: 1 }, { merge: true }))
    await h.allowed('owner', async (db) => {
      expect((await db.doc('bookings/b1').get()).get('status')).toBe('requested')
      expect((await db.doc('slots/2026-12-16').get()).get('holds')).toEqual({
        b1: { start: '16:00', minutes: 60 },
      })
    })
  })

  it('a broken stored capacity never blocks saving other settings', async () => {
    await h.seed((db) => db.doc('settings/parlour').set({ capacity: 0 }, { merge: true }))
    try {
      await h.allowed('owner', (db) =>
        db.doc('settings/parlour').set({ rules: { windowDays: 20 } }, { merge: true }),
      )
      await h.allowed('owner', (db) => db.doc('settings/parlour').set({ capacity: 0 }, { merge: true }))
      await h.denied('owner', (db) => db.doc('settings/parlour').set({ capacity: -1 }, { merge: true }))
    } finally {
      await h.seed((db) => db.doc('settings/parlour').set({ capacity: 1 }, { merge: true }))
    }
  })
})
