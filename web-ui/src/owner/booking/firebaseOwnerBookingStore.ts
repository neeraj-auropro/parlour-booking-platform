import { doc, increment, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore'
import type { SelectedItem } from '../../booking/selection'
import { getFirebase } from '../../firebase'
import { cacheParts, WITH_METADATA } from '../../firebase/serverAnswer'
import { writeNotice } from '../../notifications/writeNotice'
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
      const parts = cacheParts()
      const emit = () => {
        if (booking === null) cb(null, parts.meta())
        else if (booking && customer) cb({ booking, customer }, parts.meta())
      }
      const stopBooking = onSnapshot(
        doc(db, 'bookings', id),
        WITH_METADATA,
        (snap) => {
          parts.note('booking', snap.metadata.fromCache)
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
            suggested:
              snap.get('suggestedDate') && snap.get('suggestedStart')
                ? { date: str(snap.get('suggestedDate')), start: str(snap.get('suggestedStart')) }
                : null,
            declineReason: str(snap.get('declineReason')),
          }
          if (booking.customerId !== watching) {
            parts.forget('customer')
            watching = booking.customerId
            stopCustomer?.()
            stopCustomer = onSnapshot(
              doc(db, 'customers', watching),
              WITH_METADATA,
              (c) => {
                parts.note('customer', c.metadata.fromCache)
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
    watchParlourName(cb) {
      return onSnapshot(
        doc(db, 'settings', 'parlour'),
        (snap) => {
          cb(str(snap.get('name')))
        },
        () => {
          cb('')
        },
      )
    },
    // NTF-001: each also tells the customer, in the same transaction (it reads the booking for her and the time).
    async markDone(id) {
      const ref = doc(db, 'bookings', id)
      await runTransaction(db, async (tx) => {
        const b = await tx.get(ref)
        tx.update(ref, { status: 'done', doneAt: serverTimestamp() })
        writeNotice(tx, db, {
          bookingId: id,
          kind: 'done',
          date: str(b.get('date')),
          start: str(b.get('start')),
          customerId: str(b.get('customerId')),
        })
      })
    },
    // The booking and the customer's count change together (AC-2).
    async markNoShow(id, customerId) {
      const ref = doc(db, 'bookings', id)
      await runTransaction(db, async (tx) => {
        const b = await tx.get(ref)
        tx.update(ref, { status: 'no-show', noShowAt: serverTimestamp() })
        tx.update(doc(db, 'customers', customerId), { noShows: increment(1), lastNoShow: id })
        writeNotice(tx, db, {
          bookingId: id,
          kind: 'no-show',
          date: str(b.get('date')),
          start: str(b.get('start')),
          customerId,
        })
      })
    },
  }
}
