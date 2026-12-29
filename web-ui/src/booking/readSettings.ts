// settings/parlour as customers read it — pure, so screens can use it without loading the Firebase SDK (CX-001).
import type { ParlourSettings } from './availability'
import { DEFAULT_CAPACITY, DEFAULT_RULES, SLOT_STEPS } from './defaults'
import { DAYS, MAX_WINDOW_DAYS, type Break, type DayHours, type WeekHours } from './slots'

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const isTime = (v: unknown): v is string => typeof v === 'string' && HHMM.test(v)
const whole = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fallback

/** A saved slot step if it is one the owner can choose, else the default (C-021). */
export const readSlotStep = (v: unknown): number =>
  SLOT_STEPS.some((s) => s === v) ? (v as number) : DEFAULT_RULES.slotStepMinutes

/** A saved capacity if it is a whole number 1–20 (BKG-014), else the default (C-020). */
export const readCapacity = (v: unknown): number => whole(v, 1, 20, DEFAULT_CAPACITY)

function range(v: unknown): { start: string; end: string } | null {
  if (!v || typeof v !== 'object') return null
  const { start, end, open, close } = v as Record<string, unknown>
  const a = start ?? open
  const b = end ?? close
  return isTime(a) && isTime(b) && a < b ? { start: a, end: b } : null
}

/**
 * settings/parlour as customers read it. Anything missing or broken falls back to "closed" (hours) or the
 * same defaults the owner screens use (DEFAULT_RULES and DEFAULT_CAPACITY in ./defaults).
 */
export function readSettings(get: (field: string) => unknown): ParlourSettings {
  const rawHours = (get('hours') ?? {}) as Record<string, unknown>
  const hours = Object.fromEntries(
    DAYS.map(({ key }) => {
      const r = range(rawHours[key])
      return [key, r ? ({ open: r.start, close: r.end } satisfies DayHours) : null]
    }),
  ) as WeekHours
  const rawBreaks = get('breaks')
  const breaks: Break[] = Array.isArray(rawBreaks) ? rawBreaks.flatMap((b) => range(b) ?? []) : []
  const r = (get('rules') ?? {}) as Record<string, unknown>
  return {
    hours,
    breaks,
    rules: {
      // A longer window saved before the 60-day limit reads as the limit, which is what customers are offered.
      windowDays: Math.min(whole(r.windowDays, 1, 365, DEFAULT_RULES.windowDays), MAX_WINDOW_DAYS),
      minNoticeHours: whole(r.minNoticeHours, 0, 72, DEFAULT_RULES.minNoticeHours),
      slotStepMinutes: readSlotStep(r.slotStepMinutes),
      requestExpiryHours: whole(r.requestExpiryHours, 1, 72, DEFAULT_RULES.requestExpiryHours),
      cancelCutoffHours: whole(r.cancelCutoffHours, 0, 72, DEFAULT_RULES.cancelCutoffHours),
    },
    capacity: readCapacity(get('capacity')),
  }
}
