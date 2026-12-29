import { createContext } from 'react'
import type { Customer, Visit } from './customers'

export interface CustomerData {
  customers: Customer[]
  visits: Visit[]
}

/** Firebase implements it; tests use an in-memory store. */
export interface CustomerStore {
  /** For "last today" and the year (the parlour's date). */
  now: () => Date
  /** Every customer and every Done booking, read once from the server; rejects if they cannot be read (offline
   * too, audit 4). */
  load: () => Promise<CustomerData>
}

export const CustomerStoreContext = createContext<CustomerStore | null>(null)
