// ACC-002 AC-2: "sign out everywhere" moves users/{uid}.sessionsValidAfter; any owner session that
// signed in before it stops being the owner in the rules. Runs inside the emulators.
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { serverTimestamp, Timestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Harness } from './harness'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const RULES = readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8')
const now = () => Math.floor(Date.now() / 1000)

let h: Harness
let env: RulesTestEnvironment

beforeAll(async () => {
  h = await rulesHarness('acc002-sessions')
  env = await initializeTestEnvironment({ projectId: 'demo-acc002-cutoff', firestore: { rules: RULES } })
})

afterAll(async () => {
  await h.cleanup()
  await env.cleanup()
})

describe('session cut-off rules', () => {
  it('only the owner may move her own session cut-off, only to server time; role stays unwritable', async () => {
    await h.expect((db) => db.doc(`users/${UID.owner}`).update({ sessionsValidAfter: serverTimestamp() }), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
    await h.denied('owner', (db) => db.doc(`users/${UID.owner}`).update({ sessionsValidAfter: new Date(0) }))
    await h.denied('owner', (db) => db.doc(`users/${UID.owner}`).update({ role: 'admin' }))
    await h.denied('owner', (db) =>
      db.doc(`users/${UID.owner}`).update({ sessionsValidAfter: serverTimestamp(), role: 'owner2' }),
    )
  })

  it('AC-2: after sign out everywhere, owner sessions that signed in earlier are refused; a fresh sign-in works', async () => {
    const cutoff = now()
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await db
        .doc('users/owner')
        .set({ role: 'owner', sessionsValidAfter: Timestamp.fromMillis(cutoff * 1000) })
      // A well-formed service (SET-002 validates services against the slot step and category).
      await db.doc('settings/parlour').set({ rules: { slotStepMinutes: 15 } })
      await db.doc('categories/threading').set({ name: 'Threading', order: 1 })
      await db
        .doc('services/s1')
        .set({ name: 'Threading', categoryId: 'threading', price: 60, minutes: 15, order: 1, visible: true })
    })
    const oldPhone = env.authenticatedContext('owner', { auth_time: cutoff - 3600 }).firestore()
    const freshSignIn = env.authenticatedContext('owner', { auth_time: cutoff + 5 }).firestore()
    const { assertFails, assertSucceeds } = await import('@firebase/rules-unit-testing')
    await assertFails(oldPhone.doc('services/s1').update({ price: 1 }))
    await assertFails(oldPhone.collection('customers').get())
    await assertFails(oldPhone.doc('users/owner').update({ sessionsValidAfter: serverTimestamp() }))
    await assertSucceeds(freshSignIn.collection('customers').get())
    await assertSucceeds(freshSignIn.doc('services/s1').update({ price: 2 }))
  })

  it('AC-2: auth_time is whole seconds - a sign-in in the same second as the cut-off is refused, the next second works', async () => {
    const cutoff = now()
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx
        .firestore()
        .doc('users/owner')
        .set({ role: 'owner', sessionsValidAfter: Timestamp.fromMillis(cutoff * 1000) })
    })
    const { assertFails, assertSucceeds } = await import('@firebase/rules-unit-testing')
    const at = (t: number) => env.authenticatedContext('owner', { auth_time: t }).firestore()
    await assertFails(at(cutoff).collection('customers').get())
    await assertSucceeds(
      at(cutoff + 1)
        .collection('customers')
        .get(),
    )
  })
})
