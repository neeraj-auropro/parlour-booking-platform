// SET-002: services are owner-written, public-read, and must be well-formed. Runs in the emulators.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, type Harness } from './harness'

let h: Harness
const good = { name: 'Gold facial', categoryId: 'facial', price: 1500, minutes: 75, order: 1, visible: true }

beforeAll(async () => {
  h = await rulesHarness('set002-services')
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({ name: 'Parlour', rules: { slotStepMinutes: 15 } })
    await db.doc('categories/facial').set({ name: 'Facial', order: 1 })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('service rules', () => {
  it('AC-1: she saves a service with name, category, price and duration and it appears in the menu', async () => {
    await h.allowed('owner', (db) => db.doc('services/gold').set(good))
    // h.allowed keeps the data between these calls: a customer (signed out) now reads it.
    await h.allowed('signedOut', async (db) => {
      const snap = await db.collection('services').where('categoryId', '==', 'facial').get()
      expect(snap.docs.map((d) => d.get('name') as string)).toEqual(['Gold facial'])
    })
    await h.denied('customer', (db) => db.doc('services/fake').set(good))
  })

  it('AC-2: a service without a price or duration is refused', async () => {
    const without = (key: string) => Object.fromEntries(Object.entries(good).filter(([k]) => k !== key))
    const noPrice = without('price')
    const noMinutes = without('minutes')
    await h.denied('owner', (db) => db.doc('services/x').set(noPrice))
    await h.denied('owner', (db) => db.doc('services/x').set(noMinutes))
  })

  it('V-1: price and duration must be whole numbers above zero, and duration a multiple of the slot step', async () => {
    for (const bad of [
      { price: 0 },
      { price: -5 },
      { price: 99.5 },
      { price: '100' },
      { minutes: 0 },
      { minutes: 20 },
      { minutes: 37.5 },
      { categoryId: 'no-such-category' },
      { name: '' },
      { visible: 'yes' },
    ]) {
      await h.denied('owner', (db) => db.doc('services/x').set({ ...good, ...bad }))
    }
    await h.denied('owner', (db) => db.doc('services/x').set({ ...good, phone: '9876543210' }))
    await h.allowed('owner', (db) => db.doc('services/x').set({ ...good, minutes: 30 }))
  })

  it('V-1: upper limits hold, and updates are checked like new services', async () => {
    await h.seed((db) => db.doc('services/s1').set(good))
    for (const bad of [{ price: 100001 }, { minutes: 735 }, { name: 'x'.repeat(61) }, { order: -1 }]) {
      await h.denied('owner', (db) => db.doc('services/x').set({ ...good, ...bad }))
    }
    await h.allowed('owner', (db) => db.doc('services/s1').update({ price: 1600 }))
    await h.denied('owner', (db) => db.doc('services/s1').update({ minutes: 20 }))
    await h.denied('owner', (db) => db.doc('services/s1').update({ price: 0 }))
  })

  it('V-1: with no slot step set (fresh database, missing or zero), the default of 15 minutes applies — as in the app', async () => {
    for (const settings of [null, { name: 'Parlour' }, { rules: { slotStepMinutes: 0 } }]) {
      await h.seed(async (db) => {
        if (settings) await db.doc('settings/parlour').set(settings)
        else await db.doc('settings/parlour').delete()
      })
      await h.allowed('owner', (db) => db.doc('services/y').set({ ...good, minutes: 45 }))
      await h.denied('owner', (db) => db.doc('services/z').set({ ...good, minutes: 20 }))
    }
    await h.seed((db) => db.doc('settings/parlour').set({ name: 'Parlour', rules: { slotStepMinutes: 15 } }))
  })
})
