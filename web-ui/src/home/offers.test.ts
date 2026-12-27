import { describe, expect, it } from 'vitest'
import { activeOffers, checkOffer, endsInLabel, lastDayEnd, lastDayOf, offersQuery } from './offers'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

describe('offers (CX-004)', () => {
  it('AC-1: the countdown reads in days and hours, then hours and minutes, then minutes (C-070)', () => {
    expect(endsInLabel(2 * DAY + 4 * HOUR + 59 * MIN)).toBe('Ends in 2 days 4 hrs')
    expect(endsInLabel(DAY + 30 * MIN)).toBe('Ends in 1 day')
    expect(endsInLabel(DAY + HOUR)).toBe('Ends in 1 day 1 hr')
    expect(endsInLabel(5 * HOUR + 20 * MIN + 59_000)).toBe('Ends in 5 hrs 20 min')
    expect(endsInLabel(HOUR)).toBe('Ends in 1 hr')
    expect(endsInLabel(35 * MIN + 1)).toBe('Ends in 35 min')
    expect(endsInLabel(MIN)).toBe('Ends in 1 min')
    expect(endsInLabel(59_999)).toBe('Ends in less than a minute')
    expect(endsInLabel(1)).toBe('Ends in less than a minute')
  })

  it('AC-1: only offers that have not ended show, soonest-ending first', () => {
    const now = new Date('2026-12-27T10:00:00+05:30')
    const at = (iso: string) => new Date(iso)
    const list = [
      { id: 'later', title: 'Later', endsAt: at('2027-01-05T00:00:00+05:30') },
      { id: 'ended', title: 'Ended', endsAt: at('2026-12-26T00:00:00+05:30') },
      { id: 'exactly', title: 'Exactly now', endsAt: now },
      { id: 'soon', title: 'Soon', endsAt: at('2026-12-27T12:00:00+05:30') },
    ]
    expect(activeOffers(list, now).map((o) => o.id)).toEqual(['soon', 'later'])
  })

  it('AC-1: an offer runs to the end of its last day in parlour time, and back again for editing', () => {
    expect(lastDayEnd('2026-12-31').toISOString()).toBe('2026-12-31T18:30:00.000Z')
    expect(lastDayOf(new Date('2026-12-31T18:30:00.000Z'))).toBe('2026-12-31')
    // an offer ended early (End now) shows the day it ended
    expect(lastDayOf(new Date('2026-12-27T04:30:00.000Z'))).toBe('2026-12-27')
  })

  it('V-1: the form names a missing or too-long title and a last day in the past or too far ahead', () => {
    const today = '2026-12-27'
    expect(checkOffer({ title: 'Festive offer', lastDay: '2026-12-31' }, today)).toEqual({})
    expect(checkOffer({ title: '  ', lastDay: '' }, today)).toEqual({
      title: 'Enter what the offer is.',
      lastDay: 'Choose the last day of the offer.',
    })
    expect(checkOffer({ title: 'x'.repeat(61), lastDay: today }, today)).toEqual({
      title: 'Keep it to 60 characters or fewer.',
    })
    expect(checkOffer({ title: 'Ok', lastDay: '2026-12-26' }, today)).toEqual({
      lastDay: 'The last day must be today or later.',
    })
    expect(checkOffer({ title: 'Ok', lastDay: '2027-12-27' }, today)).toEqual({})
    expect(checkOffer({ title: 'Ok', lastDay: '2027-12-28' }, today)).toEqual({
      lastDay: 'Choose a last day within a year.',
    })
  })

  it('AC-1: home asks only for offers still to come, soonest first', () => {
    expect(offersQuery('2026-12-27T04:30:00.000Z')).toEqual({
      structuredQuery: {
        from: [{ collectionId: 'offers' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'endsAt' },
            op: 'GREATER_THAN',
            value: { timestampValue: '2026-12-27T04:30:00.000Z' },
          },
        },
        orderBy: [{ field: { fieldPath: 'endsAt' }, direction: 'ASCENDING' }],
      },
    })
  })
})
