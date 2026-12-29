import { createContext } from 'react'
import type { AnswerMeta } from '../../firebase/serverAnswer'

/** One review as the owner sees it (CX-007, C-070). */
export interface OwnerReview {
  /** The booking id (one review per visit, CX-012). */
  id: string
  rating: number
  comment: string
  /** On the parlour's page. */
  approved: boolean
  /** She has shown or hidden it at least once; a review never decided is waiting. */
  decided: boolean
  /** The day it was sent, in India: YYYY-MM-DD. */
  sentDate: string
  /** From her private customer record; never stored in the review. */
  customerName: string
}

/** The name shown to the owner when a customer's record cannot be read; never published (CX-008). */
export const UNKNOWN_CUSTOMER = 'Customer'

export interface ReviewAdminStore {
  /** Every review, newest first, as it changes, and whether they came from the phone's cache (CX-013, audit 4).
   * Returns a function that stops watching. */
  watch(cb: (reviews: OwnerReview[], meta?: AnswerMeta) => void, onError: () => void): () => void
  /**
   * Show it on the parlour's page, or hide it (kept in her records either way). Showing publishes `firstName`
   * with it (CX-008, C-085), the name customers see; hiding publishes nothing.
   */
  setShown(id: string, shown: boolean, firstName?: string): Promise<void>
}

/** Tests inject a store; the app uses Firestore. */
export const ReviewAdminStoreContext = createContext<ReviewAdminStore | null>(null)
