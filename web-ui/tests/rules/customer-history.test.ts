// ADM-004: the owner's customer record reads the customer, her bookings and the owner's private note
// (customerNotes/{uid}, C-090). Only the owner may read or write a note: never the customer, not even her own (V-1).
// Runs inside the emulators: npm run test:rules
import { serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Harness, type Identity, type Outcome } from './harness'

const ONLY_OWNER: Record<Identity, Outcome> = {
  signedOut: 'denied',
  guest: 'denied',
  otherGuest: 'denied',
  customer: 'denied',
  otherCustomer: 'denied',
  owner: 'allowed',
}
const NOBODY: Record<Identity, Outcome> = { ...ONLY_OWNER, owner: 'denied' }

let h: Harness

beforeAll(async () => {
  h = await rulesHarness('adm004-customer-history')
  await h.seed(async (db) => {
    for (const uid of [UID.customer, UID.guest]) {
      await db
        .doc(`customers/${uid}`)
        .set({ name: 'Priya', phone: '9876543210', guest: false, updatedAt: new Date() })
      await db.doc(`customerNotes/${uid}`).set({ text: 'Sensitive skin', updatedAt: new Date() })
    }
    await db
      .doc('bookings/h1')
      .set({ customerId: UID.customer, status: 'done', date: '2026-11-15', start: '10:00' })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('customer history rules', () => {
  it('AC-1: the owner reads a customer, her bookings and her note, and saves the note', async () => {
    await h.expect((db) => db.doc(`customers/${UID.customer}`).get(), {
      ...ONLY_OWNER,
      customer: 'allowed', // her own record (ACC-003): it holds no owner note
    })
    await h.expect(
      (db) => db.collection('bookings').where('customerId', '==', UID.customer).get(),
      { ...ONLY_OWNER, customer: 'allowed' }, // her own bookings (ACC-007)
    )
    await h.expect((db) => db.doc(`customerNotes/${UID.customer}`).get(), ONLY_OWNER)
    await h.expect(
      (db) =>
        db
          .doc(`customerNotes/${UID.customer}`)
          .set({ text: 'Prefers mornings', updatedAt: serverTimestamp() }),
      ONLY_OWNER,
    )
    await h.expect(
      (db) => db.doc('customerNotes/new-one').set({ text: '', updatedAt: serverTimestamp() }),
      ONLY_OWNER,
    )
  })

  it('V-1: no customer, guest or visitor can read or write owner notes, not even her own', async () => {
    // Each identity's own note and someone else's: only the owner, ever.
    for (const uid of [UID.customer, UID.guest, UID.otherGuest, UID.otherCustomer]) {
      await h.expect((db) => db.doc(`customerNotes/${uid}`).get(), ONLY_OWNER)
      await h.expect(
        (db) => db.doc(`customerNotes/${uid}`).set({ text: 'mine now', updatedAt: serverTimestamp() }),
        ONLY_OWNER,
      )
    }
    await h.expect((db) => db.collection('customerNotes').get(), ONLY_OWNER)
    await h.expect((db) => db.doc(`customerNotes/${UID.customer}`).delete(), NOBODY)
  })

  it('AC-1: a note must be text up to 1000 characters (Telugu too) with the server time', async () => {
    const note = `customerNotes/${UID.customer}`
    await h.expect(
      (db) => db.doc(note).set({ text: 'x'.repeat(1000), updatedAt: serverTimestamp() }),
      ONLY_OWNER,
    )
    await h.expect((db) => db.doc(note).set({ text: 'x'.repeat(1001), updatedAt: serverTimestamp() }), NOBODY)
    // She may write in Telugu or Hindi (C-083): the limit counts characters, as the text box does.
    await h.expect(
      (db) => db.doc(note).set({ text: 'తె'.repeat(500), updatedAt: serverTimestamp() }),
      ONLY_OWNER,
    )
    await h.expect(
      (db) => db.doc(note).set({ text: 'తె'.repeat(500) + 'x', updatedAt: serverTimestamp() }),
      NOBODY,
    )
    await h.expect((db) => db.doc(note).set({ text: 42, updatedAt: serverTimestamp() }), NOBODY)
    await h.expect((db) => db.doc(note).set({ text: 'ok', updatedAt: new Date('2020-01-01') }), NOBODY)
    await h.expect((db) => db.doc(note).set({ text: 'ok' }), NOBODY)
    await h.expect(
      (db) => db.doc(note).set({ text: 'ok', updatedAt: serverTimestamp(), visibleToCustomer: true }),
      NOBODY,
    )
  })
})
