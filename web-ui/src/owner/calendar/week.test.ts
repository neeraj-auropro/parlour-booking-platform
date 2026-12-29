// ADM-002: what each day of the owner's week calendar shows (pure).
import { describe, expect, it } from 'vitest'
import type { Block } from '../../booking/blocks'
import type { WeekHours } from '../../booking/slots'
import { calendarDays, onCalendar, weekOf, type CalendarBooking } from './week'

const OPEN = { open: '10:00', close: '20:00' }
const HOURS: WeekHours = { mon: OPEN, tue: null, wed: OPEN, thu: OPEN, fri: OPEN, sat: OPEN, sun: OPEN }

const booking = (id: string, date: string, start: string, status = 'confirmed'): CalendarBooking => ({
  id,
  date,
  start,
  minutes: 60,
  status,
  customerName: `Customer ${id}`,
  items: [{ kind: 'service', id: 's1', name: 'Fruit facial', minutes: 60, price: 900 }],
  totalPrice: 900,
})
const block = (
  id: string,
  from: string,
  to: string,
  start: string | null,
  end: string | null,
  reason: string,
): Block => ({
  id,
  from,
  to,
  start,
  end,
  reason,
})

describe('week calendar (ADM-002)', () => {
  it('weekOf: Monday to Sunday of the parlour week that holds the date', () => {
    expect(weekOf('2026-12-28')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ])
    // A Sunday belongs to the week that started the Monday before.
    expect(weekOf('2027-01-03')[0]).toBe('2026-12-28')
    expect(weekOf('2026-12-31')[0]).toBe('2026-12-28')
  })

  it('AC-1: each day of the week gets its bookings and blocked times', () => {
    const days = calendarDays(
      weekOf('2026-12-28'),
      [
        booking('late', '2026-12-28', '17:00'),
        booking('early', '2026-12-28', '11:00', 'requested'),
        booking('thu', '2026-12-31', '12:00', 'done'),
        booking('next-week', '2027-01-05', '12:00'),
      ],
      [
        block('newyear', '2027-01-01', '2027-01-01', null, null, 'New Year holiday'),
        block('dentist', '2026-12-30', '2026-12-30', '14:00', '16:00', 'Personal work'),
      ],
      HOURS,
    )
    expect(days).toHaveLength(7)
    expect(days[0]).toMatchObject({ date: '2026-12-28', closed: null, blocks: [] })
    expect(days[0]?.bookings.map((b) => b.id)).toEqual(['early', 'late'])
    expect(days[1]).toMatchObject({ date: '2026-12-29', closed: 'Weekly off', bookings: [] })
    expect(days[2]?.blocks).toEqual([
      { id: 'dentist', start: '14:00', end: '16:00', reason: 'Personal work' },
    ])
    expect(days[3]?.bookings.map((b) => b.id)).toEqual(['thu'])
    expect(days[4]).toMatchObject({ date: '2027-01-01', closed: 'New Year holiday' })
    expect(days.flatMap((d) => d.bookings.map((b) => b.id))).not.toContain('next-week')
  })

  it("AC-1: only the day's confirmed, requested, done and no-show bookings show", () => {
    expect(['confirmed', 'requested', 'done', 'no-show'].every(onCalendar)).toBe(true)
    expect(['suggested', 'declined', 'expired', 'cancelled', undefined, 'x'].some(onCalendar)).toBe(false)
  })

  it('two blocked times with the same hours on one day keep their own ids (review)', () => {
    const [day] = calendarDays(
      ['2026-12-30'],
      [],
      [
        block('k1', '2026-12-30', '2026-12-30', '14:00', '15:00', 'Personal work'),
        block('k2', '2026-12-30', '2026-12-30', '14:00', '15:00', 'Supplier'),
      ],
      HOURS,
    )
    expect(day.blocks.map((b) => [b.id, b.reason])).toEqual([
      ['k1', 'Personal work'],
      ['k2', 'Supplier'],
    ])
  })

  it('a closure over several days marks each of them, across the end of the week (review)', () => {
    const days = calendarDays(
      weekOf('2026-12-28'),
      [],
      [block('k1', '2026-12-31', '2027-01-06', null, null, 'Family trip')],
      HOURS,
    )
    expect(days.map((d) => d.closed)).toEqual([
      null,
      'Weekly off',
      null,
      'Family trip',
      'Family trip',
      'Family trip',
      'Family trip',
    ])
  })

  it('hours not known yet (nothing saved, or an empty phone cache) mark no day as a weekly off (review)', () => {
    const NONE: WeekHours = { mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null }
    expect(calendarDays(weekOf('2026-12-28'), [], [], NONE).map((d) => d.closed)).toEqual(Array(7).fill(null))
  })
})
