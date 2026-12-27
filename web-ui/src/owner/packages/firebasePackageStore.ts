import { addDoc, collection, onSnapshot, orderBy, query } from 'firebase/firestore'
import { getFirebase } from '../../firebase'
import { cacheParts, WITH_METADATA } from '../../firebase/serverAnswer'
import type { Package } from '../../booking/packages'
import type { Category } from '../categories/categoryStore'
import type { Service } from '../services/serviceStore'
import type { PackageData, PackageStore } from './packageStore'

export function firebasePackageStore(): PackageStore {
  const { db } = getFirebase()
  return {
    watch(cb, onError) {
      let packages: Package[] | undefined
      let services: Service[] | undefined
      let categories: Category[] | undefined
      const parts = cacheParts()
      const emit = () => {
        if (packages && services && categories)
          cb({ packages, services, categories } satisfies PackageData, parts.meta())
      }
      const stops = [
        onSnapshot(
          query(collection(db, 'packages'), orderBy('order')),
          WITH_METADATA,
          (snap) => {
            parts.note('packages', snap.metadata.fromCache)
            packages = snap.docs.map((d) => {
              const ids: unknown = d.get('serviceIds')
              return {
                id: d.id,
                name: String(d.get('name') ?? ''),
                price: Number(d.get('price') ?? 0),
                serviceIds: Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [],
                order: Number(d.get('order') ?? 0),
                visible: d.get('visible') === true,
              }
            })
            emit()
          },
          onError,
        ),
        onSnapshot(
          query(collection(db, 'services'), orderBy('order')),
          WITH_METADATA,
          (snap) => {
            parts.note('services', snap.metadata.fromCache)
            services = snap.docs.map((d) => ({
              id: d.id,
              categoryId: String(d.get('categoryId') ?? ''),
              name: String(d.get('name') ?? ''),
              minutes: Number(d.get('minutes') ?? 0),
              price: Number(d.get('price') ?? 0),
              order: Number(d.get('order') ?? 0),
              visible: d.get('visible') === true,
            }))
            emit()
          },
          onError,
        ),
        onSnapshot(
          query(collection(db, 'categories'), orderBy('order')),
          WITH_METADATA,
          (snap) => {
            parts.note('categories', snap.metadata.fromCache)
            categories = snap.docs.map((d) => ({
              id: d.id,
              name: String(d.get('name') ?? ''),
              order: Number(d.get('order') ?? 0),
            }))
            emit()
          },
          onError,
        ),
      ]
      return () => {
        stops.forEach((stop) => {
          stop()
        })
      }
    },
    async add(pkg) {
      await addDoc(collection(db, 'packages'), pkg)
    },
  }
}
