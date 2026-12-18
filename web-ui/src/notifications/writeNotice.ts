// NTF-001: the one way the app writes a bell item — inside the transaction or batch that makes the booking change,
// so the change and its item commit together or not at all. The rules accept the item only alongside that change.
import { doc, serverTimestamp, type Firestore, type Transaction, type WriteBatch } from 'firebase/firestore'
import { bellFor, noticeId, type Notice } from './notices'

export function writeNotice(
  w: Transaction | WriteBatch,
  db: Firestore,
  n: Notice & { customerId: string },
): void {
  const data = {
    bookingId: n.bookingId,
    kind: n.kind,
    date: n.date,
    start: n.start,
    at: serverTimestamp(),
    read: false,
  }
  const ref = doc(db, 'notifications', bellFor(n.kind, n.customerId), 'items', noticeId(n.bookingId, n.kind))
  // Transaction.set and WriteBatch.set take the same arguments; TypeScript can't call a union of overloads.
  if ('get' in w) w.set(ref, data)
  else w.set(ref, data)
}
