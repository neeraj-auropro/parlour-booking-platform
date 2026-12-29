// The one place for the booking-rule defaults (go-live review P4). They apply wherever the owner has not saved a
// rule: customers' screens (readSettings), the booking page and the owner's rules screen. firestore.rules repeats
// them because it cannot import; tests/unit/default-rules.test.ts fails if the two disagree.
import type { ParlourSettings } from './availability'

/** Placeholders until the person decides (C-008, C-021): 14 days / 2 h / 15 min / 4 h / 3 h. */
export const DEFAULT_RULES: Readonly<ParlourSettings['rules']> = {
  windowDays: 14,
  minNoticeHours: 2,
  slotStepMinutes: 15,
  requestExpiryHours: 4,
  cancelCutoffHours: 3,
}

/** Customers served at the same time until the owner changes it (C-001, C-020). */
export const DEFAULT_CAPACITY = 1
