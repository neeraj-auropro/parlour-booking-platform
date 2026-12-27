import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { getFirebase } from '../../firebase'
import { WITH_METADATA } from '../../firebase/serverAnswer'
import type { CategoryStore } from './categoryStore'

export function firebaseCategoryStore(): CategoryStore {
  const { db } = getFirebase()
  const categories = collection(db, 'categories')
  return {
    watch: (cb, onError) =>
      onSnapshot(
        query(categories, orderBy('order')),
        WITH_METADATA,
        (snap) => {
          cb(
            snap.docs.map((d) => ({
              id: d.id,
              name: String(d.get('name') ?? ''),
              order: Number(d.get('order') ?? 0),
            })),
            { fromCache: snap.metadata.fromCache },
          )
        },
        onError,
      ),
    async add(name, order) {
      await addDoc(categories, { name, order })
    },
    async rename(id, name) {
      await updateDoc(doc(db, 'categories', id), { name })
    },
    async reorder(ids) {
      // Renumbering the whole list also repairs equal or missing order values.
      const batch = writeBatch(db)
      ids.forEach((id, i) => {
        batch.update(doc(db, 'categories', id), { order: i + 1 })
      })
      await batch.commit()
    },
    async visibleServiceCount(id) {
      const q = query(collection(db, 'services'), where('categoryId', '==', id), where('visible', '==', true))
      return (await getCountFromServer(q)).data().count
    },
    async remove(id) {
      await deleteDoc(doc(db, 'categories', id))
    },
  }
}
