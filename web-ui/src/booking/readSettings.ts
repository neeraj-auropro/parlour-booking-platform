// settings/parlour as customers read it — pure, so screens can use it without loading the Firebase SDK (CX-001).
import type { ParlourSettings } from './availability'
import { DEFAULT_CAPACITY, DEFAULT_RULES } from './defaults'
import { DAYS, MAX_WINDOW_DAYS, type Break, type DayHours, type WeekHours } from './slots'

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const STEPS = [5, 10, 15, 20, 30, 60]
const isTime = (v: unknown): v is string => typeof v === 'string' && HHMM.test(v)
const whole = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fallback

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
  const step = r.slotStepMinutes
  return {
    hours,
    breaks,
    rules: {
      // A longer window saved before the 60-day limit reads as the limit, which is what customers are offered.
      windowDays: Math.min(whole(r.windowDays, 1, 365, DEFAULT_RULES.windowDays), MAX_WINDOW_DAYS),
      minNoticeHours: whole(r.minNoticeHours, 0, 72, DEFAULT_RULES.minNoticeHours),
      slotStepMinutes: STEPS.includes(step as number) ? (step as number) : DEFAULT_RULES.slotStepMinutes,
      requestExpiryHours: whole(r.requestExpiryHours, 1, 72, DEFAULT_RULES.requestExpiryHours),
      cancelCutoffHours: whole(r.cancelCutoffHours, 0, 72, DEFAULT_RULES.cancelCutoffHours),
    },
    capacity: whole(get('capacity'), 1, 20, DEFAULT_CAPACITY),
  }
}
