import type { PushSupport } from './pushBackend'

/** Her choice on this phone (C-061): asked once. Cleared with the other `parlour:` keys (ACC-002). */
export const PUSH_KEY = 'parlour:push'
export type PushChoice = 'yes' | 'no'
/** Where focus goes when the offer closes: the status page's heading (BookingStatus gives it this id). */
export const PAGE_TITLE_ID = 'booking-title'

/** NTF-003: what the status page shows — the offer, the iPhone steps, or nothing (already decided or impossible). */
export function pushOffer(s: {
  support: PushSupport
  permission: NotificationPermission
  choice: PushChoice | null
}): 'offer' | 'ios-install' | 'none' {
  if (s.choice) return 'none'
  if (s.support === 'ios-browser') return 'ios-install'
  if (s.support === 'unsupported' || s.permission !== 'default') return 'none'
  return 'offer'
}

export function readChoice(): PushChoice | null {
  try {
    const v = localStorage.getItem(PUSH_KEY)
    return v === 'yes' || v === 'no' ? v : null
  } catch {
    return null
  }
}

export function saveChoice(c: PushChoice): void {
  try {
    localStorage.setItem(PUSH_KEY, c)
  } catch {
    // Private mode or storage off: she may be asked again next time, nothing else changes.
  }
}
