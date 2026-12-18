import { describe, expect, it } from 'vitest'
import { calendarFile, messageLink } from './calendar'

const BOOKING = {
  date: '2026-12-16',
  start: '16:00',
  minutes: 90,
  items: [
    { name: 'Fruit facial', minutes: 60, price: 900 },
    { name: 'Threading; brows, upper lip', minutes: 30, price: 100 },
  ],
}

describe('add to calendar and message (CX-009)', () => {
  it('AC-1: the calendar file holds her appointment at India time, whatever the phone clock zone', () => {
    const ics = calendarFile('b1', BOOKING, 'Parlour', new Date('2026-12-12T04:30:00Z'))
    const lines = ics.replace(/\r\n /g, '').split('\r\n') // unfolded
    expect(lines[0]).toBe('BEGIN:VCALENDAR')
    expect(lines).toContain('DTSTART:20261216T103000Z') // 16:00 IST
    expect(lines).toContain('DTEND:20261216T120000Z') // + 90 min
    expect(lines).toContain('DTSTAMP:20261212T043000Z')
    expect(lines).toContain('UID:b1@parlour-booking')
    expect(lines).toContain('SUMMARY:Parlour: Fruit facial\\, Threading\\; brows\\, upper lip')
    expect(lines.at(-2)).toBe('END:VCALENDAR')
    expect(ics.endsWith('\r\n')).toBe(true)
  })

  it('AC-1: a long list of services is folded so calendar apps read it whole', () => {
    const many = {
      ...BOOKING,
      items: Array.from({ length: 6 }, (_, i) => ({ name: `Service number ${String(i)}` })),
    }
    const ics = calendarFile('b1', many, 'Parlour', new Date('2026-12-12T04:30:00Z'))
    for (const line of ics.split('\r\n')) expect(line.length).toBeLessThanOrEqual(75)
    expect(ics.split('\r\n').some((line) => line.startsWith(' '))).toBe(true)
    expect(ics.replace(/\r\n /g, '')).toContain('Service number 0\\, Service number 1')
  })

  it("AC-1: Message opens WhatsApp to the parlour's number with her booking written out", () => {
    const link = messageLink('+91 90000 00000', BOOKING)
    const url = new URL(link ?? '')
    expect(url.origin + url.pathname).toBe('https://wa.me/919000000000')
    expect(url.searchParams.get('text')).toBe(
      'Hello, about my booking on Wed 16 Dec at 4:00 PM (Fruit facial, Threading; brows, upper lip).',
    )
  })

  it('AC-1: no number, no link', () => {
    expect(messageLink('', BOOKING)).toBeNull()
    expect(messageLink('call us', BOOKING)).toBeNull()
  })
})
