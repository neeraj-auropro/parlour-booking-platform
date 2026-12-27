import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { getFirebase } from '../firebase'
import { WITH_METADATA } from '../firebase/serverAnswer'
import { readBooking } from './firebaseBookingStore'
import type { HistoryRow } from './history'
import type { HistoryStore } from './historyStore'

/**
 * CX-010: her bookings, live — the one query the rules allow her (ACC-007): `customerId == her uid`. A single
 * equality filter needs no index; the list is sorted on the phone (C-057).
 */
export function firebaseHistoryStore(): HistoryStore {
  const { db } = getFirebase()
  return {
    now: () => new Date(),
    watch: (uid, cb, onError) =>
      onSnapshot(
        query(collection(db, 'bookings'), where('customerId', '==', uid)),
        WITH_METADATA,
        (snap) => {
          const rows: HistoryRow[] = []
          for (const d of snap.docs) {
            const booking = readBooking(d)
            if (booking) rows.push({ id: d.id, booking })
          }
          cb(rows, { fromCache: snap.metadata.fromCache })
        },
        onError,
      ),
  }
}
