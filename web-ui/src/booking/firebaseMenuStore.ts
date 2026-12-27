import { collection, onSnapshot, orderBy, query } from 'firebase/firestore'
import { getFirebase } from '../firebase'
import type { Category } from '../owner/categories/categoryStore'
import { descriptionOf } from '../owner/services/firebaseServiceStore'
import type { Service } from '../owner/services/serviceStore'
import type { MenuStore } from './menuStore'
import type { Package } from './packages'

const text = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

export function firebaseMenuStore(): MenuStore {
  const { db } = getFirebase()
  return {
    watch(cb, onError) {
      let categories: Category[] | undefined
      let services: Service[] | undefined
      let packages: Package[] | undefined
      // Which of the three lists last came from the cache: the menu is "from cache" while any of them is.
      const cached = new Set<string>()
      const emit = () => {
        if (categories && services && packages)
          cb({ categories, services, packages }, { fromCache: cached.size > 0 })
      }
      const live = (name: string, read: (docs: { id: string; get: (f: string) => unknown }[]) => void) =>
        onSnapshot(
          query(collection(db, name), orderBy('order')),
          // With metadata changes: the server confirming the same (empty) list as the cache still arrives.
          { includeMetadataChanges: true },
          (snap) => {
            if (snap.metadata.fromCache) cached.add(name)
            else cached.delete(name)
            read(snap.docs.map((d) => ({ id: d.id, get: (f: string) => d.get(f) as unknown })))
            emit()
          },
          onError,
        )
      const stops = [
        live('categories', (docs) => {
          categories = docs.map((d) => ({ id: d.id, name: text(d.get('name')), order: num(d.get('order')) }))
        }),
        live('services', (docs) => {
          services = docs.map((d) => ({
            id: d.id,
            categoryId: text(d.get('categoryId')),
            name: text(d.get('name')),
            minutes: num(d.get('minutes')),
            price: num(d.get('price')),
            order: num(d.get('order')),
            visible: d.get('visible') === true,
            ...descriptionOf(d.get('description')),
          }))
        }),
        live('packages', (docs) => {
          packages = docs.map((d) => {
            const list = d.get('serviceIds')
            return {
              id: d.id,
              name: text(d.get('name')),
              price: num(d.get('price')),
              serviceIds: Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [],
              order: num(d.get('order')),
              visible: d.get('visible') === true,
            }
          })
        }),
      ]
      return () => {
        stops.forEach((stop) => {
          stop()
        })
      }
    },
  }
}
