// Security rules test harness (FND-007). Every data story proves its rules for the same
// identities (specs/architecture.md, principle 1) in one line each:
//
//   const h = await rulesHarness('bookings')
//   await h.seed((db) => db.doc('bookings/b1').set({ customerId: UID.customer }))
//   await h.expect((db) => db.doc('bookings/b1').get(), {
//     signedOut: 'denied', guest: 'denied', otherGuest: 'denied',
//     customer: 'allowed', otherCustomer: 'denied', owner: 'allowed',
//   })
//
// Before EACH identity the data is reset to exactly what was seeded, so a write allowed for one
// identity never changes what the next identity is checked against (create vs update vs delete).
// Run inside the emulators: npm run test:rules
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'

export const IDENTITIES = ['signedOut', 'guest', 'otherGuest', 'customer', 'otherCustomer', 'owner'] as const
export type Identity = (typeof IDENTITIES)[number]
export type Outcome = 'allowed' | 'denied'
/** The compat Firestore instance the rules-testing library hands out. */
export type Db = ReturnType<RulesTestContext['firestore']>
export type Operation = (db: Db) => Promise<unknown>
type Seed = (db: Db) => Promise<unknown>

/** The uid each signed-in identity uses, for seeding documents they own. */
export const UID = {
  guest: 'guest',
  otherGuest: 'other-guest',
  customer: 'customer',
  otherCustomer: 'other-customer',
  owner: 'owner',
} as const

/** host:port of the emulators, as `firebase emulators:exec` sets them (moved per worktree: scripts/ports.mjs). */
export const FIRESTORE_HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
export const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

export interface Harness {
  /** Add test data (rules off). It is written now and re-written before every identity's check. */
  seed: (write: Seed) => Promise<void>
  /** Run `op` once per identity on freshly reset data; fails listing every identity that differs. */
  expect: (op: Operation, outcomes: Record<Identity, Outcome>) => Promise<void>
  allowed: (who: Identity, op: Operation) => Promise<void>
  denied: (who: Identity, op: Operation) => Promise<void>
  db: (who: Identity) => Db
  /** Forget all seeds and clear the data (keeps the owner record). Use between tests. */
  reset: () => Promise<void>
  cleanup: () => Promise<void>
}

// Guests sign in anonymously (D-008); customers with Google; the owner with email + password and the
// `users/owner` role record. Verified emails, as real Google and owner tokens have.
function context(env: RulesTestEnvironment, who: Identity): RulesTestContext {
  const verified = (email: string, provider: 'google.com' | 'password') => ({
    email,
    email_verified: true,
    firebase: { sign_in_provider: provider },
  })
  switch (who) {
    case 'signedOut':
      return env.unauthenticatedContext()
    case 'guest':
      return env.authenticatedContext(UID.guest, { firebase: { sign_in_provider: 'anonymous' } })
    case 'otherGuest':
      return env.authenticatedContext(UID.otherGuest, { firebase: { sign_in_provider: 'anonymous' } })
    case 'customer':
      return env.authenticatedContext(UID.customer, verified('customer@parlour.test', 'google.com'))
    case 'otherCustomer':
      return env.authenticatedContext(UID.otherCustomer, verified('other@parlour.test', 'google.com'))
    case 'owner':
      return env.authenticatedContext(UID.owner, verified('owner@parlour.test', 'password'))
  }
}

// Same test as the library's assertFails: a permission error from the emulator.
function isPermissionDenied(e: unknown): boolean {
  const err = e as { code?: unknown; message?: unknown }
  const text = `${String(err.code)} ${String(err.message)}`.toLowerCase()
  return (
    text.includes('permission-denied') || text.includes('permission_denied') || text.includes('unauthorized')
  )
}

/** 'allowed' or 'denied'; any other error (bad path, emulator down) is rethrown, never hidden. */
async function outcomeOf(op: Promise<unknown>): Promise<Outcome> {
  try {
    await assertSucceeds(op)
    return 'allowed'
  } catch (e) {
    if (isPermissionDenied(e)) return 'denied'
    throw e
  }
}

/**
 * A harness on its own `demo-` project (so test files never share data), using the repository's
 * `firestore.rules` unless `rules` text is given. The owner is recognised the way rules will
 * recognise it: `users/owner` holds `role: 'owner'`.
 */
export async function rulesHarness(name: string, options: { rules?: string } = {}): Promise<Harness> {
  const rules = options.rules ?? readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8')
  const env = await initializeTestEnvironment({ projectId: `demo-${name}`, firestore: { rules } })
  const seeds: Seed[] = []

  async function restore() {
    await env.clearFirestore()
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await db.doc(`users/${UID.owner}`).set({ role: 'owner', email: 'owner@parlour.test' })
      for (const s of seeds) await s(db)
    })
  }
  await restore()
  const db = (who: Identity) => context(env, who).firestore()

  return {
    db,
    async seed(write) {
      seeds.push(write)
      await env.withSecurityRulesDisabled(async (ctx) => {
        await write(ctx.firestore())
      })
    },
    async expect(op, outcomes) {
      const wrong: string[] = []
      for (const who of IDENTITIES) {
        await restore()
        const got = await outcomeOf(op(db(who)))
        if (got !== outcomes[who]) wrong.push(`${who}: expected ${outcomes[who]}, was ${got}`)
      }
      await restore()
      if (wrong.length) throw new Error(`Rules do not match the expected access:\n  ${wrong.join('\n  ')}`)
    },
    async allowed(who, op) {
      await assertSucceeds(op(db(who)))
    },
    async denied(who, op) {
      await assertFails(op(db(who)))
    },
    async reset() {
      seeds.length = 0
      await restore()
    },
    cleanup: () => env.cleanup(),
  }
}
