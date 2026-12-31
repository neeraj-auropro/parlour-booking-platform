import { LOCALE, type Language } from './languages'

export type Messages = Readonly<Record<string, string>>
export type Params = Readonly<Record<string, string | number>>

/** Shown only if a key is missing in every language, which tsc and the V-1 test prevent. Never '' or the key. */
const MISSING = '…'

function lookup(messages: Messages, lang: Language, key: string, count: unknown): string | undefined {
  if (typeof count === 'number') {
    const form = new Intl.PluralRules(LOCALE[lang]).select(count)
    // a key with no plural forms just shows the number ('{count} out of 5 stars')
    return messages[`${key}_${form}`] || messages[`${key}_other`] || messages[key] || undefined
  }
  return messages[key] || undefined
}

/**
 * The text for `key` in `lang`: `{name}` placeholders filled, a number `count` picking `key_one`/`key_other`
 * (Intl.PluralRules). A missing or empty translation falls back to English, never to '' or the key.
 */
export function translateFrom(
  catalogues: Readonly<Record<Language, Messages>>,
  lang: Language,
  key: string,
  params?: Params,
): string {
  const count = params?.count
  const text =
    lookup(catalogues[lang], lang, key, count) ?? lookup(catalogues.en, 'en', key, count) ?? MISSING
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))
}
