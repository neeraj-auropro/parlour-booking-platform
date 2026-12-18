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

/** Lines longer than 75 octets are folded: CRLF then a space (RFC 5545 §3.1); 60 characters keeps under it. */
function fold(line: string): string {
  const parts: string[] = []
  for (let i = 0; i < line.length; i += 60) parts.push(line.slice(i, i + 60))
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

/** wa.me wants the number as digits only, with the country code; null when no usable number is set. */
export function messageLink(phone: string, v: Visit): string | null {
  const digits = phone.replace(/\D/g, '')
  if (digits.length < 10) return null
  const text = `Hello, about my booking on ${shortDate(v.date)} at ${timeLabel(v.start)} (${services(v)}).`
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}
