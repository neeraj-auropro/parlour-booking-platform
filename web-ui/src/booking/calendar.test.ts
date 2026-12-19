import { describe, expect, it } from 'vitest'
import { calendarFile, messageLink } from './calendar'

/** Length in UTF-8 bytes, which is what RFC 5545's 75-octet line limit counts. */
const octets = (s: string) => new TextEncoder().encode(s).length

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
    for (const line of ics.split('\r\n')) expect(octets(line)).toBeLessThanOrEqual(75)
    expect(ics.split('\r\n').some((line) => line.startsWith(' '))).toBe(true)
    expect(ics.replace(/\r\n /g, '')).toContain('Service number 0\\, Service number 1')
  })

  it('AC-1: an emoji at the fold is never split, so the page can still build the calendar link', () => {
    // "SUMMARY:Parlour: " (17 units) then 42 letters: the ring emoji (two UTF-16 units) straddles the old 60-unit cut.
    const emoji = { ...BOOKING, items: [{ name: `${'x'.repeat(42)}\u{1F48D} Bridal` }] }
    const ics = calendarFile('b1', emoji, 'Parlour', new Date('2026-12-12T04:30:00Z'))
    expect(() => encodeURIComponent(ics)).not.toThrow()
    expect(ics.replace(/\r\n /g, '')).toContain('\u{1F48D} Bridal')
    for (const line of ics.split('\r\n')) expect(octets(line)).toBeLessThanOrEqual(75)
  })

  it('AC-1: Telugu or Hindi service names fold within 75 octets per line', () => {
    const name = 'ఫ్రూట్ ఫేషియల్ మరియు కనుబొమ్మల థ్రెడింగ్ ప్యాకేజీ'
    const ics = calendarFile(
      'b1',
      { ...BOOKING, items: [{ name }] },
      'Parlour',
      new Date('2026-12-12T04:30:00Z'),
    )
    for (const line of ics.split('\r\n')) expect(octets(line)).toBeLessThanOrEqual(75)
    expect(ics.replace(/\r\n /g, '')).toContain(name)
  })

  it("AC-1: Message opens WhatsApp to the parlour's number with her booking written out", () => {
    const link = messageLink('+91 90000 00000', BOOKING)
    const url = new URL(link ?? '')
    expect(url.origin + url.pathname).toBe('https://wa.me/919000000000')
    expect(url.searchParams.get('text')).toBe(
      'Hello, about my booking on Wed 16 Dec at 4:00 PM (Fruit facial, Threading; brows, upper lip).',
    )
  })

  it('AC-1: a number saved without the country code still reaches India on WhatsApp', () => {
    for (const phone of ['90000 00000', '09000000000', '+91 90000 00000', '91 9000000000'])
      expect(new URL(messageLink(phone, BOOKING) ?? '').pathname).toBe('/919000000000')
  })

  it('AC-1: no number, no link', () => {
    expect(messageLink('', BOOKING)).toBeNull()
    expect(messageLink('call us', BOOKING)).toBeNull()
  })
})
