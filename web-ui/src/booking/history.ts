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
  // A booking with no usable date or time sorts last rather than scrambling the order.
  const latest = (r: HistoryRow) => {
    const t = startOf(r.booking)
    return Number.isNaN(t) ? -Infinity : t
  }
  past.sort((a, b) => (latest(b) > latest(a) ? 1 : latest(b) < latest(a) ? -1 : 0))
  return { upcoming, past }
}
