// Blocked dates (SET-008): whole days off, or one time range on one day. All dates and times are the
// parlour's (Asia/Kolkata). BKG-002 (pick a time) and CX-003 (open now) must take closures from here (C-032).
import { translate } from '../i18n/catalogue'
import type { Language } from '../i18n/languages'

/** blocks/{id}: from–to whole days (start and end null), or start–end on a single day; `reason` is public. */
export interface Block {
  id: string
  from: string
  to: string
  start: string | null
  end: string | null
  reason: string
}

/** The fields of a booking the block check needs. BKG-003 must store bookings in this shape (C-032). */
export interface BookingTime {
  id: string
  date: string
  start: string
  minutes: number
  status: string
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
const toHHMM = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

const wellFormed = (b: Block) =>
  DATE.test(b.from) &&
  DATE.test(b.to) &&
  b.from <= b.to &&
  ((b.start === null && b.end === null) ||
    (b.start !== null &&
      b.end !== null &&
      HHMM.test(b.start) &&
      HHMM.test(b.end) &&
      b.start < b.end &&
      b.from === b.to))

const covers = (b: Block, date: string) => wellFormed(b) && b.from <= date && date <= b.to

/** Whether a booking of `minutes` from `start` overlaps a block's hours on that day (whole days always do). */
function overlaps(b: Block, start: string, minutes: number) {
  if (b.start === null || b.end === null) return true
  const t = toMinutes(start)
  return t < toMinutes(b.end) && t + minutes > toMinutes(b.start)
}

/** If the whole parlour date is blocked, what customers see: the owner's reason, or "Closed". */
export function dayClosure(
  date: string,
  blocks: readonly Block[],
  lang: Language = 'en',
): { reason: string } | null {
  const day = blocks.find((b) => covers(b, date) && b.start === null)
  if (!day) return null
  return { reason: day.reason.trim() || translate(lang, 'common.closed') }
}

/** Of `times` on a date for a service of `minutes`, those no block touches. Malformed blocks are ignored. */
export function openTimes(date: string, times: readonly string[], minutes: number, blocks: readonly Block[]) {
  const today = blocks.filter((b) => covers(b, date))
  return times.filter((t) => !today.some((b) => overlaps(b, t, minutes)))
}

/**
 * The time ranges closed on a date (not whole days), with the reason customers see ("Closed" if none).
 * BKG-002 must show these next to the times it leaves out (C-032).
 */
export function timeClosures(date: string, blocks: readonly Block[], lang: Language = 'en') {
  return blocks
    .filter((b) => covers(b, date) && b.start !== null && b.end !== null)
    .map((b) => ({
      start: b.start ?? '',
      end: b.end ?? '',
      reason: b.reason.trim() || translate(lang, 'common.closed'),
    }))
    .sort((a, b) => a.start.localeCompare(b.start))
}

/**
 * The confirmed bookings a block would close (SET-008 AC-2). A booking whose start or length is unreadable
 * counts as inside: a warning too many is safer than one missed.
 */
export function bookingsInBlock<T extends BookingTime>(block: Block, bookings: readonly T[]): T[] {
  return bookings.filter(
    (bk) =>
      bk.status === 'confirmed' &&
      covers(block, bk.date) &&
      (!HHMM.test(bk.start) ||
        !Number.isInteger(bk.minutes) ||
        bk.minutes <= 0 ||
        overlaps(block, bk.start, bk.minutes)),
  )
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-12-20" → "Sun 20 Dec", from the calendar date itself (no timezone involved). */
export function shortDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${String(d)} ${MONTHS[m - 1]}`
}

/** "Sun 20 Dec – Tue 22 Dec · whole days", "Tue 15 Dec · whole day" or "Tue 15 Dec · 14:00–17:00". */
export function describeBlock(b: Omit<Block, 'id'>): string {
  const days = b.from === b.to ? shortDate(b.from) : `${shortDate(b.from)} – ${shortDate(b.to)}`
  if (b.start !== null && b.end !== null) return `${days} · ${b.start}–${b.end}`
  return `${days} · ${b.from === b.to ? 'whole day' : 'whole days'}`
}

/** "13:30" + 60 → "14:30". */
export const endOf = (start: string, minutes: number) => toHHMM(toMinutes(start) + minutes)
