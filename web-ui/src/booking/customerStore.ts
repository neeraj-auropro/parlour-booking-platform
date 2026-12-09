import { createContext } from 'react'

/** Saves a customer's own details (ACC-003). Firebase implements it; tests fake it. */
export interface CustomerStore {
  /**
   * Merges { name, phone, guest, updatedAt: server time } into customers/{uid}; other fields (e.g.
   * visit stats written later) are kept. guest is true for an anonymous session (D-008).
   */
  saveDetails: (uid: string, details: { name: string; phone: string; guest: boolean }) => Promise<void>
  /** Her own saved details, or null if there are none (ACC-004: the number to confirm). */
  loadDetails: (uid: string) => Promise<{ name?: string; phone?: string; guest?: boolean } | null>
}

export const CustomerStoreContext = createContext<CustomerStore | null>(null)
