import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from 'firebase/firestore'
import { getFirebase } from '../../firebase'
import { WITH_METADATA } from '../../firebase/serverAnswer'
import type { Offer } from '../../home/offers'
import type { OfferStore } from './offerStore'

export function firebaseOfferStore(): OfferStore {
  const { db } = getFirebase()
  return {
    watch(cb, onError) {
      // `estimate`: an offer just ended (End now) shows the phone's guess of the server time until it is written.
      return onSnapshot(
        query(collection(db, 'offers'), orderBy('endsAt', 'desc')),
        WITH_METADATA,
        (snap) => {
          cb(
            snap.docs.flatMap((d): Offer[] => {
              const endsAt: unknown = d.get('endsAt', { serverTimestamps: 'estimate' })
              const title: unknown = d.get('title')
              return endsAt instanceof Timestamp && typeof title === 'string'
                ? [{ id: d.id, title, endsAt: endsAt.toDate() }]
                : []
            }),
            { fromCache: snap.metadata.fromCache },
          )
        },
        onError,
      )
    },
    async add({ title, endsAt }) {
      await addDoc(collection(db, 'offers'), { title, endsAt: Timestamp.fromDate(endsAt) })
    },
    async update(id, { title, endsAt }) {
      await updateDoc(doc(db, 'offers', id), { title, endsAt: Timestamp.fromDate(endsAt) })
    },
    async end(id) {
      await updateDoc(doc(db, 'offers', id), { endsAt: serverTimestamp() })
    },
  }
}
