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
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore'
import { bookingDays, daySlots, type Held } from '../../booking/availability'
import type { Block } from '../../booking/blocks'
import { DEFAULT_CAPACITY } from '../../booking/defaults'
import { readSettings } from '../../booking/readSettings'
import { readHolds } from '../../booking/holds'
import { parlourDate } from '../../booking/slots'
import { upcomingBlocks } from '../../booking/upcomingBlocks'
import { firebaseMenuStore } from '../../booking/firebaseMenuStore'
import type { MenuData, SelectedItem } from '../../booking/selection'
import { getFirebase } from '../../firebase'
import { cacheParts, WITH_METADATA } from '../../firebase/serverAnswer'
import { writeNotice } from '../../notifications/writeNotice'
import { requestPush } from '../../notifications/pushClient'
import { closureProblem, confirmProblem, rescheduleHolds, type DayBooking } from './confirm'
import { expiresAt, rescheduleEnds, type PendingRequest, type RequestStore } from './requestStore'

/** The day's holds without this request's own. */
const without = (held: Held, id: string): Held =>
  Object.fromEntries(Object.entries(held).filter(([holder]) => holder !== id))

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

/** NTF-001: who a change on this booking tells, and about which time (as read in the transaction). */
const told = (bookingId: string, b: { get: (f: string) => unknown }) => ({
  bookingId,
  customerId: str(b.get('customerId')),
  date: str(b.get('date')),
  start: str(b.get('start')),
})

export function firebaseRequestStore(): RequestStore {
  const { db } = getFirebase()
  /** Closed days and closed hours (C-032) ending on `from` or later: past blocks are never read (audit finding 7). */
  async function readBlocks(from: string): Promise<Block[]> {
    const blockSnap = await getDocs(upcomingBlocks(db, from))
    return blockSnap.docs.map((d) => ({
      id: d.id,
      from: str(d.get('from')),
      to: str(d.get('to')),
      start: typeof d.get('start') === 'string' ? str(d.get('start')) : null,
      end: typeof d.get('end') === 'string' ? str(d.get('end')) : null,
      reason: str(d.get('reason')),
    }))
  }
  /** A customer's name for the owner, or "a customer" if it cannot be read. */
  const nameOf = (customerId: string) =>
    getDoc(doc(db, 'customers', customerId))
      .then((c) => str(c.get('name')) || 'a customer')
      .catch(() => 'a customer')
  /** Settings, blocks and that day's holds, read once (BKG-009). */
  async function dayData(date: string) {
    const [settings, blocks, slot] = await Promise.all([
      getDoc(doc(db, 'settings', 'parlour')),
      readBlocks(date),
      getDoc(doc(db, 'slots', date)),
    ])
    return {
      settings: readSettings((f) => settings.get(f) as unknown),
      blocks,
      held: readHolds(slot.get('holds')),
    }
  }
  return {
    now: () => new Date(),
    // BKG-007: read what the decision needs once, then confirm in a transaction that re-reads the booking, so a
    // request cancelled or answered meanwhile is refused with the reason. The rules re-check status and expiry.
    async confirm(r) {
      const [settings, blocks, daySnap, slot] = await Promise.all([
        getDoc(doc(db, 'settings', 'parlour')),
        readBlocks(r.date),
        getDocs(query(collection(db, 'bookings'), where('date', '==', r.date))),
        getDoc(doc(db, 'slots', r.date)),
      ])
      const confirmedThatDay = daySnap.docs.filter((d) => d.id !== r.id && d.get('status') === 'confirmed')
      // Confirmed bookings asking to move into this day hold a seat at the asked time too (audit finding 10).
      const moves = rescheduleHolds(readHolds(slot.get('holds')))
      const sameDay: DayBooking[] = await Promise.all([
        ...confirmedThatDay.map(async (d) => ({
          id: d.id,
          start: str(d.get('start')),
          minutes: num(d.get('minutes')),
          status: 'confirmed',
          customerName: await nameOf(str(d.get('customerId'))),
        })),
        ...moves.map(async (m) => ({
          ...m,
          status: 'confirmed',
          customerName: await getDoc(doc(db, 'bookings', m.id))
            .then((b) => nameOf(str(b.get('customerId'))))
            .catch(() => 'a customer'),
        })),
      ])
      const raw: unknown = settings.get('capacity')
      const capacity =
        typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 20 ? raw : DEFAULT_CAPACITY
      const ref = doc(db, 'bookings', r.id)
      try {
        const problem = await runTransaction(db, async (tx) => {
          const b = await tx.get(ref)
          const status = str(b.get('status'))
          const problem = confirmProblem(r, { now: new Date(), status, blocks, sameDay, capacity })
          if (!problem) {
            tx.update(ref, { status: 'confirmed', confirmedAt: serverTimestamp() })
            writeNotice(tx, db, { ...told(r.id, b), kind: 'confirmed' })
          }
          return problem
        })
        if (!problem) requestPush(r.id, 'confirmed') // NTF-004
        return problem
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
      const problem = await runTransaction(db, async (tx) => {
        const [booking, slot] = [await tx.get(ref), await tx.get(slotRef)]
        const status = str(booking.get('status'))
        if (status === 'cancelled') return { kind: 'cancelled' as const }
        if (status !== 'requested') return { kind: 'answered' as const }
        tx.update(ref, { status: 'declined', declinedAt: serverTimestamp(), declineReason: reason })
        writeNotice(tx, db, { ...told(r.id, booking), kind: 'declined' })
        const holds: unknown = slot.get('holds')
        if (holds && typeof holds === 'object' && r.id in holds)
          tx.update(slotRef, new FieldPath('holds', r.id), deleteField())
        return null
      })
      if (!problem) requestPush(r.id, 'declined') // NTF-004
      return problem
    },
    // BKG-013: the booking moves to the asked time; its hold moves with it, in one transaction. A day off or closed
    // hours added there since she asked refuse it (audit finding 11).
    async approveReschedule(r) {
      const ref = doc(db, 'bookings', r.id)
      // The day she asked for is only known inside the transaction, and it is never in the past: today's onwards.
      const blocks = await readBlocks(parlourDate(new Date()))
      const attempt = runTransaction(db, async (tx) => {
        const b = await tx.get(ref)
        const to: unknown = b.get('reschedule')
        if (!to || typeof to !== 'object' || b.get('status') !== 'confirmed') throw new Error('changed')
        const date = str((to as Record<string, unknown>).date)
        const start = str((to as Record<string, unknown>).start)
        const minutes = num(b.get('minutes'))
        const closed = closureProblem(date, start, minutes, blocks)
        if (closed) return closed
        tx.update(ref, { date, start, reschedule: deleteField(), rescheduledAt: serverTimestamp() })
        writeNotice(tx, db, { ...told(r.id, b), kind: 'reschedule-approved', date, start })
        const from = str(b.get('date'))
        if (from !== date) tx.update(doc(db, 'slots', from), new FieldPath('holds', r.id), deleteField())
        tx.update(
          doc(db, 'slots', date),
          new FieldPath('holds', `${r.id}_new`),
          deleteField(),
          new FieldPath('holds', r.id),
          { start, minutes },
          'lastHold',
          r.id,
        )
        return null
      })
      // The rules judge its expiry by the server's clock: a refusal means it expired meanwhile (finding 9).
      return attempt.catch((e: unknown) => {
        if ((e as { code?: unknown }).code === 'permission-denied')
          return { kind: 'expired' as const, at: rescheduleEnds(r) }
        throw e
      })
    },
    // BKG-013 V-1: the booking stays exactly as it was; only the request and its hold go.
    async declineReschedule(r) {
      const ref = doc(db, 'bookings', r.id)
      await runTransaction(db, async (tx) => {
        const b = await tx.get(ref)
        const to: unknown = b.get('reschedule')
        if (!to || typeof to !== 'object') throw new Error('changed')
        tx.update(ref, { reschedule: deleteField() })
        writeNotice(tx, db, {
          ...told(r.id, b),
          kind: 'reschedule-declined',
          date: str((to as Record<string, unknown>).date),
          start: str((to as Record<string, unknown>).start),
        })
        tx.update(
          doc(db, 'slots', str((to as Record<string, unknown>).date)),
          new FieldPath('holds', `${r.id}_new`),
          deleteField(),
        )
      })
    },
    // BKG-009: what she may suggest — the booking days, and the free times that day for this request's length.
    async suggestTimes(r, date) {
      const { settings, blocks, held } = await dayData(date)
      const now = new Date()
      return {
        days: bookingDays(now, settings.rules),
        times: daySlots({ date, now, settings, blocks, held: without(held, r.id), minutes: r.minutes })
          .times.filter((t) => !t.full && !(date === r.date && t.time === r.start))
          .map((t) => t.time),
      }
    },
    // One transaction: the request (still waiting) and the day (time still free) are re-read; the request becomes
    // Suggested and its hold moves to the suggested time, freeing the original one (C-040, C-045).
    async suggest(r, date, start) {
      if (expiresAt(r, new Date()) <= new Date())
        return { kind: 'expired' as const, at: expiresAt(r, new Date()) }
      const { settings, blocks } = await dayData(date)
      const ref = doc(db, 'bookings', r.id)
      const oldSlot = doc(db, 'slots', r.date)
      const newSlot = doc(db, 'slots', date)
      const attempt = runTransaction(db, async (tx) => {
        const booking = await tx.get(ref)
        const held = readHolds((await tx.get(newSlot)).get('holds'))
        const oldHolds: unknown = date === r.date ? null : (await tx.get(oldSlot)).get('holds')
        const status = str(booking.get('status'))
        if (status === 'cancelled') return { kind: 'cancelled' as const }
        if (status !== 'requested') return { kind: 'answered' as const }
        const free = daySlots({
          date,
          now: new Date(),
          settings,
          blocks,
          held: without(held, r.id),
          minutes: r.minutes,
        }).times.some((t) => t.time === start && !t.full)
        if (!free) return { kind: 'taken' as const }
        tx.update(ref, {
          status: 'suggested',
          suggestedDate: date,
          suggestedStart: start,
          suggestedAt: serverTimestamp(),
        })
        writeNotice(tx, db, { ...told(r.id, booking), kind: 'suggested', date, start })
        const hold = { start, minutes: r.minutes }
        if (date === r.date) tx.set(newSlot, { holds: { [r.id]: hold }, lastHold: r.id }, { merge: true })
        else {
          if (oldHolds && typeof oldHolds === 'object' && r.id in oldHolds)
            tx.update(oldSlot, new FieldPath('holds', r.id), deleteField())
          tx.set(newSlot, { holds: { [r.id]: hold }, lastHold: r.id }, { merge: true })
        }
        return null
      })
      // The rules judge expiry by the server's clock: a refusal means it expired meanwhile.
      const problem = await attempt.catch((e: unknown) => {
        if ((e as { code?: unknown }).code === 'permission-denied')
          return { kind: 'expired' as const, at: expiresAt(r, new Date()) }
        throw e
      })
      if (!problem) requestPush(r.id, 'suggested') // NTF-004
      return problem
    },
    watch(cb, onError) {
      let raw: Raw[] | undefined
      let menu: MenuData | undefined
      const names = new Map<string, string>()
      const nameWatches = new Map<string, Unsubscribe>()
      const parts = cacheParts()
      const emit = () => {
        // Wait for every name shown, so cards never flash a placeholder (a failed read falls back to "Customer").
        if (!raw || !menu || raw.some((r) => r.customerId && !names.has(r.customerId))) return
        cb(
          {
            menu,
            requests: raw.map(({ customerId, ...r }) => ({
              ...r,
              customerName: names.get(customerId) ?? 'Customer',
            })),
          },
          parts.meta(),
        )
      }
      // Waiting requests and (BKG-013) confirmed bookings with a reschedule request, kept apart then joined.
      let requested: Raw[] = []
      let rescheduling: Raw[] = []
      let seen = 0
      const toRaw = (d: QueryDocumentSnapshot): Raw => {
        const data = d.data({ serverTimestamps: 'estimate' })
        const items: unknown = data.items
        const r: unknown = data.reschedule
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
          status: str(data.status),
          suggestedDate: str(data.suggestedDate),
          suggestedStart: str(data.suggestedStart),
          suggestedAt: data.suggestedAt instanceof Timestamp ? data.suggestedAt.toDate() : null,
          reschedule:
            r && typeof r === 'object'
              ? {
                  date: str((r as Record<string, unknown>).date),
                  start: str((r as Record<string, unknown>).start),
                  requestedAt:
                    (r as Record<string, unknown>).requestedAt instanceof Timestamp
                      ? ((r as Record<string, unknown>).requestedAt as Timestamp).toDate()
                      : null,
                }
              : null,
        }
      }
      const changed = () => {
        if (seen < 2) return
        raw = [...requested, ...rescheduling]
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
      }
      let first = [true, true]
      const arrived = (which: 0 | 1) => {
        if (first[which]) {
          first = which === 0 ? [false, first[1]] : [first[0], false]
          seen++
        }
        changed()
      }
      const stopRequests = onSnapshot(
        // Sorted on the phone (oldest first), so no composite index is needed.
        query(collection(db, 'bookings'), where('status', 'in', ['requested', 'suggested'])),
        WITH_METADATA,
        (snap) => {
          parts.note('requests', snap.metadata.fromCache)
          requested = snap.docs.map(toRaw)
          arrived(0)
        },
        onError,
      )
      const stopReschedules = onSnapshot(
        // A single-field range on the nested date: no composite index needed.
        query(collection(db, 'bookings'), where('reschedule.date', '>', '')),
        WITH_METADATA,
        (snap) => {
          parts.note('reschedules', snap.metadata.fromCache)
          rescheduling = snap.docs.map(toRaw).filter((r) => r.status === 'confirmed')
          arrived(1)
        },
        onError,
      )
      const stopMenu = firebaseMenuStore().watch((m, meta) => {
        parts.note('menu', meta?.fromCache ?? false)
        menu = m
        emit()
      }, onError)
      return () => {
        stopRequests()
        stopReschedules()
        stopMenu()
        nameWatches.forEach((stop) => {
          stop()
        })
      }
    },
  }
}
