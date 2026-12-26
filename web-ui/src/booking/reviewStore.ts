import { createContext } from 'react'
import type { SavedBooking } from './bookingStore'

/** CX-012: the review she sent for a visit (C-065). No name or phone: once approved it is public. */
export interface SentReview {
  rating: number
  comment: string
  /** The owner approves it in CX-007; until then it waits. */
  approved: boolean
}

/** Her visit and her review of it, if she has sent one. `booking` is null if it doesn't exist or isn't hers. */
export interface ReviewVisit {
  booking: SavedBooking | null
  review: SentReview | null
}

/** The visit already has a review (a double tap, or sent from another phone). */
export class AlreadyReviewed extends Error {
  constructor() {
    super('This visit already has a review')
    this.name = 'AlreadyReviewed'
  }
}

export const MAX_COMMENT = 500

/** Tests use an in-memory store; Firebase implements it. */
export interface ReviewStore {
  load: (bookingId: string) => Promise<ReviewVisit>
  /** Saves reviews/{bookingId}, waiting for the owner's approval. Rejects with `AlreadyReviewed`, or if refused/offline. */
  submit: (bookingId: string, customerId: string, rating: number, comment: string) => Promise<void>
}

export const ReviewStoreContext = createContext<ReviewStore | null>(null)
