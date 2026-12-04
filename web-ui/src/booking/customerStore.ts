import { createContext } from 'react'

/** Saves a customer's own details (ACC-003). Firebase implements it; tests fake it. */
export interface CustomerStore {
  /** customers/{uid} = { name, phone, guest: true, updatedAt: server time }. */
  saveGuest: (uid: string, name: string, phone: string) => Promise<void>
}

export const CustomerStoreContext = createContext<CustomerStore | null>(null)
