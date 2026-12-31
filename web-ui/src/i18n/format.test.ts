import { describe, expect, it } from 'vitest'
import { formatter } from './format'

const TELUGU_DIGITS = /[౦-౯]/

describe('formatting (LNG-001 AC-5)', () => {
  it('AC-5: English stays exactly as today', () => {
    const f = formatter('en')
    expect(f.money(1500)).toBe('₹1,500')
    expect(f.money(100000)).toBe('₹1,00,000')
    expect(f.number(1234567)).toBe('12,34,567')
    expect(f.date('2026-12-20')).toBe('Sun 20 Dec')
    expect(f.date('2027-01-01')).toBe('Fri 1 Jan')
    expect(f.time('16:45')).toBe('4:45 PM')
    expect(f.time('00:05')).toBe('12:05 AM')
    expect(f.time('12:00')).toBe('12:00 PM')
  })

  it('AC-5: Telugu keeps rupees and digits 0–9 with Indian grouping, and uses Telugu day and month names', () => {
    const f = formatter('te')
    expect(f.money(1500)).toBe('₹1,500')
    expect(f.money(100000)).toBe('₹1,00,000')
    expect(f.number(1234567)).toBe('12,34,567')
    const day = f.date('2026-12-20')
    expect(day).toMatch(/20/)
    expect(day).toMatch(/[ఀ-౿]/)
    expect(day).not.toMatch(/Sun|Dec/)
    const t = f.time('16:45')
    expect(t).toMatch(/4:45/)
    expect(t).not.toMatch(/16:45/)
    for (const s of [day, t, f.money(1500), f.number(1234567), f.date('2027-01-01')])
      expect(s).not.toMatch(TELUGU_DIGITS)
  })

  it('AC-5: the day is the parlour day whatever time zone the phone is in', () => {
    // a date string is a calendar day: no Date parsing in the phone's zone may move it
    for (const lang of ['en', 'te'] as const) {
      const f = formatter(lang)
      expect(f.date('2026-12-31')).toMatch(/31/)
      expect(f.date('2026-01-01')).toMatch(/\b1\b/)
    }
  })
})
