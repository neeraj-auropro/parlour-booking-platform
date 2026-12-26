// CX-011: Book again reads her past booking and the public menu, then sends an ordinary request (BKG-003).
// These are the guarantees rebooking relies on. Rules only — runs inside the emulators: npm run test:rules
import { serverTimestamp } from 'firebase/firestore'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { rulesHarness, UID, type Db, type Harness } from './harness'

let h: Harness
const ahead = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay()
const DAY = [3, 4].map(ahead).find((d) => weekday(d) !== 2) ?? ahead(3)

// Today's menu prices. She paid ₹900 and ₹60 last time.
const FACIAL = { kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 950 }
const BROW = { kind: 'service', id: 's1', name: 'Eyebrow threading', minutes: 15, price: 70 }
const ARMS = { kind: 'service', id: 's3', name: 'Full arms', minutes: 30, price: 350 } // hidden now
const BLEACH = { kind: 'service', id: 's8', name: 'Bleach', minutes: 20, price: 200 } // deleted now

function booking(uid: string, items: Record<string, unknown>[], extra: Record<string, unknown> = {}) {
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
    ...extra,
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

const open = { open: '10:00', close: '20:00' }

beforeAll(async () => {
  h = await rulesHarness('cx011-rebook')
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({
      hours: { mon: open, tue: null, wed: open, thu: open, fri: open, sat: open, sun: open },
      breaks: [],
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
      .set({ categoryId: 'facial', name: 'Fruit facial', minutes: 60, price: 950, order: 1, visible: true })
    await db.doc('services/s1').set({
      categoryId: 'threading',
      name: 'Eyebrow threading',
      minutes: 15,
      price: 70,
      order: 1,
      visible: true,
    })
    await db
      .doc('services/s3')
      .set({ categoryId: 'threading', name: 'Full arms', minutes: 30, price: 350, order: 2, visible: false })
    // Her visit last month, at last month's prices.
    await db.doc('bookings/past').set({
      ...booking(
        UID.customer,
        [
          { ...FACIAL, price: 900 },
          { ...BROW, price: 60 },
        ],
        { date: '2026-11-15', status: 'done', createdAt: new Date('2026-11-10T05:00:00Z') },
      ),
    })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('book again', () => {
  it("AC-1: she can read her past booking and request the same services again at today's prices", async () => {
    // Book again starts from her own booking: only she (and the owner) can read it.
    await h.expect((db) => db.doc('bookings/past').get(), {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'allowed',
      otherCustomer: 'denied',
      owner: 'allowed',
    })
    // The menu it is priced from is public.
    await h.allowed('signedOut', (db) => db.collection('services').get())
    await h.allowed('signedOut', (db) => db.collection('packages').get())
    // The same services at today's prices are accepted…
    await h.allowed('customer', (db) => request(db, 'again', booking(UID.customer, [FACIAL, BROW])))
    // …at last visit's prices they are not.
    await h.denied('customer', (db) =>
      request(
        db,
        'again-old',
        booking(UID.customer, [
          { ...FACIAL, price: 900 },
          { ...BROW, price: 60 },
        ]),
      ),
    )
  })

  it("V-1: a hidden or deleted service can't be requested again", async () => {
    await h.denied('customer', (db) => request(db, 'v-hidden', booking(UID.customer, [FACIAL, ARMS])))
    await h.denied('customer', (db) => request(db, 'v-deleted', booking(UID.customer, [FACIAL, BLEACH])))
    // Left out, the rest goes through.
    await h.allowed('customer', (db) => request(db, 'v-rest', booking(UID.customer, [FACIAL])))
  })
})
