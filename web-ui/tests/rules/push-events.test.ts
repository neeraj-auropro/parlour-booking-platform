// NTF-004 against the Firestore emulator: the Worker's push core reading real documents over REST (as the admin, like
// the service account), with a fake FCM sender. Plus: phone tokens are never readable or writable from the app.
// Runs inside the emulators: npm run test:rules
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { firestoreRest } from '../../src/shared/expireRequests'
import { pushEvent, restPushStore, type PushMessage, type PushSender } from '../../src/shared/pushEvents'
import { FIRESTORE_HOST, rulesHarness, UID, type Harness } from './harness'

const NAME = 'ntf004-push'
/** When owner2 signed out everywhere: her sessions from before it are no longer hers (ACC-001, firestore.rules). */
const CUT = Date.now() - 600_000
let h: Harness
const store = () =>
  restPushStore(
    firestoreRest({
      base: `http://${FIRESTORE_HOST}/v1/projects/demo-${NAME}/databases/(default)/documents`,
      token: () => Promise.resolve('owner'),
    }),
  )
const recorder = (answers: ('sent' | 'gone' | 'failed')[] = []) => {
  const sent: { token: string; message: PushMessage }[] = []
  const sender: PushSender = {
    send: (token, message) => {
      sent.push({ token, message })
      return Promise.resolve(answers.shift() ?? 'sent')
    },
  }
  return { sent, sender }
}

beforeAll(async () => {
  h = await rulesHarness(NAME)
  await h.seed(async (db) => {
    await db.doc('bookings/b1').set({
      customerId: UID.customer,
      date: '2026-12-30',
      start: '16:30',
      minutes: 60,
      items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
      totalPrice: 900,
      status: 'confirmed',
      note: '',
      expiryHours: 4,
      createdAt: new Date(),
      confirmedAt: new Date(),
    })
    await db.doc(`notifications/${UID.customer}/items/b1_confirmed`).set({
      bookingId: 'b1',
      kind: 'confirmed',
      date: '2026-12-30',
      start: '16:30',
      at: new Date(),
      read: false,
    })
    await db.doc(`pushTokens/${UID.customer}`).set({ tokens: { 'her-phone': true } })
    // Audit 14: an owner who used "sign out everywhere" (sessionsValidAfter), and a declined booking to push.
    await db
      .doc('users/owner2')
      .set({ role: 'owner', email: 'owner2@parlour.test', sessionsValidAfter: new Date(CUT) })
    await db.doc('bookings/b2').set({
      customerId: UID.customer,
      date: '2026-12-30',
      start: '17:30',
      minutes: 60,
      items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
      totalPrice: 900,
      status: 'declined',
      note: '',
      expiryHours: 4,
      createdAt: new Date(),
      declinedAt: new Date(),
    })
    await db.doc(`notifications/${UID.customer}/items/b2_declined`).set({
      bookingId: 'b2',
      kind: 'declined',
      date: '2026-12-30',
      start: '17:30',
      at: new Date(),
      read: false,
    })
  })
})
afterAll(async () => {
  await h.cleanup()
})

describe('NTF-004 on the emulator', () => {
  it('AC-1: the owner’s confirmation pushes the customer’s phone with the service, date and time, opening the booking', async () => {
    const { sent, sender } = recorder()
    const r = await pushEvent(
      { store: store(), sender, now: new Date() },
      { uid: UID.owner },
      'b1',
      'confirmed',
    )
    expect(r).toEqual({ status: 'done', sent: 1, failed: 0 })
    expect(sent).toEqual([
      {
        token: 'her-phone',
        message: {
          title: 'Your booking is confirmed',
          body: 'Fruit facial · Wed 30 Dec · 4:30 PM',
          link: '/booking/b1',
        },
      },
    ])
  })

  it('V-1: asking again for the same change sends nothing (Firestore keeps it to once)', async () => {
    const { sent, sender } = recorder()
    const r = await pushEvent(
      { store: store(), sender, now: new Date() },
      { uid: UID.customer },
      'b1',
      'confirmed',
    )
    expect(r).toEqual({ status: 'refused', reason: 'duplicate' })
    expect(sent).toEqual([])
  })

  it('AC-2: a failed delivery is retried once, and the in-app notification still stands', async () => {
    // A fresh change of the same kind (its bell item rewritten with a new time) may push again.
    await h.seed((db) =>
      db.doc(`notifications/${UID.customer}/items/b1_confirmed`).update({ at: new Date(Date.now() - 1000) }),
    )
    const { sent, sender } = recorder(['failed', 'failed'])
    const r = await pushEvent(
      { store: store(), sender, now: new Date() },
      { uid: UID.owner },
      'b1',
      'confirmed',
    )
    expect(r).toEqual({ status: 'done', sent: 0, failed: 1 })
    expect(sent).toHaveLength(2)
    const item = await h.db('customer').doc(`notifications/${UID.customer}/items/b1_confirmed`).get()
    expect(item.exists).toBe(true)
    expect(item.get('read')).toBe(false)
  })

  it('V-1: a signed-in user not involved in the booking cannot make it send anything', async () => {
    const { sent, sender } = recorder()
    const r = await pushEvent(
      { store: store(), sender, now: new Date() },
      { uid: UID.otherCustomer },
      'b1',
      'confirmed',
    )
    expect(r.status).toBe('refused')
    // Nor for a change that never happened (no bell item).
    const r2 = await pushEvent(
      { store: store(), sender, now: new Date() },
      { uid: UID.owner },
      'b1',
      'declined',
    )
    expect(r2.status).toBe('refused')
    expect(sent).toEqual([])
  })

  it('V-1: phone tokens are not readable or writable from the app by anyone (the Worker reads them as admin)', async () => {
    const NOBODY = {
      signedOut: 'denied',
      guest: 'denied',
      otherGuest: 'denied',
      customer: 'denied',
      otherCustomer: 'denied',
      owner: 'denied',
    } as const
    await h.expect((db) => db.doc(`pushTokens/${UID.customer}`).get(), NOBODY)
    await h.expect((db) => db.doc(`pushTokens/${UID.customer}`).set({ tokens: { x: true } }), NOBODY)
    // Nor can anyone pre-create the once-only records to block pushes.
    await h.expect((db) => db.doc('pushSent/x').set({}), NOBODY)
    // The reminder job's cursor (audit 29 Dec, finding 6) is the Worker's alone too.
    await h.expect((db) => db.doc('jobs/reminders').get(), NOBODY)
    await h.expect((db) => db.doc('jobs/reminders').set({ upTo: new Date() }), NOBODY)
  })

  it('V-1 (audit 29 Dec, 14): an owner session from before "sign out everywhere" cannot push as the owner', async () => {
    const { sent, sender } = recorder()
    const call = (authTime: Date) =>
      pushEvent({ store: store(), sender, now: new Date() }, { uid: 'owner2', authTime }, 'b2', 'declined')
    // Signed in an hour before she signed out everywhere: refused, nothing sent (the rules refuse that session too).
    expect(await call(new Date(CUT - 3_600_000))).toEqual({ status: 'refused', reason: 'caller' })
    expect(sent).toEqual([])
    // Signed in at the very moment she signed out everywhere: not after it, so refused (the rules: strictly later).
    expect(await call(new Date(CUT))).toEqual({ status: 'refused', reason: 'caller' })
    // Signed in again afterwards: hers.
    expect(await call(new Date(CUT + 60_000))).toEqual({ status: 'done', sent: 1, failed: 0 })
  })
})
