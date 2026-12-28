import { createContext } from 'react'
import type { AnswerMeta } from '../firebase/serverAnswer'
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
  /** BKG-013: the new time she asked for, while the parlour decides. */
  reschedule?: { date: string; start: string } | null
  /** BKG-009: the day and time the parlour suggests instead, and when (her time to answer counts from it). */
  suggestedDate?: string
  suggestedStart?: string
  suggestedAt?: Date | null
}

/** What her booking page needs from the parlour's settings (BKG-012). */
export interface ParlourContact {
  /** SET-011, default 3. */
  cancelCutoffHours: number
  /** settings/parlour.whatsapp — a placeholder until the person gives it (C-008). */
  phone: string
  /** CX-009: settings/parlour.name, shown on her status page ('' when none is set; a placeholder until the person gives it, C-008). */
  name: string
}

/** Tests use an in-memory store; Firebase implements it. */
export interface BookingStore {
  now: () => Date
  newId: () => string
  /**
   * Creates bookings/{id} with its hold, in a transaction that first asks `stillFree` about the day's holds as
   * the server has them (BKG-005); rejects with `SlotTaken` if her time was taken first.
   */
  request: (id: string, booking: NewBooking, stillFree: (held: Held) => boolean) => Promise<void>
  /** Her own booking once, or null if it doesn't exist or isn't hers (a retry after a lost reply, V-1). */
  find: (id: string) => Promise<SavedBooking | null>
  /**
   * Her own booking, live; null if it doesn't exist (or isn't hers). `fromCache`: null from the phone's cache only means
   * it was not kept on this phone (CX-013).
   */
  watch: (
    id: string,
    cb: (b: SavedBooking | null, meta?: AnswerMeta) => void,
    onError: () => void,
  ) => () => void
  /**
   * The parlour's settings, live; null when there is no settings document. `fromCache`: the answer came from the phone's
   * cache, where null only means nothing was kept on this phone — not that the parlour has no settings (CX-013).
   */
  watchParlour: (cb: (p: ParlourContact | null, meta?: AnswerMeta) => void, onError: () => void) => () => void
  /** BKG-012: cancels her booking and frees its time, in one transaction. Rejects if refused or offline. */
  cancel: (id: string) => Promise<void>
  /** BKG-013: the days she may move to, and the free times on `date` that fit her booking (its own time ignored). */
  rescheduleTimes: (id: string, date: string) => Promise<{ days: string[]; times: string[] }>
  /** BKG-013: asks to move to `date` `start`, holding it too; rejects if taken, refused or offline. */
  reschedule: (id: string, date: string, start: string) => Promise<void>
  /** BKG-009: accepts the suggested time — Confirmed at that day and time. Rejects if refused or offline. */
  accept: (id: string) => Promise<void>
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
