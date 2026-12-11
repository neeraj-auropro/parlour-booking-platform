import { collection, doc, onSnapshot } from 'firebase/firestore'
import { getFirebase } from '../firebase'
import type { Held, ParlourSettings } from './availability'
import type { Block } from './blocks'
import { firebaseMenuStore } from './firebaseMenuStore'
import type { MenuData } from './selection'
import { DAYS, type Break, type DayHours, type WeekHours } from './slots'
import type { SlotStore } from './slotStore'

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const STEPS = [5, 10, 15, 20, 30, 60]
const isTime = (v: unknown): v is string => typeof v === 'string' && HHMM.test(v)
const whole = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fallback
const text = (v: unknown) => (typeof v === 'string' ? v : null)

function range(v: unknown): { start: string; end: string } | null {
  if (!v || typeof v !== 'object') return null
  const { start, end, open, close } = v as Record<string, unknown>
  const a = start ?? open
  const b = end ?? close
  return isTime(a) && isTime(b) && a < b ? { start: a, end: b } : null
}

/**
 * settings/parlour as customers read it. Anything missing or broken falls back to "closed" (hours) or the
 * same defaults the owner screens use (rules 14 days / 2 h / 15 min / 4 h / 3 h; capacity 1).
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
      windowDays: whole(r.windowDays, 1, 365, 14),
      minNoticeHours: whole(r.minNoticeHours, 0, 72, 2),
      slotStepMinutes: STEPS.includes(step as number) ? (step as number) : 15,
      requestExpiryHours: whole(r.requestExpiryHours, 1, 72, 4),
      cancelCutoffHours: whole(r.cancelCutoffHours, 0, 72, 3),
    },
    capacity: whole(get('capacity'), 1, 20, 1),
  }
}

export function firebaseSlotStore(): SlotStore {
  const { db } = getFirebase()
  return {
    now: () => new Date(),
    watch(cb, onError) {
      let settings: ParlourSettings | undefined
      let blocks: Block[] | undefined
      let menu: MenuData | undefined
      const emit = () => {
        if (settings && blocks && menu) cb({ settings, blocks, menu })
      }
      const stops = [
        onSnapshot(
          doc(db, 'settings', 'parlour'),
          (snap) => {
            settings = readSettings((f) => snap.get(f) as unknown)
            emit()
          },
          onError,
        ),
        onSnapshot(
          collection(db, 'blocks'),
          (snap) => {
            blocks = snap.docs.map((d) => ({
              id: d.id,
              from: text(d.get('from')) ?? '',
              to: text(d.get('to')) ?? '',
              start: text(d.get('start')),
              end: text(d.get('end')),
              reason: text(d.get('reason')) ?? '',
            }))
            emit()
          },
          onError,
        ),
        firebaseMenuStore().watch((m) => {
          menu = m
          emit()
        }, onError),
      ]
      return () => {
        stops.forEach((stop) => {
          stop()
        })
      }
    },
    watchHeld: (date, cb, onError) =>
      onSnapshot(
        doc(db, 'slots', date),
        (snap) => {
          // slots/{date}.holds[bookingId] = { start, minutes } (C-040); anything malformed is skipped.
          const raw = snap.get('holds') as unknown
          const held: Held = {}
          if (raw && typeof raw === 'object')
            for (const [id, h] of Object.entries(raw as Record<string, unknown>)) {
              const { start, minutes } = (h ?? {}) as { start?: unknown; minutes?: unknown }
              if (isTime(start) && typeof minutes === 'number') held[id] = { start, minutes }
            }
          cb(held)
        },
        onError,
      ),
  }
}
