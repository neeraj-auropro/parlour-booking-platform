import type { Held } from './availability'

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

/** slots/{date}.holds as stored (C-040): { [bookingId]: { start, minutes } }; anything malformed is skipped. */
export function readHolds(raw: unknown): Held {
  const held: Held = {}
  if (raw && typeof raw === 'object')
    for (const [id, h] of Object.entries(raw as Record<string, unknown>)) {
      const { start, minutes } = (h ?? {}) as { start?: unknown; minutes?: unknown }
      if (typeof start === 'string' && HHMM.test(start) && typeof minutes === 'number')
        held[id] = { start, minutes }
    }
  return held
}
