import type { Language } from './languages'

export interface LanguageSources {
  /** `customers/{uid}.language`, when signed in and the record has one */
  record?: unknown
  /** what this phone saved (`parlour-lang`) */
  stored?: unknown
  /** `navigator.languages` */
  browser?: readonly string[]
}

/** V-2 order: her record, then this phone, then the browser, then English. */
export function chooseLanguage(sources: LanguageSources): Language {
  throw new Error('not implemented', { cause: [sources] })
}

/** The phone's saved choice; null when none, invalid, or storage throws. */
export function readStored(
  storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage,
): Language | null {
  throw new Error('not implemented', { cause: [storage] })
}

/** Saves the choice on this phone; a storage that throws is ignored. */
export function store(
  lang: Language,
  storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage,
): void {
  throw new Error('not implemented', { cause: [lang, storage] })
}
