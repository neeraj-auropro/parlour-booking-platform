// Indian mobile numbers for guest booking (ACC-003 AC-2). The same rule is enforced by the database
// (firestore.rules: ^[6-9][0-9]{9}$).

import { translate } from '../i18n/catalogue'
import type { Language } from '../i18n/languages'

export type PhoneCheck = { ok: true; phone: string } | { ok: false; message: string }

/** Normalises spaces, dashes, a +91 / 91 / 0 prefix; then 10 digits starting 6–9. */
export function checkPhone(input: string, lang: Language = 'en'): PhoneCheck {
  let digits = input.replace(/[\s-]/g, '')
  if (digits.startsWith('+91')) digits = digits.slice(3)
  else if (digits.length === 13 && digits.startsWith('091')) digits = digits.slice(3)
  else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2)
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  if (!/^\d{10}$/.test(digits)) return { ok: false, message: translate(lang, 'details.phone.invalid') }
  if (!/^[6-9]/.test(digits)) return { ok: false, message: translate(lang, 'details.phone.prefix') }
  return { ok: true, phone: digits }
}

/** "9876543210" → "98765 43210" for display (ACC-004 confirm step). */
export function formatPhone(phone: string): string {
  return /^\d{10}$/.test(phone) ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone
}

/**
 * The name and phone messages for what she submitted, in `lang`. Screens keep the submitted values, not the
 * messages, so a message follows a language switch (LNG-002).
 */
export function detailsErrors(
  submitted: { name: string; phone: string } | null,
  lang: Language = 'en',
): { name?: string; phone?: string } {
  if (!submitted) return {}
  const checked = checkPhone(submitted.phone, lang)
  return { name: checkName(submitted.name, lang), phone: checked.ok ? undefined : checked.message }
}

/** Name rule shared by booking and profile (the database allows 1–60 characters). */
export function checkName(name: string, lang: Language = 'en'): string | undefined {
  if (!name.trim()) return translate(lang, 'details.name.required')
  if (name.trim().length > 60) return translate(lang, 'details.name.tooLong')
  return undefined
}
