// Free start times for a day (BKG-002): opening hours, the daily break, the slot step and duration (SET-006/007/
// 010), blocked dates (SET-008), the booking window and notice (SET-010), and holds against capacity.
// All in parlour time (Asia/Kolkata). BKG-003's rules must refuse what this does not offer (C-026, C-030, C-032).
import { translate } from '../i18n/catalogue'
import { formatter } from '../i18n/format'
import type { Language } from '../i18n/languages'
import { dayClosure, openTimes, timeClosures, type Block } from './blocks'
import type { RequestRules } from './requestRules'
import {
  dayOf,
  MAX_WINDOW_DAYS,
  parlourDate,
  startTimes,
  withinBookingWindow,
  type Break,
  type WeekHours,
} from './slots'

export interface ParlourSettings {
  hours: WeekHours
  breaks: Break[]
  rules: RequestRules & { slotStepMinutes: number }
  /** Customers served at the same time; 1 until BKG-014 lets the owner change it (C-001, C-020). */
  capacity: number
}

/** One pending or confirmed booking's time: slots/{date}.holds[bookingId] (C-040). */
export interface Hold {
  start: string
  minutes: number
}
/** The day's holds by booking id (C-040). */
export type Held = Record<string, Hold>

export interface DaySlots {
  /** Why the whole day is closed (weekly day off or a whole-day block), or null. */
  closed: string | null
  times: { time: string; full: boolean }[]
  /** Closed hours on an open day, with the reason customers see. */
  closures: { start: string; end: string; reason: string }[]
}

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

export function daySlots(input: {
  date: string
  now: Date
  settings: ParlourSettings
  blocks: readonly Block[]
  held: Held
  minutes: number
  /** The language of `closed` and the closures' "Closed" (LNG-002); owner screens keep English. */
  lang?: Language
}): DaySlots {
  const { date, now, settings, blocks, held, minutes, lang = 'en' } = input
  const step = settings.rules.slotStepMinutes
  const blockedDay = dayClosure(date, blocks, lang)
  if (blockedDay) return { closed: blockedDay.reason, times: [], closures: [] }
  const weekday = dayOf(date)
  if (!settings.hours[weekday]) {
    const day = formatter(lang).weekday(weekday)
    return { closed: translate(lang, 'slots.closedWeekday', { day }), times: [], closures: [] }
  }
  const fits = startTimes(date, settings.hours, step, minutes, settings.breaks)
  const offered = withinBookingWindow(date, openTimes(date, fits, minutes, blocks), now, settings.rules)
  const capacity = Math.max(1, settings.capacity)
  const holds = Object.values(held)
    .filter((h) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h.start) && Number.isInteger(h.minutes) && h.minutes > 0)
    .map((h) => ({ start: toMinutes(h.start), end: toMinutes(h.start) + h.minutes }))
  // Full when, at some moment of the visit, the holds at that moment reach the capacity. The busiest moment
  // inside a window always begins where a hold (or the window) begins, so only those moments are counted.
  const isFull = (t: string) => {
    const start = toMinutes(t)
    const end = start + minutes
    const inside = holds.filter((h) => h.start < end && h.end > start)
    return [start, ...inside.map((h) => h.start)]
      .filter((m) => m >= start && m < end)
      .some((m) => inside.filter((h) => h.start <= m && h.end > m).length >= capacity)
  }
  return {
    closed: null,
    times: offered.map((time) => ({ time, full: isFull(time) })),
    closures: timeClosures(date, blocks, lang),
  }
}

/** The `n` free start times nearest to `target` (BKG-005: offered when her time was just taken), in time order. */
export function nearestFree(times: DaySlots['times'], target: string, n = 4): string[] {
  const t = toMinutes(target)
  return times
    .filter((x) => !x.full && x.time !== target)
    .sort(
      (a, b) =>
        Math.abs(toMinutes(a.time) - t) - Math.abs(toMinutes(b.time) - t) || (a.time < b.time ? -1 : 1),
    )
    .slice(0, n)
    .map((x) => x.time)
    .sort()
}

/** Parlour dates from today to the end of the booking window, at most MAX_WINDOW_DAYS (60) days ahead. */
export function bookingDays(now: Date, rules: { windowDays: number }): string[] {
  const [y, m, d] = parlourDate(now).split('-').map(Number)
  const count = Math.min(Math.max(0, Math.floor(rules.windowDays)), MAX_WINDOW_DAYS)
  return Array.from({ length: count + 1 }, (_, i) =>
    new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10),
  )
}

/** "16:45" → "4:45 PM" (how times are read in India). */
export function timeLabel(hhmm: string): string {
  const h = Number(hhmm.slice(0, 2))
  return `${String(h % 12 || 12)}:${hhmm.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`
}
