import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { getFirebase } from '../firebase'
import type { CustomerStore } from './customerStore'

export function firebaseCustomerStore(): CustomerStore {
  const { db } = getFirebase()
  return {
    async saveDetails(uid, details) {
      await setDoc(doc(db, 'customers', uid), { ...details, updatedAt: serverTimestamp() }, { merge: true })
    },
    async loadDetails(uid) {
      const snap = await getDoc(doc(db, 'customers', uid))
      if (!snap.exists()) return null
      const d = snap.data()
      return {
        name: typeof d.name === 'string' ? d.name : undefined,
        phone: typeof d.phone === 'string' ? d.phone : undefined,
        guest: d.guest === true,
      }
    },
  }
}
