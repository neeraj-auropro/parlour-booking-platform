import { createContext } from 'react'
import type { EarningBooking } from './earnings'

/** Bookings for the owner's earnings (ADM-005). Firebase implements it; tests use an in-memory store. */
export interface EarningsStore {
  /** The parlour clock (tests fix it). */
  now: () => Date
  /** Live bookings dated `from` to `to` (parlour dates), any status; calls onError if they cannot be read. */
  watch: (
    from: string,
    to: string,
    cb: (bookings: EarningBooking[]) => void,
    onError: () => void,
  ) => () => void
}

export const EarningsStoreContext = createContext<EarningsStore | null>(null)
