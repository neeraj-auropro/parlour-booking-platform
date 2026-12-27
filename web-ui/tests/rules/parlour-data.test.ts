// ACC-006: services, prices, timings and settings can be changed only by the owner; everyone can
// read them (the public menu). Writes go straight to Firestore — no app code, no hidden buttons.
// Runs inside the emulators: npm run test:rules
import { Timestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as sample from '../../scripts/sample-data.mjs'
import { rulesHarness, type Harness, type Identity, type Outcome } from './harness'

const PARLOUR_DOCS = [
  'settings/parlour',
  'categories/threading',
  'services/s1',
  'packages/p1',
  'offers/o1',
  'blocks/2026-12-25',
]
const ONLY_OWNER: Record<Identity, Outcome> = {
  signedOut: 'denied',
  guest: 'denied',
  otherGuest: 'denied',
  customer: 'denied',
  otherCustomer: 'denied',
  owner: 'allowed',
}
// Blocks are never edited (SET-008): the owner removes one and adds it again.
const NOBODY: Record<Identity, Outcome> = {
  signedOut: 'denied',
  guest: 'denied',
  otherGuest: 'denied',
  customer: 'denied',
  otherCustomer: 'denied',
  owner: 'denied',
}
const EVERYONE: Record<Identity, Outcome> = {
  signedOut: 'allowed',
  guest: 'allowed',
  otherGuest: 'allowed',
  customer: 'allowed',
  otherCustomer: 'allowed',
  owner: 'allowed',
}

let h: Harness

// Well-formed documents per collection (categories SET-001, services SET-002, blocks SET-008, offers CX-004).
const VALID: Record<string, object> = {
  settings: {
    name: 'seeded',
    rules: { slotStepMinutes: 15 },
    hours: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, null])),
  },
  categories: { name: 'Seeded', order: 1 },
  services: { name: 'Seeded', categoryId: 'threading', minutes: 15, price: 60, order: 1, visible: true },
  packages: { name: 'Seeded', price: 100, serviceIds: ['s1', 's2'], order: 1, visible: true },
  blocks: { from: '2026-12-25', to: '2026-12-25', start: null, end: null, reason: 'Christmas' },
  // CX-004: an offer is a title and an end still to come.
  offers: { title: 'Seeded', endsAt: Timestamp.fromMillis(Date.now() + 7 * 86_400_000) },
}
const validFor = (path: string) => VALID[path.split('/')[0]] ?? { name: 'seeded', order: 1 }

beforeAll(async () => {
  h = await rulesHarness('acc006-parlour')
  await h.seed(async (db) => {
    for (const p of PARLOUR_DOCS) await db.doc(p).set(validFor(p))
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('parlour data rules', () => {
  it('AC-1: any non-owner request to write services, hours, offers or settings is refused', async () => {
    for (const p of PARLOUR_DOCS) {
      // settings has one doc only (settings/parlour); a new doc in it is refused for everyone.
      const fresh = p.startsWith('settings/') ? p : `${p.split('/')[0]}/brand-new`
      await h.expect((db) => db.doc(fresh).set(validFor(p)), ONLY_OWNER)
      await h.expect(
        (db) => db.doc(p).update(p.startsWith('offers/') ? { title: 'changed' } : { name: 'changed' }),
        p.startsWith('blocks/') ? NOBODY : ONLY_OWNER,
      )
      await h.expect((db) => db.doc(p).delete(), ONLY_OWNER)
    }
  })

  it('AC-2: the owner writes the same data and it is accepted', async () => {
    await h.allowed('owner', (db) => db.doc('services/s1').update({ price: 75 }))
    await h.allowed('owner', (db) =>
      db.doc('settings/parlour').set({ hours: { tue: null }, capacity: 1 }, { merge: true }),
    )
    await h.allowed('owner', (db) =>
      db
        .collection('offers')
        .doc('o2')
        .set({ ...VALID.offers, title: 'New offer' }),
    )
  })

  it('V-1: rules are proved in the emulator for signed-out, guest, customer and owner — and everyone can read', async () => {
    for (const p of PARLOUR_DOCS) {
      await h.expect((db) => db.doc(p).get(), EVERYONE)
      if (!p.startsWith('settings/')) await h.expect((db) => db.collection(p.split('/')[0]).get(), EVERYONE)
    }
  })

  it('only settings/parlour is public: other settings docs and listing settings are refused', async () => {
    const NOBODY = Object.fromEntries(Object.keys(EVERYONE).map((k) => [k, 'denied'])) as Record<
      Identity,
      Outcome
    >
    await h.expect((db) => db.doc('settings/push').get(), NOBODY)
    await h.expect((db) => db.doc('settings/push').set({ token: 'x' }), NOBODY)
    await h.expect((db) => db.collection('settings').get(), NOBODY)
  })

  it('V-2: refusal is enforced by the rules, not the UI (direct writes with no app code are refused)', async () => {
    await h.denied('customer', (db) => db.doc('services/s1').update({ price: 1 }))
    await h.denied('signedOut', (db) => db.doc('settings/parlour').set({ capacity: 99 }, { merge: true }))
  })

  it('public parlour data holds no personal fields', () => {
    const publicDocs: object[] = [
      sample.settings,
      ...sample.categories,
      ...sample.services,
      ...sample.packages,
      ...sample.offers,
    ]
    const keys = new Set(publicDocs.flatMap((d) => Object.keys(d)))
    for (const personal of ['phone', 'email', 'customerId', 'customerName'])
      expect(keys.has(personal), personal).toBe(false)
  })
})
