import { createContext } from 'react'
import type { Package } from '../../booking/packages'
import type { Category } from '../categories/categoryStore'
import type { Service } from '../services/serviceStore'

/** What the Packages screen needs: packages in order, and the live services and categories they use. */
export interface PackageData {
  packages: Package[]
  services: Service[]
  categories: Category[]
}

/** The owner's packages (SET-005). Firebase implements it; tests use an in-memory store. */
export interface PackageStore {
  /** Live data; calls onError if it cannot be read. Returns an unsubscribe. */
  watch: (cb: (data: PackageData) => void, onError: () => void) => () => void
  add: (pkg: Omit<Package, 'id'>) => Promise<void>
}

export const PackageStoreContext = createContext<PackageStore | null>(null)
