// FND-006 V-1: until a story opens access, the Firestore rules deny every read and write.
// Uses the FND-007 harness: all five identities, one line per operation.
// Runs inside the emulators: npm run test:rules
import { afterAll, beforeAll, describe, it } from 'vitest'
import { IDENTITIES, rulesHarness, type Harness, type Identity, type Outcome } from './harness'

let h: Harness
const DENIED = Object.fromEntries(IDENTITIES.map((who) => [who, 'denied'])) as Record<Identity, Outcome>

beforeAll(async () => {
  h = await rulesHarness('parlour-rules')
})

afterAll(async () => {
  await h.cleanup()
})

describe('default rules', () => {
  it('V-1: default rules deny every read and write', async () => {
    for (const p of ['settings/parlour', 'services/s1', 'bookings/b1', 'users/someone']) {
      await h.expect((db) => db.doc(p).get(), DENIED)
      await h.expect((db) => db.doc(p).set({ x: 1 }), DENIED)
    }
  })
})
