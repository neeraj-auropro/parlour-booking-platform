// CX-012: she reviews a visit marked Done; it waits for the owner's approval (C-065). Rules only — runs inside the
// emulators: npm run test:rules
import { serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { rulesHarness, UID, type Db, type Harness } from './harness'

let h: Harness
const now = () => serverTimestamp()

/** The review the page writes for booking `id`, as `uid`. */
const review = (id: string, uid: string, over: Record<string, unknown> = {}) => ({
  bookingId: id,
  customerId: uid,
  rating: 4,
  comment: 'Lovely facial, very gentle.',
  approved: false,
  createdAt: now(),
  ...over,
})
const send =
  (id: string, uid: string, over: Record<string, unknown> = {}) =>
  (db: Db) =>
    db.doc(`reviews/${id}`).set(review(id, uid, over))

beforeAll(async () => {
  h = await rulesHarness('cx012-leave-review')
})
/** Back to just the seeded bookings and review (an allowed write would otherwise stay for the next check). */
async function fresh() {
  await h.reset()
  await h.seed(async (db) => {
    await db.doc('bookings/done1').set({ customerId: UID.customer, status: 'done', date: '2026-12-10' })
    await db.doc('bookings/done2').set({ customerId: UID.customer, status: 'done', date: '2026-12-12' })
    await db.doc('bookings/conf1').set({ customerId: UID.customer, status: 'confirmed', date: '2026-12-30' })
    await db.doc('bookings/noshow1').set({ customerId: UID.customer, status: 'no-show', date: '2026-12-09' })
    await db.doc('bookings/gdone').set({ customerId: UID.guest, status: 'done', date: '2026-12-11' })
    await db.doc('reviews/old1').set({
      bookingId: 'old1',
      customerId: UID.customer,
      rating: 5,
      comment: 'Always on time.',
      approved: false,
      createdAt: new Date('2026-12-01T10:00:00Z'),
    })
    await db.doc('bookings/old1').set({ customerId: UID.customer, status: 'done', date: '2026-11-30' })
  })
}
beforeEach(fresh)
afterAll(async () => {
  await h.cleanup()
})

describe('leave a review (CX-012)', () => {
  it("AC-1: the customer of a Done booking can send a review, waiting for the owner's approval", async () => {
    await h.expect(send('done1', UID.customer), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'allowed',
      otherCustomer: 'denied',
      owner: 'denied',
    })
    // A guest (anonymous session) reviews her own Done visit the same way.
    await h.allowed('guest', send('gdone', UID.guest))
    // It goes to the owner: she can read a waiting review; so can its writer; nobody else.
    await h.expect((db) => db.doc('reviews/old1').get(), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'allowed',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
    // Waiting reviews are never listed for customers (only approved ones are, CX-007's approve-reviews.test.ts).
    await h.denied('customer', (db) => db.collection('reviews').where('customerId', '==', UID.customer).get())
    // Before writing, she can check whether she has reviewed this visit (the review does not exist yet).
    await h.allowed('customer', (db) => db.doc('reviews/done1').get())
    await h.denied('otherCustomer', (db) => db.doc('reviews/done1').get())
    // Its shape: approval waits for the owner, the rating is 1–5 whole stars, the comment is short, server time.
    await h.denied('customer', send('done1', UID.customer, { approved: true }))
    await h.denied('customer', send('done1', UID.customer, { rating: 0 }))
    await h.denied('customer', send('done1', UID.customer, { rating: 6 }))
    await h.denied('customer', send('done1', UID.customer, { rating: 3.5 }))
    await h.denied('customer', send('done1', UID.customer, { comment: 'x'.repeat(501) }))
    await h.allowed('customer', send('done1', UID.customer, { comment: 'x'.repeat(500) }))
    await fresh()
    await h.allowed('customer', send('done1', UID.customer, { comment: '' }))
    await fresh()
    await h.denied('customer', send('done1', UID.customer, { createdAt: new Date() }))
    await h.denied('customer', send('done1', UID.customer, { name: 'Priya' }))
    await h.denied('customer', (db) => {
      const noComment: Record<string, unknown> = review('done1', UID.customer)
      delete noComment.comment
      return db.doc('reviews/done1').set(noComment)
    })
  })

  it("V-1: one review per booking, and only the booking's customer can write it", async () => {
    // A second review of the same visit (an update of the first) is refused for everyone, the owner too.
    await h.expect(send('old1', UID.customer, { rating: 1, comment: 'Changed my mind' }), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'denied',
    })
    await h.denied('customer', (db) => db.doc('reviews/old1').update({ rating: 1 }))
    await h.denied('customer', (db) => db.doc('reviews/old1').delete())
    // Another customer cannot review her visit, even claiming to be her or as herself.
    await h.denied('otherCustomer', send('done1', UID.customer))
    await h.denied('otherCustomer', send('done1', UID.otherCustomer))
    await h.denied('customer', send('gdone', UID.customer))
    // Only a visit marked Done: not a confirmed booking, not a no-show, not one that doesn't exist.
    await h.denied('customer', send('conf1', UID.customer))
    await h.denied('customer', send('noshow1', UID.customer))
    await h.denied('customer', send('nope', UID.customer))
    // The review's id is its booking: no review of one visit filed under another of her Done visits.
    await h.denied('customer', (db) => db.doc('reviews/done2').set(review('done1', UID.customer)))
    // Her own Done visit, but the review claims to be someone else's.
    await h.denied('customer', send('done1', UID.otherCustomer))
  })
})
