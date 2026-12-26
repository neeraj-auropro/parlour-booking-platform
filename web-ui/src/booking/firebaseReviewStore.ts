import { doc, getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore'
import { getFirebase } from '../firebase'
import { readBooking } from './firebaseBookingStore'
import { AlreadyReviewed, MAX_COMMENT, type ReviewStore } from './reviewStore'

const refused = (e: unknown) => (e as { code?: unknown }).code === 'permission-denied'

/** CX-012: reviews/{bookingId} — one per visit, waiting for the owner's approval (C-065). */
export function firebaseReviewStore(): ReviewStore {
  const { db } = getFirebase()
  return {
    async load(bookingId) {
      let booking
      try {
        booking = readBooking(await getDocFromServer(doc(db, 'bookings', bookingId)))
      } catch (e) {
        // Not hers (or not there): nothing to review, and her review of it cannot be read either.
        if (refused(e)) return { booking: null, review: null }
        throw e
      }
      if (!booking) return { booking: null, review: null }
      const snap = await getDocFromServer(doc(db, 'reviews', bookingId))
      if (!snap.exists()) return { booking, review: null }
      const rating = Number(snap.get('rating'))
      const comment: unknown = snap.get('comment')
      return {
        booking,
        review: {
          rating: Number.isInteger(rating) ? Math.min(5, Math.max(1, rating)) : 1,
          comment: typeof comment === 'string' ? comment : '',
          approved: snap.get('approved') === true,
        },
      }
    },
    async submit(bookingId, customerId, rating, comment) {
      const ref = doc(db, 'reviews', bookingId)
      // Re-read inside the transaction, so a review already sent (a double tap, another phone) is reported, not
      // overwritten; the rules refuse a second write anyway (V-1).
      await runTransaction(db, async (tx) => {
        if ((await tx.get(ref)).exists()) throw new AlreadyReviewed()
        tx.set(ref, {
          bookingId,
          customerId,
          rating,
          comment: comment.slice(0, MAX_COMMENT),
          approved: false,
          createdAt: serverTimestamp(),
        })
      })
    },
  }
}
