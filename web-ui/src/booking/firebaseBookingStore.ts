import { collection, doc, onSnapshot, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore'
import { getFirebase } from '../firebase'
import type { BookingStore, SavedBooking } from './bookingStore'
import type { SelectedItem } from './selection'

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

export function firebaseBookingStore(): BookingStore {
  const { db } = getFirebase()
  return {
    newId: () => doc(collection(db, 'bookings')).id,
    async request(id, booking) {
      await setDoc(doc(db, 'bookings', id), { ...booking, status: 'requested', createdAt: serverTimestamp() })
    },
    watch: (id, cb, onError) =>
      onSnapshot(
        doc(db, 'bookings', id),
        (snap) => {
          if (!snap.exists()) {
            cb(null)
            return
          }
          const d = snap.data({ serverTimestamps: 'estimate' })
          const items: unknown = d.items
          cb({
            customerId: str(d.customerId),
            date: str(d.date),
            start: str(d.start),
            minutes: num(d.minutes),
            items: Array.isArray(items) ? items.flatMap(item) : [],
            totalPrice: num(d.totalPrice),
            note: str(d.note),
            expiryHours: num(d.expiryHours),
            status: str(d.status),
            createdAt: d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null,
          } satisfies SavedBooking)
        },
        onError,
      ),
  }
}
