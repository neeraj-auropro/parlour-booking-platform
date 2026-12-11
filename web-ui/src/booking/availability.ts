// Free start times for a day (BKG-002): opening hours, the daily break, the slot step and duration (SET-006/007/
// 010), blocked dates (SET-008), the booking window and notice (SET-010), and holds against capacity.
// All in parlour time (Asia/Kolkata). BKG-003's rules must refuse what this does not offer (C-026, C-030, C-032).
import { dayClosure, openTimes, timeClosures, type Block } from './blocks'
import type { RequestRules } from './requestRules'
import {
  DAYS,
  dayOf,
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

/**
 * slots/{date}.held: how many bookings occupy the step that starts at each "HH:MM" (C-035). A booking covers
 * every step of its duration, so BKG-004 must count it on each.
 */
export type Held = Record<string, number>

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
}): DaySlots {
  const { date, now, settings, blocks, held, minutes } = input
  const step = settings.rules.slotStepMinutes
  const blockedDay = dayClosure(date, blocks)
  if (blockedDay) return { closed: blockedDay.reason, times: [], closures: [] }
  const weekday = dayOf(date)
  if (!settings.hours[weekday]) {
    const name = DAYS.find((d) => d.key === weekday)?.name ?? ''
    return { closed: `Closed on ${name}s`, times: [], closures: [] }
  }
  const fits = startTimes(date, settings.hours, step, minutes, settings.breaks)
  const offered = withinBookingWindow(date, openTimes(date, fits, minutes, blocks), now, settings.rules)
  const capacity = Math.max(1, settings.capacity)
  // A hold at "HH:MM" occupies [HH:MM, HH:MM + step). Checked by overlap, so holds written under an earlier
  // opening time or step (C-035) still count.
  const holds = Object.entries(held)
    .filter(([k, n]) => /^([01]\d|2[0-3]):[0-5]\d$/.test(k) && n >= capacity)
    .map(([k]) => toMinutes(k))
  const isFull = (t: string) => {
    const start = toMinutes(t)
    return holds.some((h) => h < start + minutes && h + step > start)
  }
  return {
    closed: null,
    times: offered.map((time) => ({ time, full: isFull(time) })),
    closures: timeClosures(date, blocks),
  }
}

/** Parlour dates from today to the end of the booking window, at most 60 days ahead. */
export function bookingDays(now: Date, rules: { windowDays: number }): string[] {
  const [y, m, d] = parlourDate(now).split('-').map(Number)
  const count = Math.min(Math.max(0, Math.floor(rules.windowDays)), 60)
  return Array.from({ length: count + 1 }, (_, i) =>
    new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10),
  )
}

/** "16:45" → "4:45 PM" (how times are read in India). */
export function timeLabel(hhmm: string): string {
  const h = Number(hhmm.slice(0, 2))
  return `${String(h % 12 || 12)}:${hhmm.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`
}
