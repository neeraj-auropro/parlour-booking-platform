/** CX-009: "Add to calendar" (an .ics file made on her phone) and "Message" (a WhatsApp link). Free, no account. */
import { timeLabel } from './availability'
import { shortDate } from './blocks'

interface Visit {
  date: string
  start: string
  minutes: number
  items: { name: string }[]
}

/** The parlour's clock is India time (+05:30), whatever zone her phone is set to. */
function startOf(v: Visit): Date {
  return new Date(`${v.date}T${v.start}:00+05:30`)
}

/** 2026-12-16T10:30:00.000Z → 20261216T103000Z */
function icsTime(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '')
}

/** RFC 5545 text: backslash, semicolon, comma and newlines escaped. */
function icsText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

const utf8 = new TextEncoder()

/**
 * Lines longer than 75 octets are folded: CRLF then a space (RFC 5545 §3.1). Counted in UTF-8 bytes and cut only
 * between code points, so an emoji or a Telugu letter is never split (a split emoji breaks `encodeURIComponent`).
 */
function fold(line: string): string {
  const parts: string[] = []
  let part = ''
  let size = 0
  for (const ch of line) {
    const bytes = utf8.encode(ch).length
    // The first line holds 75 octets; each continuation line starts with a space, leaving 74.
    if (size + bytes > (parts.length === 0 ? 75 : 74)) {
      parts.push(part)
      part = ''
      size = 0
    }
    part += ch
    size += bytes
  }
  parts.push(part)
  return parts.join('\r\n ')
}

const services = (v: Visit) => v.items.map((i) => i.name).join(', ')

export function calendarFile(id: string, v: Visit, parlour: string, now: Date): string {
  const start = startOf(v)
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//parlour-booking//EN',
    'BEGIN:VEVENT',
    `UID:${id}@parlour-booking`,
    `DTSTAMP:${icsTime(now)}`,
    `DTSTART:${icsTime(start)}`,
    `DTEND:${icsTime(new Date(start.getTime() + v.minutes * 60_000))}`,
    `SUMMARY:${icsText(`${parlour}: ${services(v)}`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n')
}

/**
 * wa.me wants the number as digits only, with the country code; null when no usable number is set. A number saved
 * the Indian way without it ("90000 00000", "090000 00000") gets +91, or WhatsApp would read "90" as Turkey.
 */
export function messageLink(phone: string, v: Visit): string | null {
  let digits = phone.replace(/\D/g, '')
  if (!phone.trim().startsWith('+')) digits = digits.replace(/^0+/, '')
  if (digits.length === 10) digits = `91${digits}`
  if (digits.length < 11) return null
  const text = `Hello, about my booking on ${shortDate(v.date)} at ${timeLabel(v.start)} (${services(v)}).`
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}
