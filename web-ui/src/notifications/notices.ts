// NTF-001: what each booking change puts in a bell, and whose bell. The single source for every write path (V-1)
// and for the bell's text. Pure (no Firebase), so the screens and tests share it.
import { translate } from '../i18n/catalogue'
import { formatter } from '../i18n/format'
import type { Language } from '../i18n/languages'

/** Every booking change that tells someone (specs/system.md notification rules, C-050). */
export const NOTICE_KINDS = [
  'requested',
  'confirmed',
  'declined',
  'suggested',
  'accepted',
  'cancelled',
  'expired',
  'done',
  'no-show',
  'reschedule-asked',
  'reschedule-approved',
  'reschedule-declined',
] as const
export type NoticeKind = (typeof NOTICE_KINDS)[number]

/** The owner's bell. A customer's app cannot know the owner's uid (users is private), so it has a fixed id. */
export const OWNER_BELL = 'owner'

/** Changes the customer makes: they tell the owner. Everything else is the parlour's: it tells the customer. */
const TO_OWNER: ReadonlySet<NoticeKind> = new Set(['requested', 'accepted', 'cancelled', 'reschedule-asked'])

/** The one bell a change goes to (C-050: the other party; who acted sees it on her own screen). */
export function bellFor(kind: NoticeKind, customerId: string): string {
  return TO_OWNER.has(kind) ? OWNER_BELL : customerId
}

/** One item per booking and kind: the rules accept no other id, so a change can never be told twice. */
export function noticeId(bookingId: string, kind: NoticeKind): string {
  return `${bookingId}_${kind}`
}

/** What a change puts in the bell (besides the server's time and `read: false`). */
export interface Notice {
  bookingId: string
  kind: NoticeKind
  /** The day and time the item is about: the suggested one for `suggested`, the asked one for reschedules. */
  date: string
  start: string
}

const TITLES: Record<NoticeKind, string> = {
  requested: 'New booking request',
  accepted: 'Suggested time accepted',
  cancelled: 'Booking cancelled',
  'reschedule-asked': 'Asked to move a booking',
  confirmed: 'Your booking is confirmed',
  declined: "Your request couldn't be accepted",
  suggested: 'The parlour suggests another time',
  expired: 'Your request expired',
  done: 'Thank you for visiting',
  'no-show': 'Marked as missed',
  'reschedule-approved': 'Your booking was moved',
  'reschedule-declined': "Your new time wasn't approved",
}

export const isNoticeKind = (k: unknown): k is NoticeKind =>
  typeof k === 'string' && (NOTICE_KINDS as readonly string[]).includes(k)

/** "Your booking is confirmed" */
export const noticeTitle = (kind: NoticeKind): string => TITLES[kind]

/** "Sat 13 Dec · 4:30 PM"; in `lang` (LNG-002). Pushes built in the Worker call it without one: English. */
export const noticeWhen = (n: Pick<Notice, 'date' | 'start'>, lang: Language = 'en'): string => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(n.date) || !/^\d{2}:\d{2}$/.test(n.start)) return ''
  const f = formatter(lang)
  return translate(lang, 'common.notifications.when', { date: f.date(n.date), time: f.time(n.start) })
}

/** How long ago it arrived: "Just now", "5 min ago", "3 h ago", then the day ("Sat 13 Dec"); in `lang` (LNG-002). */
export function agoLabel(at: Date | null, now: Date, lang: Language = 'en'): string {
  if (!at) return translate(lang, 'common.ago.justNow')
  const min = Math.floor((now.getTime() - at.getTime()) / 60_000)
  if (min < 1) return translate(lang, 'common.ago.justNow')
  if (min < 60) return translate(lang, 'common.ago.minutes', { count: min })
  if (min < 24 * 60) return translate(lang, 'common.ago.hours', { count: Math.floor(min / 60) })
  // en-CA is only a machine format (YYYY-MM-DD) for the parlour's calendar day
  return formatter(lang).date(at.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }))
}
