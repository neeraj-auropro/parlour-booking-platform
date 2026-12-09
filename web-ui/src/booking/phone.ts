// Indian mobile numbers for guest booking (ACC-003 AC-2). The same rule is enforced by the database
// (firestore.rules: ^[6-9][0-9]{9}$).

export type PhoneCheck = { ok: true; phone: string } | { ok: false; message: string }

/** Normalises spaces, dashes, a +91 / 91 / 0 prefix; then 10 digits starting 6–9. */
export function checkPhone(input: string): PhoneCheck {
  let digits = input.replace(/[\s-]/g, '')
  if (digits.startsWith('+91')) digits = digits.slice(3)
  else if (digits.length === 13 && digits.startsWith('091')) digits = digits.slice(3)
  else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2)
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  if (!/^\d{10}$/.test(digits)) return { ok: false, message: 'Enter a 10-digit mobile number.' }
  if (!/^[6-9]/.test(digits)) return { ok: false, message: 'Mobile numbers start with 6, 7, 8 or 9.' }
  return { ok: true, phone: digits }
}

/** "9876543210" → "98765 43210" for display (ACC-004 confirm step). */
export function formatPhone(phone: string): string {
  return /^\d{10}$/.test(phone) ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone
}

/** Name rule shared by booking and profile (the database allows 1–60 characters). */
export function checkName(name: string): string | undefined {
  if (!name.trim()) return 'Enter your name.'
  if (name.trim().length > 60) return 'Keep your name to 60 characters or fewer.'
  return undefined
}
