import { createContext } from 'react'
import type { Customer } from './customers'
import type { PastBooking } from './history'

/** ADM-004: one customer's record as the owner sees it (prototype `#owner-customer`, C-087). */
export interface CustomerRecord {
  customer: Customer
  /** All her bookings, any status, any order: the screen keeps the visits and no-shows. */
  bookings: PastBooking[]
  /** The owner's private note (customerNotes/{uid}); '' when there is none. */
  note: string
}

/** Firebase implements it; tests use an in-memory store. */
export interface CustomerRecordStore {
  now: () => Date
  /** One read of her record, her bookings and the note; null if there is no such customer. */
  load: (uid: string) => Promise<CustomerRecord | null>
  /** Saves the owner's note with the server's time. */
  saveNote: (uid: string, text: string) => Promise<void>
}

export const CustomerRecordStoreContext = createContext<CustomerRecordStore | null>(null)
