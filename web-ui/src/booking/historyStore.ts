import { createContext } from 'react'
import type { HistoryRow } from './history'

export type { HistoryRow } from './history'

/** CX-010: her bookings, live. Firebase implements it; tests use an in-memory store. */
export interface HistoryStore {
  now: () => Date
  /** Calls `cb` with all her bookings now and on every change; `onError` if they can't be read. */
  watch: (uid: string, cb: (rows: HistoryRow[]) => void, onError: () => void) => () => void
}

export const HistoryStoreContext = createContext<HistoryStore | null>(null)
