import { collection, doc, onSnapshot, query, where, type Unsubscribe } from 'firebase/firestore'
import type { SelectedItem } from '../../booking/selection'
import { getFirebase } from '../../firebase'
import { cacheParts, WITH_METADATA } from '../../firebase/serverAnswer'
import type { CalendarStore } from './calendarStore'
import { onCalendar, type CalendarBooking } from './week'

const num = (v: unknown) => (typeof v === 'number' ? v : 0)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

function items(v: unknown): SelectedItem[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((x): SelectedItem[] => {
    if (!x || typeof x !== 'object') return []
    const i = x as Record<string, unknown>
    return [
      {
        kind: i.kind === 'package' ? 'package' : 'service',
        id: str(i.id),
        name: str(i.name),
        minutes: num(i.minutes),
        price: num(i.price),
      },
    ]
  })
}

/** ADM-002: the owner's bookings dated from..to, with customer names, as Today's store (ADM-001). */
export function firebaseCalendarStore(): CalendarStore {
  const { db } = getFirebase()
  return {
    now: () => new Date(),
    watch(from, to, cb, onError) {
      let rows: (Omit<CalendarBooking, 'customerName'> & { customerId: string })[] | undefined
      const names = new Map<string, string>()
      const nameWatches = new Map<string, Unsubscribe>()
      const parts = cacheParts()
      // Shown once every name is known, so rows never appear nameless and then shift.
      const emit = () => {
        if (rows?.every((r) => !r.customerId || names.has(r.customerId)))
          cb(
            rows.map(({ customerId, ...r }) => ({ ...r, customerName: names.get(customerId) ?? 'Customer' })),
            parts.meta(),
          )
      }
      const stop = onSnapshot(
        // One range on a single field, statuses checked on the phone: no composite index needed.
        query(collection(db, 'bookings'), where('date', '>=', from), where('date', '<=', to)),
        WITH_METADATA,
        (snap) => {
          parts.note('day', snap.metadata.fromCache)
          rows = snap.docs
            .filter((d) => onCalendar(d.get('status')))
            .map((d) => ({
              id: d.id,
              date: str(d.get('date')),
              customerId: str(d.get('customerId')),
              start: str(d.get('start')),
              minutes: num(d.get('minutes')),
              items: items(d.get('items')),
              totalPrice: num(d.get('totalPrice')),
              status: str(d.get('status')),
            }))
          // Names live in customers/{uid} (C-017): watch each customer shown, once.
          for (const { customerId } of rows)
            if (customerId && !nameWatches.has(customerId))
              nameWatches.set(
                customerId,
                onSnapshot(
                  doc(db, 'customers', customerId),
                  WITH_METADATA,
                  (c) => {
                    parts.note(customerId, c.metadata.fromCache)
                    names.set(customerId, str(c.get('name')) || 'Customer')
                    emit()
                  },
                  () => {
                    names.set(customerId, 'Customer')
                    emit()
                  },
                ),
              )
          // A booking that left the day (cancelled, moved) no longer needs its customer's name.
          const shown = new Set(rows.map((r) => r.customerId))
          for (const [id, unsubscribe] of nameWatches)
            if (!shown.has(id)) {
              unsubscribe()
              nameWatches.delete(id)
              names.delete(id)
              parts.forget(id)
            }
          emit()
        },
        onError,
      )
      return () => {
        stop()
        nameWatches.forEach((s) => {
          s()
        })
      }
    },
  }
}
