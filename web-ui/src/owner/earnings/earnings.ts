/** ADM-005: money summaries from completed bookings. Pure maths, parlour dates ("YYYY-MM-DD") only. */
export interface EarningBooking {
  /** The visit day (parlour time). A booking counts towards this day, not the day she tapped Done. */
  date: string
  status: string
  /** The price stored on the booking when it was requested (V-2, C-024): never today's menu price. */
  totalPrice: number
  items: { name: string; price: number }[]
}
export type PeriodKey = 'today' | 'week' | 'month'
export interface PeriodSummary {
  total: number
  visits: number
  noShows: number
  /** Up to five services (or packages, as sold) by revenue, with their share of the total in whole percent. */
  top: { name: string; amount: number; share: number }[]
}
interface Range {
  from: string
  to: string
}

const TOP = 5
const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${String(d.getUTCFullYear())}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
const money = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0)

/** Today, this week (Monday to today, as weeks run in India) and this month (1st to today); C-077. */
export function periodsFor(today: string): Record<PeriodKey, Range> & { earliest: string } {
  const [y, m, d] = today.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  const sinceMonday = (date.getUTCDay() + 6) % 7
  const monday = iso(new Date(Date.UTC(y, m - 1, d - sinceMonday)))
  const first = `${today.slice(0, 8)}01`
  return {
    today: { from: today, to: today },
    week: { from: monday, to: today },
    month: { from: first, to: today },
    earliest: monday < first ? monday : first,
  }
}

function summariseRange(bookings: EarningBooking[], { from, to }: Range): PeriodSummary {
  const inRange = bookings.filter((b) => b.date >= from && b.date <= to)
  // V-1: only Done bookings bring money; no-shows are only counted.
  const done = inRange.filter((b) => b.status === 'done')
  const total = done.reduce((sum, b) => sum + money(b.totalPrice), 0)
  const byName = new Map<string, number>()
  for (const b of done)
    for (const item of b.items) byName.set(item.name, (byName.get(item.name) ?? 0) + money(item.price))
  const top = [...byName]
    .filter(([, amount]) => amount > 0)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .slice(0, TOP)
    .map(([name, amount]) => ({ name, amount, share: total > 0 ? Math.round((amount / total) * 100) : 0 }))
  return {
    total,
    visits: done.length,
    noShows: inRange.filter((b) => b.status === 'no-show').length,
    top: total > 0 ? top : [],
  }
}

export function summarise(bookings: EarningBooking[], today: string): Record<PeriodKey, PeriodSummary> {
  const p = periodsFor(today)
  return {
    today: summariseRange(bookings, p.today),
    week: summariseRange(bookings, p.week),
    month: summariseRange(bookings, p.month),
  }
}
