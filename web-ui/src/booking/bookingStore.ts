import { createContext } from 'react'
import type { Held } from './availability'
import type { SelectedItem } from './selection'

/** What the phone sends (BKG-003). `status: 'requested'` and `createdAt` (server time) are added by the store. */
export interface NewBooking {
  customerId: string
  date: string
  start: string
  /** The total, from the items. */
  minutes: number
  /** A copy of the services and packages at request time (V-2, C-024). */
  items: SelectedItem[]
  totalPrice: number
  note: string
  /** The current request-expiry rule; expiry is createdAt + expiryHours (C-037). */
  expiryHours: number
}

export interface SavedBooking extends NewBooking {
  status: string
  /** null until the server has set it. */
  createdAt: Date | null
  /** Why the parlour declined it (BKG-008). */
  declineReason?: string
}

/** Tests use an in-memory store; Firebase implements it. */
export interface BookingStore {
  newId: () => string
  /**
   * Creates bookings/{id} with its hold, in a transaction that first asks `stillFree` about the day's holds as
   * the server has them (BKG-005); rejects with `SlotTaken` if her time was taken first.
   */
  request: (id: string, booking: NewBooking, stillFree: (held: Held) => boolean) => Promise<void>
  /** Her own booking once, or null if it doesn't exist or isn't hers (a retry after a lost reply, V-1). */
  find: (id: string) => Promise<SavedBooking | null>
  /** Her own booking, live; null if it doesn't exist (or isn't hers). */
  watch: (id: string, cb: (b: SavedBooking | null) => void, onError: () => void) => () => void
}

export const BookingStoreContext = createContext<BookingStore | null>(null)

const KEY = 'parlour.request'

/**
 * The id for this booking attempt, kept until the request succeeds, so a retry after a lost reply reuses it
 * and can never make a second booking (V-1).
 */
export function attemptId(make: () => string): string {
  try {
    const saved = sessionStorage.getItem(KEY)
    if (saved && /^[A-Za-z0-9_-]{1,64}$/.test(saved)) return saved
    const id = make()
    sessionStorage.setItem(KEY, id)
    return id
  } catch {
    return make()
  }
}

export function clearAttempt(): void {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // storage blocked: nothing kept
  }
}
