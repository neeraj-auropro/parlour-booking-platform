import { createContext, useContext } from 'react'
import { translate, type MessageKey } from './catalogue'
import { formatter, type Formatter } from './format'
import type { Language } from './languages'
import type { Params } from './translate'

/** Who changed the language last: she did (picker), or the app followed her record (another phone). */
export type ChangedBy = 'start' | 'user' | 'record'

export interface I18n {
  lang: Language
  /** Switches every screen at once (no reload) and keeps the choice on this phone. */
  setLanguage: (lang: Language, by?: Exclude<ChangedBy, 'start'>) => void
  changedBy: ChangedBy
  t: (key: MessageKey, params?: Params) => string
  fmt: Formatter
}

export function i18nFor(
  lang: Language,
  setLanguage: I18n['setLanguage'] = () => undefined,
  changedBy: ChangedBy = 'start',
): I18n {
  return {
    lang,
    setLanguage,
    changedBy,
    t: (key, params) => translate(lang, key, params),
    fmt: formatter(lang),
  }
}

/** English with no provider, so screens rendered on their own (most unit tests) need nothing. */
export const I18nContext = createContext<I18n>(i18nFor('en'))

export function useI18n(): I18n {
  return useContext(I18nContext)
}
