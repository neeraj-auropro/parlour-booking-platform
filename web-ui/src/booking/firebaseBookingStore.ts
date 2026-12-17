import {
  collection,
  deleteField,
  FieldPath,
  runTransaction,
  serverTimestamp,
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
    suggestedDate: str(d.suggestedDate),
    suggestedStart: str(d.suggestedStart),
    suggestedAt: d.suggestedAt instanceof Timestamp ? d.suggestedAt.toDate() : null,
  }
}

/** A missing booking (or someone else's) is refused by the rules rather than returned empty: treat as not found. */
const refused = (e: unknown) => (e as { code?: unknown }).code === 'permission-denied'

export function firebaseBookingStore(): BookingStore {
  const { db } = getFirebase()
  return {
    now: () => new Date(),
    newId: () => doc(collection(db, 'bookings')).id,
    watchParlour: (cb, onError) =>
      onSnapshot(
        doc(db, 'settings', 'parlour'),
        (snap) => {
          const rules = (snap.get('rules') ?? {}) as Record<string, unknown>
          const cut = rules.cancelCutoffHours
          cb({
            cancelCutoffHours:
              typeof cut === 'number' && Number.isInteger(cut) && cut >= 0 && cut <= 72 ? cut : 3,
            phone: str(snap.get('whatsapp')),
          })
        },
        onError,
      ),
    // BKG-012: the booking is cancelled and its hold removed together (the hold is named in `released` so the
    // rules can check it is hers).
    // BKG-009: she takes the suggested time; its hold is already there.
    async accept(id) {
      const ref = doc(db, 'bookings', id)
      await runTransaction(db, async (tx) => {
        const b = await tx.get(ref)
        tx.update(ref, {
          status: 'confirmed',
          date: str(b.get('suggestedDate')),
          start: str(b.get('suggestedStart')),
          acceptedAt: serverTimestamp(),
        })
      })
    },
    async cancel(id) {
      const ref = doc(db, 'bookings', id)
      await runTransaction(db, async (tx) => {
        const booking = await tx.get(ref)
        // A suggestion's hold is on the suggested day (BKG-009).
        const day: unknown =
          booking.get('status') === 'suggested' ? booking.get('suggestedDate') : booking.get('date')
        const slotRef = doc(db, 'slots', str(day))
        const holds: unknown = (await tx.get(slotRef)).get('holds')
        tx.update(ref, { status: 'cancelled', cancelledAt: serverTimestamp() })
        if (holds && typeof holds === 'object' && id in holds)
          tx.update(slotRef, new FieldPath('holds', id), deleteField(), 'released', id)
      })
    },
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
