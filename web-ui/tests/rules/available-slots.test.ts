// BKG-002: everything the time picker reads is public, and no customer can change availability.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, type Harness, type Identity, type Outcome } from './harness'

let h: Harness
const EVERYONE: Record<Identity, Outcome> = {
  signedOut: 'allowed',
  guest: 'allowed',
  otherGuest: 'allowed',
  customer: 'allowed',
  otherCustomer: 'allowed',
  owner: 'allowed',
}
const NOBODY: Record<Identity, Outcome> = {
  signedOut: 'denied',
  guest: 'denied',
  otherGuest: 'denied',
  customer: 'denied',
  otherCustomer: 'denied',
  owner: 'denied',
}

beforeAll(async () => {
  h = await rulesHarness('bkg002-slots')
  await h.seed(async (db) => {
    await db.doc('settings/parlour').set({
      hours: Object.fromEntries(
        ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, { open: '10:00', close: '20:00' }]),
      ),
      breaks: [],
      rules: { windowDays: 14, minNoticeHours: 2, slotStepMinutes: 15 },
    })
    await db
      .doc('blocks/b1')
      .set({ from: '2026-12-20', to: '2026-12-20', start: null, end: null, reason: 'Holiday' })
    await db.doc('slots/2026-12-16').set({ holds: { b1: { start: '16:00', minutes: 60 } } })
  })
})

afterAll(async () => {
  await h.cleanup()
})

describe('available slots rules', () => {
  it('AC-1: only start times where the whole duration fits are shown, and full times appear greyed out', async () => {
    // Hours, breaks, rules, blocks and holds are readable by anyone, signed in or not.
    await h.expect((db) => db.doc('settings/parlour').get(), EVERYONE)
    await h.expect((db) => db.collection('blocks').get(), EVERYONE)
    await h.expect((db) => db.doc('slots/2026-12-16').get(), EVERYONE)
    await h.allowed('signedOut', async (db) => {
      expect((await db.doc('slots/2026-12-16').get()).get('holds')).toEqual({
        b1: { start: '16:00', minutes: 60 },
      })
    })
  })

  it('AC-2: a slot that becomes full greys out without a refresh', async () => {
    // Holds are added only together with a new booking (BKG-004); only the owner can free time, by removing a
    // hold when she declines (BKG-008). No customer can mark slots free or full.
    await h.expect((db) => db.doc('slots/2026-12-16').set({ holds: {} }), { ...NOBODY, owner: 'allowed' })
    await h.expect(
      (db) => db.doc('slots/2026-12-17').set({ holds: { x: { start: '10:00', minutes: 600 } } }),
      NOBODY,
    )
  })

  it('V-1: a slot that fits only until closing time minus 10 minutes is not offered for a 15-minute service', async () => {
    // The closing time customers read cannot be changed by them.
    await h.expect((db) => db.doc('settings/parlour').update({ 'hours.mon.close': '23:00' }), {
      ...NOBODY,
      owner: 'allowed',
    })
  })

  it('V-2: past times today are never shown', async () => {
    // The notice customers read cannot be changed by them.
    await h.expect((db) => db.doc('settings/parlour').update({ 'rules.minNoticeHours': 0 }), {
      ...NOBODY,
      owner: 'allowed',
    })
  })
})
