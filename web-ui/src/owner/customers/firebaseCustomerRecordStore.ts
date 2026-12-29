import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore'
import { readBooking } from '../../booking/firebaseBookingStore'
import { getFirebase } from '../../firebase'
import type { CustomerRecordStore } from './customerRecordStore'
import type { PastBooking } from './history'

const str = (v: unknown) => (typeof v === 'string' ? v : '')

/**
 * ADM-004 (C-088): owner-only reads (firestore.rules): her record, her bookings (one equality filter: no index,
 * sorted on the phone) and the owner's note in customerNotes/{uid}, which no customer can ever read (V-1).
 */
export function firebaseCustomerRecordStore(): CustomerRecordStore {
  const { db } = getFirebase()
  return {
    now: () => new Date(),
    async load(uid) {
      // From the server: offline, the phone cache could answer "not found", "No visits yet" or an empty note. This
      // rejects instead, into the screen's error state (as audit 2026-12-29 finding 4 for the other owner screens).
      const [customer, bookings, note] = await Promise.all([
        getDocFromServer(doc(db, 'customers', uid)),
        getDocsFromServer(query(collection(db, 'bookings'), where('customerId', '==', uid))),
        getDocFromServer(doc(db, 'customerNotes', uid)),
      ])
      if (!customer.exists()) return null
      const past: PastBooking[] = []
      for (const d of bookings.docs) {
        const b = readBooking(d)
        if (b) past.push({ id: d.id, date: b.date, start: b.start, status: b.status, items: b.items })
      }
      return {
        customer: { id: uid, name: str(customer.get('name')), phone: str(customer.get('phone')) },
        bookings: past,
        note: note.exists() ? str(note.get('text')) : '',
      }
    },
    async saveNote(uid, text) {
      await setDoc(doc(db, 'customerNotes', uid), { text, updatedAt: serverTimestamp() })
    },
  }
}
