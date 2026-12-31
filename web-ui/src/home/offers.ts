// CX-004: offers are notices with an end time (C-074). Pure helpers shared by the home page and the owner screen.
import { parlourDate, slotInstant } from '../booking/slots'
import { translate } from '../i18n/catalogue'
import type { Language } from '../i18n/languages'

/** offers/{id}: a short title and the instant it ends (C-074). */
export interface Offer {
  id: string
  title: string
  endsAt: Date
}

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

/**
 * "Ends in 2 days 4 hrs" (the prototype), "Ends in 5 hrs 20 min", "Ends in 35 min", "Ends in less than a minute"
 * (C-075). Counts down: parts are rounded down, and a zero part is left out. In Telugu too (LNG-001 AC-5).
 */
export function endsInLabel(msLeft: number, lang: Language = 'en'): string {
  if (msLeft < MIN) return translate(lang, 'home.offers.lessThanMinute')
  const days = Math.floor(msLeft / DAY)
  const hours = Math.floor((msLeft % DAY) / HOUR)
  const mins = Math.floor((msLeft % HOUR) / MIN)
  const part = (key: 'home.offers.days' | 'home.offers.hours' | 'home.offers.minutes', count: number) =>
    count ? translate(lang, key, { count }) : ''
  const parts =
    days > 0
      ? [part('home.offers.days', days), part('home.offers.hours', hours)]
      : hours > 0
        ? [part('home.offers.hours', hours), part('home.offers.minutes', mins)]
        : [translate(lang, 'home.offers.minutes', { count: mins })]
  return translate(lang, 'home.offers.endsIn', { left: parts.filter(Boolean).join(' ') })
}

/** The offers that have not ended at `now`, soonest-ending first. */
export function activeOffers<T extends Pick<Offer, 'endsAt'>>(offers: readonly T[], now: Date): T[] {
  return offers
    .filter((o) => o.endsAt.getTime() > now.getTime())
    .sort((a, b) => a.endsAt.getTime() - b.endsAt.getTime())
}

/** An offer runs to the end of its last day in parlour time: midnight Asia/Kolkata after `date` (C-074). */
export function lastDayEnd(date: string): Date {
  return new Date(slotInstant(date, '00:00').getTime() + DAY)
}

/** The parlour's date an offer ending at `endsAt` ran through (its last day, or the day it was ended early). */
export function lastDayOf(endsAt: Date): string {
  return parlourDate(new Date(endsAt.getTime() - 1))
}

export type OfferField = 'title' | 'lastDay'
export interface OfferForm {
  title: string
  lastDay: string
}
export const EMPTY_OFFER: OfferForm = { title: '', lastDay: '' }

/** A date `days` after `date` (YYYY-MM-DD; calendar arithmetic, no time zone). */
function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** V-1: every missing or invalid field says what is wrong. The last day is today (parlour date) up to a year on. */
export function checkOffer(form: OfferForm, today: string): Partial<Record<OfferField, string>> {
  const errors: Partial<Record<OfferField, string>> = {}
  const title = form.title.trim()
  if (!title) errors.title = 'Enter what the offer is.'
  else if (title.length > 60) errors.title = 'Keep it to 60 characters or fewer.'
  const day = form.lastDay
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) errors.lastDay = 'Choose the last day of the offer.'
  else if (day < today) errors.lastDay = 'The last day must be today or later.'
  else if (day > addDays(today, 365)) errors.lastDay = 'Choose a last day within a year.'
  return errors
}

/**
 * The offers still to come at `nowIso`, soonest first: one REST query on the home page (ended offers are never
 * deleted, so they are not read). index.html sends the same query early (keep the two in step).
 */
export function offersQuery(nowIso: string) {
  return {
    structuredQuery: {
      from: [{ collectionId: 'offers' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'endsAt' },
          op: 'GREATER_THAN',
          value: { timestampValue: nowIso },
        },
      },
      orderBy: [{ field: { fieldPath: 'endsAt' }, direction: 'ASCENDING' }],
    },
  }
}
