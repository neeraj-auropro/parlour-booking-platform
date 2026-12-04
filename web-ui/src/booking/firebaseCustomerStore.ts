import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { getFirebase } from '../firebase'
import type { CustomerStore } from './customerStore'

export function firebaseCustomerStore(): CustomerStore {
  const { db } = getFirebase()
  return {
    async saveDetails(uid, details) {
      await setDoc(doc(db, 'customers', uid), { ...details, updatedAt: serverTimestamp() }, { merge: true })
    },
  }
}
