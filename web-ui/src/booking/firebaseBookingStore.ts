import {
  collection,
  doc,
  getDocFromServer,
  onSnapshot,
  Timestamp,
  type DocumentSnapshot,
} from 'firebase/firestore'
import { getFirebase } from '../firebase'
import type { BookingStore, SavedBooking } from './bookingStore'
import { requestBooking } from './requestBooking'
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

/** A booking as she sees it; null when it doesn't exist. */
function read(snap: DocumentSnapshot): SavedBooking | null {
  if (!snap.exists()) return null
  const d = snap.data({ serverTimestamps: 'estimate' })
  const items: unknown = d.items
  return {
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
    declineReason: str(d.declineReason),
  }
}

/** A missing booking (or someone else's) is refused by the rules rather than returned empty: treat as not found. */
const refused = (e: unknown) => (e as { code?: unknown }).code === 'permission-denied'

export function firebaseBookingStore(): BookingStore {
  const { db } = getFirebase()
  return {
    newId: () => doc(collection(db, 'bookings')).id,
    // The booking and its hold in one transaction that re-checks the time first (BKG-004/005, C-040).
    request: (id, booking, stillFree) => requestBooking(db, id, booking, stillFree),
    async find(id) {
      try {
        return read(await getDocFromServer(doc(db, 'bookings', id)))
      } catch (e) {
        if (refused(e)) return null
        throw e
      }
    },
    watch: (id, cb, onError) =>
      onSnapshot(
        doc(db, 'bookings', id),
        (snap) => {
          cb(read(snap))
        },
        (e) => {
          if (refused(e)) cb(null)
          else onError()
        },
      ),
  }
}
