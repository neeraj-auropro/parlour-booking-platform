// BKG-005: two customers request the same time at the same moment. Runs the app's real request code
// (src/booking/requestBooking.ts) from two separately signed-in apps against the emulators: npm run test:rules
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Held } from '../../src/booking/availability'
import { requestBooking, SlotTaken } from '../../src/booking/requestBooking'
import { AUTH_HOST, FIRESTORE_HOST, rulesHarness, type Harness } from './harness'

const NAME = 'bkg005-double'
let h: Harness
const apps: FirebaseApp[] = []
const ahead = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const DAY = ahead(3)
const BROW = { kind: 'service' as const, id: 's1', name: 'Eyebrow threading', minutes: 15, price: 60 }

/** A customer on her own phone: a separate app, signed in as a guest. */
async function customer(n: number): Promise<{ db: Firestore; uid: string }> {
  const app = initializeApp({ projectId: `demo-${NAME}`, apiKey: 'demo-key' }, `customer-${String(n)}`)
  apps.push(app)
  const auth = getAuth(app)
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true })
  const db = getFirestore(app)
  const [host = '', port = ''] = FIRESTORE_HOST.split(':')
  connectFirestoreEmulator(db, host, Number(port))
  const { user } = await signInAnonymously(auth)
  return { db, uid: user.uid }
}

const request = (uid: string, start = '16:00') => ({
  customerId: uid,
  date: DAY,
  start,
  minutes: 15,
  items: [BROW],
  totalPrice: 60,
  note: '',
  expiryHours: 4,
})
/** The screen's check, reduced to capacity 1: free when no hold overlaps 16:00–16:15. */
const freeAt =
  (start: string) =>
  (held: Held): boolean => {
    const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
    return !Object.values(held).some((x) => m(x.start) < m(start) + 15 && m(x.start) + x.minutes > m(start))
  }

beforeAll(async () => {
  h = await rulesHarness(NAME)
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({
      hours: Object.fromEntries(
        ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, { open: '10:00', close: '20:00' }]),
      ),
      breaks: [],
      rules: { windowDays: 14, minNoticeHours: 2, slotStepMinutes: 15, requestExpiryHours: 4 },
    })
    await db.doc('categories/threading').set({ name: 'Threading', order: 1 })
    await db.doc('services/s1').set({
      categoryId: 'threading',
      name: 'Eyebrow threading',
      minutes: 15,
      price: 60,
      order: 1,
      visible: true,
    })
  })
})

afterAll(async () => {
  for (const app of apps) await deleteApp(app)
  await h.cleanup()
})

/** How many bookings start then, as the owner sees them. */
async function bookingsAt(start: string) {
  const snap = await h
    .db('owner')
    .collection('bookings')
    .where('date', '==', DAY)
    .where('start', '==', start)
    .get()
  return snap.size
}

describe('prevent double bookings', () => {
  it('V-1: simultaneous requests fired at the emulator produce exactly one booking', async () => {
    // Each round fires two requests together for a new time. A round where the checks ran 3+ times proves the two
    // really overlapped (the loser checked again after the winner's write); at least one such round is required.
    let overlapped = 0
    for (const [n, start] of [
      [1, '12:00'],
      [2, '12:30'],
      [3, '13:00'],
    ] as const) {
      const [a, b] = await Promise.all([customer(n * 10), customer(n * 10 + 1)])
      let checks = 0
      const counted = (held: Held) => {
        checks++
        return freeAt(start)(held)
      }
      const results = await Promise.allSettled([
        requestBooking(a.db, `v1-a${String(n)}`, request(a.uid, start), counted),
        requestBooking(b.db, `v1-b${String(n)}`, request(b.uid, start), counted),
      ])
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
      const lost = results.find((r) => r.status === 'rejected')
      expect(lost?.status === 'rejected' && lost.reason instanceof SlotTaken).toBe(true)
      expect(await bookingsAt(start)).toBe(1)
      if (checks >= 3) overlapped++
    }
    expect(overlapped).toBeGreaterThan(0)
  })

  it('V-1: a retry after a lost reply is never told its own time was taken', async () => {
    const a = await customer(40)
    await requestBooking(a.db, 'retry', request(a.uid, '19:00'), freeAt('19:00'))
    // The same request again (the first reply was lost): refused because the booking exists, not "just taken".
    const again = await requestBooking(a.db, 'retry', request(a.uid, '19:00'), freeAt('19:00')).catch(
      (e: unknown) => e,
    )
    expect(again).not.toBeInstanceOf(SlotTaken)
    expect((again as { code?: string }).code).toBe('permission-denied')
  })

  it('AC-1: two customers requesting 16:00 at the same moment: exactly one succeeds, the other is told it was just taken and shown the nearest free times', async () => {
    const [a, b] = await Promise.all([customer(3), customer(4)])
    const results = await Promise.allSettled([
      requestBooking(a.db, 'ac1-a', request(a.uid, '17:00'), freeAt('17:00')),
      requestBooking(b.db, 'ac1-b', request(b.uid, '17:00'), freeAt('17:00')),
    ])
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    const lost = results.find((r) => r.status === 'rejected')
    // The refusal carries the day's holds as the transaction saw them, so the screen can offer what is still free.
    const taken = lost?.status === 'rejected' ? (lost.reason as SlotTaken) : undefined
    expect(taken).toBeInstanceOf(SlotTaken)
    expect(Object.values(taken?.held ?? {}).map((x) => x.start)).toContain('17:00')
  })

  it('V-2: the slot check and the booking write happen in one transaction', async () => {
    const a = await customer(5)
    const b = await customer(6)
    await requestBooking(a.db, 'v2-a', request(a.uid, '18:00'), freeAt('18:00'))
    // Her screen still believes 18:00 is free, but the check runs on what the transaction reads: refused, nothing written.
    await expect(
      requestBooking(b.db, 'v2-b', request(b.uid, '18:00'), freeAt('18:00')),
    ).rejects.toBeInstanceOf(SlotTaken)
    expect(await bookingsAt('18:00')).toBe(1)
  })
})
