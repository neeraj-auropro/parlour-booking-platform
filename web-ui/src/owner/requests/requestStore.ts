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
  /** 'requested' (default), or 'confirmed' with a reschedule request (BKG-013). */
  status?: string
  /** BKG-013: the new time she asked for. */
  reschedule?: { date: string; start: string } | null
}

export interface RequestData {
  requests: PendingRequest[]
  /** The current menu, to check each request's length (C-039). */
  menu: MenuData
}

/** Firebase implements it; tests use an in-memory store. */
export interface RequestStore {
  now: () => Date
  /** Live requests (status Requested) and menu; calls onError if they cannot be read. Returns an unsubscribe. */
  watch: (cb: (data: RequestData) => void, onError: () => void) => () => void
  /**
   * BKG-007: confirms the request unless something stands in the way, which is returned instead (then nothing
   * changes). Rejects if the server cannot be reached.
   */
  confirm: (r: PendingRequest) => Promise<Problem | null>
  /** BKG-008: declines a still-waiting request with the reason she gave and frees its time; else the problem. */
  decline: (r: PendingRequest, reason: string) => Promise<Problem | null>
  /** BKG-013: moves the confirmed booking to the time she asked for (its hold moves too). */
  approveReschedule: (r: PendingRequest) => Promise<void>
  /** BKG-013: keeps the booking as it was; the asked time's hold is freed. */
  declineReschedule: (r: PendingRequest) => Promise<void>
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

/** When an unanswered request auto-declines (C-031, C-037): createdAt + expiryHours. */
export const expiresAt = (r: PendingRequest, now: Date) =>
  new Date((r.createdAt ?? now).getTime() + r.expiryHours * 3_600_000)
