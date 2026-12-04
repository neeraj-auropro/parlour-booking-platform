// ACC-003: customers/{uid} (name + phone) is private to that person and the owner; only that person
// writes it, with valid fields. Runs inside the emulators: npm run test:rules
import { serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Harness } from './harness'

let h: Harness
const now = () => ({ updatedAt: serverTimestamp() })

beforeAll(async () => {
  h = await rulesHarness('acc003-customers')
  await h.seed((db) =>
    db.doc(`customers/${UID.guest}`).set({ name: 'Sneha', phone: '9876543210', guest: true }),
  )
})

afterAll(async () => {
  await h.cleanup()
})

describe('customers rules', () => {
  it('V-2: a customer record (with the phone number) is readable only by that person and the owner', async () => {
    await h.expect((db) => db.doc(`customers/${UID.guest}`).get(), {
      signedOut: 'denied',
      guest: 'allowed',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
  })

  it('V-2: nobody can list all customers except the owner', async () => {
    await h.expect((db) => db.collection('customers').get(), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
  })

  it('AC-1: a guest saves her own name and number; nobody can write someone else’s record', async () => {
    const valid = { name: 'Sneha', phone: '9876543210', guest: true }
    await h.expect((db) => db.doc(`customers/${UID.guest}`).set({ ...valid, ...now() }), {
      signedOut: 'denied',
      guest: 'allowed',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'denied',
    })
  })

  it('AC-2: invalid numbers, extra fields and client clocks are refused by the database too', async () => {
    const own = (data: object) => (db: Parameters<Parameters<Harness['denied']>[1]>[0]) =>
      db.doc(`customers/${UID.guest}`).set(data)
    await h.denied('guest', own({ name: 'Sneha', phone: '98765', guest: true, ...now() }))
    await h.denied('guest', own({ name: 'Sneha', phone: '5876543210', guest: true, ...now() }))
    await h.denied('guest', own({ name: '', phone: '9876543210', guest: true, ...now() }))
    await h.denied('guest', own({ name: 'Sneha', phone: '9876543210', guest: true, role: 'owner', ...now() }))
    await h.denied('guest', own({ name: 'Sneha', phone: '9876543210', guest: true, updatedAt: new Date(0) }))
    await h.denied('guest', (db) => db.doc(`customers/${UID.guest}`).delete())
  })

  it('AC-1: the guest flag must match how she is signed in (anonymous → true, account → false)', async () => {
    const details = (guest: boolean) => ({ name: 'Priya', phone: '9876543210', guest, ...now() })
    await h.denied('guest', (db) => db.doc(`customers/${UID.guest}`).set(details(false)))
    await h.allowed('customer', (db) => db.doc(`customers/${UID.customer}`).set(details(false)))
    await h.denied('customer', (db) => db.doc(`customers/${UID.customer}`).set(details(true)))
  })

  it('AC-1: updating her details keeps other fields (e.g. visit stats), which she cannot change or wipe', async () => {
    await h.seed((db) =>
      db.doc(`customers/${UID.otherGuest}`).set({ name: 'Old', phone: '9123456780', guest: true, visits: 3 }),
    )
    const path = `customers/${UID.otherGuest}`
    await h.allowed('otherGuest', (db) =>
      db.doc(path).set({ name: 'Anu', phone: '9123456780', guest: true, ...now() }, { merge: true }),
    )
    await h.denied('otherGuest', (db) =>
      db.doc(path).set({ name: 'Anu', phone: '9123456780', guest: true, ...now() }),
    )
    await h.denied('otherGuest', (db) =>
      db
        .doc(path)
        .set({ name: 'Anu', phone: '9123456780', guest: true, visits: 99, ...now() }, { merge: true }),
    )
  })
})
