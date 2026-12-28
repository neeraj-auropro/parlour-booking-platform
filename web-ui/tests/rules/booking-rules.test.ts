// SET-010: the owner sets the booking window, minimum notice and slot step on settings/parlour.rules.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { rulesHarness, type Harness } from './harness'

let h: Harness
const RULES = {
  windowDays: 14,
  minNoticeHours: 2,
  slotStepMinutes: 15,
  requestExpiryHours: 4,
  cancelCutoffHours: 3,
}

beforeAll(async () => {
  h = await rulesHarness('set010-booking-rules')
  await h.seed((db) => db.doc('settings/parlour').set({ name: 'Parlour', rules: RULES }))
})

afterAll(async () => {
  await h.cleanup()
})

describe('booking window rules', () => {
  it('AC-1: a window of 30 days and notice of 2 hours → nothing earlier than 2 hours from now or later than 30 days ahead is offered', async () => {
    await h.allowed('owner', (db) =>
      db
        .doc('settings/parlour')
        .update({ 'rules.windowDays': 30, 'rules.minNoticeHours': 2, 'rules.slotStepMinutes': 30 }),
    )
    await h.allowed('signedOut', async (db) => {
      expect((await db.doc('settings/parlour').get()).get('rules')).toEqual({
        ...RULES,
        windowDays: 30,
        slotStepMinutes: 30,
      })
    })
    for (const who of ['signedOut', 'guest', 'customer', 'otherCustomer'] as const) {
      await h.denied(who, (db) => db.doc('settings/parlour').update({ 'rules.windowDays': 365 }))
    }
  })

  it('AC-1: the window, notice and step must be sensible whole numbers', async () => {
    const bad: Record<string, unknown>[] = [
      { 'rules.windowDays': 0 },
      { 'rules.windowDays': 61 },
      { 'rules.windowDays': 366 },
      { 'rules.windowDays': 7.5 },
      { 'rules.windowDays': '30' },
      { 'rules.minNoticeHours': -1 },
      { 'rules.minNoticeHours': 73 },
      { 'rules.slotStepMinutes': 7 },
      { 'rules.slotStepMinutes': 0 },
      { 'rules.requestExpiryHours': -1 },
      { 'rules.cancelCutoffHours': 'x' },
      { 'rules.surprise': 1 },
      { rules: 'none' },
    ]
    for (const change of bad) {
      await h.denied('owner', (db) => db.doc('settings/parlour').update(change))
    }
    for (const step of [5, 10, 15, 20, 30, 60]) {
      await h.allowed('owner', (db) => db.doc('settings/parlour').update({ 'rules.slotStepMinutes': step }))
    }
    await h.allowed('owner', (db) =>
      db.doc('settings/parlour').update({ 'rules.windowDays': 60, 'rules.minNoticeHours': 0 }),
    )
    // Other settings changes are not blocked by the rules map.
    await h.allowed('owner', (db) => db.doc('settings/parlour').update({ name: 'Parlour 2' }))
  })

  it('AC-1: on a fresh database the owner can save one rule on its own', async () => {
    await h.seed((db) => db.doc('settings/parlour').delete())
    await h.allowed('owner', (db) =>
      db.doc('settings/parlour').set({ rules: { windowDays: 30 } }, { mergeFields: ['rules.windowDays'] }),
    )
    await h.seed((db) => db.doc('settings/parlour').set({ name: 'Parlour', rules: { slotStepMinutes: 7 } }))
    // A broken value saved elsewhere never blocks saving another rule; saving it again must be valid.
    await h.allowed('owner', (db) => db.doc('settings/parlour').update({ 'rules.windowDays': 30 }))
    await h.denied('owner', (db) => db.doc('settings/parlour').update({ 'rules.slotStepMinutes': 8 }))
    await h.allowed('owner', (db) => db.doc('settings/parlour').update({ 'rules.slotStepMinutes': 15 }))
    await h.seed((db) =>
      db.doc('settings/parlour').set({ name: 'Parlour', rules: { ...RULES, requestExpiryHours: '4' } }),
    )
    await h.allowed('owner', (db) => db.doc('settings/parlour').update({ 'rules.minNoticeHours': 3 }))
    await h.seed((db) => db.doc('settings/parlour').set({ name: 'Parlour', rules: RULES }))
  })

  it('audit 12: the window is at most 60 days, the most customers are offered; a longer one saved earlier never blocks another rule', async () => {
    await h.allowed('owner', (db) => db.doc('settings/parlour').update({ 'rules.windowDays': 60 }))
    await h.denied('owner', (db) => db.doc('settings/parlour').update({ 'rules.windowDays': 61 }))
    await h.seed((db) =>
      db.doc('settings/parlour').set({ name: 'Parlour', rules: { ...RULES, windowDays: 90 } }),
    )
    await h.allowed('owner', (db) => db.doc('settings/parlour').update({ 'rules.minNoticeHours': 3 }))
    await h.seed((db) => db.doc('settings/parlour').set({ name: 'Parlour', rules: RULES }))
  })
})
