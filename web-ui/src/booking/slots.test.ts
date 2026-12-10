import { afterEach, describe, expect, it, vi } from 'vitest'
import { parlourDate, slotInstant, startTimes, withinBookingWindow, type WeekHours } from './slots'

const hours: WeekHours = {
  mon: null,
  tue: { open: '10:00', close: '20:00' },
  wed: { open: '10:00', close: '20:00' },
  thu: { open: '10:00', close: '20:00' },
  fri: { open: '10:00', close: '20:00' },
  sat: { open: '09:00', close: '21:00' },
  sun: { open: '09:00', close: '14:00' },
}

describe('slots', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('AC-1: Tuesday 10:00–20:00 and Monday closed → no slots on Mondays or outside those hours on Tuesdays', () => {
    expect(startTimes('2026-12-14', hours, 30, 60)).toEqual([]) // Monday
    const tuesday = startTimes('2026-12-15', hours, 30, 60)
    expect(tuesday[0]).toBe('10:00')
    expect(tuesday[tuesday.length - 1]).toBe('19:00') // a 60-minute service must end by 20:00
    expect(tuesday).toHaveLength(19)
    expect(tuesday.every((t) => t >= '10:00' && t <= '19:00')).toBe(true)
    // A 15-minute service fits up to 19:45 in 15-minute steps.
    expect(startTimes('2026-12-15', hours, 15, 15).at(-1)).toBe('19:45')
  })

  it('AC-1: a service longer than the opening hours has no slots that day', () => {
    expect(startTimes('2026-12-20', hours, 15, 6 * 60)).toEqual([]) // Sunday 09:00–14:00 is 5 hours
  })

  it('AC-1: nonsense inputs give no slots rather than wrong ones', () => {
    expect(startTimes('2026-12-15', hours, 30, 0)).toEqual([])
    expect(startTimes('2026-12-15', hours, 7.5, 30)).toEqual([])
    expect(startTimes('2026-12-15', hours, 0, 30)).toEqual([])
    expect(startTimes('2026-12-15', { ...hours, tue: { open: '9am', close: '20:00' } }, 30, 30)).toEqual([])
  })

  for (const tz of ['Asia/Kolkata', 'America/New_York', 'Pacific/Kiritimati', 'UTC']) {
    it(`V-1: times are the parlour's (Asia/Kolkata), never the phone's timezone (${tz})`, () => {
      vi.stubEnv('TZ', tz)
      // 20:00 UTC on Monday 14 Dec is already Tuesday 01:30 in the parlour.
      expect(parlourDate(new Date('2026-12-14T20:00:00Z'))).toBe('2026-12-15')
      // 10:00 at the parlour on 15 Dec is 04:30 UTC, whatever the phone says.
      expect(slotInstant('2026-12-15', '10:00').toISOString()).toBe('2026-12-15T04:30:00.000Z')
      // And the weekday comes from the parlour date, not the phone's.
      expect(startTimes(parlourDate(new Date('2026-12-14T20:00:00Z')), hours, 30, 60)[0]).toBe('10:00')
    })
  }
})

describe('breaks (SET-007)', () => {
  const lunch = [{ start: '14:00', end: '15:00' }]

  it('AC-1: a break from 14:00 to 15:00 → no booking can overlap that hour', () => {
    const tuesday = startTimes('2026-12-15', hours, 15, 30, lunch)
    // A 30-minute service may end exactly at 14:00 and start exactly at 15:00, nothing in between.
    expect(tuesday).toContain('13:30')
    expect(tuesday).not.toContain('13:45')
    expect(tuesday.filter((t) => t >= '13:45' && t < '15:00')).toEqual([])
    expect(tuesday).toContain('15:00')
    // Every offered booking [t, t + 30) stays clear of [14:00, 15:00).
    const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
    expect(tuesday.every((t) => min(t) + 30 <= 14 * 60 || min(t) >= 15 * 60)).toBe(true)
    // Without a break the same day has those times.
    expect(startTimes('2026-12-15', hours, 15, 30)).toContain('14:15')
  })

  it('V-1: a 60-minute service starting 13:30 is not offered, because it would overlap the break', () => {
    const tuesday = startTimes('2026-12-15', hours, 30, 60, lunch)
    expect(tuesday).not.toContain('13:30')
    expect(tuesday).toContain('13:00') // ends exactly at 14:00
    expect(tuesday).not.toContain('14:30')
    expect(tuesday).toContain('15:00')
  })

  it('AC-1: malformed breaks are ignored rather than blocking the day', () => {
    expect(startTimes('2026-12-15', hours, 30, 60, [{ start: '15:00', end: '14:00' }])).toContain('14:00')
    expect(startTimes('2026-12-15', hours, 30, 60, [{ start: '2pm', end: '15:00' }])).toContain('14:00')
    // A long service spanning a back-to-front or zero-length break is still offered (SET-007 review).
    expect(startTimes('2026-12-15', hours, 30, 120, [{ start: '15:00', end: '14:00' }])).toContain('13:30')
    expect(startTimes('2026-12-15', hours, 30, 60, [{ start: '14:00', end: '14:00' }])).toContain('13:30')
  })
})

describe('booking window (SET-010)', () => {
  const rules = { windowDays: 30, minNoticeHours: 2 }
  const now = new Date('2026-12-15T04:30:00Z') // 10:00 in the parlour (India)

  it('AC-1: a window of 30 days and notice of 2 hours → nothing earlier than 2 hours from now or later than 30 days ahead is offered', () => {
    expect(withinBookingWindow('2026-12-15', ['10:30', '11:45', '12:00', '12:30'], now, rules)).toEqual([
      '12:00',
      '12:30',
    ])
    // 30 days ahead is 10:00 on 14 January.
    expect(withinBookingWindow('2027-01-14', ['09:30', '10:00', '10:15'], now, rules)).toEqual([
      '09:30',
      '10:00',
    ])
    expect(withinBookingWindow('2027-01-15', ['10:00'], now, rules)).toEqual([])
    expect(withinBookingWindow('2026-12-14', ['18:00'], now, rules)).toEqual([]) // yesterday
    expect(withinBookingWindow('2026-12-20', ['10:00', '19:00'], now, rules)).toEqual(['10:00', '19:00'])
  })

  it('AC-1: no notice means any time from now; the window is measured from now, whatever the phone timezone', () => {
    expect(
      withinBookingWindow('2026-12-15', ['09:45', '10:00'], now, { ...rules, minNoticeHours: 0 }),
    ).toEqual(['10:00'])
    const late = new Date('2026-12-15T18:00:00Z') // 23:30 in India, still 15 December there
    expect(withinBookingWindow('2026-12-16', ['01:00', '01:30'], late, rules)).toEqual(['01:30'])
  })

  it('AC-1: nonsense rules offer nothing rather than everything', () => {
    // A zero-day window offers nothing, even a time exactly now with no notice.
    expect(withinBookingWindow('2026-12-15', ['10:00'], now, { windowDays: 0, minNoticeHours: 0 })).toEqual(
      [],
    )
    expect(withinBookingWindow('2026-12-20', ['10:00'], now, { windowDays: 0, minNoticeHours: 2 })).toEqual(
      [],
    )
    expect(withinBookingWindow('2026-12-20', ['10:00'], now, { windowDays: 30, minNoticeHours: -1 })).toEqual(
      [],
    )
    expect(withinBookingWindow('2026-12-20', ['10:00'], new Date(Number.NaN), rules)).toEqual([])
  })
})
