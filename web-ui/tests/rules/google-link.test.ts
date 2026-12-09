// ACC-004 AC-2 (C-012, option 1): signing in with Google on the same phone upgrades the anonymous
// guest session — same uid — so her guest bookings stay hers. Nobody gets bookings by phone number.
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { serverTimestamp } from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
let env: RulesTestEnvironment

const google = (uid: string) =>
  env
    .authenticatedContext(uid, { firebase: { sign_in_provider: 'google.com' }, email_verified: true })
    .firestore()

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-acc004-link',
    firestore: { rules: readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8') },
  })
})
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await db.doc('customers/guest-1').set({ name: 'Priya', phone: '9876543210', guest: true })
    await db.doc('bookings/b1').set({ customerId: 'guest-1', phone: '9876543210', status: 'requested' })
  })
})
afterAll(async () => {
  await env.cleanup()
})

describe('guest session upgraded to Google', () => {
  it('AC-2: after signing in with Google on the same phone (same uid) her earlier guest bookings are hers to read', async () => {
    await assertSucceeds(google('guest-1').doc('bookings/b1').get())
  })

  it('AC-2: confirming her number saves her details as an account (guest: false), not as a guest', async () => {
    const db = google('guest-1')
    const details = { name: 'Priya', phone: '9876543210', updatedAt: serverTimestamp() }
    await assertSucceeds(db.doc('customers/guest-1').set({ ...details, guest: false }, { merge: true }))
    await assertFails(db.doc('customers/guest-1').set({ ...details, guest: true }, { merge: true }))
  })

  it('AC-2: another Google account never gets those bookings or details, even knowing the phone number', async () => {
    const other = google('someone-else')
    await assertFails(other.doc('bookings/b1').get())
    await assertFails(other.collection('bookings').where('phone', '==', '9876543210').get())
    await assertFails(other.doc('customers/guest-1').get())
  })
})
