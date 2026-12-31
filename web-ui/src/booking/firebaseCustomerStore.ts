import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { getFirebase } from '../firebase'
import { readStored } from '../i18n/choose'
import type { CustomerStore } from './customerStore'

export function firebaseCustomerStore(): CustomerStore {
  const { db } = getFirebase()
  return {
    async saveDetails(uid, details) {
      // LNG-001 AC-4: the language she chose on this phone goes with her details, so a choice made before she had a
      // record still follows her to another phone
      const language = readStored()
      await setDoc(
        doc(db, 'customers', uid),
        { ...details, ...(language ? { language } : {}), updatedAt: serverTimestamp() },
        { merge: true },
      )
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
