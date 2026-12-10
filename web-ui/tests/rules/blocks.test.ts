// SET-008: blocked dates (blocks/{id}) and the owner's check for confirmed bookings inside a new block.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, UID, type Harness } from './harness'

let h: Harness
const WHOLE = { from: '2026-12-20', to: '2026-12-22', start: null, end: null, reason: 'Diwali holiday' }
const TIMED = { from: '2026-12-15', to: '2026-12-15', start: '14:00', end: '17:00', reason: '' }
const BOOKING = {
  customerId: UID.customer,
  date: '2026-12-15',
  start: '15:00',
  minutes: 60,
  status: 'confirmed',
  services: [{ name: 'Gold facial', minutes: 60, price: 1200 }],
}

beforeAll(async () => {
  h = await rulesHarness('set008-blocks')
  await h.seed(async (db) => {
    await db.doc('blocks/b1').set(WHOLE)
    await db.doc('bookings/bk1').set(BOOKING)
    await db.doc('bookings/bk2').set({ ...BOOKING, customerId: UID.otherCustomer, date: '2026-12-21' })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('blocked dates rules', () => {
  it('AC-1: a blocked date shows as closed with the reason the owner chose to show', async () => {
    await h.expect((db) => db.doc('blocks/b1').get(), {
      signedOut: 'allowed',
      guest: 'allowed',
      otherGuest: 'allowed',
      customer: 'allowed',
      otherCustomer: 'allowed',
      owner: 'allowed',
    })
    await h.expect((db) => db.collection('blocks').add(TIMED), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
    await h.expect((db) => db.doc('blocks/b1').delete(), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
    await h.allowed('signedOut', async (db) => {
      expect((await db.doc('blocks/b1').get()).data()).toEqual(WHOLE)
    })
  })

  it('AC-1: a block is whole days or one time range, with a short public reason — nothing else', async () => {
    const bad: Record<string, unknown>[] = [
      { ...WHOLE, to: '2026-12-19' }, // ends before it starts
      { ...WHOLE, from: '20-12-2026' },
      { ...WHOLE, from: '2026-13-01', to: '2026-13-02' }, // no 13th month
      { ...WHOLE, to: '2026-12-32' },
      { ...WHOLE, to: 20261222 },
      { ...TIMED, to: '2026-12-16' }, // a time range over two days
      { ...TIMED, end: '13:00' },
      { ...TIMED, start: '14:00', end: null },
      { ...TIMED, start: '2pm' },
      { ...WHOLE, reason: 'x'.repeat(61) },
      { ...WHOLE, reason: null },
      { ...WHOLE, phone: '9876543210' },
      { from: WHOLE.from, to: WHOLE.to, reason: '' },
    ]
    for (const block of bad) {
      await h.denied('owner', (db) => db.collection('blocks').add(block))
    }
    await h.allowed('owner', (db) =>
      db.collection('blocks').add({ ...WHOLE, from: '2026-12-22', reason: 'x'.repeat(60) }),
    )
    // No edits: remove and block again.
    await h.denied('owner', (db) => db.doc('blocks/b1').update({ reason: 'Wedding' }))
  })

  it('AC-2: confirmed bookings inside a new block are shown with a warning before it takes effect', async () => {
    // The owner can find bookings by date to warn about them …
    await h.allowed('owner', async (db) => {
      const snap = await db
        .collection('bookings')
        .where('date', '>=', TIMED.from)
        .where('date', '<=', TIMED.to)
        .get()
      expect(snap.docs.map((d) => d.id)).toEqual(['bk1'])
    })
    await h.allowed('owner', (db) => db.doc(`customers/${UID.customer}`).get())
    // … and no one else can list other people's bookings that way.
    for (const who of ['signedOut', 'guest', 'customer', 'otherCustomer'] as const) {
      await h.denied(who, (db) =>
        db.collection('bookings').where('date', '>=', '2026-12-01').where('date', '<=', '2026-12-31').get(),
      )
    }
  })
})
