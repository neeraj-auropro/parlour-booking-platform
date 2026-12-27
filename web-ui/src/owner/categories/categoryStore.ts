import type { AnswerMeta } from '../../firebase/serverAnswer'
import { createContext } from 'react'

export interface Category {
  id: string
  name: string
  order: number
}

/** The owner's categories (SET-001). Firebase implements it; tests use an in-memory store. */
export interface CategoryStore {
  /** Live list ordered by `order`; calls onError if it cannot be read. Returns an unsubscribe. */
  /** `fromCache`: the answer came from the phone's cache (an empty one is not an answer yet: CX-013). */
  watch: (cb: (categories: Category[], meta?: AnswerMeta) => void, onError: () => void) => () => void
  add: (name: string, order: number) => Promise<void>
  rename: (id: string, name: string) => Promise<void>
  /** Writes order = position (1, 2, 3…) for every category in one batch — all change or none. */
  reorder: (ids: string[]) => Promise<void>
  /** Services in this category that customers can still see. */
  visibleServiceCount: (id: string) => Promise<number>
  remove: (id: string) => Promise<void>
}

export const CategoryStoreContext = createContext<CategoryStore | null>(null)
