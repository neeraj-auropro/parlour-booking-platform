import type { AnswerMeta } from '../../firebase/serverAnswer'
import { createContext } from 'react'
import type { Block, BookingTime } from '../../booking/blocks'

/** A confirmed booking inside a new block, as the owner's warning shows it (SET-008 AC-2). */
export interface BookingInBlock extends Omit<BookingTime, 'status'> {
  customerName: string
  services: string[]
}

/** Blocked dates (SET-008). Firebase implements it; tests use an in-memory store. */
export interface BlockStore {
  /** Today's parlour date ("YYYY-MM-DD"), for hiding past blocks and refusing past dates on screen. */
  today: () => string
  /** Live blocks; calls onError if they cannot be read. Returns an unsubscribe. */
  /** `fromCache`: the answer came from the phone's cache (an empty one is not an answer yet: CX-013). */
  watch: (cb: (blocks: Block[], meta?: AnswerMeta) => void, onError: () => void) => () => void
  /** Confirmed bookings the block would close. Rejects if they cannot be read (then nothing is saved). */
  bookingsInside: (block: Omit<Block, 'id'>) => Promise<BookingInBlock[]>
  add: (block: Omit<Block, 'id'>) => Promise<void>
  remove: (id: string) => Promise<void>
}

export const BlockStoreContext = createContext<BlockStore | null>(null)
