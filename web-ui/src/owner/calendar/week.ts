// ADM-002: what each day of the owner's week calendar shows. Pure: dates are the parlour's ("YYYY-MM-DD").
import { dayClosure, timeClosures, type Block } from '../../booking/blocks'
import type { SelectedItem } from '../../booking/selection'
import type { Day, WeekHours } from '../../booking/slots'

/** One booking as the calendar shows it. */
export interface CalendarBooking {
  id: string
  date: string
  start: string
  minutes: number
  status: string
  /** From customers/{uid} (C-017). */
  customerName: string
  items: SelectedItem[]
  totalPrice: number
}

/** A time range closed on one day (SET-008), as a day card lists it. */
export interface CalendarBlock {
  id: string
  start: string
  end: string
  reason: string
}

export interface CalendarDay {
  date: string
  /** Why the whole day is closed ("Weekly off" or the whole-day block's reason), or null. */
  closed: string | null
  blocks: CalendarBlock[]
  bookings: CalendarBooking[]
}

/** Statuses on the calendar: the day's appointments (C-076) and requests still waiting, as tentative (C-086). */
export const CALENDAR_STATUSES = ['confirmed', 'requested', 'done', 'no-show'] as const

export function onCalendar(status: unknown): boolean {
  return (CALENDAR_STATUSES as readonly unknown[]).includes(status)
}

const KEYS: Day[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const dayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay()
const plusDays = (date: string, n: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/** Monday to Sunday of the week that holds `date`. */
export function weekOf(date: string): string[] {
  const monday = plusDays(date, -((dayOf(date) + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => plusDays(monday, i))
}

/** Each day of `week` with its closures, blocked times and bookings in time order. */
export function calendarDays(
  week: readonly string[],
  bookings: readonly CalendarBooking[],
  blocks: readonly Block[],
  hours: WeekHours | null,
): CalendarDay[] {
  return week.map((date) => {
    // Hours with no open day are not known yet (nothing saved, or an empty phone cache): no day is a weekly off.
    const known = hours !== null && Object.values(hours).some((h) => h !== null)
    const weeklyOff = known && hours[KEYS[dayOf(date)] ?? 'mon'] === null
    const closedDay = dayClosure(date, blocks)
    const inDay = blocks.filter((b) => b.start !== null && b.from <= date && date <= b.to)
    return {
      date,
      closed: closedDay?.reason ?? (weeklyOff ? 'Weekly off' : null),
      // Each block keeps its own id, even when two share the same hours.
      blocks: inDay
        .flatMap((b) => timeClosures(date, [b]).map((c) => ({ id: b.id, ...c })))
        .sort((a, b) => a.start.localeCompare(b.start)),
      bookings: bookings
        .filter((b) => b.date === date && onCalendar(b.status))
        .sort((a, b) => a.start.localeCompare(b.start)),
    }
  })
}
