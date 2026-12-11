// BKG-003: creating a booking request. Rules only — runs inside the emulators: npm run test:rules
import { serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Harness } from './harness'

let h: Harness
const ahead = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const DAY = ahead(3)

const FACIAL = { kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }
const BROW = { kind: 'service', id: 's1', name: 'Eyebrow threading', minutes: 15, price: 60 }
const LIP = { kind: 'service', id: 's2', name: 'Upper lip', minutes: 15, price: 40 }
const WAX = { kind: 'service', id: 's3', name: 'Full arms', minutes: 30, price: 350 }
const GLOW = { kind: 'package', id: 'p1', name: 'Glow', minutes: 75, price: 900 }

/** A valid request from `uid` for the given items. */
function booking(uid: string, items: Record<string, unknown>[] = [FACIAL, BROW]) {
  return {
    customerId: uid,
    date: DAY,
    start: '11:00',
    minutes: items.reduce((n, i) => n + Number(i.minutes), 0),
    items,
    totalPrice: items.reduce((n, i) => n + Number(i.price), 0),
    status: 'requested',
    note: '',
    expiryHours: 4,
    createdAt: serverTimestamp(),
  }
}

beforeAll(async () => {
  h = await rulesHarness('bkg003-request')
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({
      rules: {
        windowDays: 14,
        minNoticeHours: 2,
        slotStepMinutes: 15,
        requestExpiryHours: 4,
        cancelCutoffHours: 3,
      },
    })
    await db.doc('categories/facial').set({ name: 'Facial', order: 1 })
    await db.doc('categories/threading').set({ name: 'Threading', order: 2 })
    await db
      .doc('services/s5')
      .set({ categoryId: 'facial', name: 'Fruit facial', minutes: 60, price: 900, order: 1, visible: true })
    await db.doc('services/s1').set({
      categoryId: 'threading',
      name: 'Eyebrow threading',
      minutes: 15,
      price: 60,
      order: 1,
      visible: true,
    })
    await db
      .doc('services/s9')
      .set({ categoryId: 'threading', name: 'Old wax', minutes: 30, price: 300, order: 2, visible: false })
    await db
      .doc('services/s2')
      .set({ categoryId: 'threading', name: 'Upper lip', minutes: 15, price: 40, order: 3, visible: true })
    await db.doc('categories/waxing').set({ name: 'Waxing', order: 3 })
    await db
      .doc('services/s3')
      .set({ categoryId: 'waxing', name: 'Full arms', minutes: 30, price: 350, order: 1, visible: true })
    await db
      .doc('packages/p1')
      .set({ name: 'Glow', price: 900, serviceIds: ['s5', 's1'], order: 1, visible: true })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('request a booking', () => {
  it('AC-1: a request creates a booking with status Requested and shows that it is waiting for confirmation', async () => {
    await h.allowed('guest', (db) => db.doc('bookings/r-guest').set(booking(UID.guest)))
    await h.allowed('customer', (db) => db.doc('bookings/r-cust').set(booking(UID.customer)))
    await h.denied('signedOut', (db) => db.doc('bookings/r-anon').set(booking('nobody')))
    // Never in someone else's name, never already decided, never with personal or extra fields.
    await h.denied('customer', (db) => db.doc('bookings/r-x').set(booking(UID.otherCustomer)))
    await h.denied('customer', (db) =>
      db.doc('bookings/r-x').set({ ...booking(UID.customer), status: 'confirmed' }),
    )
    await h.denied('customer', (db) =>
      db.doc('bookings/r-x').set({ ...booking(UID.customer), phone: '9876543210' }),
    )
    await h.denied('customer', (db) =>
      db.doc('bookings/r-x').set({ ...booking(UID.customer), note: 'x'.repeat(301) }),
    )
    // The server's clock decides: no phone-made timestamps, the current expiry rule, inside the booking window.
    await h.denied('customer', (db) =>
      db.doc('bookings/r-x').set({ ...booking(UID.customer), createdAt: new Date() }),
    )
    await h.denied('customer', (db) =>
      db.doc('bookings/r-x').set({ ...booking(UID.customer), expiryHours: 72 }),
    )
    await h.denied('customer', (db) =>
      db.doc('bookings/r-x').set({ ...booking(UID.customer), date: ahead(-1) }),
    )
    await h.denied('customer', (db) =>
      db.doc('bookings/r-x').set({ ...booking(UID.customer), date: ahead(20) }),
    )
    await h.denied('customer', (db) =>
      db.doc('bookings/r-x').set({ ...booking(UID.customer), start: '25:00' }),
    )
  })

  it('V-1: tapping the button twice creates one booking, not two', async () => {
    await h.allowed('customer', (db) => db.doc('bookings/once').set(booking(UID.customer)))
    // The same request sent again (a second tap, or a retry after a lost reply) cannot overwrite or duplicate it.
    await h.denied('customer', (db) => db.doc('bookings/once').set(booking(UID.customer)))
    await h.denied('customer', (db) => db.doc('bookings/once').update({ note: 'again' }))
  })

  it('V-2: the price and services are stored on the booking at request time', async () => {
    // Items must match the live menu exactly, and the totals must add up.
    await h.allowed('customer', (db) => db.doc('bookings/v2-ok').set(booking(UID.customer, [GLOW])))
    // Four items from three categories plus a package stay within the rules' lookup limit.
    await h.allowed('customer', (db) =>
      db.doc('bookings/v2-four').set(booking(UID.customer, [FACIAL, LIP, WAX, GLOW])),
    )
    const wrong = [
      [{ ...FACIAL, price: 1 }],
      [{ ...FACIAL, minutes: 15 }],
      [{ ...FACIAL, name: 'Gold facial' }],
      [{ kind: 'service', id: 's9', name: 'Old wax', minutes: 30, price: 300 }], // hidden (C-023)
      [{ kind: 'service', id: 'missing', name: 'Ghost', minutes: 30, price: 300 }],
      [{ ...GLOW, price: 100 }],
      [],
      [FACIAL, BROW, FACIAL, BROW, FACIAL], // at most 4 items (C-037)
    ]
    for (const items of wrong)
      await h.denied('customer', (db) => db.doc('bookings/v2-bad').set(booking(UID.customer, items)))
    await h.denied('customer', (db) =>
      db.doc('bookings/v2-bad').set({ ...booking(UID.customer), totalPrice: 1 }),
    )
    await h.denied('customer', (db) =>
      db.doc('bookings/v2-bad').set({ ...booking(UID.customer), minutes: 15 }),
    )
  })
})
