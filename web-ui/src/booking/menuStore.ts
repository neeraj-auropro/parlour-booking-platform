import { createContext } from 'react'
import type { MenuData } from './selection'

/** The public menu: categories, services and packages, live (BKG-001). Tests use an in-memory store. */
export interface MenuStore {
  /**
   * Calls cb with the whole menu whenever any part changes; onError if it cannot be read. `fromCache` says the answer
   * came from the phone's cache, not the server (offline, or before the server answered): an empty menu from the
   * cache only means nothing was kept, not that the parlour has no services (CX-013).
   */
  watch: (cb: (data: MenuData, meta?: { fromCache: boolean }) => void, onError: () => void) => () => void
}

export const MenuStoreContext = createContext<MenuStore | null>(null)
