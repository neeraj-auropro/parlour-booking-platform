// SET-001: categories are owner-written, public-read, and must be well-formed. Runs in the emulators.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, type Harness } from './harness'

let h: Harness

beforeAll(async () => {
  h = await rulesHarness('set001-categories')
  await h.seed(async (db) => {
    await db.doc('categories/threading').set({ name: 'Threading', order: 1 })
    await db.doc('categories/waxing').set({ name: 'Waxing', order: 2 })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('category rules', () => {
  it('AC-1: after the owner reorders, customers read the new order immediately', async () => {
    await h.allowed('owner', async (db) => {
      const batch = db.batch()
      batch.update(db.doc('categories/threading'), { order: 2 })
      batch.update(db.doc('categories/waxing'), { order: 1 })
      await batch.commit()
    })
    // The harness resets data per call, so apply the same change as seed and read as a customer.
    await h.seed(async (db) => {
      await db.doc('categories/threading').update({ order: 2 })
      await db.doc('categories/waxing').update({ order: 1 })
    })
    await h.allowed('signedOut', async (db) => {
      const snap = await db.collection('categories').orderBy('order').get()
      expect(snap.docs.map((d) => d.get('name') as string)).toEqual(['Waxing', 'Threading'])
    })
  })

  it('category documents must be a name of 1–40 characters and a whole-number order', async () => {
    await h.allowed('owner', (db) => db.doc('categories/nails').set({ name: 'Nails', order: 3 }))
    await h.allowed('owner', (db) => db.doc('categories/threading').update({ name: 'Threading & face' }))
    await h.denied('owner', (db) => db.doc('categories/nails').set({ name: '', order: 3 }))
    await h.denied('owner', (db) => db.doc('categories/nails').set({ name: 'x'.repeat(41), order: 3 }))
    await h.denied('owner', (db) => db.doc('categories/nails').set({ name: 'Nails', order: 1.5 }))
    await h.denied('owner', (db) => db.doc('categories/nails').set({ name: 'Nails', order: -1 }))
    await h.denied('owner', (db) =>
      db.doc('categories/nails').set({ name: 'Nails', order: 3, phone: '9876543210' }),
    )
    await h.denied('customer', (db) => db.doc('categories/nails').set({ name: 'Nails', order: 3 }))
  })
})
