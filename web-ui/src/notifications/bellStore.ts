import { createContext } from 'react'
import type { AnswerMeta } from '../firebase/serverAnswer'
import type { Notice } from './notices'

/** One item in a bell (NTF-001). */
export interface BellItem extends Notice {
  /** `{bookingId}_{kind}` */
  id: string
  /** When it arrived (the server's time); null for a moment while her own write is pending. */
  at: Date | null
  read: boolean
}

/** The newest items (newest first) and how many are unread in the whole bell. */
export interface BellData {
  items: BellItem[]
  unread: number
}

/** Firebase implements it; tests use an in-memory store. */
export interface BellStore {
  /**
   * Live: calls `cb` now and on every change; `onError` if the bell can't be read. Returns an unsubscribe.
   * `fromCache`: (part of) the answer came from the phone's cache (an empty one is not an answer yet: CX-013).
   */
  watch: (bell: string, cb: (d: BellData, meta?: AnswerMeta) => void, onError: () => void) => () => void
  /** NTF-002: marks one item read (the live count follows). Rejects if refused; offline it is queued. */
  markRead: (bell: string, id: string) => Promise<void>
}

export const BellStoreContext = createContext<BellStore | null>(null)
