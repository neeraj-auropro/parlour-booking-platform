import type { Language } from './languages'

export type Messages = Readonly<Record<string, string>>
export type Params = Readonly<Record<string, string | number>>

/**
 * The text for `key` in `lang`: `{name}` placeholders filled, `count` picking `key_one`/`key_other`
 * (Intl.PluralRules). A missing translation falls back to English, never to '' or the key.
 */
export function translateFrom(
  catalogues: Readonly<Record<Language, Messages>>,
  lang: Language,
  key: string,
  params?: Params,
): string {
  throw new Error('not implemented', { cause: [catalogues, lang, key, params] })
}
