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
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// The rules-testing library hands out the compat Firestore API.
type Db = ReturnType<RulesTestContext['firestore']>

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
// Same project the emulators run (`--project demo-parlour`), so Auth sign-in checks hit it too.
const PROJECT = 'demo-parlour'
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'
let env: RulesTestEnvironment

function seed(email: string, password: string) {
  const r = spawnSync(process.execPath, ['scripts/seed.mjs'], {
    cwd: WEB,
    encoding: 'utf8',
    env: {
      ...process.env,
      VITE_FIREBASE_PROJECT_ID: PROJECT,
      SEED_OWNER_EMAIL: email,
      SEED_OWNER_PASSWORD: password,
    },
  })
  expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0)
}

async function signIn(email: string, password: string) {
  const res = await fetch(
    `http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  )
  return { ok: res.ok, uid: res.ok ? ((await res.json()) as { localId: string }).localId : '' }
}

async function snapshot(db: Db) {
  const ids = async (c: string) => (await db.collection(c).get()).docs.map((d) => d.id).sort()
  const owners = (await db.collection('users').where('role', '==', 'owner').get()).docs.map((d) => d.id)
  return {
    services: await ids('services'),
    categories: await ids('categories'),
    packages: await ids('packages'),
    owners,
  }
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
    seed('owner-test@parlour.test', 'owner-test-only-123')
    let first: Awaited<ReturnType<typeof snapshot>> = {
      services: [],
      categories: [],
      packages: [],
      owners: [],
    }
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      first = await snapshot(db)
      const settings = (await db.doc('settings/parlour').get()).data()
      expect(settings?.name).toBeTruthy()
      expect(Object.keys((settings?.hours ?? {}) as object)).toHaveLength(7)
      expect(settings?.capacity).toBe(1) // top-level, as in specs/architecture.md
      expect(settings?.rules).toMatchObject({ windowDays: 14, requestExpiryHours: 4 })
    })
    expect(first.services.length).toBeGreaterThanOrEqual(5)
    expect(first.categories.length).toBeGreaterThanOrEqual(3)

    const owner = await signIn('owner-test@parlour.test', 'owner-test-only-123')
    expect(owner.ok, 'owner can sign in to the Auth emulator').toBe(true)
    expect(first.owners).toEqual([owner.uid])

    // A leftover sample document is removed and nothing is duplicated on a second run.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc('services/retired-service').set({ name: 'Old' })
    })
    seed('owner-test@parlour.test', 'owner-test-only-123')
    await env.withSecurityRulesDisabled(async (ctx) => {
      const again = await snapshot(ctx.firestore())
      expect({ ...again, owners: again.owners.length }).toEqual({ ...first, owners: 1 })
    })
  })

  it('AC-1: changing the owner email or password in .env leaves exactly one owner who can sign in', async () => {
    seed('first-owner@parlour.test', 'first-password-123')
    seed('second-owner@parlour.test', 'second-password-456')
    expect((await signIn('first-owner@parlour.test', 'first-password-123')).ok).toBe(false)
    const owner = await signIn('second-owner@parlour.test', 'second-password-456')
    expect(owner.ok).toBe(true)
    await env.withSecurityRulesDisabled(async (ctx) => {
      expect((await snapshot(ctx.firestore())).owners).toEqual([owner.uid])
    })
  })
})
