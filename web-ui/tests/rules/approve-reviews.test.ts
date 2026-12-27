// CX-007: the owner approves or hides reviews; approved ones are readable by anyone (C-070). Rules only — runs
// inside the emulators: npm run test:rules
import { serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { rulesHarness, UID, type Db, type Harness } from './harness'

let h: Harness

const decide = (id: string, approved: boolean) => (db: Db) =>
  db.doc(`reviews/${id}`).update({ approved, decidedAt: serverTimestamp() })
const read = (id: string) => (db: Db) => db.doc(`reviews/${id}`).get()
const publicList = (db: Db) => db.collection('reviews').where('approved', '==', true).get()

beforeAll(async () => {
  h = await rulesHarness('cx007-approve-reviews')
})
/** A waiting review (w1), a shown one (s1) and a hidden one (x1), all by the customer for her Done visits. */
async function fresh() {
  await h.reset()
  await h.seed(async (db) => {
    const at = new Date('2026-12-20T10:00:00Z')
    const base = { customerId: UID.customer, comment: 'Lovely facial.', createdAt: at }
    for (const id of ['w1', 's1', 'x1'])
      await db.doc(`bookings/${id}`).set({ customerId: UID.customer, status: 'done', date: '2026-12-19' })
    await db.doc('reviews/w1').set({ ...base, bookingId: 'w1', rating: 5, approved: false })
    await db.doc('reviews/s1').set({ ...base, bookingId: 's1', rating: 4, approved: true, decidedAt: at })
    await db.doc('reviews/x1').set({ ...base, bookingId: 'x1', rating: 2, approved: false, decidedAt: at })
  })
}
beforeEach(fresh)
afterAll(async () => {
  await h.cleanup()
})

describe('approve reviews (CX-007)', () => {
  it('AC-1: the owner approves a review and anyone can then read it', async () => {
    // Waiting: nobody but the owner and its writer can read it, and it is in nobody's public list.
    await h.expect(read('w1'), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'allowed',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
    await h.expect(decide('w1', true), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
    await h.allowed('owner', decide('w1', true))
    // Approved: everyone, signed in or not, can read it and find it in the list of approved reviews.
    await h.allowed('signedOut', read('w1'))
    await h.allowed('signedOut', publicList)
    await h.allowed('guest', read('w1'))
    await h.allowed('otherCustomer', read('w1'))
    await h.allowed('otherCustomer', publicList)
    // The owner sees every review, decided or not.
    await h.allowed('owner', (db) => db.collection('reviews').get())
    // A list that would include waiting or hidden reviews is refused for anyone else.
    await h.denied('signedOut', (db) => db.collection('reviews').get())
    await h.denied('customer', (db) => db.collection('reviews').where('approved', '==', false).get())
  })

  it('AC-2: the owner hides an approved review; customers can no longer read it, she still can', async () => {
    await h.allowed('signedOut', read('s1'))
    await h.allowed('owner', decide('s1', false))
    await h.denied('signedOut', read('s1'))
    await h.denied('otherCustomer', read('s1'))
    // Still in her records: she reads it and lists it; nobody (she included) can delete it.
    await h.allowed('owner', read('s1'))
    await h.allowed('owner', (db) => db.collection('reviews').where('approved', '==', false).get())
    await h.denied('owner', (db) => db.doc('reviews/s1').delete())
    // Hidden ones stay out of the public: x1 is not readable; she can show it again.
    await h.denied('signedOut', read('x1'))
    await h.allowed('owner', decide('x1', true))
    await h.allowed('signedOut', read('x1'))
  })

  it("V-1: only the owner can change a review's approval", async () => {
    for (const [id, approved] of [
      ['w1', true],
      ['s1', false],
      ['x1', true],
    ] as const)
      await h.expect(decide(id, approved), {
        signedOut: 'denied',
        guest: 'denied',
        otherGuest: 'denied',
        customer: 'denied', // its own writer cannot approve it either
        otherCustomer: 'denied',
        owner: 'allowed',
      })
    // The owner changes the approval only: never the customer's words, rating, or whose review it is.
    await h.denied('owner', (db) => db.doc('reviews/w1').update({ rating: 5, comment: 'Best parlour!' }))
    await h.denied('owner', (db) =>
      db.doc('reviews/w1').update({ approved: true, decidedAt: serverTimestamp(), comment: 'Edited' }),
    )
    await h.denied('owner', (db) =>
      db
        .doc('reviews/w1')
        .update({ approved: true, decidedAt: serverTimestamp(), customerId: UID.otherCustomer }),
    )
    await h.denied('owner', (db) =>
      db.doc('reviews/w1').update({ approved: true, decidedAt: serverTimestamp(), name: 'Priya' }),
    )
    // Server time, not the phone clock; a real yes or no.
    await h.denied('owner', (db) => db.doc('reviews/w1').update({ approved: true, decidedAt: new Date() }))
    await h.denied('owner', (db) =>
      db.doc('reviews/w1').update({ approved: 'yes', decidedAt: serverTimestamp() }),
    )
    await h.denied('owner', (db) => db.doc('reviews/w1').update({ approved: true }))
    // Nobody deletes a review.
    await h.expect((db) => db.doc('reviews/w1').delete(), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'denied',
    })
  })
})
