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
import type { Category, CategoryStore } from './categoryStore'

export function firebaseCategoryStore(): CategoryStore {
  const { db } = getFirebase()
  const categories = collection(db, 'categories')
  return {
    watch: (cb, onError) =>
      onSnapshot(
        query(categories, orderBy('order')),
        (snap) => {
          cb(
            snap.docs.map((d) => ({
              id: d.id,
              name: String(d.get('name') ?? ''),
              order: Number(d.get('order') ?? 0),
            })),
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
    async swap(a: Category, b: Category) {
      const batch = writeBatch(db)
      batch.update(doc(db, 'categories', a.id), { order: b.order })
      batch.update(doc(db, 'categories', b.id), { order: a.order })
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
