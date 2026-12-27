import { createContext } from 'react'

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

export interface ReviewAdminStore {
  /** Every review, newest first, as it changes. Returns a function that stops watching. */
  watch(cb: (reviews: OwnerReview[]) => void, onError: () => void): () => void
  /** Show it on the parlour's page, or hide it (kept in her records either way). */
  setShown(id: string, shown: boolean): Promise<void>
}

/** Tests inject a store; the app uses Firestore. */
export const ReviewAdminStoreContext = createContext<ReviewAdminStore | null>(null)
