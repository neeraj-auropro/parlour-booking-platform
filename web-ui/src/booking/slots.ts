// Booking start times (SET-006). All dates and times are the parlour's — Asia/Kolkata — never the phone's
// (V-1). BKG-002 (pick a time) must take its slots from `startTimes` (C-026); breaks (SET-007) and blocked
// dates (SET-008) are applied on top of it by those stories.

export type Day = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'
export type DayHours = { open: string; close: string } | null
export type WeekHours = Record<Day, DayHours>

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

/**
 * Start times ("HH:MM") on a parlour date for a service of `minutes`, every `step` minutes from opening,
 * ending by closing time. None on a closed day.
 */
export function startTimes(date: string, hours: WeekHours, step: number, minutes: number): string[] {
  const today = hours[dayOf(date)]
  const valid = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
  if (!today || !valid(today.open) || !valid(today.close)) return []
  if (!Number.isInteger(step) || step <= 0 || !Number.isInteger(minutes) || minutes <= 0) return []
  const open = toMinutes(today.open)
  const close = toMinutes(today.close)
  const times: string[] = []
  for (let t = open; t + minutes <= close; t += step) times.push(toHHMM(t))
  return times
}
