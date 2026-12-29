// NTF-005 against the Firestore emulator: the Worker's reminder job reading real bookings over REST (as the admin,
// like the service account), with a fake FCM sender. Runs inside the emulators: npm run test:rules
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { firestoreRest } from '../../src/shared/expireRequests'
import type { PushMessage, PushSender } from '../../src/shared/pushEvents'
import { restReminderStore, sendReminders } from '../../src/shared/reminders'
import { FIRESTORE_HOST, rulesHarness, UID, type Harness } from './harness'

const NAME = 'ntf005-reminders'
const HOUR = 3_600_000
const START = new Date('2026-12-30T16:30:00+05:30')
const at = (hoursBefore: number) => new Date(START.getTime() - hoursBefore * HOUR)
let h: Harness
const store = () =>
  restReminderStore(
    firestoreRest({
      base: `http://${FIRESTORE_HOST}/v1/projects/demo-${NAME}/databases/(default)/documents`,
      token: () => Promise.resolve('owner'),
    }),
  )
const recorder = () => {
  const sent: { token: string; m: PushMessage }[] = []
  const sender: PushSender = {
    send: (token, m) => {
      sent.push({ token, m })
      return Promise.resolve('sent')
    },
  }
  return { sent, sender }
}
const booking = (extra: Record<string, unknown>) => ({
  customerId: UID.customer,
  date: '2026-12-30',
  start: '16:30',
  minutes: 60,
  items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
  totalPrice: 900,
  status: 'confirmed',
  note: '',
  expiryHours: 4,
  createdAt: new Date('2026-12-25T10:00:00+05:30'),
  confirmedAt: new Date('2026-12-25T11:00:00+05:30'),
  ...extra,
})

beforeAll(async () => {
  h = await rulesHarness(NAME)
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({ name: 'Parlour', area: 'Your area' })
    await db.doc('bookings/b1').set(booking({}))
    // V-1: cancelled after being confirmed — never reminded.
    await db.doc('bookings/gone').set(booking({ status: 'cancelled', cancelledAt: new Date() }))
    // V-1: moved from 30 Dec 16:30 to 31 Dec 11:00 — nothing at the old time.
    await db.doc('bookings/moved').set(booking({ date: '2026-12-31', start: '11:00', rescheduledAt: at(30) }))
    // An accepted suggestion (BKG-009) for 30 Dec 10:00, accepted at 29 Dec 12:00 — after its 24-hour time
    // (29 Dec 10:00), so no "tomorrow" reminder hours later (it has acceptedAt, never confirmedAt).
    const accepted: Record<string, unknown> = booking({
      start: '10:00',
      acceptedAt: new Date('2026-12-29T12:00:00+05:30'),
    })
    delete accepted.confirmedAt
    await db.doc('bookings/accepted').set(accepted)
    // Another day entirely: not read.
    await db.doc('bookings/later').set(booking({ date: '2027-01-05' }))
    await db.doc(`pushTokens/${UID.customer}`).set({ tokens: { 'her-phone': true } })
  })
})
afterAll(async () => {
  await h.cleanup()
})

describe('NTF-005 on the emulator', () => {
  it('AC-1: the day before, her phone gets the reminder with the address and map link; a second run sends nothing', async () => {
    const { sent, sender } = recorder()
    // 24 h before b1 (30 Dec 16:30); 'moved' (31 Dec 11:00) is not due until 30 Dec 11:00; 'accepted' is skipped.
    expect(await sendReminders({ store: store(), sender, now: at(24) })).toEqual([
      { bookingId: 'b1', kind: '24h', sent: 1, failed: 0, gone: 0 },
    ])
    expect(sent).toEqual([
      {
        token: 'her-phone',
        m: {
          title: 'Reminder: your appointment is tomorrow',
          body: 'Fruit facial · Wed 30 Dec · 4:30 PM · Parlour, Your area',
          link: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Parlour, Your area')}`,
        },
      },
    ])
    expect(await sendReminders({ store: store(), sender, now: at(23.9) })).toEqual([])
    expect(sent).toHaveLength(1)
  })

  it('V-1: a cancelled or rescheduled booking never sends the old reminder (Firestore keeps each to once)', async () => {
    const { sent, sender } = recorder()
    // 2 h before 30 Dec 16:30: b1's second reminder, and the moved booking's 24-hour one for its NEW time.
    const r = await sendReminders({ store: store(), sender, now: at(2) })
    expect(r).toEqual(
      expect.arrayContaining([
        { bookingId: 'b1', kind: '2h', sent: 1, failed: 0, gone: 0 },
        { bookingId: 'moved', kind: '24h', sent: 1, failed: 0, gone: 0 },
      ]),
    )
    expect(r).toHaveLength(2)
    expect(sent.map((s) => s.m.body).sort()).toEqual([
      'Fruit facial · Thu 31 Dec · 11:00 AM · Parlour, Your area',
      'Fruit facial · Wed 30 Dec · 4:30 PM · Parlour, Your area',
    ])
    // Nothing for the cancelled one, ever; and running again sends nothing.
    expect(await sendReminders({ store: store(), sender, now: at(1) })).toEqual([])
    expect(sent).toHaveLength(2)
  })
})

// Audit 29 Dec, finding 6 (Spark's 50,000 reads a day): a run reads only the bookings whose reminder time has come
// since the last run, not every confirmed booking of today and tomorrow again every few minutes.
describe('NTF-005 read cost on the emulator', () => {
  const COST = 'ntf005-reads'
  const DAY = '2027-01-05'
  const TIMES = ['10:00', '10:30', '11:00', '11:30', '12:00', '12:30', '13:00', '13:30', '14:00', '14:30']
  let c: Harness
  beforeAll(async () => {
    c = await rulesHarness(COST)
    await c.seed(async (db) => {
      await db.doc('settings/parlour').set({ name: 'Parlour', area: 'Your area' })
      for (const [i, start] of TIMES.entries())
        await db.doc(`bookings/r${String(i)}`).set(booking({ date: DAY, start }))
      await db.doc(`pushTokens/${UID.customer}`).set({ tokens: { 'her-phone': true } })
    })
  })
  afterAll(async () => {
    await c.cleanup()
  })

  it('a day of 15-minute runs reads each booking about once per reminder, and sends every reminder once', async () => {
    let bookingReads = 0
    // What Firestore bills: each query at least one read (even an empty one), plus the cursor read.
    let billed = 0
    const counting: typeof fetch = async (input, init) => {
      const res = await fetch(input, init)
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.endsWith(':runQuery')) {
        const rows = (await res.clone().json()) as { document?: { name: string } }[]
        const docs = rows.filter((r) => r.document?.name.includes('/bookings/')).length
        bookingReads += docs
        billed += Math.max(1, docs)
      } else if (url.endsWith('/jobs/reminders')) billed += 1
      return res
    }
    const fs = firestoreRest({
      base: `http://${FIRESTORE_HOST}/v1/projects/demo-${COST}/databases/(default)/documents`,
      token: () => Promise.resolve('owner'),
      fetch: counting,
    })
    const { sent, sender } = recorder()
    let runs = 0
    // From 4 Jan 08:00 to 5 Jan 15:00 (India time), every 15 minutes: 125 runs.
    for (
      let t = Date.parse('2027-01-04T08:00:00+05:30');
      t <= Date.parse('2027-01-05T15:00:00+05:30');
      t += 15 * 60_000
    ) {
      runs++
      await sendReminders({ store: restReminderStore(fs), sender, now: new Date(t) })
    }
    // Every booking got its two reminders, once each.
    expect(sent).toHaveLength(2 * TIMES.length)
    // Each reminder needs its booking read once (a little slack for a run that lands exactly on a reminder time).
    expect(bookingReads).toBeLessThanOrEqual(2 * TIMES.length + 4)
    // Billed: about 3 a run (the cursor and a query per reminder), plus those bookings — 378 here, against 1,250
    // when every run read every booking of today and tomorrow (C-091).
    expect(billed).toBeLessThanOrEqual(3 * runs + 2 * TIMES.length + 4)
  })
})
