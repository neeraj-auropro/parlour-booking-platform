import {
  addDoc,
  collection,
  deleteField,
  doc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore'
import { getFirebase } from '../../firebase'
import type { Category } from '../categories/categoryStore'
import { SLOT_STEPS } from '../rules/rulesStore'
import type { Menu, Service, ServiceStore } from './serviceStore'

/** A service's description when it is text with something in it (CX-002); otherwise none. */
export function descriptionOf(value: unknown): { description?: string } {
  return typeof value === 'string' && value.trim() ? { description: value } : {}
}

export function firebaseServiceStore(): ServiceStore {
  const { db } = getFirebase()
  return {
    watch(cb, onError) {
      let categories: Category[] | undefined
      let services: Service[] | undefined
      let slotStep: number | undefined
      const emit = () => {
        if (categories && services && slotStep !== undefined)
          cb({ categories, services, slotStep } satisfies Menu)
      }
      const stops = [
        onSnapshot(
          query(collection(db, 'categories'), orderBy('order')),
          (snap) => {
            categories = snap.docs.map((d) => ({
              id: d.id,
              name: String(d.get('name') ?? ''),
              order: Number(d.get('order') ?? 0),
            }))
            emit()
          },
          onError,
        ),
        onSnapshot(
          query(collection(db, 'services'), orderBy('order')),
          (snap) => {
            services = snap.docs.map((d) => ({
              id: d.id,
              categoryId: String(d.get('categoryId') ?? ''),
              name: String(d.get('name') ?? ''),
              minutes: Number(d.get('minutes') ?? 0),
              price: Number(d.get('price') ?? 0),
              order: Number(d.get('order') ?? 0),
              visible: d.get('visible') === true,
              ...descriptionOf(d.get('description')),
            }))
            emit()
          },
          onError,
        ),
        onSnapshot(
          doc(db, 'settings', 'parlour'),
          (snap) => {
            const step: unknown = snap.get('rules.slotStepMinutes')
            // Same default as the rules (C-021): a whole number above 0, else 15 minutes.
            slotStep = SLOT_STEPS.some((s) => s === step) ? (step as number) : 15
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
    async add(service) {
      await addDoc(collection(db, 'services'), service)
    },
    async update(id, changes) {
      // An emptied description is removed, never stored as '' (CX-002 V-1; the rules refuse an empty one).
      const { description, ...rest } = changes
      await updateDoc(doc(db, 'services', id), {
        ...rest,
        ...(description === undefined ? {} : { description: description.trim() || deleteField() }),
      })
    },
    async setVisible(id, visible) {
      await updateDoc(doc(db, 'services', id), { visible })
    },
  }
}
