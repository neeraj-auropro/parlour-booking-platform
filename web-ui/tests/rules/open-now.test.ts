// CX-003: the home page reads the blocks list signed out (one REST call) for the open-now badge.
// Everyone may read and list blocks; only the owner may add or remove them (SET-008).
// Runs inside the emulators: npm run test:rules
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, type Harness, type Identity, type Outcome } from './harness'

const EVERYONE: Record<Identity, Outcome> = {
  signedOut: 'allowed',
  guest: 'allowed',
  otherGuest: 'allowed',
  customer: 'allowed',
  otherCustomer: 'allowed',
  owner: 'allowed',
}
const ONLY_OWNER: Record<Identity, Outcome> = {
  signedOut: 'denied',
  guest: 'denied',
  otherGuest: 'denied',
  customer: 'denied',
  otherCustomer: 'denied',
  owner: 'allowed',
}
const HOLIDAY = { from: '2026-12-25', to: '2026-12-25', start: null, end: null, reason: 'Christmas' }

let h: Harness

beforeAll(async () => {
  h = await rulesHarness('cx003-open-now')
  await h.seed((db) => db.doc('blocks/b1').set(HOLIDAY))
})

afterAll(async () => {
  await h.cleanup()
})

describe('open now badge rules', () => {
  it('AC-1: everyone can list the blocked dates; only the owner can add or remove one', async () => {
    await h.expect((db) => db.collection('blocks').get(), EVERYONE)
    await h.expect((db) => db.doc('blocks/b1').get(), EVERYONE)
    await h.expect(
      (db) => db.doc('blocks/b2').set({ ...HOLIDAY, from: '2026-12-31', to: '2026-12-31' }),
      ONLY_OWNER,
    )
    await h.expect((db) => db.doc('blocks/b1').delete(), ONLY_OWNER)
  })
})
