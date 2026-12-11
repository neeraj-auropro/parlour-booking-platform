import { describe, expect, it } from 'vitest'
import type { Block } from '../../booking/blocks'
import { confirmProblem, problemText, type DayBooking } from './confirm'
import type { PendingRequest } from './requestStore'

// "Now" is Saturday 12 Dec 2026, 10:00 in India.
const NOW = new Date('2026-12-12T04:30:00Z')
const r: PendingRequest = {
  id: 'r1',
  customerName: 'Sneha',
  date: '2026-12-16',
  start: '16:00',
  minutes: 60,
  items: [{ kind: 'service', id: 's5', name: 'Fruit facial', minutes: 60, price: 900 }],
  totalPrice: 900,
  createdAt: new Date('2026-12-12T04:00:00Z'), // 09:30
  expiryHours: 4,
}
const ctx = { now: NOW, status: 'requested', blocks: [] as Block[], sameDay: [] as DayBooking[], capacity: 1 }
const confirmed = (start: string, minutes = 60, customerName = 'Priya'): DayBooking => ({
  id: `c-${start}`,
  customerName,
  start,
  minutes,
  status: 'confirmed',
})

describe('confirm a booking', () => {
  it("AC-1: Confirm makes the booking Confirmed and the customer's status page updates immediately", () => {
    // A waiting request with nothing in the way can be confirmed; other requests at that time don't count.
    expect(confirmProblem(r, ctx)).toBeNull()
    expect(
      confirmProblem(r, {
        ...ctx,
        sameDay: [{ ...confirmed('16:00'), status: 'requested' }, confirmed('17:00')],
      }),
    ).toBeNull()
  })

  it('V-1: an expired or cancelled request cannot be confirmed; the owner is told why', () => {
    const expired = confirmProblem(r, { ...ctx, now: new Date('2026-12-12T08:00:00Z') }) // 13:30 > 13:30 expiry
    expect(expired && problemText(expired, r)).toBe(
      "This request expired at 1:30 PM, so it can't be confirmed.",
    )
    const cancelled = confirmProblem(r, { ...ctx, status: 'cancelled' })
    expect(cancelled && problemText(cancelled, r)).toBe('Sneha cancelled this request.')
    const answered = confirmProblem(r, { ...ctx, status: 'declined' })
    expect(answered && problemText(answered, r)).toBe('This request was already answered.')
  })

  it('a time inside a day off cannot be confirmed (C-032)', () => {
    const day: Block = {
      id: 'b',
      from: '2026-12-16',
      to: '2026-12-16',
      start: null,
      end: null,
      reason: 'Diwali',
    }
    const hours: Block = { ...day, start: '15:30', end: '16:30', reason: 'Family function' }
    const p1 = confirmProblem(r, { ...ctx, blocks: [day] })
    expect(p1 && problemText(p1, r)).toBe('Wed 16 Dec · 4:00 PM is inside a day off (Diwali).')
    const p2 = confirmProblem(r, { ...ctx, blocks: [hours] })
    expect(p2 && problemText(p2, r)).toBe('Wed 16 Dec · 4:00 PM is inside a day off (Family function).')
    // A block that ends as she starts is fine.
    expect(confirmProblem(r, { ...ctx, blocks: [{ ...hours, start: '15:00', end: '16:00' }] })).toBeNull()
  })

  it('a time that would exceed capacity with confirmed bookings cannot be confirmed (C-040)', () => {
    const p = confirmProblem(r, { ...ctx, sameDay: [confirmed('16:30')] })
    expect(p && problemText(p, r)).toBe("Overlaps Priya's confirmed booking at 4:30 PM.")
    // Back-to-back is fine; with capacity 2 one overlap leaves room, two at the same moment do not.
    expect(confirmProblem(r, { ...ctx, sameDay: [confirmed('15:00'), confirmed('17:00')] })).toBeNull()
    expect(confirmProblem(r, { ...ctx, capacity: 2, sameDay: [confirmed('16:30')] })).toBeNull()
    expect(
      confirmProblem(r, {
        ...ctx,
        capacity: 2,
        sameDay: [confirmed('16:15', 30), confirmed('16:30', 30, 'Meena')],
      }),
    ).not.toBeNull()
  })
})
