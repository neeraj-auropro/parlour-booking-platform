import { describe, expect, it } from 'vitest'
import type { Block } from '../booking/blocks'
import type { Break, WeekHours } from '../booking/slots'
import { openStatus, statusLabel } from './openNow'

const HOURS: WeekHours = {
  mon: { open: '10:00', close: '20:00' },
  tue: null,
  wed: { open: '10:00', close: '20:00' },
  thu: { open: '10:00', close: '20:00' },
  fri: { open: '10:00', close: '20:00' },
  sat: { open: '09:00', close: '21:00' },
  sun: { open: '09:00', close: '14:00' },
}
const BREAKS: Break[] = [{ start: '13:30', end: '14:30' }]
// Monday 2026-12-21 at hh:mm in the parlour's time (+05:30), as a real instant.
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+05:30`)
const MON = '2026-12-21'
const TUE = '2026-12-22'
const block = (b: Partial<Block>): Block => ({
  id: 'b',
  from: MON,
  to: MON,
  start: null,
  end: null,
  reason: '',
  ...b,
})
const label = (now: Date, blocks: Block[] = [], hours = HOURS, breaks = BREAKS) =>
  statusLabel(openStatus(now, hours, breaks, blocks))

describe('open now badge', () => {
  it('AC-1: reads Open now, Opens at or Closed today from the hours, the break and blocks', () => {
    expect(label(at(MON, '09:00'))).toBe('Opens at 10:00 AM')
    expect(label(at(MON, '10:00'))).toBe('Open now · until 1:30 PM')
    expect(label(at(MON, '13:00'))).toBe('Open now · until 1:30 PM')
    expect(label(at(MON, '13:30'))).toBe('Opens at 2:30 PM') // the break
    expect(label(at(MON, '14:30'))).toBe('Open now · closes 8:00 PM')
    expect(label(at(MON, '19:59'))).toBe('Open now · closes 8:00 PM')
    expect(label(at(MON, '20:00'))).toBe('Closed today') // after closing
    expect(label(at(TUE, '12:00'))).toBe('Closed today') // weekly off
  })

  it('AC-1: a whole-day block closes the day; a time block closes just that time', () => {
    expect(label(at(MON, '11:00'), [block({ reason: 'Diwali' })])).toBe('Closed today')
    expect(label(at(MON, '09:00'), [block({ from: '2026-12-20', to: '2026-12-23' })])).toBe('Closed today')
    const afternoon = block({ start: '15:00', end: '17:00' })
    expect(label(at(MON, '14:45'), [afternoon])).toBe('Open now · until 3:00 PM')
    expect(label(at(MON, '16:00'), [afternoon])).toBe('Opens at 5:00 PM')
    expect(label(at(MON, '17:00'), [afternoon])).toBe('Open now · closes 8:00 PM')
    // A block on another day changes nothing; a block to closing time means closed for the rest of today.
    expect(label(at(MON, '11:00'), [block({ from: TUE, to: TUE })])).toBe('Open now · until 1:30 PM')
    expect(label(at(MON, '18:00'), [block({ start: '17:00', end: '20:00' })])).toBe('Closed today')
  })

  it("AC-1: uses the parlour's time zone, not the phone's", () => {
    // 04:30 UTC is 10:00 in the parlour, whatever zone the phone is set to.
    expect(label(new Date('2026-12-21T04:30:00Z'))).toBe('Open now · until 1:30 PM')
    // 18:00 UTC on Monday is 23:30 Monday in the parlour: closed for the day.
    expect(label(new Date('2026-12-21T18:00:00Z'))).toBe('Closed today')
  })

  it('AC-1: malformed blocks and a day without hours are handled safely', () => {
    const broken = block({ from: 'soon', to: 'later' })
    expect(label(at(MON, '11:00'), [broken])).toBe('Open now · until 1:30 PM')
    expect(label(at(MON, '11:00'), [], { ...HOURS, mon: null })).toBe('Closed today')
    expect(label(at(MON, '11:00'), [], HOURS, [])).toBe('Open now · closes 8:00 PM')
  })

  it('AC-1: overlapping, nested and edge blocks around the break and the opening hours', () => {
    // A block around the break: closed from 12:00 to 15:00 (not open again at 14:30).
    const around = [block({ start: '12:00', end: '15:00' })]
    expect(label(at(MON, '14:45'), around)).toBe('Opens at 3:00 PM')
    expect(label(at(MON, '11:00'), around)).toBe('Open now · until 12:00 PM')
    // A block overlapping the break's start; one touching it (no zero-length open period between them).
    expect(label(at(MON, '13:15'), [block({ start: '13:00', end: '14:00' })])).toBe('Opens at 2:30 PM')
    expect(label(at(MON, '12:30'), [block({ start: '12:00', end: '13:30' })])).toBe('Opens at 2:30 PM')
    // Before opening; past closing; unsorted blocks.
    expect(label(at(MON, '10:15'), [block({ start: '08:00', end: '11:00' })])).toBe('Opens at 11:00 AM')
    expect(label(at(MON, '18:00'), [block({ start: '19:00', end: '21:00' })])).toBe(
      'Open now · closes 7:00 PM',
    )
    const unsorted = [
      block({ id: 'b', start: '17:00', end: '18:00' }),
      block({ id: 'a', start: '11:00', end: '12:00' }),
    ]
    expect(label(at(MON, '11:30'), unsorted)).toBe('Opens at 12:00 PM')
    // A day whose hours are back to front never reads open.
    expect(label(at(MON, '11:00'), [], { ...HOURS, mon: { open: '20:00', close: '10:00' } })).toBe(
      'Closed today',
    )
  })

  it('AC-1: when nothing opens again later today it says "closes", not "until"', () => {
    expect(label(at(MON, '15:00'), [block({ start: '17:00', end: '20:00' })])).toBe(
      'Open now · closes 5:00 PM',
    )
  })
})
