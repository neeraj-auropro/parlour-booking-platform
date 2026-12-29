import { describe, expect, it } from 'vitest'
import { periodsFor, summarise, type EarningBooking } from './earnings'

const done = (date: string, totalPrice: number, items: [string, number][] = [['Facial', totalPrice]]) =>
  ({
    date,
    status: 'done',
    totalPrice,
    items: items.map(([name, price]) => ({ name, price })),
  }) satisfies EarningBooking

describe('earnings maths', () => {
  it("AC-1: today's, this week's (from Monday) and this month's totals from Done bookings", () => {
    const s = summarise(
      [
        done('2026-12-23', 900), // today (Wednesday)
        done('2026-12-22', 500), // this week
        done('2026-12-15', 1200), // this month
        done('2026-11-30', 700), // last month
      ],
      '2026-12-23',
    )
    expect([s.today.total, s.week.total, s.month.total]).toEqual([900, 1400, 2600])
    expect([s.today.visits, s.week.visits, s.month.visits]).toEqual([1, 2, 3])
  })

  it('AC-1: top services by revenue, highest first, at most five, with their share of the total', () => {
    const s = summarise(
      [
        done('2026-12-20', 1000, [
          ['Facial', 600],
          ['Threading', 100],
          ['Waxing', 300],
        ]),
        done('2026-12-21', 1000, [
          ['Facial', 400],
          ['Hair spa', 200],
          ['Manicure', 150],
          ['Pedicure', 250],
        ]),
      ],
      '2026-12-21',
    )
    expect(s.month.top).toEqual([
      { name: 'Facial', amount: 1000, share: 50 },
      { name: 'Waxing', amount: 300, share: 15 },
      { name: 'Pedicure', amount: 250, share: 13 },
      { name: 'Hair spa', amount: 200, share: 10 },
      { name: 'Manicure', amount: 150, share: 8 },
    ])
  })

  it('V-1: only Done bookings count; cancelled, expired, declined, no-show and open ones add nothing', () => {
    const other = (status: string) => ({ ...done('2026-12-23', 5000), status })
    const s = summarise(
      [
        done('2026-12-23', 900),
        ...['cancelled', 'expired', 'declined', 'no-show', 'requested', 'suggested', 'confirmed'].map(other),
        other('no-show'),
      ],
      '2026-12-23',
    )
    expect(s.today.total).toBe(900)
    expect(s.today.visits).toBe(1)
    expect(s.today.noShows).toBe(2)
    expect(s.today.top).toEqual([{ name: 'Facial', amount: 900, share: 100 }])
  })

  it('V-2: totals use the price stored on each booking (a later price change never alters them)', () => {
    // Booked at ₹400 when Threading cost that; the menu now says ₹600, which the maths never sees.
    const s = summarise([done('2026-12-23', 400, [['Threading', 400]])], '2026-12-23')
    expect(s.today.total).toBe(400)
    expect(s.today.top).toEqual([{ name: 'Threading', amount: 400, share: 100 }])
  })

  it('a week that began last month starts on its Monday; the month still starts on the 1st', () => {
    expect(periodsFor('2026-12-02')).toEqual({
      today: { from: '2026-12-02', to: '2026-12-02' },
      week: { from: '2026-11-30', to: '2026-12-02' },
      month: { from: '2026-12-01', to: '2026-12-02' },
      earliest: '2026-11-30',
    })
    const s = summarise([done('2026-11-30', 800)], '2026-12-02')
    expect([s.week.total, s.month.total]).toEqual([800, 0])
  })

  it('Sunday is the last day of the week, Monday the first', () => {
    expect(periodsFor('2026-12-27').week.from).toBe('2026-12-21')
    expect(periodsFor('2026-12-28').week.from).toBe('2026-12-28')
  })

  it('later dates and broken records add nothing instead of breaking the screen', () => {
    const broken = { date: '2026-12-23', status: 'done', totalPrice: Number.NaN, items: [] }
    const s = summarise([done('2026-12-24', 900), broken], '2026-12-23')
    expect(s.month).toEqual({ total: 0, visits: 1, noShows: 0, top: [] })
  })
})
