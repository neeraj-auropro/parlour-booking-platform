import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { getFirebase } from '../firebase'
import type { CustomerStore } from './customerStore'

export function firebaseCustomerStore(): CustomerStore {
  const { db } = getFirebase()
  return {
    async saveGuest(uid, name, phone) {
      await setDoc(doc(db, 'customers', uid), { name, phone, guest: true, updatedAt: serverTimestamp() })
    },
  }
}
