import { collection, doc, onSnapshot, query, Timestamp, where, type Unsubscribe } from 'firebase/firestore'
import { firebaseMenuStore } from '../../booking/firebaseMenuStore'
import type { MenuData, SelectedItem } from '../../booking/selection'
import { getFirebase } from '../../firebase'
import type { PendingRequest, RequestStore } from './requestStore'

const num = (v: unknown) => (typeof v === 'number' ? v : 0)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

function item(v: unknown): SelectedItem[] {
  if (!v || typeof v !== 'object') return []
  const i = v as Record<string, unknown>
  return [
    {
      kind: i.kind === 'package' ? 'package' : 'service',
      id: str(i.id),
      name: str(i.name),
      minutes: num(i.minutes),
      price: num(i.price),
    },
  ]
}

type Raw = Omit<PendingRequest, 'customerName'> & { customerId: string }

export function firebaseRequestStore(): RequestStore {
  const { db } = getFirebase()
  return {
    now: () => new Date(),
    watch(cb, onError) {
      let raw: Raw[] | undefined
      let menu: MenuData | undefined
      const names = new Map<string, string>()
      const nameWatches = new Map<string, Unsubscribe>()
      const emit = () => {
        // Wait for every name shown, so cards never flash a placeholder (a failed read falls back to "Customer").
        if (!raw || !menu || raw.some((r) => r.customerId && !names.has(r.customerId))) return
        cb({
          menu,
          requests: raw.map(({ customerId, ...r }) => ({
            ...r,
            customerName: names.get(customerId) ?? 'Customer',
          })),
        })
      }
      const stopRequests = onSnapshot(
        // Sorted on the phone (oldest first), so no composite index is needed.
        query(collection(db, 'bookings'), where('status', '==', 'requested')),
        (snap) => {
          raw = snap.docs.map((d) => {
            const data = d.data({ serverTimestamps: 'estimate' })
            const items: unknown = data.items
            return {
              id: d.id,
              customerId: str(data.customerId),
              date: str(data.date),
              start: str(data.start),
              minutes: num(data.minutes),
              items: Array.isArray(items) ? items.flatMap(item) : [],
              totalPrice: num(data.totalPrice),
              createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null,
              expiryHours: num(data.expiryHours),
            }
          })
          // Names live in customers/{uid} (C-017): watch each customer shown, once, and stop when she leaves the list.
          const shown = new Set(raw.map((r) => r.customerId))
          for (const [uid, stop] of nameWatches)
            if (!shown.has(uid)) {
              stop()
              nameWatches.delete(uid)
              names.delete(uid)
            }
          for (const { customerId } of raw)
            if (customerId && !nameWatches.has(customerId))
              nameWatches.set(
                customerId,
                onSnapshot(
                  doc(db, 'customers', customerId),
                  (c) => {
                    names.set(customerId, str(c.get('name')) || 'Customer')
                    emit()
                  },
                  () => {
                    names.set(customerId, 'Customer')
                    emit()
                  },
                ),
              )
          emit()
        },
        onError,
      )
      const stopMenu = firebaseMenuStore().watch((m) => {
        menu = m
        emit()
      }, onError)
      return () => {
        stopRequests()
        stopMenu()
        nameWatches.forEach((stop) => {
          stop()
        })
      }
    },
  }
}
