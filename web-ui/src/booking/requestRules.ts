import type { BookingWindow } from './slots'

/** How long a request waits for the owner, and how late a customer may cancel (SET-011). */
export interface RequestRules extends BookingWindow {
  requestExpiryHours: number
  cancelCutoffHours: number
}

const HOUR = 3_600_000
const plural = (n: number, one: string) => `${String(n)} ${one}${n === 1 ? '' : 's'}`

/**
 * When a request made at `createdAt` expires if the owner has not answered. BKG-003 must store it with the
 * request and BKG-008's scheduled job must expire it using the server's time (C-031).
 */
export function requestExpiresAt(createdAt: Date, { requestExpiryHours }: RequestRules): Date {
  return new Date(createdAt.getTime() + requestExpiryHours * HOUR)
}

/**
 * Whether a booking starting at `start` may still be cancelled at `now`: until exactly `cancelCutoffHours`
 * before it. The cancellation story's rules must decide this with the server's time (C-031).
 */
export function canCancel(start: Date, now: Date, { cancelCutoffHours }: RequestRules): boolean {
  return now.getTime() <= start.getTime() - cancelCutoffHours * HOUR
}

/** The booking rules as customers read them before booking (BKG-002/003 must show these lines, C-031). */
export function rulesForCustomers(r: RequestRules): string[] {
  return [
    r.minNoticeHours === 0
      ? `Book any time up to ${plural(r.windowDays, 'day')} ahead.`
      : `Book at least ${plural(r.minNoticeHours, 'hour')} ahead, up to ${plural(r.windowDays, 'day')}.`,
    `The parlour answers within ${plural(r.requestExpiryHours, 'hour')}, or the request is declined.`,
    r.cancelCutoffHours === 0
      ? 'You can cancel any time before your appointment.'
      : `You can cancel up to ${plural(r.cancelCutoffHours, 'hour')} before your appointment.`,
  ]
}
