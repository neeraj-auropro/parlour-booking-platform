// ADM-005: the rules the earnings screen relies on. Rules only — runs inside the emulators: npm run test:rules
import { serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Harness } from './harness'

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
const past = ist(new Date(Date.now() - 2 * 3_600_000))
const booking = (status: string, customerId: string = UID.customer) => ({
  customerId,
  ...past,
  minutes: 60,
  items: [{ kind: 'service', id: 's1', name: 'Threading', price: 400, minutes: 60 }],
  totalPrice: 400,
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
/** The earnings query: bookings from the earlier of Monday and the 1st up to today (firebaseEarningsStore). */
const monthStart = `${past.date.slice(0, 8)}01`
const today = past.date

beforeAll(async () => {
  h = await rulesHarness('adm005-earnings')
  await h.seed(async (db) => {
    await db.doc(`customers/${UID.customer}`).set({ name: 'Sneha', phone: '9876543210', guest: false })
    await db.doc('bookings/done1').set(booking('done'))
    await db.doc('bookings/confirmed1').set(booking('confirmed'))
    await db.doc('bookings/other').set(booking('done', UID.otherCustomer))
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('earnings summary rules', () => {
  it("AC-1: only the owner can read every booking for the earnings totals; nobody else can see the parlour's takings", async () => {
    await h.expect(
      (db) => db.collection('bookings').where('date', '>=', monthStart).where('date', '<=', today).get(),
      ONLY_OWNER,
    )
  })

  it('V-1: only the owner closes a booking as Done; a customer cannot mark her own visit Done to count it', async () => {
    await h.expect((db) => db.doc('bookings/confirmed1').update(done), ONLY_OWNER)
    await h.denied('customer', (db) => db.doc('bookings/confirmed1').update({ status: 'done' }))
  })

  it('V-2: the price stored on a booking cannot be changed when it is marked Done, or afterwards', async () => {
    const cheaper = [{ kind: 'service', id: 's1', name: 'Threading', price: 600, minutes: 60 }]
    await h.denied('owner', (db) => db.doc('bookings/confirmed1').update({ ...done, totalPrice: 600 }))
    await h.denied('owner', (db) => db.doc('bookings/confirmed1').update({ ...done, items: cheaper }))
    await h.denied('owner', (db) => db.doc('bookings/done1').update({ totalPrice: 600 }))
    await h.denied('owner', (db) => db.doc('bookings/done1').update({ items: cheaper, totalPrice: 600 }))
  })
})
