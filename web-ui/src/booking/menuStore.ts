import { createContext } from 'react'
import type { MenuData } from './selection'

/** The public menu: categories, services and packages, live (BKG-001). Tests use an in-memory store. */
export interface MenuStore {
  /** Calls cb with the whole menu whenever any part changes; onError if it cannot be read. */
  watch: (cb: (data: MenuData) => void, onError: () => void) => () => void
}

export const MenuStoreContext = createContext<MenuStore | null>(null)
