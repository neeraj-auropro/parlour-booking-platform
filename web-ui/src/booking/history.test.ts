import { describe, expect, it } from 'vitest'
import type { SavedBooking } from './bookingStore'
import { splitHistory } from './history'

const base: SavedBooking = {
  customerId: 'c1',
  date: '2026-12-16',
  start: '16:00',
  minutes: 60,
  items: [],
  totalPrice: 900,
  note: '',
  expiryHours: 4,
  status: 'confirmed',
  createdAt: null,
}
const at = (id: string, date: string, start: string, status: string) => ({
  id,
  booking: { ...base, date, start, status },
})
// Wed 16 Dec 2026, 16:30 in India: the 16:00 booking has started.
const NOW = new Date('2026-12-16T11:00:00Z')

describe('booking history (CX-010)', () => {
  it('AC-1: upcoming bookings come first, soonest first; past ones after, most recent first', () => {
    const { upcoming, past } = splitHistory(
      [
        at('later', '2026-12-20', '11:00', 'confirmed'),
        at('soon', '2026-12-16', '18:00', 'requested'),
        at('suggested', '2026-12-18', '10:00', 'suggested'),
        at('started', '2026-12-16', '16:00', 'confirmed'),
        at('old', '2026-11-02', '12:00', 'done'),
        at('cancelled-future', '2026-12-22', '12:00', 'cancelled'),
        at('declined', '2026-12-10', '09:00', 'declined'),
        at('no-show', '2026-12-12', '15:00', 'no-show'),
        at('expired', '2026-12-14', '17:00', 'expired'),
      ],
      NOW,
    )
    expect(upcoming.map((r) => r.id)).toEqual(['soon', 'suggested', 'later'])
    expect(past.map((r) => r.id)).toEqual([
      'cancelled-future',
      'started',
      'expired',
      'no-show',
      'declined',
      'old',
    ])
  })

  it('AC-1: the boundary is India time, whatever zone the phone is in', () => {
    // 15:59 in India: the 16:00 booking is still upcoming; at 16:00 it is past.
    const b = [at('b', '2026-12-16', '16:00', 'confirmed')]
    expect(splitHistory(b, new Date('2026-12-16T10:29:00Z')).upcoming).toHaveLength(1)
    expect(splitHistory(b, new Date('2026-12-16T10:30:00Z')).past).toHaveLength(1)
  })

  it('AC-1: just after midnight in India is still the evening before in UTC; India time decides', () => {
    // Thu 17 Dec 01:00 in India is Wed 16 Dec 19:30 UTC; at 20:00 UTC (01:30 in India) it has started.
    const b = [at('night', '2026-12-17', '01:00', 'confirmed')]
    expect(splitHistory(b, new Date('2026-12-16T20:00:00Z')).past).toHaveLength(1)
    expect(splitHistory(b, new Date('2026-12-16T19:00:00Z')).upcoming).toHaveLength(1)
  })

  it('AC-1: a booking with a missing date or time is listed last in Past, never in Upcoming', () => {
    const { upcoming, past } = splitHistory(
      [
        at('broken', '', '', 'confirmed'),
        at('old', '2026-11-02', '12:00', 'done'),
        at('newer', '2026-12-10', '09:00', 'declined'),
      ],
      NOW,
    )
    expect(upcoming).toEqual([])
    expect(past.map((r) => r.id)).toEqual(['newer', 'old', 'broken'])
  })

  it('AC-1: no bookings, two empty lists', () => {
    expect(splitHistory([], NOW)).toEqual({ upcoming: [], past: [] })
  })
})
