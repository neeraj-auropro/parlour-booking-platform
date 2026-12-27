// CX-002: the menu shows each service's optional short description (C-079). Anyone reads it; only the owner writes
// it, and only as text of 1–120 characters. Runs in the emulators.
import { deleteField } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { rulesHarness, type Harness } from './harness'

let h: Harness
const good = { name: 'Fruit facial', categoryId: 'facial', price: 900, minutes: 60, order: 1, visible: true }
const NOBODY_BUT_OWNER = {
  signedOut: 'denied',
  guest: 'denied',
  otherGuest: 'denied',
  customer: 'denied',
  otherCustomer: 'denied',
  owner: 'allowed',
} as const

beforeAll(async () => {
  h = await rulesHarness('cx002-service-menu')
})

beforeEach(async () => {
  await h.reset()
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({ name: 'Parlour', rules: { slotStepMinutes: 15 } })
    await db.doc('categories/facial').set({ name: 'Facial', order: 1 })
    await db.doc('services/s1').set({ ...good, description: 'Cleanses and brightens.' })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('service description rules', () => {
  it('AC-1: everyone who opens the menu reads a visible service with its description', async () => {
    await h.expect(
      async (db) => {
        const snap = await db.doc('services/s1').get()
        expect(snap.get('description')).toBe('Cleanses and brightens.')
      },
      {
        signedOut: 'allowed',
        guest: 'allowed',
        otherGuest: 'allowed',
        customer: 'allowed',
        otherCustomer: 'allowed',
        owner: 'allowed',
      },
    )
  })

  it('V-1: only the owner adds, edits or removes a description', async () => {
    await h.expect(
      (db) => db.doc('services/s2').set({ ...good, description: 'x'.repeat(120) }),
      NOBODY_BUT_OWNER,
    )
    await h.expect(
      (db) => db.doc('services/s1').update({ description: 'Now with a face pack.' }),
      NOBODY_BUT_OWNER,
    )
    await h.expect((db) => db.doc('services/s1').update({ description: deleteField() }), NOBODY_BUT_OWNER)
  })

  it('V-1: a description is text of at most 120 characters, never empty or another type', async () => {
    for (const bad of ['x'.repeat(121), '', '   ', 120, true, ['a'], { text: 'a' }]) {
      await h.denied('owner', (db) => db.doc('services/s2').set({ ...good, description: bad }))
      await h.denied('owner', (db) => db.doc('services/s1').update({ description: bad }))
    }
    // The limits themselves are allowed: 1 and 120 characters.
    await h.allowed('owner', (db) => db.doc('services/s4').set({ ...good, description: 'x' }))
    await h.allowed('owner', (db) => db.doc('services/s1').update({ description: 'x'.repeat(120) }))
    // It stays optional: a service without one is still valid.
    await h.allowed('owner', (db) => db.doc('services/s3').set(good))
  })
})
