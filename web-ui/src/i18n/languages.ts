/** LNG-001: the app's languages (C-078; Hindi was dropped on 28 Dec). */
export const LANGUAGES = ['en', 'te'] as const
export type Language = (typeof LANGUAGES)[number]

/** Each language named in its own script: the picker shows these and never translates them. */
export const NATIVE_NAME: Record<Language, string> = { en: 'English', te: 'తెలుగు' }

/** The Intl locale per language. Telugu in India uses the digits 0–9 (C-082). */
export const LOCALE: Record<Language, string> = { en: 'en-IN', te: 'te-IN' }

/** The phone's saved choice. A dash, not `parlour:`, so signing out (clearLocalData) keeps it (V-2). */
export const LANG_KEY = 'parlour-lang'

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value)
}
