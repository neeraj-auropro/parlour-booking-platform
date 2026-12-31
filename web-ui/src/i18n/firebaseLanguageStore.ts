import { doc, getDoc, updateDoc } from 'firebase/firestore'
import { getFirebase } from '../firebase'
import type { LanguageStore } from './languageStore'

export function firebaseLanguageStore(): LanguageStore {
  const { db } = getFirebase()
  return {
    async load(uid) {
      const snap = await getDoc(doc(db, 'customers', uid))
      return { exists: snap.exists(), language: snap.exists() ? snap.get('language') : undefined }
    },
    async save(uid, lang) {
      await updateDoc(doc(db, 'customers', uid), { language: lang })
    },
  }
}
