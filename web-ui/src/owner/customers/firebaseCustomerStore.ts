import { collection, getDocs, query, where } from 'firebase/firestore'
import { getFirebase } from '../../firebase'
import type { CustomerStore } from './customerStore'

const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** Owner-only reads (firestore.rules: customers and bookings list). */
export function firebaseCustomerStore(): CustomerStore {
  const { db } = getFirebase()
  return {
    now: () => new Date(),
    async load() {
      const [customers, done] = await Promise.all([
        getDocs(collection(db, 'customers')),
        getDocs(query(collection(db, 'bookings'), where('status', '==', 'done'))),
      ])
      return {
        customers: customers.docs.map((d) => ({
          id: d.id,
          name: str(d.get('name')),
          phone: str(d.get('phone')),
        })),
        visits: done.docs.map((d) => ({ customerId: str(d.get('customerId')), date: str(d.get('date')) })),
      }
    },
  }
}
