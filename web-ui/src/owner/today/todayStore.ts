import { createContext } from 'react'
import type { SelectedItem } from '../../booking/selection'
import type { AnswerMeta } from '../../firebase/serverAnswer'

/** Statuses that make up the owner's day: still to come, done, or a no-show (C-076). */
export const TODAY_STATUSES = ['confirmed', 'done', 'no-show'] as const

/** Whether a booking with this status belongs on Today's list: requests, suggestions, declined, expired and
 * cancelled bookings do not (requests have their own section). */
export function onToday(status: unknown): boolean {
  return (TODAY_STATUSES as readonly unknown[]).includes(status)
}

/** One of today's appointments as the Today screen shows it (ADM-001, prototype `#owner-today`). */
export interface TodayAppointment {
  id: string
  /** From customers/{uid} (C-017). */
  customerName: string
  start: string
  minutes: number
  items: SelectedItem[]
  totalPrice: number
  status: string
}

/** Firebase implements it; tests use an in-memory store. */
export interface TodayStore {
  now: () => Date
  /** Live: the day's confirmed, done and no-show bookings (any order), and whether any part came from the phone's
   * cache (CX-013); onError if they cannot be read. */
  watch: (
    date: string,
    cb: (list: TodayAppointment[], meta?: AnswerMeta) => void,
    onError: () => void,
  ) => () => void
}

export const TodayStoreContext = createContext<TodayStore | null>(null)

/** "Booked today" counts every appointment of the day; "Expected" leaves out no-shows (C-076). */
export function todayTotals(list: readonly TodayAppointment[]): { booked: number; expected: number } {
  return {
    booked: list.length,
    expected: list.filter((a) => a.status !== 'no-show').reduce((t, a) => t + a.totalPrice, 0),
  }
}
