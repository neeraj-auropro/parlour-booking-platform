import {
  collection,
  getDoc,
  getDocs,
  deleteField,
  runTransaction,
  serverTimestamp,
  doc,
  getDocFromServer,
  onSnapshot,
  Timestamp,
  type DocumentSnapshot,
} from 'firebase/firestore'
import { getFirebase } from '../firebase'
import { WITH_METADATA } from '../firebase/serverAnswer'
import { bookingDays, daySlots } from './availability'
import type { Block } from './blocks'
import { readSettings } from './readSettings'
import { readHolds } from './holds'
import { upcomingBlocks } from './upcomingBlocks'
import type { BookingStore, SavedBooking } from './bookingStore'
import { writeNotice } from '../notifications/writeNotice'
import { requestPush } from '../notifications/pushClient'
import { requestBooking } from './requestBooking'
import type { SelectedItem } from './selection'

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

/** A booking as she sees it; null when it doesn't exist. Also used by her bookings list (CX-010). */
export function readBooking(snap: DocumentSnapshot): SavedBooking | null {
  if (!snap.exists()) return null
  const d = snap.data({ serverTimestamps: 'estimate' })
  const items: unknown = d.items
  return {
    customerId: str(d.customerId),
    date: str(d.date),
    start: str(d.start),
    minutes: num(d.minutes),
    items: Array.isArray(items) ? items.flatMap(item) : [],
    totalPrice: num(d.totalPrice),
    note: str(d.note),
    expiryHours: num(d.expiryHours),
    status: str(d.status),
    createdAt: d.createdAt instanceof Timestamp ? d.createdAt.toDate() : null,
    declineReason: str(d.declineReason),
    reschedule:
      d.reschedule && typeof d.reschedule === 'object'
        ? {
            date: str((d.reschedule as Record<string, unknown>).date),
            start: str((d.reschedule as Record<string, unknown>).start),
          }
        : null,
    suggestedDate: str(d.suggestedDate),
    suggestedStart: str(d.suggestedStart),
    suggestedAt: d.suggestedAt instanceof Timestamp ? d.suggestedAt.toDate() : null,
  }
}

/** A missing booking (or someone else's) is refused by the rules rather than returned empty: treat as not found. */
const refused = (e: unknown) => (e as { code?: unknown }).code === 'permission-denied'

export function firebaseBookingStore(): BookingStore {
  const { db } = getFirebase()
  /** Settings, blocks and a day's holds (without one booking's own), read once (BKG-013). */
  async function dayData(date: string) {
    const [settings, blockSnap, slot] = await Promise.all([
      getDoc(doc(db, 'settings', 'parlour')),
      getDocs(upcomingBlocks(db, date)),
      getDoc(doc(db, 'slots', date)),
    ])
    const blocks: Block[] = blockSnap.docs.map((x) => ({
      id: x.id,
      from: str(x.get('from')),
      to: str(x.get('to')),
      start: typeof x.get('start') === 'string' ? str(x.get('start')) : null,
      end: typeof x.get('end') === 'string' ? str(x.get('end')) : null,
      reason: str(x.get('reason')),
    }))
    const all = readHolds(slot.get('holds'))
    return {
      settings: readSettings((f) => settings.get(f) as unknown),
      blocks,
      held: (id: string) =>
        Object.fromEntries(Object.entries(all).filter(([k]) => k !== id && k !== `${id}_new`)),
    }
  }
  return {
    now: () => new Date(),
    newId: () => doc(collection(db, 'bookings')).id,
    watchParlour: (cb, onError) =>
      onSnapshot(
        doc(db, 'settings', 'parlour'),
        WITH_METADATA,
        (snap) => {
          const meta = { fromCache: snap.metadata.fromCache }
          if (!snap.exists()) {
            cb(null, meta)
            return
          }
          const rules = (snap.get('rules') ?? {}) as Record<string, unknown>
          const cut = rules.cancelCutoffHours
          cb(
            {
              cancelCutoffHours:
                typeof cut === 'number' && Number.isInteger(cut) && cut >= 0 && cut <= 72 ? cut : 3,
              phone: str(snap.get('whatsapp')),
              name: str(snap.get('name')).trim(),
            },
            meta,
          )
        },
        onError,
      ),
    // BKG-012: the booking is cancelled and its hold removed together (the hold is named in `released` so the
    // rules can check it is hers).
    async rescheduleTimes(id, date) {
      const [b, data] = await Promise.all([getDoc(doc(db, 'bookings', id)), dayData(date)])
      const now = new Date()
      const minutes = num(b.get('minutes'))
      return {
        days: bookingDays(now, data.settings.rules),
        times: daySlots({
          date,
          now,
          settings: data.settings,
          blocks: data.blocks,
          held: data.held(id),
          minutes,
        })
          .times.filter((t) => !t.full && !(date === str(b.get('date')) && t.time === str(b.get('start'))))
          .map((t) => t.time),
      }
    },
    // BKG-013: one transaction re-checks the new time and writes the request with its hold (<id>_new).
    async reschedule(id, date, start) {
      const { settings, blocks } = await dayData(date)
      const ref = doc(db, 'bookings', id)
      const slotRef = doc(db, 'slots', date)
      await runTransaction(db, async (tx) => {
        const b = await tx.get(ref)
        const held = readHolds((await tx.get(slotRef)).get('holds'))
        const minutes = num(b.get('minutes'))
        const mine = Object.fromEntries(Object.entries(held).filter(([k]) => k !== id && k !== `${id}_new`))
        const free = daySlots({ date, now: new Date(), settings, blocks, held: mine, minutes }).times.some(
          (t) => t.time === start && !t.full,
        )
        if (!free) throw new Error('taken')
        tx.update(ref, { reschedule: { date, start, requestedAt: serverTimestamp() } })
        writeNotice(tx, db, {
          bookingId: id,
          kind: 'reschedule-asked',
          date,
          start,
          customerId: str(b.get('customerId')),
        })
        tx.set(
          slotRef,
          { holds: { [`${id}_new`]: { start, minutes } }, lastHold: `${id}_new` },
          { merge: true },
        )
      })
    },
    // BKG-009: she takes the suggested time; its hold is already there.
    async accept(id) {
      const ref = doc(db, 'bookings', id)
      await runTransaction(db, async (tx) => {
        const b = await tx.get(ref)
        const date = str(b.get('suggestedDate'))
        const start = str(b.get('suggestedStart'))
        tx.update(ref, { status: 'confirmed', date, start, acceptedAt: serverTimestamp() })
        writeNotice(tx, db, {
          bookingId: id,
          kind: 'accepted',
          date,
          start,
          customerId: str(b.get('customerId')),
        })
      })
    },
    async cancel(id) {
      const ref = doc(db, 'bookings', id)
      await runTransaction(db, async (tx) => {
        const booking = await tx.get(ref)
        // A suggestion's hold is on the suggested day (BKG-009); a pending move's on its asked day (BKG-013).
        const day: unknown =
          booking.get('status') === 'suggested' ? booking.get('suggestedDate') : booking.get('date')
        const move: unknown = booking.get('reschedule')
        const moveDay = move && typeof move === 'object' ? str((move as Record<string, unknown>).date) : ''
        const slotRef = doc(db, 'slots', str(day))
        const moveRef = moveDay && moveDay !== str(day) ? doc(db, 'slots', moveDay) : null
        const holds: unknown = (await tx.get(slotRef)).get('holds')
        const moveHolds: unknown = moveRef ? (await tx.get(moveRef)).get('holds') : null
        tx.update(ref, {
          status: 'cancelled',
          cancelledAt: serverTimestamp(),
          ...(move ? { reschedule: deleteField() } : {}),
        })
        writeNotice(tx, db, {
          bookingId: id,
          kind: 'cancelled',
          date: str(booking.get('date')),
          start: str(booking.get('start')),
          customerId: str(booking.get('customerId')),
        })
        const has = (h: unknown, key: string) => Boolean(h && typeof h === 'object' && key in h)
        // Each day's write names the booking in `released`, so the rules can check the holds are hers.
        const here = [id, `${id}_new`].filter((k) => has(holds, k) && (k === id || !moveRef))
        if (here.length)
          tx.update(slotRef, {
            ...Object.fromEntries(here.map((k) => [`holds.${k}`, deleteField()])),
            released: id,
          })
        if (moveRef && has(moveHolds, `${id}_new`))
          tx.update(moveRef, { [`holds.${id}_new`]: deleteField(), released: id })
      })
      requestPush(id, 'cancelled') // NTF-004
    },

    // The booking and its hold in one transaction that re-checks the time first (BKG-004/005, C-040).
    request: async (id, booking, stillFree) => {
      await requestBooking(db, id, booking, stillFree)
      requestPush(id, 'requested') // NTF-004
    },
    async find(id) {
      try {
        return readBooking(await getDocFromServer(doc(db, 'bookings', id)))
      } catch (e) {
        if (refused(e)) return null
        throw e
      }
    },
    watch: (id, cb, onError) =>
      onSnapshot(
        doc(db, 'bookings', id),
        WITH_METADATA,
        (snap) => {
          cb(readBooking(snap), { fromCache: snap.metadata.fromCache })
        },
        (e) => {
          // Refused by the server: not hers (or gone) — a real answer.
          if (refused(e)) cb(null, { fromCache: false })
          else onError()
        },
      ),
  }
}
