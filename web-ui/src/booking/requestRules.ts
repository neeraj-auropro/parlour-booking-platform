import { translate } from '../i18n/catalogue'
import { LOCALE, type Language } from '../i18n/languages'
import type { BookingWindow } from './slots'

/** How long a request waits for the owner, and how late a customer may cancel (SET-011). */
export interface RequestRules extends BookingWindow {
  requestExpiryHours: number
  cancelCutoffHours: number
}

const HOUR = 3_600_000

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

/**
 * The booking rules as customers read them before booking (BKG-002/003 must show these lines, C-031).
 * The notice line has two counts: its plural form follows the hours, and the key itself follows the days
 * (`noticeOneDay` when the window's count is "one"), so each count reads right in every language (LNG-002 V-2).
 */
export function rulesForCustomers(r: RequestRules, lang: Language = 'en'): string[] {
  const oneDay = new Intl.PluralRules(LOCALE[lang]).select(r.windowDays) === 'one'
  return [
    r.minNoticeHours === 0
      ? translate(lang, 'slots.rule.window', { count: r.windowDays })
      : translate(lang, oneDay ? 'slots.rule.noticeOneDay' : 'slots.rule.notice', {
          count: r.minNoticeHours,
          days: r.windowDays,
        }),
    translate(lang, 'slots.rule.expiry', { count: r.requestExpiryHours }),
    r.cancelCutoffHours === 0
      ? translate(lang, 'slots.rule.cancelAnyTime')
      : translate(lang, 'slots.rule.cancelCutoff', { count: r.cancelCutoffHours }),
  ]
}
