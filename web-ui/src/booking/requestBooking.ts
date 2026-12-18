import { doc, getDocFromServer, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore'
import type { Held } from './availability'
import type { NewBooking } from './bookingStore'
import { readHolds } from './holds'
import { writeNotice } from '../notifications/writeNotice'

/** Her time was taken by someone else first. `held` is the day's holds as the transaction read them. */
export class SlotTaken extends Error {
  constructor(readonly held: Held) {
    super('slot-taken')
    this.name = 'SlotTaken'
  }
}

/**
 * BKG-005: the slot check and the booking write in one transaction (V-2). The day's holds are read inside the
 * transaction and `stillFree` (the screen's own check) decides on them; Firestore re-runs the transaction if
 * another request changed them before this one commits, so of two requests at the same moment exactly one
 * succeeds and the other ends in `SlotTaken` (AC-1). The booking and its hold are written together (C-040).
 */
export async function requestBooking(
  db: Firestore,
  id: string,
  booking: NewBooking,
  stillFree: (held: Held) => boolean,
): Promise<void> {
  const slotRef = doc(db, 'slots', booking.date)
  // Her own hold (a retry after a lost reply) is never a clash with herself.
  const others = (raw: unknown): Held =>
    Object.fromEntries(Object.entries(readHolds(raw)).filter(([holder]) => holder !== id))
  try {
    await commit()
  } catch (e) {
    if (e instanceof SlotTaken) throw e
    // Losing the race can also surface as a refused write (the other request changed the day first): if her
    // time is taken now, say so; anything else is a real failure.
    const held = await getDocFromServer(slotRef)
      .then((snap) => others(snap.get('holds')))
      .catch(() => null)
    if (held && !stillFree(held)) throw new SlotTaken(held)
    throw e
  }

  async function commit() {
    await runTransaction(db, async (tx) => {
      const held = others((await tx.get(slotRef)).get('holds'))
      if (!stillFree(held)) throw new SlotTaken(held)
      tx.set(doc(db, 'bookings', id), { ...booking, status: 'requested', createdAt: serverTimestamp() })
      tx.set(
        slotRef,
        { holds: { [id]: { start: booking.start, minutes: booking.minutes } }, lastHold: id },
        { merge: true },
      )
      // NTF-001: the owner's bell, in the same write.
      writeNotice(tx, db, {
        bookingId: id,
        kind: 'requested',
        date: booking.date,
        start: booking.start,
        customerId: booking.customerId,
      })
    })
  }
}
