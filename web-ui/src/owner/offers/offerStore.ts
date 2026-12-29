import { createContext } from 'react'
import type { AnswerMeta } from '../../firebase/serverAnswer'
import type { Offer } from '../../home/offers'

/** The owner's offers (CX-004). Firebase implements it; tests use an in-memory store. */
export interface OfferStore {
  /** Every offer, live (running and ended), and whether they came from the phone's cache (CX-013, audit 4); calls
   * onError if they cannot be read. Returns an unsubscribe. */
  watch: (cb: (offers: Offer[], meta?: AnswerMeta) => void, onError: () => void) => () => void
  add: (offer: Omit<Offer, 'id'>) => Promise<void>
  /** A new title and end; the rules refuse an end that has passed (C-074). */
  update: (id: string, offer: Omit<Offer, 'id'>) => Promise<void>
  /** End now: the end becomes the server's time. */
  end: (id: string) => Promise<void>
  /** The current instant (tests set it); the phone's clock otherwise — display only (C-064). */
  now?: () => Date
}

export const OfferStoreContext = createContext<OfferStore | null>(null)
