import type { Language } from './languages'
import { customerEn } from './messages/customer.en'
import { customerTe } from './messages/customer.te'
import { messagesEn } from './messages/messages.en'
import { messagesTe } from './messages/messages.te'
import { ownerEn } from './messages/owner.en'
import { ownerTe } from './messages/owner.te'
import { sharedEn } from './messages/shared.en'
import { sharedTe } from './messages/shared.te'
import { translateFrom, type Messages, type Params } from './translate'

/** Every area's files (CONVENTIONS.md §1), for the V-1 checks and the merged catalogue. */
export const AREAS = {
  shared: { en: sharedEn, te: sharedTe },
  customer: { en: customerEn, te: customerTe },
  owner: { en: ownerEn, te: ownerTe },
  messages: { en: messagesEn, te: messagesTe },
}

type AllKeys = keyof (typeof sharedEn & typeof customerEn & typeof ownerEn & typeof messagesEn)
type PluralBase<K> = K extends `${infer B}_one` | `${infer B}_other` ? B : never
/** A key, or a plural key's base (`home.offers.days` for `home.offers.days_one`/`_other`). */
export type MessageKey = Exclude<AllKeys, `${string}_one` | `${string}_other`> | PluralBase<AllKeys>

const merged = (lang: Language): Messages =>
  Object.assign({}, ...Object.values(AREAS).map((area) => area[lang])) as Messages
const CATALOGUES: Record<Language, Messages> = { en: merged('en'), te: merged('te') }

/** The text for `key` in `lang` (CONVENTIONS.md §4). Pure: the Worker can use it too (LNG-004). */
export function translate(lang: Language, key: MessageKey, params?: Params): string {
  return translateFrom(CATALOGUES, lang, key, params)
}
