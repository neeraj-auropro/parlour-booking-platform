/**
 * WhatsApp click-to-chat links (`wa.me`): free, no account, no Business API (₹0 rule). Used by the owner's ready
 * messages (NTF-007); the customer's "Message" on her status page (CX-009) follows the same number rule.
 */

/**
 * wa.me wants the number as digits only, with the country code; null when no usable number is set. A number saved
 * the Indian way without it ("98765 43210", "098765 43210") gets 91, or WhatsApp would read "98" as Iran.
 */
export function whatsappNumber(phone: string): string | null {
  let digits = phone.replace(/\D/g, '')
  if (!phone.trim().startsWith('+')) digits = digits.replace(/^0+/, '')
  if (digits.length === 10) digits = `91${digits}`
  return digits.length < 11 ? null : digits
}

/**
 * The link that opens WhatsApp to `phone` with `text` ready to send. The text is fully encoded (spaces as %20),
 * so `&`, `#`, `?`, `+` and `%` in names or services stay inside the message (NTF-007 V-1).
 */
export function whatsappLink(phone: string, text: string): string | null {
  const number = whatsappNumber(phone)
  return number && `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}
