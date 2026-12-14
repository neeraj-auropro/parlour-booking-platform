import { timeLabel } from '../../booking/availability'
import { dayClosure, shortDate, timeClosures, type Block } from '../../booking/blocks'
import { expiresAt, type PendingRequest } from './requestStore'

const ZONE = 'Asia/Kolkata'
const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

/** Another booking on the same day, as the confirm check needs it. */
export interface DayBooking {
  id: string
  customerName: string
  start: string
  minutes: number
  status: string
}

export type Problem =
  | { kind: 'expired'; at: Date }
  | { kind: 'cancelled' }
  | { kind: 'answered' }
  | { kind: 'blocked'; reason: string }
  | { kind: 'overlap'; other: DayBooking }
  /** BKG-009: the time she chose to suggest was taken meanwhile. */
  | { kind: 'taken' }

/**
 * Why a request cannot be confirmed now, or null (BKG-007). Expired, cancelled and already-answered requests are
 * refused (V-1); so are times inside a day off (C-032) and times that would put more confirmed bookings at one
 * moment than the capacity allows (C-040). The rules re-check status and expiry with the server's clock.
 */
export function confirmProblem(
  r: PendingRequest,
  ctx: {
    now: Date
    status: string
    blocks: readonly Block[]
    sameDay: readonly DayBooking[]
    capacity: number
  },
): Problem | null {
  if (ctx.status === 'cancelled') return { kind: 'cancelled' }
  if (ctx.status !== 'requested') return { kind: 'answered' }
  const at = expiresAt(r, ctx.now)
  if (at <= ctx.now) return { kind: 'expired', at }

  const start = toMinutes(r.start)
  const end = start + r.minutes
  const day = dayClosure(r.date, ctx.blocks)
  if (day) return { kind: 'blocked', reason: day.reason }
  const closed = timeClosures(r.date, ctx.blocks).find(
    (c) => toMinutes(c.start) < end && toMinutes(c.end) > start,
  )
  if (closed) return { kind: 'blocked', reason: closed.reason }

  const others = ctx.sameDay
    .filter((b) => b.id !== r.id && b.status === 'confirmed')
    .map((b) => ({ b, start: toMinutes(b.start), end: toMinutes(b.start) + b.minutes }))
    .filter((o) => o.start < end && o.end > start)
  // The busiest moment of her visit begins where her visit or another booking begins.
  for (const m of [start, ...others.map((o) => o.start)].filter((x) => x >= start && x < end)) {
    const there = others.filter((o) => o.start <= m && o.end > m)
    if (there.length >= Math.max(1, ctx.capacity)) return { kind: 'overlap', other: there[0].b }
  }
  return null
}

/** What the owner is told. */
export function problemText(p: Problem, r: PendingRequest): string {
  switch (p.kind) {
    case 'expired': {
      const time = p.at.toLocaleTimeString('en-GB', {
        timeZone: ZONE,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
      return `This request expired at ${timeLabel(time)}, so it can't be confirmed.`
    }
    case 'cancelled':
      return `${r.customerName} cancelled this request.`
    case 'answered':
      return 'This request was already answered.'
    case 'blocked':
      return `${shortDate(r.date)} · ${timeLabel(r.start)} is inside a day off (${p.reason}).`
    case 'taken':
      return 'That time was just taken. Pick another.'
    case 'overlap':
      return `Overlaps ${p.other.customerName}'s confirmed booking at ${timeLabel(p.other.start)}.`
  }
}
