// NTF-002: marking a bell item read. Rules only — runs inside the emulators: npm run test:rules
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Harness } from './harness'

let h: Harness
const ONLY = (who: 'customer' | 'owner') =>
  ({
    signedOut: 'denied',
    guest: 'denied',
    otherGuest: 'denied',
    customer: who === 'customer' ? 'allowed' : 'denied',
    otherCustomer: 'denied',
    owner: who === 'owner' ? 'allowed' : 'denied',
  }) as const
const NOBODY = {
  signedOut: 'denied',
  guest: 'denied',
  otherGuest: 'denied',
  customer: 'denied',
  otherCustomer: 'denied',
  owner: 'denied',
} as const

const item = (bookingId: string, kind: string, read = false) => ({
  bookingId,
  kind,
  date: '2026-12-26',
  start: '16:30',
  at: new Date(),
  read,
})
const HERS = `notifications/${UID.customer}/items/b1_confirmed`
const OWNERS = 'notifications/owner/items/b1_requested'

beforeAll(async () => {
  h = await rulesHarness('ntf002-read')
  await h.seed(async (db) => {
    await db.doc(HERS).set(item('b1', 'confirmed'))
    await db.doc(OWNERS).set(item('b1', 'requested'))
    await db.doc(`notifications/${UID.customer}/items/b2_done`).set(item('b2', 'done', true))
  })
})
afterAll(async () => {
  await h.cleanup()
})

describe('NTF-002 mark read', () => {
  it('AC-1: only the bell’s person marks an item read — the customer hers, the owner the owner’s', async () => {
    await h.expect((db) => db.doc(HERS).update({ read: true }), ONLY('customer'))
    await h.expect((db) => db.doc(OWNERS).update({ read: true }), ONLY('owner'))
  })

  it('AC-1: marking read changes only `read`, and only to true', async () => {
    await h.expect((db) => db.doc(HERS).update({ read: true, kind: 'declined' }), NOBODY)
    await h.expect((db) => db.doc(HERS).update({ read: true, at: new Date(0) }), NOBODY)
    await h.expect((db) => db.doc(HERS).update({ read: 'yes' }), NOBODY)
    // Once read it is not made unread again by her (a new booking change refreshes it — NTF-001).
    await h.expect(
      (db) => db.doc(`notifications/${UID.customer}/items/b2_done`).update({ read: false }),
      NOBODY,
    )
    // Nor replaced wholesale.
    await h.expect((db) => db.doc(HERS).set({ ...item('b1', 'confirmed'), read: true }), NOBODY)
  })
})
