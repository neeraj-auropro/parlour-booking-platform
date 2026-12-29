import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { getFirebase } from '../../firebase'
import { WITH_METADATA } from '../../firebase/serverAnswer'
import type { EarningBooking } from './earnings'
import type { EarningsStore } from './earningsStore'

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** A stored item as it was sold (V-2): its own name and price, never the menu's current one. */
function items(v: unknown): EarningBooking['items'] {
  if (!Array.isArray(v)) return []
  return v.flatMap((i: unknown) => {
    if (typeof i !== 'object' || i === null) return []
    const { name, price } = i as Record<string, unknown>
    return [{ name: str(name) || 'Service', price: num(price) }]
  })
}

/**
 * ADM-005: every booking from `from` to `to` (today). A range on one field needs no composite index; the status is
 * filtered in `summarise`, so only Done bookings bring money (V-1).
 */
export function firebaseEarningsStore(): EarningsStore {
  const { db } = getFirebase()
  return {
    now: () => new Date(),
    watch(from, to, cb, onError) {
      return onSnapshot(
        query(collection(db, 'bookings'), where('date', '>=', from), where('date', '<=', to)),
        WITH_METADATA,
        (snap) => {
          cb(
            snap.docs.map((d) => ({
              date: str(d.get('date')),
              status: str(d.get('status')),
              totalPrice: num(d.get('totalPrice')),
              items: items(d.get('items')),
            })),
            { fromCache: snap.metadata.fromCache },
          )
        },
        onError,
      )
    },
  }
}
