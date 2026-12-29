import { createContext } from 'react'
import type { AnswerMeta } from '../../firebase/serverAnswer'
import type { EarningBooking } from './earnings'

/** Bookings for the owner's earnings (ADM-005). Firebase implements it; tests use an in-memory store. */
export interface EarningsStore {
  /** The parlour clock (tests fix it). */
  now: () => Date
  /** Live bookings dated `from` to `to` (parlour dates), any status, and whether they came from the phone's cache
   * (CX-013, audit 4); calls onError if they cannot be read. */
  watch: (
    from: string,
    to: string,
    cb: (bookings: EarningBooking[], meta?: AnswerMeta) => void,
    onError: () => void,
  ) => () => void
}

export const EarningsStoreContext = createContext<EarningsStore | null>(null)
