import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocsFromServer,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore'
import { getFirebase } from '../../firebase'
import { WITH_METADATA } from '../../firebase/serverAnswer'
import { bookingsInBlock } from '../../booking/blocks'
import { parlourDate } from '../../booking/slots'
import type { BlockStore } from './blockStore'

const text = (v: unknown) => (typeof v === 'string' ? v : null)

export function firebaseBlockStore(): BlockStore {
  const { db } = getFirebase()
  return {
    today: () => parlourDate(new Date()),
    watch: (cb, onError) =>
      onSnapshot(
        query(collection(db, 'blocks'), orderBy('from')),
        WITH_METADATA,
        (snap) => {
          cb(
            snap.docs.map((d) => ({
              id: d.id,
              from: text(d.get('from')) ?? '',
              to: text(d.get('to')) ?? '',
              start: text(d.get('start')),
              end: text(d.get('end')),
              reason: text(d.get('reason')) ?? '',
            })),
            { fromCache: snap.metadata.fromCache },
          )
        },
        onError,
      ),
    async bookingsInside(block) {
      // From the server, never the cache: the warning must not miss a booking because the phone was offline.
      const snap = await getDocsFromServer(
        query(collection(db, 'bookings'), where('date', '>=', block.from), where('date', '<=', block.to)),
      )
      const found = bookingsInBlock(
        { ...block, id: '' },
        snap.docs.map((d) => ({
          id: d.id,
          date: text(d.get('date')) ?? '',
          start: text(d.get('start')) ?? '',
          // Unreadable lengths stay NaN so the booking counts as inside the block (warn rather than miss).
          minutes: typeof d.get('minutes') === 'number' ? (d.get('minutes') as number) : Number.NaN,
          status: text(d.get('status')) ?? '',
          customerId: text(d.get('customerId')) ?? '',
          services: d.get('services') as unknown,
        })),
      )
      return Promise.all(
        found.map(async (bk) => {
          const customer = bk.customerId ? await getDoc(doc(db, 'customers', bk.customerId)) : null
          const services = Array.isArray(bk.services)
            ? bk.services.flatMap((s: unknown) => {
                const name = s && typeof s === 'object' ? text((s as { name?: unknown }).name) : null
                return name ? [name] : []
              })
            : []
          return {
            id: bk.id,
            date: bk.date,
            start: bk.start,
            minutes: bk.minutes,
            customerName: text(customer?.get('name')) ?? 'A customer',
            services,
          }
        }),
      )
    },
    async add(block) {
      await addDoc(collection(db, 'blocks'), block)
    },
    async remove(id) {
      await deleteDoc(doc(db, 'blocks', id))
    },
  }
}
