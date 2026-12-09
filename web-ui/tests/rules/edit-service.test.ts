// SET-003: editing a service changes only the service; bookings keep the price they were made at.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, UID, type Harness } from './harness'

let h: Harness
const s1 = {
  name: 'Eyebrow threading',
  categoryId: 'threading',
  price: 60,
  minutes: 15,
  order: 1,
  visible: true,
}
const booking = { customerId: UID.customer, serviceId: 's1', serviceName: 'Eyebrow threading', price: 60 }

beforeAll(async () => {
  h = await rulesHarness('set003-edit')
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({ rules: { slotStepMinutes: 15 } })
    await db.doc('categories/threading').set({ name: 'Threading', order: 1 })
    await db.doc('services/s1').set(s1)
    await db.doc('bookings/b1').set(booking)
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('edit a service', () => {
  it('AC-1: the owner changes a price; new bookings use it and existing bookings keep theirs', async () => {
    await h.allowed('owner', (db) => db.doc('services/s1').update({ price: 80 }))
    await h.allowed('signedOut', async (db) => {
      expect((await db.doc('services/s1').get()).get('price')).toBe(80) // what a new booking will use
    })
    await h.denied('customer', (db) => db.doc('services/s1').update({ price: 1 }))
  })

  it('V-1: changing a service never rewrites the price stored on bookings', async () => {
    await h.allowed('owner', (db) => db.doc('services/s1').update({ price: 95, name: 'Eyebrows' }))
    await h.allowed('customer', async (db) => {
      expect((await db.doc('bookings/b1').get()).data()).toEqual(booking)
    })
    await h.denied('owner', (db) => db.doc('bookings/b1').update({ price: 95 }))
  })

  it('AC-1: after the slot step changes, an older service still saves if its duration is unchanged (C-022)', async () => {
    await h.seed((db) => db.doc('settings/parlour').set({ rules: { slotStepMinutes: 30 } }))
    await h.allowed('owner', (db) => db.doc('services/s1').update({ price: 70 }))
    await h.denied('owner', (db) => db.doc('services/s1').update({ minutes: 45 }))
    await h.allowed('owner', (db) => db.doc('services/s1').update({ minutes: 30 }))
    await h.denied('owner', (db) => db.doc('services/s1').update({ price: 0 }))
    await h.seed((db) => db.doc('settings/parlour').set({ rules: { slotStepMinutes: 15 } }))
  })
})
