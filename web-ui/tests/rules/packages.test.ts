// SET-005: the owner creates packages; they must be well-formed; everyone can read them.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, type Harness } from './harness'

let h: Harness
const good = { name: 'Festival ready', price: 1900, serviceIds: ['s5', 's1', 's7'], order: 1, visible: true }

beforeAll(async () => {
  h = await rulesHarness('set005-packages')
})

afterAll(async () => {
  await h.cleanup()
})

describe('packages rules', () => {
  it('AC-1: the owner creates a package from existing services with a package price → customers see what is included, the total duration and the saving', async () => {
    await h.allowed('owner', (db) => db.doc('packages/p2').set(good))
    await h.allowed('signedOut', async (db) => {
      expect((await db.doc('packages/p2').get()).data()).toEqual(good)
    })
    for (const who of ['signedOut', 'guest', 'customer', 'otherCustomer'] as const) {
      await h.denied(who, (db) => db.collection('packages').add(good))
    }
  })

  it('AC-1: a package must be a named bundle of 2–10 services with a whole-rupee price', async () => {
    const bad: Record<string, unknown>[] = [
      { ...good, name: '' },
      { ...good, name: 'x'.repeat(61) },
      { ...good, price: 0 },
      { ...good, price: 19.5 },
      { ...good, price: '1900' },
      { ...good, price: 500001 },
      { ...good, serviceIds: ['s5'] },
      { ...good, serviceIds: 's5,s1' },
      { ...good, serviceIds: ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10', 's11'] },
      { ...good, order: -1 },
      { ...good, visible: 'yes' },
      { ...good, note: 'x' },
      { name: good.name, price: good.price, serviceIds: good.serviceIds, order: 1 },
    ]
    for (const doc of bad) {
      await h.denied('owner', (db) => db.collection('packages').add(doc))
    }
    await h.allowed('owner', (db) =>
      db.doc('packages/p3').set({ ...good, name: 'x'.repeat(60), price: 500000 }),
    )
    await h.denied('owner', (db) => db.doc('packages/p3').update({ price: 0 }))
    await h.allowed('owner', (db) => db.doc('packages/p3').update({ price: 2000 }))
    await h.denied('customer', (db) => db.doc('packages/p3').delete())
    await h.allowed('owner', (db) => db.doc('packages/p3').delete())
  })
})
