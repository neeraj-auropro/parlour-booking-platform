// FND-006 AC-1: `npm run seed` fills the emulators with sample services, hours and an owner.
// Runs inside the emulators: npm run test:rules
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
// The rules-testing library hands out the compat Firestore API.
type Db = ReturnType<RulesTestContext['firestore']>
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const PROJECT = 'demo-parlour-seed'
const OWNER = { email: 'owner-test@parlour.test', password: 'owner-test-only-123' }
let env: RulesTestEnvironment

function seed() {
  const r = spawnSync(process.execPath, ['scripts/seed.mjs'], {
    cwd: WEB,
    encoding: 'utf8',
    env: {
      ...process.env,
      VITE_FIREBASE_PROJECT_ID: PROJECT,
      SEED_OWNER_EMAIL: OWNER.email,
      SEED_OWNER_PASSWORD: OWNER.password,
    },
  })
  expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0)
}

async function counts(db: Db) {
  const n = async (c: string) => (await db.collection(c).get()).size
  return { services: await n('services'), categories: await n('categories'), packages: await n('packages') }
}

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: PROJECT })
  await env.clearFirestore()
})

afterAll(async () => {
  await env.cleanup()
})

describe('seed script', () => {
  it('AC-1: npm run seed fills the emulators with sample services, hours and an owner account', async () => {
    seed()
    let first = { services: 0, categories: 0, packages: 0 }
    let ownerUid = ''
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      first = await counts(db)
      const settings = (await db.doc('settings/parlour').get()).data()
      expect(settings?.name).toBeTruthy()
      expect(Object.keys((settings?.hours ?? {}) as object)).toHaveLength(7)
      expect(settings?.rules).toMatchObject({ capacity: 1 })
    })
    expect(first.services).toBeGreaterThanOrEqual(5)
    expect(first.categories).toBeGreaterThanOrEqual(3)

    const host = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'
    const res = await fetch(
      `http://${host}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...OWNER, returnSecureToken: true }),
      },
    )
    expect(res.ok, 'owner can sign in to the Auth emulator').toBe(true)
    ownerUid = ((await res.json()) as { localId: string }).localId
    await env.withSecurityRulesDisabled(async (ctx) => {
      expect((await ctx.firestore().doc(`users/${ownerUid}`).get()).data()?.role).toBe('owner')
    })

    seed() // idempotent
    await env.withSecurityRulesDisabled(async (ctx) => {
      expect(await counts(ctx.firestore())).toEqual(first)
    })
  })
})
