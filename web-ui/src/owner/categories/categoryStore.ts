import { createContext } from 'react'

export interface Category {
  id: string
  name: string
  order: number
}

/** The owner's categories (SET-001). Firebase implements it; tests use an in-memory store. */
export interface CategoryStore {
  /** Live list ordered by `order`; calls onError if it cannot be read. Returns an unsubscribe. */
  watch: (cb: (categories: Category[]) => void, onError: () => void) => () => void
  add: (name: string, order: number) => Promise<void>
  rename: (id: string, name: string) => Promise<void>
  /** Swaps the two orders in one batch — both change or neither. */
  swap: (a: Category, b: Category) => Promise<void>
  /** Services in this category that customers can still see. */
  visibleServiceCount: (id: string) => Promise<number>
  remove: (id: string) => Promise<void>
}

export const CategoryStoreContext = createContext<CategoryStore | null>(null)
