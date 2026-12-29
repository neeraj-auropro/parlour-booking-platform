import { createContext } from 'react'
import type { AnswerMeta } from '../../firebase/serverAnswer'
import type { CalendarBooking } from './week'

/** The owner's bookings for a range of days (ADM-002). Firebase implements it; tests use an in-memory store. */
export interface CalendarStore {
  now: () => Date
  /** Live: bookings dated `from`..`to` (inclusive, any status, any order), and whether any part came from the
   * phone's cache (CX-013); onError if they cannot be read. */
  watch: (
    from: string,
    to: string,
    cb: (bookings: CalendarBooking[], meta?: AnswerMeta) => void,
    onError: () => void,
  ) => () => void
}

export const CalendarStoreContext = createContext<CalendarStore | null>(null)
