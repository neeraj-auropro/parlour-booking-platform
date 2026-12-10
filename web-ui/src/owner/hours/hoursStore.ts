import { createContext } from 'react'
import type { Day, DayHours, WeekHours } from '../../booking/slots'

/** The parlour's weekly hours (SET-006). Firebase implements it; tests use an in-memory store. */
export interface HoursStore {
  /** Live hours; calls onError if they cannot be read. Returns an unsubscribe. */
  watch: (cb: (hours: WeekHours) => void, onError: () => void) => () => void
  /** Sets one day: `{ open, close }` or `null` for closed. */
  setDay: (day: Day, value: DayHours) => Promise<void>
}

export const HoursStoreContext = createContext<HoursStore | null>(null)
