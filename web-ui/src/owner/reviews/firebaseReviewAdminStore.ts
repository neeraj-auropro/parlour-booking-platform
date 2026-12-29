import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from 'firebase/firestore'
import { getFirebase } from '../../firebase'
import { WITH_METADATA } from '../../firebase/serverAnswer'
import { UNKNOWN_CUSTOMER, type OwnerReview, type ReviewAdminStore } from './reviewAdminStore'

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const indiaDate = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

/** CX-007: every review for the owner, with the customer's name from her private record (C-070). */
export function firebaseReviewAdminStore(): ReviewAdminStore {
  const { db } = getFirebase()
  // Names change rarely; one read per customer while the screen is open.
  const names = new Map<string, Promise<string>>()
  const nameOf = (uid: string) => {
    let name = names.get(uid)
    if (!name) {
      name = getDoc(doc(db, 'customers', uid)).then(
        (c) => str(c.get('name')) || UNKNOWN_CUSTOMER,
        () => {
          names.delete(uid) // a failed read (no signal) is tried again with the next snapshot
          return UNKNOWN_CUSTOMER
        },
      )
      names.set(uid, name)
    }
    return name
  }
  return {
    watch(cb, onError) {
      let latest = 0
      return onSnapshot(
        query(collection(db, 'reviews'), orderBy('createdAt', 'desc')),
        WITH_METADATA,
        (snap) => {
          const run = ++latest
          const meta = { fromCache: snap.metadata.fromCache }
          void Promise.all(
            snap.docs.map(async (d): Promise<OwnerReview> => {
              const rating = Number(d.get('rating'))
              const created: unknown = d.get('createdAt')
              return {
                id: d.id,
                rating: Number.isInteger(rating) ? Math.min(5, Math.max(1, rating)) : 1,
                comment: str(d.get('comment')),
                approved: d.get('approved') === true,
                // Her own tap shows at once: a pending server time counts as decided.
                decided: d.get('decidedAt', { serverTimestamps: 'estimate' }) != null,
                sentDate: indiaDate(created instanceof Timestamp ? created.toDate() : new Date()),
                customerName: await nameOf(str(d.get('customerId'))),
              }
            }),
          ).then(
            (list) => {
              // An older snapshot still fetching names never overwrites a newer one.
              if (run === latest) cb(list, meta)
            },
            () => {
              // A review it cannot read shows the error state, never an endless skeleton.
              if (run === latest) onError()
            },
          )
        },
        onError,
      )
    },
    async setShown(id, shown, firstName) {
      const name = shown && firstName ? { firstName } : {}
      await updateDoc(doc(db, 'reviews', id), { approved: shown, decidedAt: serverTimestamp(), ...name })
    },
  }
}
