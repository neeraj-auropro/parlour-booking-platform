/** LNG-001: the app's languages. Hindi arrives with LNG-004 (C-078). */
export const LANGUAGES = ['en', 'te'] as const
export type Language = (typeof LANGUAGES)[number]

/** The phone's saved choice. A dash, not `parlour:`, so signing out (clearLocalData) keeps it. */
export const LANG_KEY = 'parlour-lang'

export function isLanguage(value: unknown): value is Language {
  throw new Error('not implemented', { cause: [value] })
}
