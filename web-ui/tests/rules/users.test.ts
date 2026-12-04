// ACC-001: a user may read only their own users/{uid} document (the owner reads her own role);
// nobody writes it from the app. Runs inside the emulators: npm run test:rules
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Harness } from './harness'

let h: Harness

beforeAll(async () => {
  h = await rulesHarness('acc001-users')
  await h.seed((db) => db.doc(`users/${UID.customer}`).set({ role: 'customer' }))
})

afterAll(async () => {
  await h.cleanup()
})

describe('users/{uid} rules', () => {
  it('V-1: users/owner (the owner role) is readable only by the owner', async () => {
    await h.expect((db) => db.doc(`users/${UID.owner}`).get(), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
  })

  it('a customer can read her own users document and nobody else can', async () => {
    await h.expect((db) => db.doc(`users/${UID.customer}`).get(), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'allowed',
      otherCustomer: 'denied',
      owner: 'denied',
    })
  })

  it('V-1: nobody can write a users document from the app (no one can make themselves owner)', async () => {
    for (const path of [`users/${UID.owner}`, `users/${UID.customer}`, `users/${UID.otherCustomer}`]) {
      await h.expect((db) => db.doc(path).set({ role: 'owner' }), {
        signedOut: 'denied',
        guest: 'denied',
        otherGuest: 'denied',
        customer: 'denied',
        otherCustomer: 'denied',
        owner: 'denied',
      })
    }
  })
})
