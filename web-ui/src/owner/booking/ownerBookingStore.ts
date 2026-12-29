import { createContext } from 'react'
import type { SelectedItem } from '../../booking/selection'
import type { AnswerMeta } from '../../firebase/serverAnswer'

/** One booking as the owner's booking screen shows it (BKG-010, prototype `#owner-booking`). */
export interface OwnerBookingData {
  booking: {
    id: string
    customerId: string
    date: string
    start: string
    minutes: number
    items: SelectedItem[]
    totalPrice: number
    status: string
    note: string
    /** BKG-013: a move she asked for and the owner hasn't answered. */
    reschedule?: { date: string; start: string } | null
    /** BKG-009: the time the owner suggested instead (status `suggested`). */
    suggested?: { date: string; start: string } | null
    /** BKG-008: the short reason given when declining. */
    declineReason?: string
  }
  /** From customers/{uid} (C-017). */
  customer: { name: string; phone: string }
}

/** Firebase implements it; tests use an in-memory store. */
export interface OwnerBookingStore {
  now: () => Date
  /** Live; null when the booking does not exist, with whether (any part of) it came from the phone's cache: a
   * booking missing from the cache may still exist (CX-013, audit 4). */
  watch: (
    id: string,
    cb: (d: OwnerBookingData | null, meta?: AnswerMeta) => void,
    onError: () => void,
  ) => () => void
  /** Live settings/parlour.name for the ready WhatsApp message (NTF-007); '' when unset or unreadable. */
  watchParlourName: (cb: (name: string) => void) => () => void
  /** Confirmed → Done (counts toward earnings). Rejects if refused or offline. */
  markDone: (id: string) => Promise<void>
  /** Confirmed → No-show, and one more on the customer's no-show count, together. */
  markNoShow: (id: string, customerId: string) => Promise<void>
}

export const OwnerBookingStoreContext = createContext<OwnerBookingStore | null>(null)
