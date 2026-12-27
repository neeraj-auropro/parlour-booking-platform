import { createContext } from 'react'
import type { AnswerMeta } from '../firebase/serverAnswer'
import type { HistoryRow } from './history'

export type { HistoryRow } from './history'

/** CX-010: her bookings, live. Firebase implements it; tests use an in-memory store. */
export interface HistoryStore {
  now: () => Date
  /**
   * Calls `cb` with all her bookings now and on every change; `onError` if they can't be read. `fromCache`: the answer
   * came from the phone's cache (an empty one is not an answer yet: CX-013).
   */
  watch: (uid: string, cb: (rows: HistoryRow[], meta?: AnswerMeta) => void, onError: () => void) => () => void
}

export const HistoryStoreContext = createContext<HistoryStore | null>(null)
