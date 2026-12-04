// Security rules test harness (FND-007). Every data story proves its rules for the same five
// identities (specs/architecture.md, principle 1) in one line each:
//
//   const h = await rulesHarness('bookings')
//   await h.seed((db) => db.doc('bookings/b1').set({ customerId: 'customer' }))
//   await h.expect((db) => db.doc('bookings/b1').get(), {
//     signedOut: 'denied', guest: 'denied', customer: 'allowed', otherCustomer: 'denied', owner: 'allowed',
//   })
//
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

export const IDENTITIES = ['signedOut', 'guest', 'customer', 'otherCustomer', 'owner'] as const
export type Identity = (typeof IDENTITIES)[number]
export type Outcome = 'allowed' | 'denied'
/** The compat Firestore instance the rules-testing library hands out. */
export type Db = ReturnType<RulesTestContext['firestore']>
export type Operation = (db: Db) => Promise<unknown>

/** The uid each signed-in identity uses, for seeding documents they own. */
export const UID = {
  guest: 'guest',
  customer: 'customer',
  otherCustomer: 'other-customer',
  owner: 'owner',
} as const

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

export interface Harness {
  /** Write test data with rules switched off. */
  seed: (write: (db: Db) => Promise<unknown>) => Promise<void>
  /** Run `op` once per identity; fails listing every identity whose outcome differs. */
  expect: (op: Operation, outcomes: Record<Identity, Outcome>) => Promise<void>
  allowed: (who: Identity, op: Operation) => Promise<void>
  denied: (who: Identity, op: Operation) => Promise<void>
  db: (who: Identity) => Db
  cleanup: () => Promise<void>
}

function context(env: RulesTestEnvironment, who: Identity): RulesTestContext {
  switch (who) {
    case 'signedOut':
      return env.unauthenticatedContext()
    case 'guest':
      return env.authenticatedContext(UID.guest, { firebase: { sign_in_provider: 'anonymous' } })
    case 'customer':
      return env.authenticatedContext(UID.customer, {
        email: 'customer@parlour.test',
        firebase: { sign_in_provider: 'google.com' },
      })
    case 'otherCustomer':
      return env.authenticatedContext(UID.otherCustomer, {
        email: 'other@parlour.test',
        firebase: { sign_in_provider: 'google.com' },
      })
    case 'owner':
      return env.authenticatedContext(UID.owner, {
        email: 'owner@parlour.test',
        firebase: { sign_in_provider: 'password' },
      })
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
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().doc(`users/${UID.owner}`).set({ role: 'owner', email: 'owner@parlour.test' })
  })
  const db = (who: Identity) => context(env, who).firestore()

  return {
    db,
    seed: (write) =>
      env.withSecurityRulesDisabled(async (ctx) => {
        await write(ctx.firestore())
      }),
    async expect(op, outcomes) {
      const wrong: string[] = []
      for (const who of IDENTITIES) {
        const got = await outcomeOf(op(db(who)))
        if (got !== outcomes[who]) wrong.push(`${who}: expected ${outcomes[who]}, was ${got}`)
      }
      if (wrong.length) throw new Error(`Rules do not match the expected access:\n  ${wrong.join('\n  ')}`)
    },
    async allowed(who, op) {
      await assertSucceeds(op(db(who)))
    },
    async denied(who, op) {
      await assertFails(op(db(who)))
    },
    cleanup: () => env.cleanup(),
  }
}
