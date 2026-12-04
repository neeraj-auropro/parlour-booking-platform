import { onAuthStateChanged, signInAnonymously, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { doc, getDoc } from 'firebase/firestore'
import { getFirebase } from '../firebase'
import type { AuthBackend } from './backend'

/**
 * Firebase implementation. Firebase web Auth keeps the session in IndexedDB (local persistence), so
 * the owner stays signed in on that phone until she signs out (ACC-001 AC-1).
 */
export function firebaseBackend(): AuthBackend {
  const { auth, db } = getFirebase()
  return {
    watch: (cb) =>
      onAuthStateChanged(auth, (u) => {
        cb(u ? { uid: u.uid, email: u.email, isAnonymous: u.isAnonymous } : null)
      }),
    async signIn(email, password) {
      await signInWithEmailAndPassword(auth, email, password)
    },
    signOut: () => signOut(auth),
    async signInGuest() {
      const { user } = await signInAnonymously(auth)
      return { uid: user.uid, email: null, isAnonymous: true }
    },
    async role(uid) {
      const snap = await getDoc(doc(db, 'users', uid))
      const role: unknown = snap.data()?.role
      return typeof role === 'string' ? role : null
    },
  }
}
