import { doc, onSnapshot, updateDoc } from 'firebase/firestore'
import { getFirebase } from '../../firebase'
import { DAYS, type DayHours, type WeekHours } from '../../booking/slots'
import type { HoursStore } from './hoursStore'

function readDay(value: unknown): DayHours {
  if (!value || typeof value !== 'object') return null
  const { open, close } = value as { open?: unknown; close?: unknown }
  return typeof open === 'string' && typeof close === 'string' ? { open, close } : null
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
    async setDay(day, value) {
      await updateDoc(parlour, { [`hours.${day}`]: value })
    },
  }
}
