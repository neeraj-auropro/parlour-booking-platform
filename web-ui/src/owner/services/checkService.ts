export type Field = 'name' | 'categoryId' | 'price' | 'minutes' | 'description'
export const EMPTY = { name: '', categoryId: '', price: '', minutes: '', description: '' }

/** CX-002 V-1 (C-079): the menu shows at most this much of a service's description. */
export const DESCRIPTION_MAX = 120

export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`

function wholeAboveZero(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null
  const n = Number(text.trim())
  return n > 0 ? n : null
}

/**
 * SET-002 AC-2 / V-1: every missing or invalid field says what is wrong. When editing (SET-003), an
 * unchanged duration (`keepMinutes`) is not re-checked against the slot step (C-022).
 */
export function checkService(
  form: typeof EMPTY,
  slotStep: number,
  keepMinutes?: number,
): Partial<Record<Field, string>> {
  const errors: Partial<Record<Field, string>> = {}
  if (!form.name.trim()) errors.name = 'Enter a service name.'
  else if (form.name.trim().length > 60) errors.name = 'Keep it to 60 characters or fewer.'
  if (!form.categoryId) errors.categoryId = 'Choose a category.'
  if (!form.price.trim()) errors.price = 'Enter the price in rupees.'
  else if (wholeAboveZero(form.price) === null)
    errors.price = 'The price must be a whole number of rupees above 0.'
  else if (Number(form.price) > 100000) errors.price = 'Keep the price to ₹1,00,000 or less.'
  if (!form.minutes.trim()) errors.minutes = 'Enter the duration in minutes.'
  else {
    const m = wholeAboveZero(form.minutes)
    if (m === null) errors.minutes = 'The duration must be a whole number of minutes above 0.'
    else if (m > 720) errors.minutes = 'Keep the duration to 12 hours (720 minutes) or less.'
    else if (m !== keepMinutes && m % slotStep !== 0)
      errors.minutes = `Durations go in steps of ${String(slotStep)} minutes (${[1, 2, 3].map((k) => String(k * slotStep)).join(', ')}…).`
  }
  if (form.description.trim().length > DESCRIPTION_MAX)
    errors.description = `Keep it to ${String(DESCRIPTION_MAX)} characters or fewer.`
  return errors
}
