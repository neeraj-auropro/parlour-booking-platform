import type { AnswerMeta } from '../../firebase/serverAnswer'
import { createContext } from 'react'
import { packageView } from '../../booking/packages'
import type { MenuData, SelectedItem } from '../../booking/selection'
import type { Problem } from './confirm'

/** A booking request waiting for the owner (BKG-006), with the customer's name from customers/{uid}. */
export interface PendingRequest {
  id: string
  customerName: string
  date: string
  start: string
  minutes: number
  items: SelectedItem[]
  totalPrice: number
  /** null until the server has set it. */
  createdAt: Date | null
  expiryHours: number
  /**
   * 'requested' (default), 'suggested' — waiting for her answer to another time (BKG-009) — or 'confirmed' with a
   * reschedule request (BKG-013).
   */
  status?: string
  /** BKG-013: the new time she asked for, and when (null until the server has set it). */
  reschedule?: { date: string; start: string; requestedAt?: Date | null } | null
  suggestedDate?: string
  suggestedStart?: string
  suggestedAt?: Date | null
}

export interface RequestData {
  requests: PendingRequest[]
  /** The current menu, to check each request's length (C-039). */
  menu: MenuData
}

/** Firebase implements it; tests use an in-memory store. */
export interface RequestStore {
  now: () => Date
  /**
   * Live requests (status Requested) and menu; calls onError if they cannot be read. Returns an unsubscribe.
   * `fromCache`: (part of) the answer came from the phone's cache (an empty one is not an answer yet: CX-013).
   */
  watch: (cb: (data: RequestData, meta?: AnswerMeta) => void, onError: () => void) => () => void
  /**
   * BKG-007: confirms the request unless something stands in the way, which is returned instead (then nothing
   * changes). Rejects if the server cannot be reached.
   */
  confirm: (r: PendingRequest) => Promise<Problem | null>
  /** BKG-008: declines a still-waiting request with the reason she gave and frees its time; else the problem. */
  decline: (r: PendingRequest, reason: string) => Promise<Problem | null>
  /**
   * BKG-013: moves the confirmed booking to the time she asked for (its hold moves too), unless a day off or closed
   * hours now cover that time, which is returned instead (then nothing changes).
   */
  approveReschedule: (r: PendingRequest) => Promise<Problem | null>
  /** BKG-013: keeps the booking as it was; the asked time's hold is freed. */
  declineReschedule: (r: PendingRequest) => Promise<void>
  /** BKG-009: the days she may suggest, and the free start times on `date` that fit the request (its hold ignored). */
  suggestTimes: (r: PendingRequest, date: string) => Promise<{ days: string[]; times: string[] }>
  /** BKG-009: suggests `date` `start`, moving the request's hold there, unless something stands in the way. */
  suggest: (r: PendingRequest, date: string, start: string) => Promise<Problem | null>
}

export const RequestStoreContext = createContext<RequestStore | null>(null)

/** A request's length by today's menu, or null if an item is no longer on it (C-039). */
export function menuMinutes(items: readonly SelectedItem[], menu: MenuData): number | null {
  let total = 0
  for (const item of items) {
    if (item.kind === 'service') {
      const s = menu.services.find((x) => x.id === item.id)
      if (!s) return null
      total += s.minutes
    } else {
      const p = menu.packages.find((x) => x.id === item.id)
      if (!p) return null
      total += packageView(p, menu.services, menu.categories).minutes
    }
  }
  return total
}

/** The moment a parlour date and HH:MM begins (parlour time), in ms; NaN if malformed. */
const startMs = (date: string | undefined, start: string | undefined) =>
  Date.parse(`${date ?? ''}T${start ?? ''}:00+05:30`)

/** `answer` capped at the visit start, when that is known. */
const capped = (answer: number, start: number) =>
  new Date(Number.isFinite(start) ? Math.min(answer, start) : answer)

/**
 * When an unanswered request auto-declines (C-031, C-037): createdAt + expiryHours, or its visit start if that comes
 * first (audit 2026-12-29, finding 2), so a request never waits past its own time.
 */
export const expiresAt = (r: PendingRequest, now: Date) =>
  capped((r.createdAt ?? now).getTime() + r.expiryHours * 3_600_000, startMs(r.date, r.start))

/**
 * When a reschedule request stops waiting (audit 2026-12-29, finding 9): requestedAt + expiryHours, or the booking's
 * own start if that comes first. The Worker then withdraws it; the rules refuse approving it from then on.
 */
export const rescheduleEnds = (r: PendingRequest) =>
  capped(
    r.reschedule?.requestedAt ? r.reschedule.requestedAt.getTime() + r.expiryHours * 3_600_000 : Infinity,
    startMs(r.date, r.start),
  )

/** When a suggestion stops waiting: her time to answer, or the suggested start, whichever is first (BKG-009). */
export const suggestionEnds = (r: PendingRequest, now: Date) =>
  capped(
    (r.suggestedAt ?? now).getTime() + r.expiryHours * 3_600_000,
    startMs(r.suggestedDate, r.suggestedStart),
  )
