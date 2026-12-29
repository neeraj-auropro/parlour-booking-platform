// BKG-003: creating a booking request. Rules only — runs inside the emulators: npm run test:rules
import { serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Db, type Harness } from './harness'

let h: Harness
const ahead = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay() // 0 Sunday … 2 Tuesday
const DAY = [3, 4].map(ahead).find((d) => weekday(d) !== 2) ?? ahead(3)
const TUESDAY = [1, 2, 3, 4, 5, 6, 7].map(ahead).find((d) => weekday(d) === 2) ?? ''

const FACIAL = { kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }
const BROW = { kind: 'service', id: 's1', name: 'Eyebrow threading', minutes: 15, price: 60 }
const LIP = { kind: 'service', id: 's2', name: 'Upper lip', minutes: 15, price: 40 }
const WAX = { kind: 'service', id: 's3', name: 'Full arms', minutes: 30, price: 350 }
const GLOW = { kind: 'package', id: 'p1', name: 'Glow', minutes: 75, price: 900 }

/** A valid request from `uid` for the given items. */
function booking(
  uid: string,
  items: Record<string, unknown>[] = [FACIAL, BROW],
  date = DAY,
  start = '11:00',
) {
  return {
    customerId: uid,
    date,
    start,
    minutes: items.reduce((n, i) => n + Number(i.minutes), 0),
    items,
    totalPrice: items.reduce((n, i) => n + Number(i.price), 0),
    status: 'requested',
    note: '',
    expiryHours: 4,
    createdAt: serverTimestamp(),
  }
}

/** A request as the app sends it: the booking and its hold in one write (BKG-004, C-040). */
function request(db: Db, id: string, b: Record<string, unknown>) {
  const batch = db.batch()
  batch.set(db.doc(`bookings/${id}`), b)
  batch.set(
    db.doc(`slots/${String(b.date)}`),
    { holds: { [id]: { start: b.start, minutes: b.minutes } }, lastHold: id },
    { merge: true },
  )
  return batch.commit()
}

beforeAll(async () => {
  h = await rulesHarness('bkg003-request')
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({
      // Open 10:00–20:00 except Tuesday (closed); break 13:00–14:00; 15-minute steps.
      hours: {
        mon: { open: '10:00', close: '20:00' },
        tue: null,
        wed: { open: '10:00', close: '20:00' },
        thu: { open: '10:00', close: '20:00' },
        fri: { open: '10:00', close: '20:00' },
        sat: { open: '10:00', close: '20:00' },
        sun: { open: '10:00', close: '20:00' },
      },
      breaks: [{ start: '13:00', end: '14:00' }],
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
    await db.doc('categories/hair').set({ name: 'Hair', order: 4 })
    await db
      .doc('services/s4')
      .set({ categoryId: 'hair', name: 'Hair spa', minutes: 45, price: 700, order: 1, visible: true })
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
    await h.allowed('guest', (db) => request(db, 'r-guest', booking(UID.guest)))
    await h.allowed('customer', (db) => request(db, 'r-cust', booking(UID.customer)))
    await h.denied('signedOut', (db) => request(db, 'r-anon', booking('nobody')))
    // Never in someone else's name, never already decided, never with personal or extra fields.
    await h.denied('customer', (db) => request(db, 'r-x', booking(UID.otherCustomer)))
    await h.denied('customer', (db) => request(db, 'r-x', { ...booking(UID.customer), status: 'confirmed' }))
    await h.denied('customer', (db) => request(db, 'r-x', { ...booking(UID.customer), phone: '9876543210' }))
    await h.denied('customer', (db) =>
      request(db, 'r-x', { ...booking(UID.customer), note: 'x'.repeat(301) }),
    )
    // The server's clock decides: no phone-made timestamps, the current expiry rule, inside the booking window.
    await h.denied('customer', (db) =>
      request(db, 'r-x', { ...booking(UID.customer), createdAt: new Date() }),
    )
    await h.denied('customer', (db) => request(db, 'r-x', { ...booking(UID.customer), expiryHours: 72 }))
    await h.denied('customer', (db) => request(db, 'r-x', { ...booking(UID.customer), date: ahead(-1) }))
    await h.denied('customer', (db) => request(db, 'r-x', { ...booking(UID.customer), date: ahead(20) }))
    await h.denied('customer', (db) => request(db, 'r-x', { ...booking(UID.customer), start: '25:00' }))
    // Notice and window boundaries: tomorrow (or the day after) at 11:00 is fine with 2 hours' notice, refused with
    // 72; 15 days ahead is past the 14-day window.
    const near = [1, 2].map(ahead).find((d) => weekday(d) !== 2) ?? ahead(1)
    await h.allowed('customer', (db) => request(db, 'n-ok', booking(UID.customer, [BROW], near)))
    await h.seed((db) => db.doc('settings/parlour').set({ rules: { minNoticeHours: 72 } }, { merge: true }))
    try {
      await h.denied('customer', (db) => request(db, 'n-bad', booking(UID.customer, [BROW], near)))
    } finally {
      await h.seed((db) => db.doc('settings/parlour').set({ rules: { minNoticeHours: 2 } }, { merge: true }))
    }
    await h.denied('customer', (db) => request(db, 'r-x', booking(UID.customer, [BROW], ahead(15))))
    // Audit 12 (C-089): a window longer than 60 days saved before the limit still stops at 60 on the server.
    const open = (from: number) =>
      [0, 1, 2].map((i) => ahead(from + i)).find((d) => weekday(d) !== 2) ?? ahead(from)
    await h.seed((db) => db.doc('settings/parlour').set({ rules: { windowDays: 90 } }, { merge: true }))
    try {
      await h.allowed('customer', (db) => request(db, 'w-ok', booking(UID.customer, [BROW], open(56))))
      await h.denied('customer', (db) => request(db, 'w-bad', booking(UID.customer, [BROW], open(62))))
    } finally {
      await h.seed((db) => db.doc('settings/parlour').set({ rules: { windowDays: 14 } }, { merge: true }))
    }
    // The owner books through her own screens later; as a customer request she is held to the same checks.
    await h.denied('owner', (db) => request(db, 'r-x', booking(UID.customer)))
  })

  it('AC-1: only times the parlour offers can be requested (hours, day off, break, slot step)', async () => {
    await h.allowed('customer', (db) => request(db, 'h-ok', booking(UID.customer, [BROW], DAY, '19:45')))
    await h.allowed('customer', (db) => request(db, 'h-ok2', booking(UID.customer, [BROW], DAY, '14:00')))
    const refused: [string, string, Record<string, unknown>[]][] = [
      [DAY, '09:45', [BROW]], // before opening
      [DAY, '19:30', [FACIAL]], // ends after closing
      [DAY, '12:30', [FACIAL]], // runs into the break
      [DAY, '13:15', [BROW]], // inside the break
      [DAY, '11:07', [BROW]], // off the 15-minute grid
      [DAY, '03:00', [BROW]], // night
      [TUESDAY, '11:00', [BROW]], // weekly day off
    ]
    for (const [date, start, items] of refused)
      await h.denied('customer', (db) => request(db, 'h-bad', booking(UID.customer, items, date, start)))
  })

  it('V-1: tapping the button twice creates one booking, not two', async () => {
    await h.allowed('customer', (db) => request(db, 'once', booking(UID.customer)))
    // The same request sent again (a second tap, or a retry after a lost reply) cannot overwrite or duplicate it.
    await h.denied('customer', (db) => request(db, 'once', booking(UID.customer)))
    await h.denied('customer', (db) => db.doc('bookings/once').update({ note: 'again' }))
  })

  it('V-2: the price and services are stored on the booking at request time', async () => {
    // Items must match the live menu exactly, and the totals must add up.
    await h.allowed('customer', (db) => request(db, 'v2-ok', booking(UID.customer, [GLOW])))
    // Four items from three categories plus a package stay within the rules' lookup limit, and so do four
    // services from four categories (the worst case: settings + 4 services + 4 categories).
    await h.allowed('customer', (db) =>
      request(db, 'v2-four', booking(UID.customer, [FACIAL, LIP, WAX, GLOW], DAY, '14:00')),
    )
    const HAIR = { kind: 'service', id: 's4', name: 'Hair spa', minutes: 45, price: 700 }
    await h.allowed('customer', (db) =>
      request(db, 'v2-worst', booking(UID.customer, [FACIAL, BROW, WAX, HAIR], DAY, '14:00')),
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
      [FACIAL, FACIAL], // the same item twice
    ]
    for (const items of wrong)
      await h.denied('customer', (db) => request(db, 'v2-bad', booking(UID.customer, items)))
    await h.denied('customer', (db) => request(db, 'v2-bad', { ...booking(UID.customer), totalPrice: 1 }))
    await h.denied('customer', (db) => request(db, 'v2-bad', { ...booking(UID.customer), minutes: 15 }))
  })
})
