import { isLanguage, LANG_KEY, type Language } from './languages'

export interface LanguageSources {
  /** `customers/{uid}.language`, when signed in and the record has one */
  record?: unknown
  /** what this phone saved (`parlour-lang`) */
  stored?: unknown
  /** `navigator.languages` */
  browser?: readonly string[]
}

/** The first browser language the app has ('te-IN' → 'te'), or null. */
export function fromBrowser(browser: readonly string[] = []): Language | null {
  for (const tag of browser) {
    const base = tag.split('-')[0].toLowerCase()
    if (isLanguage(base)) return base
  }
  return null
}

/** V-2 order: her record, then this phone, then the browser, then English. Anything unknown is skipped. */
export function chooseLanguage({ record, stored, browser }: LanguageSources): Language {
  if (isLanguage(record)) return record
  if (isLanguage(stored)) return stored
  return fromBrowser(browser) ?? 'en'
}

/** The phone's saved choice; null when none, invalid, or storage throws (private mode). */
export function readStored(
  storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage,
): Language | null {
  try {
    // no storage at all (some webviews) throws here and reads as no choice
    const value = storage.getItem(LANG_KEY)
    return isLanguage(value) ? value : null
  } catch {
    return null
  }
}

/** Saves the choice on this phone; a storage that throws is ignored (the choice lasts for this visit). */
export function store(
  lang: Language,
  storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage,
): void {
  try {
    storage.setItem(LANG_KEY, lang)
  } catch {
    // blocked storage: nothing to keep
  }
}

/** What the app starts in before any record is read: this phone's choice, then the browser, then English. */
export function initialLanguage(): Language {
  if (typeof navigator === 'undefined') return chooseLanguage({ stored: readStored() })
  const browser = navigator.languages.length ? navigator.languages : [navigator.language]
  return chooseLanguage({ stored: readStored(), browser })
}
