import { describe, expect, it } from 'vitest'
import { bookingDays, daySlots, timeLabel, type ParlourSettings } from './availability'
import type { Block } from './blocks'

const SETTINGS: ParlourSettings = {
  hours: {
    mon: { open: '10:00', close: '20:00' },
    tue: null,
    wed: { open: '10:00', close: '20:00' },
    thu: { open: '10:00', close: '20:00' },
    fri: { open: '10:00', close: '20:00' },
    sat: { open: '10:00', close: '20:00' },
    sun: { open: '10:00', close: '14:00' },
  },
  breaks: [{ start: '14:00', end: '15:00' }],
  rules: {
    windowDays: 14,
    minNoticeHours: 0,
    slotStepMinutes: 30,
    requestExpiryHours: 4,
    cancelCutoffHours: 3,
  },
  capacity: 1,
}
// Wednesday 2026-12-16; "now" is the evening before, so notice never interferes unless a test wants it.
const DAY = '2026-12-16'
const EVE = new Date('2026-12-15T14:30:00Z') // 20:00 in India on the 15th

const times = (r: ReturnType<typeof daySlots>) => r.times.map((t) => t.time)
const full = (r: ReturnType<typeof daySlots>) => r.times.filter((t) => t.full).map((t) => t.time)

describe('available slots', () => {
  it('AC-1: only start times where the whole duration fits are shown, and full times appear greyed out', () => {
    const base = { date: DAY, now: EVE, settings: SETTINGS, blocks: [] as Block[], held: {} }
    // 60 minutes, every 30: never across the 14:00–15:00 break, ends by 20:00.
    const r = daySlots({ ...base, minutes: 60 })
    expect(times(r)).toEqual([
      '10:00',
      '10:30',
      '11:00',
      '11:30',
      '12:00',
      '12:30',
      '13:00',
      '15:00',
      '15:30',
      '16:00',
      '16:30',
      '17:00',
      '17:30',
      '18:00',
      '18:30',
      '19:00',
    ])
    expect(r.closed).toBeNull()
    // A booking holds 16:00–16:30 (capacity 1): every start whose hour covers it is full.
    const held = daySlots({ ...base, minutes: 60, held: { '16:00': 1 } })
    expect(full(held)).toEqual(['15:30', '16:00'])
    // Capacity 2: one hold leaves room.
    expect(
      full(daySlots({ ...base, minutes: 60, held: { '16:00': 1 }, settings: { ...SETTINGS, capacity: 2 } })),
    ).toEqual([])
    // Holds written before the owner changed the step (15 → 30) still count. A hold is read as lasting one
    // current step, so 10:15 blocks both 10:00 and 10:30 — erring towards busy, never showing a taken time free.
    expect(full(daySlots({ ...base, minutes: 30, held: { '10:15': 1 } }))).toEqual(['10:00', '10:30'])
    // A time-range block removes those times and gives its reason; a whole-day block closes the day.
    const blocked = daySlots({
      ...base,
      minutes: 30,
      blocks: [{ id: 'b', from: DAY, to: DAY, start: '17:00', end: '18:00', reason: 'Family function' }],
    })
    expect(times(blocked)).not.toContain('17:00')
    expect(times(blocked)).not.toContain('17:30')
    expect(blocked.closures).toEqual([{ start: '17:00', end: '18:00', reason: 'Family function' }])
    const holiday = daySlots({
      ...base,
      minutes: 30,
      blocks: [{ id: 'h', from: DAY, to: DAY, start: null, end: null, reason: 'Diwali holiday' }],
    })
    expect(holiday).toMatchObject({ closed: 'Diwali holiday', times: [] })
    // Tuesday is closed every week.
    expect(daySlots({ ...base, date: '2026-12-15', minutes: 30 }).closed).toBe('Closed on Tuesdays')
  })

  it('V-1: a slot that fits only until closing time minus 10 minutes is not offered for a 15-minute service', () => {
    const settings = {
      ...SETTINGS,
      hours: { ...SETTINGS.hours, wed: { open: '10:00', close: '19:55' } },
      rules: { ...SETTINGS.rules, slotStepMinutes: 15 },
    }
    const r = daySlots({ date: DAY, now: EVE, settings, blocks: [], held: {}, minutes: 15 })
    expect(times(r)).toContain('19:30') // ends 19:45
    expect(times(r)).not.toContain('19:45') // would end 20:00, after closing at 19:55
  })

  it('V-2: past times today are never shown', () => {
    const now = new Date('2026-12-16T07:37:00Z') // 13:07 in India on the day itself
    const r = daySlots({ date: DAY, now, settings: SETTINGS, blocks: [], held: {}, minutes: 30 })
    expect(times(r)[0]).toBe('13:30') // 13:00 has passed; 13:30 still ends before the 14:00 break
    expect(times(r)).not.toContain('13:00')
    // With 2 hours' notice, the first time is 15:30.
    const notice = { ...SETTINGS, rules: { ...SETTINGS.rules, minNoticeHours: 2 } }
    expect(times(daySlots({ date: DAY, now, settings: notice, blocks: [], held: {}, minutes: 30 }))[0]).toBe(
      '15:30',
    )
  })

  it('days run from today to the end of the booking window; times read in 12-hour form', () => {
    const days = bookingDays(EVE, { ...SETTINGS.rules, windowDays: 3 })
    expect(days).toEqual(['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'])
    expect(bookingDays(EVE, { ...SETTINGS.rules, windowDays: 365 })).toHaveLength(61)
    expect(timeLabel('09:30')).toBe('9:30 AM')
    expect(timeLabel('12:00')).toBe('12:00 PM')
    expect(timeLabel('16:45')).toBe('4:45 PM')
    expect(timeLabel('00:15')).toBe('12:15 AM')
  })
})
