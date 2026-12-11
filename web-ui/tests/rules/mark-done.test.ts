// BKG-010: marking a booking Done or No-show. Rules only — runs inside the emulators: npm run test:rules
import { increment, serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Db, type Harness } from './harness'

let h: Harness
const ist = (d: Date) => ({
  date: d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
  start: d.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }),
})
const booking = (when: { date: string; start: string }, status = 'confirmed') => ({
  customerId: UID.customer,
  ...when,
  minutes: 60,
  items: [],
  totalPrice: 900,
  status,
  note: '',
  expiryHours: 4,
  createdAt: new Date(Date.now() - 86_400_000),
})
const done = { status: 'done', doneAt: serverTimestamp() }
const ONLY_OWNER = {
  signedOut: 'denied',
  guest: 'denied',
  otherGuest: 'denied',
  customer: 'denied',
  otherCustomer: 'denied',
  owner: 'allowed',
} as const

function noShow(db: Db, id: string, by: unknown = increment(1)) {
  const batch = db.batch()
  batch.update(db.doc(`bookings/${id}`), { status: 'no-show', noShowAt: serverTimestamp() })
  batch.update(db.doc(`customers/${UID.customer}`), { noShows: by, lastNoShow: id })
  return batch.commit()
}

/** Records one no-show with rules off (as if the owner had marked it). */
async function noShowAsOwner() {
  await h.seed((db) =>
    db.doc(`customers/${UID.customer}`).set({ noShows: 1, lastNoShow: 'old' }, { merge: true }),
  )
}

beforeAll(async () => {
  h = await rulesHarness('bkg010-done')
  await h.seed(async (db) => {
    await db.doc(`customers/${UID.customer}`).set({ name: 'Sneha', phone: '9876543210', guest: false })
    await db.doc('bookings/past').set(booking(ist(new Date(Date.now() - 2 * 3_600_000))))
    await db.doc('bookings/future').set(booking(ist(new Date(Date.now() + 2 * 3_600_000))))
    await db.doc('bookings/missed').set(booking(ist(new Date(Date.now() - 26 * 3_600_000)), 'no-show'))
    await db
      .doc('bookings/pastRequested')
      .set(booking(ist(new Date(Date.now() - 2 * 3_600_000)), 'requested'))
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('mark done or no-show rules', () => {
  it('AC-1: marking a past confirmed booking Done counts it toward earnings and invites the customer to review', async () => {
    await h.expect((db) => db.doc('bookings/past').update(done), ONLY_OWNER)
    await h.denied('owner', (db) => db.doc('bookings/past').update({ ...done, totalPrice: 1 }))
    await h.denied('owner', (db) => db.doc('bookings/past').update({ status: 'done', doneAt: new Date() }))
    await h.denied('owner', (db) => db.doc('bookings/pastRequested').update(done))
  })

  it('AC-2: marking a past confirmed booking No-show records it against the customer', async () => {
    await h.expect((db) => noShow(db, 'past'), ONLY_OWNER)
    // Exactly one more no-show; nothing else about her changes; never without marking a booking.
    await h.denied('owner', (db) => noShow(db, 'past', increment(2)))
    await h.denied('owner', (db) => db.doc(`customers/${UID.customer}`).update({ noShows: increment(1) }))
    await h.denied('owner', (db) =>
      db.doc(`customers/${UID.customer}`).update({ noShows: increment(1), lastNoShow: 'past' }),
    )
    await h.denied('owner', (db) => db.doc(`customers/${UID.customer}`).update({ name: 'Someone' }))
    // A no-show always adds to her count.
    await h.denied('owner', (db) =>
      db.doc('bookings/past').update({ status: 'no-show', noShowAt: serverTimestamp() }),
    )
    // The count can't be rewritten on its own by naming a booking that was already a no-show.
    await h.denied('owner', (db) =>
      db.doc(`customers/${UID.customer}`).update({ noShows: increment(1), lastNoShow: 'missed' }),
    )
    await h.denied('owner', (db) =>
      db.doc(`customers/${UID.customer}`).update({ noShows: 0, lastNoShow: 'missed' }),
    )
    // After a no-show she can still update her own details.
    await h.allowed('customer', async (db) => {
      await noShowAsOwner()
      await db
        .doc(`customers/${UID.customer}`)
        .update({ name: 'Sneha R', phone: '9876543210', guest: false, updatedAt: serverTimestamp() })
    })
    // She can't clear her own count.
    await h.denied('customer', (db) =>
      db.doc(`customers/${UID.customer}`).update({
        name: 'Sneha',
        phone: '9876543210',
        guest: false,
        updatedAt: serverTimestamp(),
        noShows: 0,
      }),
    )
  })

  it('V-1: a booking cannot be marked Done before its start time', async () => {
    await h.denied('owner', (db) => db.doc('bookings/future').update(done))
    await h.denied('owner', (db) => noShow(db, 'future'))
  })
})
