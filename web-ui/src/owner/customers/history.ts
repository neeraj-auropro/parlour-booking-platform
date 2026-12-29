import type { SelectedItem } from '../../booking/selection'
import { dayLabel } from './customers'

/** A booking as the customer record needs it. */
export interface PastBooking {
  id: string
  date: string
  start: string
  status: string
  items: SelectedItem[]
}
export interface HistoryRow extends PastBooking {
  status: 'done' | 'no-show'
}

const isHistory = (b: PastBooking): b is HistoryRow => b.status === 'done' || b.status === 'no-show'

/**
 * ADM-004 (C-090): her visits (Done) and no-shows, newest first. Requests, suggestions, declined, expired, cancelled
 * and upcoming confirmed bookings are not part of her history.
 */
export function historyRows(bookings: PastBooking[]): HistoryRow[] {
  return bookings
    .filter(isHistory)
    .sort((a, b) => (a.date === b.date ? b.start.localeCompare(a.start) : b.date.localeCompare(a.date)))
}

export function historyCounts(rows: HistoryRow[]): { visits: number; noShows: number } {
  const noShows = rows.filter((r) => r.status === 'no-show').length
  return { visits: rows.length - noShows, noShows }
}

/** "7 visits · 1 no-show", "1 visit · 2 no-shows", "2 visits" or "No visits yet". */
export function countsLine({ visits, noShows }: { visits: number; noShows: number }): string {
  if (visits === 0 && noShows === 0) return 'No visits yet'
  const parts = [`${String(visits)} ${visits === 1 ? 'visit' : 'visits'}`]
  if (noShows > 0) parts.push(`${String(noShows)} ${noShows === 1 ? 'no-show' : 'no-shows'}`)
  return parts.join(' · ')
}

/** "15 Nov · Threading, Fruit facial · Done"; items are named as booked (C-083). */
export function historyLine(row: HistoryRow, today: string): string {
  const day = dayLabel(row.date, today)
  return [
    day.charAt(0).toUpperCase() + day.slice(1),
    row.items.map((i) => i.name).join(', '),
    row.status === 'done' ? 'Done' : 'No-show',
  ].join(' · ')
}
