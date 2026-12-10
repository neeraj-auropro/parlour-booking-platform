import { describe, expect, it } from 'vitest'
import { bookingsInBlock, dayClosure, openTimes, timeClosures, type Block, type BookingTime } from './blocks'

const diwali: Block = {
  id: 'b1',
  from: '2026-12-20',
  to: '2026-12-22',
  start: null,
  end: null,
  reason: 'Diwali holiday',
}
const wedding: Block = {
  id: 'b2',
  from: '2026-12-15',
  to: '2026-12-15',
  start: '14:00',
  end: '17:00',
  reason: '',
}

describe('blocked dates', () => {
  it('AC-1: a blocked date shows as closed with the reason the owner chose to show', () => {
    expect(dayClosure('2026-12-20', [diwali])).toEqual({ reason: 'Diwali holiday' })
    expect(dayClosure('2026-12-22', [diwali])).toEqual({ reason: 'Diwali holiday' })
    expect(dayClosure('2026-12-19', [diwali])).toBeNull()
    expect(dayClosure('2026-12-23', [diwali])).toBeNull()
    // No reason given → "Closed".
    expect(dayClosure('2026-12-20', [{ ...diwali, reason: '  ' }])).toEqual({ reason: 'Closed' })
    // A time range closes only those hours, not the day — and customers see its reason for those hours.
    expect(dayClosure('2026-12-15', [wedding])).toBeNull()
    expect(timeClosures('2026-12-15', [{ ...wedding, reason: 'Family function' }, diwali])).toEqual([
      { start: '14:00', end: '17:00', reason: 'Family function' },
    ])
    expect(timeClosures('2026-12-15', [wedding])).toEqual([
      { start: '14:00', end: '17:00', reason: 'Closed' },
    ])
    expect(timeClosures('2026-12-16', [wedding])).toEqual([])
  })

  it('AC-1: start times overlapping a time-range block are not offered; whole days offer none', () => {
    const times = ['12:00', '13:00', '13:30', '14:00', '16:30', '17:00']
    // 60-minute service: 13:00 ends at 14:00 (fine), 13:30 runs into 14:00, 16:30 starts inside, 17:00 is fine.
    expect(openTimes('2026-12-15', times, 60, [wedding])).toEqual(['12:00', '13:00', '17:00'])
    expect(openTimes('2026-12-16', times, 60, [wedding])).toEqual(times)
    expect(openTimes('2026-12-21', times, 60, [diwali])).toEqual([])
    // Malformed blocks are ignored, never a reason to crash.
    expect(openTimes('2026-12-15', times, 60, [{ ...wedding, start: '17:00', end: '14:00' }])).toEqual(times)
    // … even for a long service that would span the reversed range (13:00 + 5 hours runs to 18:00).
    expect(openTimes('2026-12-15', ['13:00'], 300, [{ ...wedding, start: '17:00', end: '14:00' }])).toEqual([
      '13:00',
    ])
    expect(
      bookingsInBlock({ ...wedding, start: '17:00', end: '14:00' }, [
        { id: 'x', date: '2026-12-15', start: '13:00', minutes: 300, status: 'confirmed' },
      ]),
    ).toEqual([])
  })

  it('AC-2: confirmed bookings inside a new block are shown with a warning before it takes effect', () => {
    const bookings: BookingTime[] = [
      { id: 'a', date: '2026-12-15', start: '13:00', minutes: 60, status: 'confirmed' }, // ends at 14:00
      { id: 'b', date: '2026-12-15', start: '13:30', minutes: 60, status: 'confirmed' }, // runs into 14:00
      { id: 'c', date: '2026-12-15', start: '16:30', minutes: 30, status: 'requested' }, // not confirmed
      { id: 'd', date: '2026-12-15', start: '16:30', minutes: 30, status: 'confirmed' },
      { id: 'e', date: '2026-12-16', start: '15:00', minutes: 30, status: 'confirmed' }, // other day
      { id: 'f', date: '2026-12-21', start: '11:00', minutes: 30, status: 'confirmed' },
    ]
    expect(bookingsInBlock(wedding, bookings).map((b) => b.id)).toEqual(['b', 'd'])
    expect(bookingsInBlock(diwali, bookings).map((b) => b.id)).toEqual(['f'])
    // A booking whose start or length cannot be read is shown rather than missed.
    const unreadable: BookingTime[] = [
      { id: 'g', date: '2026-12-15', start: '14:00', minutes: Number.NaN, status: 'confirmed' },
      { id: 'h', date: '2026-12-15', start: '', minutes: 30, status: 'confirmed' },
    ]
    expect(bookingsInBlock(wedding, unreadable).map((b) => b.id)).toEqual(['g', 'h'])
  })
})
