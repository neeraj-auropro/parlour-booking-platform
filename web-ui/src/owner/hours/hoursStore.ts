import { createContext } from 'react'
import type { Break, WeekHours } from '../../booking/slots'

/** The parlour's weekly hours (SET-006) and daily breaks (SET-007). Firebase implements it; tests use an in-memory store. */
export interface HoursStore {
  /** Live hours; calls onError if they cannot be read. Returns an unsubscribe. */
  watch: (cb: (hours: WeekHours) => void, onError: () => void) => () => void
  /**
   * Saves the whole week (each day `{ open, close }` or `null`). Writing all seven days every time repairs
   * missing or broken saved hours instead of being refused by the rules (SET-006 review).
   */
  saveWeek: (week: WeekHours) => Promise<void>
  /** Live daily breaks (SET-007); malformed ones are dropped. Returns an unsubscribe. */
  watchBreaks: (cb: (breaks: Break[]) => void, onError: () => void) => () => void
  /** Replaces the daily breaks (`[]` for none). */
  saveBreaks: (breaks: Break[]) => Promise<void>
}

export const HoursStoreContext = createContext<HoursStore | null>(null)
