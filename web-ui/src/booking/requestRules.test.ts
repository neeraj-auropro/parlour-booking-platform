import { describe, expect, it } from 'vitest'
import { canCancel, requestExpiresAt, rulesForCustomers } from './requestRules'

const rules = { windowDays: 14, minNoticeHours: 2, requestExpiryHours: 3, cancelCutoffHours: 4 }

describe('request rules', () => {
  it('AC-1: an expiry of 3 hours and a cancellation cutoff of 4 hours → new requests and cancellations follow them, and customers see the rules before booking', () => {
    // A request made at 10:00 India time waits until 13:00, then expires.
    expect(requestExpiresAt(new Date('2026-12-15T04:30:00Z'), rules).toISOString()).toBe(
      '2026-12-15T07:30:00.000Z',
    )
    // A booking at 18:00 can be cancelled until 14:00, not after.
    const start = new Date('2026-12-15T12:30:00Z') // 18:00 in India
    expect(canCancel(start, new Date('2026-12-15T08:00:00Z'), rules)).toBe(true) // 13:30
    expect(canCancel(start, new Date('2026-12-15T08:30:00Z'), rules)).toBe(true) // 14:00 exactly
    expect(canCancel(start, new Date('2026-12-15T08:31:00Z'), rules)).toBe(false) // 14:01
    expect(canCancel(start, new Date('2026-12-15T13:00:00Z'), rules)).toBe(false) // after it started
    expect(rulesForCustomers(rules)).toEqual([
      'Book at least 2 hours ahead, up to 14 days.',
      'The parlour answers within 3 hours, or the request is declined.',
      'You can cancel up to 4 hours before your appointment.',
    ])
  })

  it('AC-1: no cut-off means cancelling any time before the start; singular wording', () => {
    const start = new Date('2026-12-15T12:30:00Z')
    const anyTime = { windowDays: 1, minNoticeHours: 0, requestExpiryHours: 1, cancelCutoffHours: 0 }
    expect(canCancel(start, new Date('2026-12-15T12:30:00Z'), anyTime)).toBe(true)
    expect(canCancel(start, new Date('2026-12-15T12:31:00Z'), anyTime)).toBe(false)
    expect(rulesForCustomers(anyTime)).toEqual([
      'Book any time up to 1 day ahead.',
      'The parlour answers within 1 hour, or the request is declined.',
      'You can cancel any time before your appointment.',
    ])
  })
})
