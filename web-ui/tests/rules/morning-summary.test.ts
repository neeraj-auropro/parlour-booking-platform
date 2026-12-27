// NTF-006 against the Firestore emulator: the Worker's morning summary reading real settings, blocks and bookings
// over REST (as the admin, like the service account), with a fake FCM sender. Runs inside the emulators:
// npm run test:rules
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { firestoreRest } from '../../src/shared/expireRequests'
import { restSummaryStore, sendMorningSummary } from '../../src/shared/morningSummary'
import type { PushMessage, PushSender } from '../../src/shared/pushEvents'
import { FIRESTORE_HOST, rulesHarness, UID, type Harness } from './harness'

const NAME = 'ntf006-summary'
/** Wed 30 Dec 2026 and Thu 31 Dec 2026, parlour time. */
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+05:30`)
let h: Harness
const store = () =>
  restSummaryStore(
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
const booking = (id: string, date: string, status: string) => ({
  customerId: UID.customer,
  date,
  start: id.length % 2 ? '11:00' : '16:30',
  minutes: 60,
  items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
  totalPrice: 900,
  status,
  note: '',
  expiryHours: 4,
  createdAt: new Date('2026-12-25T10:00:00+05:30'),
})

beforeAll(async () => {
  h = await rulesHarness(NAME)
  await h.seed(async (db) => {
    const open = { open: '10:00', close: '20:00' }
    // Open every day but Thursday (the weekly day off).
    await db.doc('settings/parlour').set({
      name: 'Parlour',
      area: 'Your area',
      hours: { mon: open, tue: open, wed: open, thu: null, fri: open, sat: open, sun: open },
    })
    // Fri 1 Jan 2027 is a holiday (a whole-day block); Wed 30 Dec has two closed hours only.
    await db
      .doc('blocks/newyear')
      .set({ from: '2027-01-01', to: '2027-01-01', start: null, end: null, reason: 'Holiday' })
    await db
      .doc('blocks/lunch')
      .set({ from: '2026-12-30', to: '2026-12-30', start: '14:00', end: '16:00', reason: '' })
    // Today (30 Dec): two Confirmed, one Requested; others don't count as today's bookings.
    await db.doc('bookings/c1').set(booking('c1', '2026-12-30', 'confirmed'))
    await db.doc('bookings/c22').set(booking('c22', '2026-12-30', 'confirmed'))
    await db.doc('bookings/r1').set(booking('r1', '2026-12-30', 'requested'))
    await db.doc('bookings/x1').set(booking('x1', '2026-12-30', 'cancelled'))
    await db.doc('bookings/s1').set(booking('s1', '2026-12-30', 'suggested'))
    await db.doc('bookings/d1').set(booking('d1', '2026-12-30', 'declined'))
    // Another day: its Confirmed booking is not today's; its Requested one still waits for her answer.
    await db.doc('bookings/c3').set(booking('c3', '2027-01-02', 'confirmed'))
    await db.doc('bookings/r22').set(booking('r22', '2027-01-02', 'requested'))
    await db.doc('pushTokens/owner').set({ tokens: { 'owner-phone': true } })
    await db.doc(`pushTokens/${UID.customer}`).set({ tokens: { 'her-phone': true } })
  })
})
afterAll(async () => {
  await h.cleanup()
})

describe('NTF-006 on the emulator', () => {
  it("AC-1: at 08:00 on an open day the owner gets today's bookings and pending requests; a second run sends nothing", async () => {
    const { sent, sender } = recorder()
    expect(await sendMorningSummary({ store: store(), sender, now: at('2026-12-30', '08:00') })).toEqual({
      date: '2026-12-30',
      bookings: 2,
      requests: 2,
      sent: 1,
      failed: 0,
      gone: 0,
    })
    expect(sent).toEqual([
      {
        token: 'owner-phone',
        m: {
          title: 'Good morning: your day at the parlour',
          body: '2 bookings today · 2 requests waiting for your answer',
          link: '/owner',
        },
      },
    ])
    expect(await sendMorningSummary({ store: store(), sender, now: at('2026-12-30', '08:05') })).toBeNull()
    expect(sent).toHaveLength(1)
  })

  it('AC-1: no summary on the weekly day off or a whole-day block', async () => {
    const { sent, sender } = recorder()
    expect(await sendMorningSummary({ store: store(), sender, now: at('2026-12-31', '08:00') })).toEqual({
      date: '2026-12-31',
      closed: true,
    })
    expect(await sendMorningSummary({ store: store(), sender, now: at('2027-01-01', '08:00') })).toEqual({
      date: '2027-01-01',
      closed: true,
    })
    expect(sent).toEqual([])
  })
})
