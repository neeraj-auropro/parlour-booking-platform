import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  where,
  type QueryDocumentSnapshot,
  doc,
  updateDoc,
} from 'firebase/firestore'
import { getFirebase } from '../firebase'
import { cacheParts, WITH_METADATA } from '../firebase/serverAnswer'
import type { BellData, BellItem, BellStore } from './bellStore'
import { isNoticeKind } from './notices'

/** How many items the list shows; the unread count covers the whole bell. */
const SHOWN = 30

const str = (v: unknown) => (typeof v === 'string' ? v : '')

function read(d: QueryDocumentSnapshot): BellItem[] {
  const data = d.data({ serverTimestamps: 'estimate' })
  if (!isNoticeKind(data.kind)) return []
  return [
    {
      id: d.id,
      bookingId: str(data.bookingId),
      kind: data.kind,
      date: str(data.date),
      start: str(data.start),
      at: data.at instanceof Timestamp ? data.at.toDate() : null,
      read: data.read === true,
    },
  ]
}

/**
 * Two live queries on notifications/{bell}/items (single-field, so no composite index): the newest items, and the
 * unread ones for the count. Calls back once both have arrived, then on every change (AC-1: no refresh).
 */
export function firebaseBellStore(): BellStore {
  return {
    // NTF-002: only `read`, only to true (the rules allow nothing else).
    async markRead(bell, id) {
      await updateDoc(doc(getFirebase().db, 'notifications', bell, 'items', id), { read: true })
    },
    watch(bell, cb, onError) {
      const { db } = getFirebase()
      const items = collection(db, 'notifications', bell, 'items')
      let latest: BellItem[] | undefined
      let unread: number | undefined
      const parts = cacheParts()
      const emit = () => {
        if (latest && unread !== undefined) cb({ items: latest, unread } satisfies BellData, parts.meta())
      }
      const stopLatest = onSnapshot(
        query(items, orderBy('at', 'desc'), limit(SHOWN)),
        WITH_METADATA,
        (snap) => {
          parts.note('latest', snap.metadata.fromCache)
          latest = snap.docs.flatMap(read)
          emit()
        },
        onError,
      )
      const stopUnread = onSnapshot(
        query(items, where('read', '==', false)),
        WITH_METADATA,
        (snap) => {
          parts.note('unread', snap.metadata.fromCache)
          unread = snap.size
          emit()
        },
        onError,
      )
      return () => {
        stopLatest()
        stopUnread()
      }
    },
  }
}
