import { createContext } from 'react'
import type { Language } from './languages'

/** Her language on her own record, customers/{uid}.language (AC-4). Firebase implements it; tests fake it. */
export interface LanguageStore {
  /** Whether her record exists, and its `language` as stored (checked by the caller). */
  load: (uid: string) => Promise<{ exists: boolean; language: unknown }>
  /** Writes only `{ language }` to her existing record (the rules' language-only branch). */
  save: (uid: string, lang: Language) => Promise<void>
}

export const LanguageStoreContext = createContext<LanguageStore | null>(null)
