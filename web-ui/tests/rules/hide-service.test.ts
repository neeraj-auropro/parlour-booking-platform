// SET-004: hiding a service changes only services/{id}.visible; bookings are never touched.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, UID, type Harness } from './harness'

let h: Harness
const booking = { customerId: UID.customer, serviceId: 's1', serviceName: 'Eyebrow threading', price: 60 }

beforeAll(async () => {
  h = await rulesHarness('set004-hide')
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({ rules: { slotStepMinutes: 15 } })
    await db.doc('categories/threading').set({ name: 'Threading', order: 1 })
    await db.doc('services/s1').set({
      name: 'Eyebrow threading',
      categoryId: 'threading',
      price: 60,
      minutes: 15,
      order: 1,
      visible: true,
    })
    await db.doc('bookings/b1').set(booking)
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('hide a service', () => {
  it('AC-1: the owner hides a service; customers can no longer book it and existing bookings are unaffected', async () => {
    await h.denied('customer', (db) => db.doc('services/s1').update({ visible: false }))
    await h.allowed('owner', (db) => db.doc('services/s1').update({ visible: false }))
    // The harness keeps data between these calls: customers read it as hidden…
    await h.allowed('signedOut', async (db) => {
      expect((await db.doc('services/s1').get()).get('visible')).toBe(false)
    })
    // …and her existing booking is exactly as it was, still hers to read.
    await h.allowed('customer', async (db) => {
      expect((await db.doc('bookings/b1').get()).data()).toEqual(booking)
    })
    await h.denied('owner', (db) => db.doc('services/s1').update({ visible: 'no' }))
  })

  it('AC-1: showing or hiding always works — even if the slot step changed later or the category is gone (C-022)', async () => {
    await h.seed(async (db) => {
      await db.doc('settings/parlour').set({ rules: { slotStepMinutes: 30 } }) // step changed after s4 was added
      await db
        .doc('services/s4')
        .set({ name: 'Full legs', categoryId: 'waxing', price: 550, minutes: 45, order: 2, visible: true }) // no such category
    })
    await h.allowed('owner', (db) => db.doc('services/s4').update({ visible: false }))
    await h.allowed('owner', (db) => db.doc('services/s4').update({ visible: true }))
    // Anything beyond the switch still has to be a valid service.
    await h.denied('owner', (db) => db.doc('services/s4').update({ visible: false, price: 600 }))
    await h.denied('customer', (db) => db.doc('services/s4').update({ visible: false }))
    await h.denied('owner', (db) => db.doc('services/s4').update({ visible: 'no' }))
    await h.seed((db) => db.doc('settings/parlour').set({ rules: { slotStepMinutes: 15 } }))
  })
})
