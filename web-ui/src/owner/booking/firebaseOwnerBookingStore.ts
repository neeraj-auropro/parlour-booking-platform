import { doc, increment, onSnapshot, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore'
import type { SelectedItem } from '../../booking/selection'
import { getFirebase } from '../../firebase'
import type { OwnerBookingData, OwnerBookingStore } from './ownerBookingStore'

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

export function firebaseOwnerBookingStore(): OwnerBookingStore {
  const { db } = getFirebase()
  return {
    now: () => new Date(),
    watch(id, cb, onError) {
      let booking: OwnerBookingData['booking'] | null | undefined
      let customer: OwnerBookingData['customer'] | undefined
      let stopCustomer: (() => void) | undefined
      let watching = ''
      const emit = () => {
        if (booking === null) cb(null)
        else if (booking && customer) cb({ booking, customer })
      }
      const stopBooking = onSnapshot(
        doc(db, 'bookings', id),
        (snap) => {
          if (!snap.exists()) {
            booking = null
            emit()
            return
          }
          const items: unknown = snap.get('items')
          booking = {
            id,
            customerId: str(snap.get('customerId')),
            date: str(snap.get('date')),
            start: str(snap.get('start')),
            minutes: num(snap.get('minutes')),
            items: Array.isArray(items) ? items.flatMap(item) : [],
            totalPrice: num(snap.get('totalPrice')),
            status: str(snap.get('status')),
            note: str(snap.get('note')),
            reschedule: (() => {
              const r: unknown = snap.get('reschedule')
              return r && typeof r === 'object'
                ? {
                    date: str((r as Record<string, unknown>).date),
                    start: str((r as Record<string, unknown>).start),
                  }
                : null
            })(),
          }
          if (booking.customerId !== watching) {
            watching = booking.customerId
            stopCustomer?.()
            stopCustomer = onSnapshot(
              doc(db, 'customers', watching),
              (c) => {
                customer = { name: str(c.get('name')) || 'Customer', phone: str(c.get('phone')) }
                emit()
              },
              () => {
                customer = { name: 'Customer', phone: '' }
                emit()
              },
            )
          }
          emit()
        },
        onError,
      )
      return () => {
        stopBooking()
        stopCustomer?.()
      }
    },
    async markDone(id) {
      await updateDoc(doc(db, 'bookings', id), { status: 'done', doneAt: serverTimestamp() })
    },
    // The booking and the customer's count change together (AC-2).
    async markNoShow(id, customerId) {
      const batch = writeBatch(db)
      batch.update(doc(db, 'bookings', id), { status: 'no-show', noShowAt: serverTimestamp() })
      batch.update(doc(db, 'customers', customerId), { noShows: increment(1), lastNoShow: id })
      await batch.commit()
    },
  }
}
