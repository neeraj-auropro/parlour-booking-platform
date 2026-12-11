// BKG-012: a customer cancels her booking. Rules only — runs inside the emulators: npm run test:rules
import { deleteField, serverTimestamp } from 'firebase/firestore'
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
const FAR = ist(new Date(Date.now() + 3 * 86_400_000))
const NEAR = ist(new Date(Date.now() + 2 * 3_600_000)) // inside the 3-hour cut-off
const PAST = ist(new Date(Date.now() - 3_600_000))

const booking = (
  when: { date: string; start: string },
  status: string,
  customerId: string = UID.customer,
) => ({
  customerId,
  ...when,
  minutes: 60,
  items: [],
  totalPrice: 900,
  status,
  note: '',
  expiryHours: 4,
  createdAt: new Date(Date.now() - 3_600_000),
})
const cancelled = { status: 'cancelled', cancelledAt: serverTimestamp() }

/** What the app sends: the booking cancelled and its hold freed, named in `released`. */
async function cancel(db: Db, id: string, date: string) {
  const batch = db.batch()
  batch.update(db.doc(`bookings/${id}`), cancelled)
  batch.update(db.doc(`slots/${date}`), { [`holds.${id}`]: deleteField(), released: id })
  await batch.commit()
}

beforeAll(async () => {
  h = await rulesHarness('bkg012-cancel')
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({ rules: { cancelCutoffHours: 3 } })
    const docs: [string, { date: string; start: string }, string, string?][] = [
      ['farReq', FAR, 'requested'],
      ['farConf', FAR, 'confirmed'],
      ['nearReq', NEAR, 'requested'],
      ['nearConf', NEAR, 'confirmed'],
      ['pastReq', PAST, 'requested'],
      ['declined', FAR, 'declined'],
      ['theirs', FAR, 'confirmed', UID.otherCustomer],
    ]
    for (const [id, when, status, who] of docs) {
      await db.doc(`bookings/${id}`).set(booking(when, status, who))
      await db
        .doc(`slots/${when.date}`)
        .set({ holds: { [id]: { start: when.start, minutes: 60 } } }, { merge: true })
    }
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('cancel a booking rules', () => {
  it('AC-1: cancelling a booking more than the cutoff away makes it Cancelled and reopens the slot', async () => {
    await h.expect((db) => cancel(db, 'farConf', FAR.date), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'allowed',
      otherCustomer: 'denied',
      owner: 'denied',
    })
    await h.expect((db) => cancel(db, 'farReq', FAR.date), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'allowed',
      otherCustomer: 'denied',
      owner: 'denied',
    })
    // Never someone else's booking, even without touching the day.
    await h.denied('otherCustomer', (db) => db.doc('bookings/farConf').update(cancelled))
    // Only the status and the server's time change; only Requested or Confirmed bookings; only her own hold.
    await h.denied('customer', (db) => db.doc('bookings/farConf').update({ ...cancelled, totalPrice: 1 }))
    await h.denied('customer', (db) =>
      db.doc('bookings/farConf').update({ status: 'cancelled', cancelledAt: new Date() }),
    )
    await h.denied('customer', (db) => cancel(db, 'declined', FAR.date))
    await h.denied('customer', async (db) => {
      const batch = db.batch()
      batch.update(db.doc('bookings/farConf'), cancelled)
      batch.update(db.doc(`slots/${FAR.date}`), { 'holds.theirs': deleteField(), released: 'theirs' })
      await batch.commit()
    })
    await h.denied('customer', (db) =>
      db.doc(`slots/${FAR.date}`).update({ 'holds.farConf': deleteField(), released: 'farConf' }),
    )
    await h.denied('customer', async (db) => {
      const batch = db.batch()
      batch.update(db.doc('bookings/farConf'), cancelled)
      batch.update(db.doc(`slots/${FAR.date}`), {
        'holds.farConf': deleteField(),
        'holds.theirs': deleteField(),
        released: 'farConf',
      })
      await batch.commit()
    })
  })

  it("AC-2: inside the cutoff she is shown the parlour's phone number to call instead", async () => {
    // A confirmed booking inside the cut-off can't be cancelled in the app (she calls instead).
    await h.denied('customer', (db) => cancel(db, 'nearConf', NEAR.date))
    // A request not yet answered can still be withdrawn (C-042) — but not once its time has passed.
    await h.allowed('customer', (db) => cancel(db, 'nearReq', NEAR.date))
    await h.denied('customer', (db) => cancel(db, 'pastReq', PAST.date))
  })
})
