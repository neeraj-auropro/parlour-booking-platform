// SET-011: request expiry and cancellation cut-off on settings/parlour.rules.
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
  h = await rulesHarness('set011-request-rules')
  await h.seed((db) => db.doc('settings/parlour').set({ name: 'Parlour', rules: RULES }))
})

afterAll(async () => {
  await h.cleanup()
})

describe('request rules', () => {
  it('AC-1: an expiry of 3 hours and a cancellation cutoff of 4 hours → new requests and cancellations follow them, and customers see the rules before booking', async () => {
    await h.allowed('owner', (db) =>
      db.doc('settings/parlour').update({ 'rules.requestExpiryHours': 3, 'rules.cancelCutoffHours': 4 }),
    )
    await h.allowed('signedOut', async (db) => {
      const rules = (await db.doc('settings/parlour').get()).get('rules') as typeof RULES
      expect(rules.requestExpiryHours).toBe(3)
      expect(rules.cancelCutoffHours).toBe(4)
    })
    for (const who of ['signedOut', 'guest', 'customer', 'otherCustomer'] as const) {
      await h.denied(who, (db) => db.doc('settings/parlour').update({ 'rules.cancelCutoffHours': 0 }))
    }
  })

  it('AC-1: expiry is 1–72 whole hours and the cut-off 0–72 whole hours', async () => {
    const bad: Record<string, unknown>[] = [
      { 'rules.requestExpiryHours': 0 },
      { 'rules.requestExpiryHours': 73 },
      { 'rules.requestExpiryHours': 2.5 },
      { 'rules.cancelCutoffHours': -1 },
      { 'rules.cancelCutoffHours': 73 },
      { 'rules.cancelCutoffHours': '4' },
    ]
    for (const change of bad) {
      await h.denied('owner', (db) => db.doc('settings/parlour').update(change))
    }
    await h.allowed('owner', (db) =>
      db.doc('settings/parlour').update({ 'rules.requestExpiryHours': 72, 'rules.cancelCutoffHours': 0 }),
    )
    await h.allowed('owner', (db) =>
      db.doc('settings/parlour').update({ 'rules.requestExpiryHours': 1, 'rules.cancelCutoffHours': 72 }),
    )
  })
})
