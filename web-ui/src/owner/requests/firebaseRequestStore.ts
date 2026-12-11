import {
  collection,
  deleteField,
  FieldPath,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  type Unsubscribe,
} from 'firebase/firestore'
import type { Block } from '../../booking/blocks'
import { firebaseMenuStore } from '../../booking/firebaseMenuStore'
import type { MenuData, SelectedItem } from '../../booking/selection'
import { getFirebase } from '../../firebase'
import { confirmProblem, type DayBooking } from './confirm'
import { expiresAt, type PendingRequest, type RequestStore } from './requestStore'

const num = (v: unknown) => (typeof v === 'number' ? v : 0)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

function item(v: unknown): SelectedItem[] {
  if (!v || typeof v !== 'object') return []
  const i = v as Record<string, unknown>
  return [
    {
      kind: i.kind === 'package' ? 'package' : 'service',
      id: str(i.id),
      name: str(i.name),
      minutes: num(i.minutes),
      price: num(i.price),
    },
  ]
}

type Raw = Omit<PendingRequest, 'customerName'> & { customerId: string }

export function firebaseRequestStore(): RequestStore {
  const { db } = getFirebase()
  return {
    now: () => new Date(),
    // BKG-007: read what the decision needs once, then confirm in a transaction that re-reads the booking, so a
    // request cancelled or answered meanwhile is refused with the reason. The rules re-check status and expiry.
    async confirm(r) {
      const [settings, blockSnap, daySnap] = await Promise.all([
        getDoc(doc(db, 'settings', 'parlour')),
        getDocs(collection(db, 'blocks')),
        getDocs(query(collection(db, 'bookings'), where('date', '==', r.date))),
      ])
      const blocks: Block[] = blockSnap.docs.map((d) => ({
        id: d.id,
        from: str(d.get('from')),
        to: str(d.get('to')),
        start: typeof d.get('start') === 'string' ? str(d.get('start')) : null,
        end: typeof d.get('end') === 'string' ? str(d.get('end')) : null,
        reason: str(d.get('reason')),
      }))
      const confirmedThatDay = daySnap.docs.filter((d) => d.id !== r.id && d.get('status') === 'confirmed')
      const sameDay: DayBooking[] = await Promise.all(
        confirmedThatDay.map(async (d) => ({
          id: d.id,
          start: str(d.get('start')),
          minutes: num(d.get('minutes')),
          status: 'confirmed',
          customerName: await getDoc(doc(db, 'customers', str(d.get('customerId'))))
            .then((c) => str(c.get('name')) || 'a customer')
            .catch(() => 'a customer'),
        })),
      )
      const raw: unknown = settings.get('capacity')
      const capacity = typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 20 ? raw : 1
      const ref = doc(db, 'bookings', r.id)
      try {
        return await runTransaction(db, async (tx) => {
          const status = str((await tx.get(ref)).get('status'))
          const problem = confirmProblem(r, { now: new Date(), status, blocks, sameDay, capacity })
          if (!problem) tx.update(ref, { status: 'confirmed', confirmedAt: serverTimestamp() })
          return problem
        })
      } catch (e) {
        // The rules judge expiry by the server's clock: a refusal in the last seconds (or with her phone's clock
        // behind) means it expired, which retrying can't fix (V-1).
        if ((e as { code?: unknown }).code === 'permission-denied')
          return { kind: 'expired' as const, at: expiresAt(r, new Date()) }
        throw e
      }
    },
    // BKG-008: one transaction re-reads the booking, declines it and removes its hold, so the time is free at once.
    async decline(r, reason) {
      const ref = doc(db, 'bookings', r.id)
      const slotRef = doc(db, 'slots', r.date)
      return runTransaction(db, async (tx) => {
        const [booking, slot] = [await tx.get(ref), await tx.get(slotRef)]
        const status = str(booking.get('status'))
        if (status === 'cancelled') return { kind: 'cancelled' as const }
        if (status !== 'requested') return { kind: 'answered' as const }
        tx.update(ref, { status: 'declined', declinedAt: serverTimestamp(), declineReason: reason })
        const holds: unknown = slot.get('holds')
        if (holds && typeof holds === 'object' && r.id in holds)
          tx.update(slotRef, new FieldPath('holds', r.id), deleteField())
        return null
      })
    },
    watch(cb, onError) {
      let raw: Raw[] | undefined
      let menu: MenuData | undefined
      const names = new Map<string, string>()
      const nameWatches = new Map<string, Unsubscribe>()
      const emit = () => {
        // Wait for every name shown, so cards never flash a placeholder (a failed read falls back to "Customer").
        if (!raw || !menu || raw.some((r) => r.customerId && !names.has(r.customerId))) return
        cb({
          menu,
          requests: raw.map(({ customerId, ...r }) => ({
            ...r,
            customerName: names.get(customerId) ?? 'Customer',
          })),
        })
      }
      const stopRequests = onSnapshot(
        // Sorted on the phone (oldest first), so no composite index is needed.
        query(collection(db, 'bookings'), where('status', '==', 'requested')),
        (snap) => {
          raw = snap.docs.map((d) => {
            const data = d.data({ serverTimestamps: 'estimate' })
            const items: unknown = data.items
            return {
              id: d.id,
              customerId: str(data.customerId),
              date: str(data.date),
              start: str(data.start),
              minutes: num(data.minutes),
              items: Array.isArray(items) ? items.flatMap(item) : [],
              totalPrice: num(data.totalPrice),
              createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null,
              expiryHours: num(data.expiryHours),
            }
          })
          // Names live in customers/{uid} (C-017): watch each customer shown, once, and stop when she leaves the list.
          const shown = new Set(raw.map((r) => r.customerId))
          for (const [uid, stop] of nameWatches)
            if (!shown.has(uid)) {
              stop()
              nameWatches.delete(uid)
              names.delete(uid)
            }
          for (const { customerId } of raw)
            if (customerId && !nameWatches.has(customerId))
              nameWatches.set(
                customerId,
                onSnapshot(
                  doc(db, 'customers', customerId),
                  (c) => {
                    names.set(customerId, str(c.get('name')) || 'Customer')
                    emit()
                  },
                  () => {
                    names.set(customerId, 'Customer')
                    emit()
                  },
                ),
              )
          emit()
        },
        onError,
      )
      const stopMenu = firebaseMenuStore().watch((m) => {
        menu = m
        emit()
      }, onError)
      return () => {
        stopRequests()
        stopMenu()
        nameWatches.forEach((stop) => {
          stop()
        })
      }
    },
  }
}
