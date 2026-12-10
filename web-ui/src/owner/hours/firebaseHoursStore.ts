import { doc, onSnapshot, setDoc } from 'firebase/firestore'
import { getFirebase } from '../../firebase'
import { DAYS, type DayHours, type WeekHours } from '../../booking/slots'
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

export function firebaseHoursStore(): HoursStore {
  const { db } = getFirebase()
  const parlour = doc(db, 'settings', 'parlour')
  return {
    watch: (cb, onError) =>
      onSnapshot(
        parlour,
        (snap) => {
          const raw = (snap.get('hours') ?? {}) as Record<string, unknown>
          cb(Object.fromEntries(DAYS.map(({ key }) => [key, readDay(raw[key])])) as WeekHours)
        },
        onError,
      ),
    async saveWeek(week) {
      // Replaces the `hours` field only (other settings untouched); creates settings/parlour if missing.
      await setDoc(parlour, { hours: week }, { mergeFields: ['hours'] })
    },
  }
}
