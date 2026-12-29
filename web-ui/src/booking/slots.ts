// Booking start times (SET-006). All dates and times are the parlour's — Asia/Kolkata — never the phone's
// (V-1). BKG-002 (pick a time) must take its slots from `startTimes` (C-026), passing the daily breaks
// (SET-007), then `openTimes` from `blocks.ts` for blocked dates (SET-008, C-032).

export type Day = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'
export type DayHours = { open: string; close: string } | null
export type WeekHours = Record<Day, DayHours>
/** A daily break (SET-007), the same on every open day: no booking may overlap [start, end). */
export type Break = { start: string; end: string }

export const DAYS: { key: Day; name: string }[] = [
  { key: 'mon', name: 'Monday' },
  { key: 'tue', name: 'Tuesday' },
  { key: 'wed', name: 'Wednesday' },
  { key: 'thu', name: 'Thursday' },
  { key: 'fri', name: 'Friday' },
  { key: 'sat', name: 'Saturday' },
  { key: 'sun', name: 'Sunday' },
]

export const PARLOUR_TIME_ZONE = 'Asia/Kolkata'
/** India has one fixed offset (+05:30) and no daylight saving. */
const PARLOUR_OFFSET_MINUTES = 5 * 60 + 30

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
const toHHMM = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** The parlour's calendar date ("YYYY-MM-DD") at an instant, whatever timezone the phone is set to. */
export function parlourDate(instant: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: PARLOUR_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** The real instant of "HH:MM" on a parlour date (e.g. 10:00 on 2026-12-15 → 04:30 UTC). */
export function slotInstant(date: string, hhmm: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 0, toMinutes(hhmm) - PARLOUR_OFFSET_MINUTES))
}

/** Weekday of a parlour date — computed from the calendar date itself, not from any timezone. */
export function dayOf(date: string): Day {
  const [y, m, d] = date.split('-').map(Number)
  const index = new Date(Date.UTC(y, m - 1, d)).getUTCDay() // 0 = Sunday
  return (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const)[index]
}

const valid = (t: unknown): t is string => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)

/**
 * Start times ("HH:MM") on a parlour date for a service of `minutes`, every `step` minutes from opening,
 * ending by closing time, never overlapping a break (a service may end exactly when a break starts and
 * start exactly when it ends). None on a closed day. Malformed breaks are ignored.
 */
export function startTimes(
  date: string,
  hours: WeekHours,
  step: number,
  minutes: number,
  breaks: readonly Break[] = [],
): string[] {
  const today = hours[dayOf(date)]
  if (!today || !valid(today.open) || !valid(today.close)) return []
  if (!Number.isInteger(step) || step <= 0 || !Number.isInteger(minutes) || minutes <= 0) return []
  const open = toMinutes(today.open)
  const close = toMinutes(today.close)
  const blocked = breaks
    .filter((b) => valid(b.start) && valid(b.end) && b.start < b.end)
    .map((b) => ({ start: toMinutes(b.start), end: toMinutes(b.end) }))
  const times: string[] = []
  for (let t = open; t + minutes <= close; t += step) {
    if (!blocked.some((b) => t < b.end && t + minutes > b.start)) times.push(toHHMM(t))
  }
  return times
}

/** The most days ahead customers are offered; the owner cannot set a longer window (audit 12, C-089). */
export const MAX_WINDOW_DAYS = 60

/** How far ahead and how soon customers may book (SET-010): settings/parlour.rules. */
export interface BookingWindow {
  windowDays: number
  minNoticeHours: number
}

/**
 * Of `times` on a parlour date, those at least `minNoticeHours` after `now` and no later than `windowDays`
 * days after it — real instants, so the phone's timezone never matters. BKG-002 must apply this on top of
 * `startTimes` (C-030); BKG-003's rules must refuse the rest using the server's time, never the phone's.
 */
export function withinBookingWindow(
  date: string,
  times: readonly string[],
  now: Date,
  { windowDays, minNoticeHours }: BookingWindow,
): string[] {
  const at = now.getTime()
  if (!Number.isInteger(windowDays) || windowDays < 1) return []
  if (!Number.isInteger(minNoticeHours) || minNoticeHours < 0) return []
  const earliest = at + minNoticeHours * 3_600_000
  const latest = at + windowDays * 86_400_000
  return times.filter((t) => {
    const when = slotInstant(date, t).getTime()
    return when >= earliest && when <= latest
  })
}
