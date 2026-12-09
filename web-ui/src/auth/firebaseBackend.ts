import { onAuthStateChanged, signInAnonymously, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import {
  clearIndexedDbPersistence,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  terminate,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore'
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
    async signOutEverywhere() {
      const uid = auth.currentUser?.uid
      if (!uid) throw new Error('Not signed in')
      // updateDoc resolves only when the server confirms; offline it would wait forever. Give up after
      // 12 s and shut Firestore down so the queued write cannot land later by surprise.
      if (!navigator.onLine) throw new Error('offline')
      let timer: ReturnType<typeof setTimeout> | undefined
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('timeout'))
        }, 12_000)
      })
      try {
        await Promise.race([
          updateDoc(doc(db, 'users', uid), { sessionsValidAfter: serverTimestamp() }),
          timeout,
        ])
      } catch (e) {
        await terminate(db).catch(() => undefined)
        throw e
      } finally {
        clearTimeout(timer)
      }
    },
    watchSessionCutoff(uid, onRevoked) {
      let fired = false
      let authTime: number | undefined
      let cutoff: number | undefined
      const check = () => {
        // Same test as the rules: the session is valid only if it signed in after the cut-off.
        if (fired || authTime === undefined || cutoff === undefined) return
        if (authTime * 1000 <= cutoff) {
          fired = true
          onRevoked()
        }
      }
      void auth.currentUser?.getIdTokenResult().then((t) => {
        authTime = Number(t.claims.auth_time)
        check()
      })
      // Only server-confirmed values: on the phone that pressed the button, acting on its own pending
      // write would shut Firestore down before the cut-off reached the server.
      const stop = onSnapshot(
        doc(db, 'users', uid),
        { includeMetadataChanges: true },
        (snap) => {
          if (snap.metadata.hasPendingWrites) return
          cutoff = (snap.get('sessionsValidAfter') as Timestamp | null | undefined)?.toMillis()
          check()
        },
        () => undefined, // listener ended (sign-out, shutdown) — nothing to do
      )
      return () => {
        fired = true // a late token result must not fire after unsubscribe
        stop()
      }
    },
    async clearLocalData() {
      await terminate(db)
      try {
        await clearIndexedDbPersistence(db)
      } catch {
        // No persisted cache to clear (memory cache) — nothing left behind.
      }
      for (const store of [localStorage, sessionStorage])
        Object.keys(store)
          .filter((k) => k.startsWith('parlour:'))
          .forEach((k) => {
            store.removeItem(k)
          })
    },
  }
}
