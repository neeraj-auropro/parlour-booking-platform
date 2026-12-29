import { createContext } from 'react'
import type { RequestRules } from '../../booking/requestRules'
import type { AnswerMeta } from '../../firebase/serverAnswer'
import type { Service } from '../services/serviceStore'

/** settings/parlour.rules: booking window, notice, slot step (SET-010); request expiry, cut-off (SET-011). */
export interface BookingRules extends RequestRules {
  slotStepMinutes: number
}

/** Placeholders until the person decides (C-008, C-021); the same defaults as the rules and the app. */
export const DEFAULT_RULES: BookingRules = {
  windowDays: 14,
  minNoticeHours: 2,
  slotStepMinutes: 15,
  requestExpiryHours: 4,
  cancelCutoffHours: 3,
}
export const SLOT_STEPS = [5, 10, 15, 20, 30, 60] as const

export interface RulesData {
  rules: BookingRules
  /** settings/parlour.capacity: customers served at the same time, 1–20 (BKG-014, C-020; default 1). */
  capacity: number
  /** Live services, to show which no longer fit a new slot step (C-022). */
  services: Service[]
  /** Whether settings/parlour holds saved rules: when it does not, the rules shown are the defaults (audit 1). */
  saved: boolean
}

/** The owner's booking rules (SET-010). Firebase implements it; tests use an in-memory store. */
export interface RulesStore {
  /** Live rules (missing or broken values read as the defaults), and whether any part came from the phone's
   * cache (CX-013); calls onError if they cannot be read. */
  watch: (cb: (data: RulesData, meta?: AnswerMeta) => void, onError: () => void) => () => void
  /** Writes only the rules given; every other rule is untouched, so a value read from the phone's cache never
   * overwrites one saved elsewhere (audit 1). */
  save: (change: Partial<BookingRules>) => Promise<void>
  /** BKG-014: writes only settings/parlour.capacity; bookings and holds are never touched (V-1). */
  saveCapacity: (capacity: number) => Promise<void>
}

export const RulesStoreContext = createContext<RulesStore | null>(null)
