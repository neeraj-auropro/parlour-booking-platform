/** CX-010: her bookings split into upcoming and past (C-057). */
import type { SavedBooking } from './bookingStore'

export interface HistoryRow {
  id: string
  booking: SavedBooking
}

/** Still waiting on her or the parlour, or booked: upcoming until its time starts. */
const OPEN = new Set(['requested', 'suggested', 'confirmed'])

/** The parlour's clock is India time, whatever zone her phone is in. */
const startOf = (b: SavedBooking) => Date.parse(`${b.date}T${b.start}:00+05:30`)

/** Upcoming soonest first; past (ended, or its time has started) most recent first. */
export function splitHistory(rows: HistoryRow[], now: Date): { upcoming: HistoryRow[]; past: HistoryRow[] } {
  const upcoming: HistoryRow[] = []
  const past: HistoryRow[] = []
  for (const r of rows) {
    if (OPEN.has(r.booking.status) && startOf(r.booking) > now.getTime()) upcoming.push(r)
    else past.push(r)
  }
  upcoming.sort((a, b) => startOf(a.booking) - startOf(b.booking))
  past.sort((a, b) => startOf(b.booking) - startOf(a.booking))
  return { upcoming, past }
}
