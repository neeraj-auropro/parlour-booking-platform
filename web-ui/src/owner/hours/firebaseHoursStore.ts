import { doc, onSnapshot, setDoc } from 'firebase/firestore'
import { getFirebase } from '../../firebase'
import { WITH_METADATA } from '../../firebase/serverAnswer'
import { DAYS, type Break, type DayHours, type WeekHours } from '../../booking/slots'
import type { HoursStore } from './hoursStore'

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

function readDay(value: unknown): DayHours {
  if (!value || typeof value !== 'object') return null
  const { open, close } = value as { open?: unknown; close?: unknown }
  return typeof open === 'string' &&
    typeof close === 'string' &&
    HHMM.test(open) &&
    HHMM.test(close) &&
    open < close
    ? { open, close }
    : null
}

function readBreaks(value: unknown): Break[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((b: unknown) => {
    if (!b || typeof b !== 'object') return []
    const { start, end } = b as { start?: unknown; end?: unknown }
    return typeof start === 'string' &&
      typeof end === 'string' &&
      HHMM.test(start) &&
      HHMM.test(end) &&
      start < end
      ? [{ start, end }]
      : []
  })
}

export function firebaseHoursStore(): HoursStore {
  const { db } = getFirebase()
  const parlour = doc(db, 'settings', 'parlour')
  return {
    watch: (cb, onError) =>
      onSnapshot(
        parlour,
        WITH_METADATA,
        (snap) => {
          const raw = (snap.get('hours') ?? {}) as Record<string, unknown>
          cb(Object.fromEntries(DAYS.map(({ key }) => [key, readDay(raw[key])])) as WeekHours, {
            fromCache: snap.metadata.fromCache,
          })
        },
        onError,
      ),
    async saveWeek(week) {
      // Replaces the `hours` field only (other settings untouched); creates settings/parlour if missing.
      await setDoc(parlour, { hours: week }, { mergeFields: ['hours'] })
    },
    watchBreaks: (cb, onError) =>
      onSnapshot(
        parlour,
        WITH_METADATA,
        (snap) => {
          cb(readBreaks(snap.get('breaks')), { fromCache: snap.metadata.fromCache })
        },
        onError,
      ),
    async saveBreaks(breaks) {
      // Replaces the `breaks` field only; creates settings/parlour if missing.
      await setDoc(parlour, { breaks }, { mergeFields: ['breaks'] })
    },
  }
}
