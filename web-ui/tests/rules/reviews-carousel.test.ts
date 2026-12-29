// CX-008: approved reviews are public with the first name the owner showed them with (C-085); nothing else is.
// Rules only — runs inside the emulators: npm run test:rules
import { serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { rulesHarness, UID, type Db, type Harness } from './harness'

let h: Harness

const show = (id: string, firstName: unknown) => (db: Db) =>
  db.doc(`reviews/${id}`).update({ approved: true, decidedAt: serverTimestamp(), firstName })
const publicList = (db: Db) => db.collection('reviews').where('approved', '==', true).get()

beforeAll(async () => {
  h = await rulesHarness('cx008-reviews-carousel')
})
beforeEach(async () => {
  await h.reset()
  await h.seed(async (db) => {
    const at = new Date('2026-12-20T10:00:00Z')
    const base = { customerId: UID.customer, comment: 'Lovely facial.', createdAt: at, rating: 5 }
    for (const id of ['w1', 's1'])
      await db.doc(`bookings/${id}`).set({ customerId: UID.customer, status: 'done', date: '2026-12-19' })
    await db.doc('reviews/w1').set({ ...base, bookingId: 'w1', approved: false })
    await db
      .doc('reviews/s1')
      .set({ ...base, bookingId: 's1', approved: true, decidedAt: at, firstName: 'Asha' })
  })
})
afterAll(async () => {
  await h.cleanup()
})

describe('reviews carousel (CX-008)', () => {
  it('AC-1: the owner shows a review with a first name, and anyone reads it with that name', async () => {
    await h.expect(show('w1', 'Meena'), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
    await h.allowed('owner', show('w1', 'Meena'))
    for (const who of ['signedOut', 'guest', 'otherCustomer'] as const) {
      await h.allowed(who, publicList)
      await h.allowed(who, async (db) => {
        const names = (await publicList(db)).docs.map((d) => d.get('firstName') as unknown)
        expect(names.sort()).toEqual(['Asha', 'Meena'])
      })
    }
  })

  it('AC-1: the first name is a short string; nothing else can ride along with the approval', async () => {
    await h.denied('owner', show('w1', 'M'.repeat(31)))
    await h.denied('owner', show('w1', 42))
    await h.allowed('owner', show('w1', 'M'.repeat(30)))
    await h.denied('owner', (db) => db.doc('reviews/s1').update({ firstName: 'Asha', phone: '98765' }))
  })

  it('V-1: unapproved reviews are never visible to customers: no list without the filter, no name set by them', async () => {
    for (const who of ['signedOut', 'guest', 'otherCustomer'] as const) {
      await h.denied(who, (db) => db.collection('reviews').get())
      await h.denied(who, (db) => db.collection('reviews').where('approved', '==', false).get())
      await h.denied(who, (db) => db.doc('reviews/w1').get())
      await h.allowed(who, async (db) => {
        expect((await publicList(db)).docs.map((d) => d.id)).toEqual(['s1'])
      })
    }
    // Its writer cannot put a name on it or approve it herself.
    await h.denied('customer', (db) => db.doc('reviews/w1').update({ firstName: 'Meena' }))
    await h.denied('customer', show('w1', 'Meena'))
  })
})
