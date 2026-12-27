/** ADM-003 (C-074): the owner's customer list, worked out on her phone from customers and Done bookings. */
export interface Customer {
  id: string
  name: string
  phone: string
}
/** A booking the owner marked Done (BKG-010). */
export interface Visit {
  customerId: string
  /** YYYY-MM-DD */
  date: string
}
export interface CustomerRow extends Customer {
  visits: number
  /** YYYY-MM-DD of the latest Done booking, or null. */
  lastVisit: string | null
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** One row per customer: most recent visit first, then those with no visit yet, by name. */
export function customerRows({
  customers,
  visits,
}: {
  customers: Customer[]
  visits: Visit[]
}): CustomerRow[] {
  const byCustomer = new Map<string, { visits: number; lastVisit: string }>()
  for (const v of visits) {
    const seen = byCustomer.get(v.customerId)
    if (!seen) byCustomer.set(v.customerId, { visits: 1, lastVisit: v.date })
    else {
      seen.visits += 1
      if (v.date > seen.lastVisit) seen.lastVisit = v.date
    }
  }
  return customers
    .map((c) => {
      const seen = byCustomer.get(c.id)
      return { ...c, visits: seen?.visits ?? 0, lastVisit: seen?.lastVisit ?? null }
    })
    .sort((a, b) => {
      if (a.lastVisit !== b.lastVisit) {
        if (a.lastVisit === null) return 1
        if (b.lastVisit === null) return -1
        return a.lastVisit < b.lastVisit ? 1 : -1
      }
      return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })
    })
}

/** "7 visits · last 15 Nov", "1 visit · last 2 Dec" or "No visits yet". */
export function visitLine(r: CustomerRow): string {
  if (r.lastVisit === null) return 'No visits yet'
  const [, m, d] = r.lastVisit.split('-').map(Number)
  return `${String(r.visits)} ${r.visits === 1 ? 'visit' : 'visits'} · last ${String(d)} ${MONTHS[m - 1]}`
}

/**
 * The name contains what she typed (any case), or the number contains its digits; "+91", spaces and dashes are
 * ignored, so a number copied from WhatsApp matches too.
 */
export function matches(r: CustomerRow, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (q === '') return true
  if (r.name.toLowerCase().includes(q)) return true
  if (!/^[+\d\s()-]+$/.test(q)) return false
  let digits = q.replace(/\D/g, '')
  if (q.startsWith('+91')) digits = digits.slice(2)
  return digits.length > 0 && r.phone.includes(digits)
}
