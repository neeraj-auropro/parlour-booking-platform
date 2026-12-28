// FND-006 V-1: until a story opens access, the Firestore rules deny every read and write.
// Uses the FND-007 harness: every identity, one line per operation.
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
    // Collections no story has opened yet. users (ACC-001), customers and bookings (ACC-003) and the
    // parlour data (ACC-006) have their own rules tests now; reviews too (CX-012, leave-review.test.ts), and
    // customerNotes (ADM-004, owner only: customer-history.test.ts).
    for (const p of ['notifications/u1', 'notes/anything', 'settings/private']) {
      await h.expect((db) => db.doc(p).get(), DENIED)
      await h.expect((db) => db.doc(p).set({ x: 1 }), DENIED)
    }
  })
})
