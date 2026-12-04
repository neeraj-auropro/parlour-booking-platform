// FND-006 V-1: until a story opens access, the Firestore rules deny every read and write.
// Runs inside the emulators: npm run test:rules
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  assertFails,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { afterAll, beforeAll, describe, it } from 'vitest'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-parlour-rules',
    firestore: { rules: readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8') },
  })
})

afterAll(async () => {
  await env.cleanup()
})

describe('default rules', () => {
  it('V-1: default rules deny every read and write', async () => {
    const who = [
      env.unauthenticatedContext(),
      env.authenticatedContext('someone'),
      env.authenticatedContext('owner-uid'),
    ]
    for (const ctx of who) {
      const db = ctx.firestore()
      for (const p of ['settings/parlour', 'services/s1', 'bookings/b1', 'users/someone']) {
        await assertFails(db.doc(p).get())
        await assertFails(db.doc(p).set({ x: 1 }))
      }
    }
  })
})
