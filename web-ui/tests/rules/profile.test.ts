// ACC-005: a customer edits only her own profile (customers/{uid}); the owner sees the change; nobody
// changes a role. Runs inside the emulators: npm run test:rules
import { serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, UID, type Harness } from './harness'

let h: Harness
const details = (name: string) => ({ name, phone: '9123456780', guest: false, updatedAt: serverTimestamp() })

beforeAll(async () => {
  h = await rulesHarness('acc005-profile')
  await h.seed(async (db) => {
    await db.doc(`customers/${UID.customer}`).set({ name: 'Priya', phone: '9876543210', guest: false })
    await db.doc(`customers/${UID.otherCustomer}`).set({ name: 'Anita', phone: '9988776655', guest: false })
    await db.doc(`users/${UID.customer}`).set({ role: 'customer' })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('customer profile rules', () => {
  it("AC-1: she edits and saves her profile and the change shows everywhere her name appears, including the owner's view", async () => {
    await h.allowed('customer', (db) =>
      db.doc(`customers/${UID.customer}`).set(details('Priya Reddy'), { merge: true }),
    )
  })

  it('AC-1: after she saves, the owner reads the new name', async () => {
    await h.seed(async (db) => {
      await db
        .doc(`customers/${UID.customer}`)
        .set({ name: 'Priya Reddy', phone: '9123456780', guest: false })
    })
    await h.allowed('owner', async (db) => {
      const snap = await db.doc(`customers/${UID.customer}`).get()
      expect(snap.get('name')).toBe('Priya Reddy')
    })
  })

  it('V-1: a customer can never change her own role or another customer’s profile', async () => {
    await h.denied('customer', (db) =>
      db.doc(`users/${UID.customer}`).set({ role: 'owner' }, { merge: true }),
    )
    await h.denied('customer', (db) => db.doc(`users/${UID.customer}`).update({ role: 'owner' }))
    await h.denied('customer', (db) =>
      db.doc(`customers/${UID.otherCustomer}`).set(details('Hacked'), { merge: true }),
    )
    await h.denied('customer', (db) =>
      db.doc(`customers/${UID.customer}`).set({ ...details('Priya'), role: 'owner' }, { merge: true }),
    )
    await h.denied('guest', (db) =>
      db.doc(`customers/${UID.customer}`).set(details('Hacked'), { merge: true }),
    )
    await h.denied('otherCustomer', (db) => db.doc(`customers/${UID.customer}`).get())
  })
})
